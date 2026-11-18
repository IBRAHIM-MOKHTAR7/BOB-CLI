/**
 * مصنع تطبيق Express: يجمّع كل الوسطاء (middleware) والمسارات في مكان واحد.
 *
 * الدور في المشروع: هذا هو "قلب" طبقة HTTP. كل طلب يمر أولاً عبر فحوص الأمان
 * (security headers ثم CORS ثم auth ثم JSON ثم origin guard ثم rate limit)،
 * وبعدها فقط يصل إلى المسارات الفعلية. ترتيب هذه الطبقات ليس عشوائياً: كل
 * تعليق أدناه يوضح لماذا يجب أن يبقى الوسيط في موضعه بالضبط.
 *
 * لماذا هو مهم: خطأ واحد في الترتيب قد يفتح ثغرة CSRF، أو يعطّل تسجيل الدخول
 * بالكامل، أو يسمح لجسم ضخم باستنزاف الذاكرة.
 */

// إطار HTTP الأساسي، مع نوع Express لوصف القيمة التي يعيدها المصنع.
import express, { type Express } from "express";
// CORS: نستورد النوع أيضاً لوصف خيارات المصدر المسموح بها بدقة.
import cors, { type CorsOptions } from "cors";
// جسر Better Auth إلى Node: يحوّل طلب Express إلى طلب Web API تفهمه المكتبة.
import { toNodeHandler } from "better-auth/node";
// نسخة Better Auth المُهيّأة (قاعدة البيانات، المزوّدون، الإضافات).
import { auth } from "./lib/auth.js";
// الإعدادات البيئية المُتحقَّق منها؛ نستخدمها لتحديد CORS والمنفذ وسلوك الإنتاج.
import { env } from "./lib/env.js";
// محدّد المعدل (rate limiter) المشترك ودوال مساعدة لكتابة ترويسات الاستجابة.
import { applyRateLimitHeaders, rateLimiter, rateLimitKey } from "./lib/rate-limit.js";
// ApiError لرفض الطلبات، وerrorHandler/notFoundHandler كآخر طبقتين في السلسلة.
import { ApiError, errorHandler, notFoundHandler } from "./lib/api-error.js";
// مسجّل مُنسَّق لسجلات HTTP.
import { logger } from "./lib/logger.js";
// حارس المصدر (Origin) لمنع CSRF على الطلبات المُصادَقة بالكوكيز.
import { originGuard } from "./http/middleware/origin-guard.js";
// ترويسات أمان (CSP، HSTS، منع التضمين...) تُطبَّق قبل أي شيء آخر.
import { securityHeaders } from "./http/middleware/security-headers.js";
// إعادة توجيه رابط التحقق الخاص بـ device flow إلى تطبيق الويب.
import { deviceRedirect } from "./http/controllers/auth.controller.js";
// الموجّه الرئيسي لكل مسارات /api (محادثات، رسائل، أدوات...).
import { createApiRouter } from "./http/routes/index.js";

// مسجّل مُنسَّق باسم "http" لتمييز سجلات هذه الطبقة.
const log = logger.child("http");

/**
 * الأجسام صغيرة بطبيعتها (رسائل محادثة)، وأي جسم أكبر يُرفض مسبقاً.
 * الحد هنا خط دفاع أول ضد محاولات استنزاف الذاكرة، وليس بديلاً عن التحقق
 * من الحجم على مستوى الحقول في `validators.ts`.
 */
const BODY_LIMIT = "512kb";

/**
 * ميزانية عامة لكل متصل، مطبَّقة على كل المسارات بما فيها 404.
 * في الإنتاج نكون أكثر صرامة (300 طلب/دقيقة) لأن الخادم مشترك ومحدود الموارد،
 * بينما نرفعها في التطوير حتى لا تعطّل إعادة التحميل والاختبارات اليدوية.
 */
const GLOBAL_RATE_LIMIT = {
  limit: env.isProduction ? 300 : 2_000,
  windowMs: 60_000,
  bucket: "global",
} as const;

/**
 * CORS مقيّد بالمصادر المُهيّأة فقط. `credentials: true` ضروري لمصادقة
 * الكوكيز، ولهذا السبب تحديداً يجب ألا تكون قائمة السماح أبداً `*`:
 * المتصفح يرفض الجمع بينهما، والخادم الذي يسمح به يفتح باباً لسرقة الجلسات.
 */
function corsOptions(): CorsOptions {
  // دمج أصول تطبيق الويب مع أي أصول إضافية مُصرَّح بها؛ Set يمنع التكرار.
  const allowed = new Set([...env.trustedOrigins, ...env.allowedOrigins]);

  return {
    origin(origin, callback) {
      if (!origin) {
        // CLI / curl / same-origin: لا يوجد ترويسة Origin أصلاً، ورفضها يمنع
        // عملاء الطرفية المشروعين من الاتصال بالـ API.
        callback(null, true);
        return;
      }
      // نمرّر `false` بدل خطأ كي تصل الاستجابة بلا ترويسات CORS بدلاً من 500.
      callback(null, allowed.has(origin));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
    // تخزين نتيجة preflight لمدة 10 دقائق يقلل طلبات OPTIONS المتكررة.
    maxAge: 600,
  };
}

/**
 * مصنع التطبيق.
 *
 * فُصل عن `index.ts` كي تستطيع الاختبارات تشغيل الـ API على منفذ عابر
 * (ephemeral port) دون لمس شؤون العملية (الإشارات، الاستماع، الإغلاق).
 */
export function createApp(): Express {
  const app = express();

  // إخفاء ترويسة X-Powered-By يقلل المعلومات المتاحة للمهاجم عن التقنية المستخدمة.
  app.disable("x-powered-by");

  // أولاً: ترويسات الأمان يجب أن تُطبَّق حتى على استجابات الأخطاء والـ 404.
  app.use(securityHeaders);
  // ثانياً: CORS قبل المصادقة كي تحصل حتى استجابات الرفض على ترويسات صحيحة.
  app.use(cors(corsOptions()));

  // Better Auth يقرأ جسم الطلب الخام، لذا يجب تركيبه قبل محلل JSON.
  // نقل هذا السطر أسفل `express.json()` يعطّل كل تسجيل دخول وتبادل رموز
  // بصمت — لأن المحلل يستهلك stream الطلب قبل أن تقرأه المكتبة.
  app.all("/api/auth/*splat", toNodeHandler(auth));

  // بعد ذلك فقط نحوّل الأجسام إلى JSON، وبحد أقصى صريح.
  app.use(express.json({ limit: BODY_LIMIT }));

  // الكتابة المُصادَقة بالكوكيز يجب أن تأتي من مصدر موثوق (حماية CSRF).
  app.use(originGuard);

  // ميزانية تقريبية لكل متصل، مطبَّقة على كل مسار بما فيه 404.
  // الفائدة: حتى الطلبات إلى مسارات غير موجودة تستهلك من الحصة، فلا يستطيع
  // مهاجم استخدام 404 كطريقة مجانية لاستنزاف المعالج.
  app.use((req, res, next) => {
    const result = rateLimiter.check(rateLimitKey(req), GLOBAL_RATE_LIMIT);
    // نرسل الترويسات دائماً حتى يعرف العميل موقعه من الحصة قبل أن يُحظر.
    applyRateLimitHeaders(res, result);
    if (!result.allowed) {
      next(ApiError.tooManyRequests("Too many requests — slow down and try again shortly"));
      return;
    }
    next();
  });

  // فحص صحة بسيط لا يلمس قاعدة البيانات: مناسب لموازن الحِمل (load balancer)
  // الذي يحتاج رداً سريعاً دون التسبب في استعلامات Prisma عند كل فحص.
  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "bob-api", env: env.nodeEnv });
  });

  // رابط التحقق الخاص بـ device flow. إضافة deviceAuthorization في Better Auth
  // تعلن `verification_uri(_complete)` على أصل هذا الخادم نفسه، لذا يفتح CLI
  // الرابط `http://localhost:<port>/device?user_code=XXXX` — وهو مسار API
  // يعيد توجيه المستخدم إلى صفحة الموافقة في تطبيق الويب. مركَّب على الجذر
  // (بدون بادئة `/api`) ليطابق الرابط الذي يستلمه CLI حرفياً.
  app.get("/device", deviceRedirect);

  // كل مسارات الـ API الفعلية تحت /api (بعد انتهاء فحوص الأمان العامة).
  app.use("/api", createApiRouter());

  // ترتيب هاتين الطبقتين مهم: 404 أولاً، ثم معالج الأخطاء الذي يجب أن يبقى
  // آخر شيء دائماً كي يلتقط `next(error)` من كل ما سبقه.
  app.use(notFoundHandler);
  app.use(errorHandler);

  // نسجّل قائمة CORS عند مستوى debug فقط: مفيدة لتشخيص مشاكل الأصول في
  // التطوير، لكنها ضجيج (وربما كشف لطوبولوجيا النشر) في الإنتاج.
  log.debug(`CORS allow-list: ${env.trustedOrigins.join(", ")}`);
  return app;
}