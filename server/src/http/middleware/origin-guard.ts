/**
 * حارس الأصل (Origin Guard)
 *
 * حماية من هجمات CSRF للطلبات الكاتبة (writes) التي تعتمد على مصادقة الكوكيز.
 *
 * لماذا نحتاجه؟ مصادقة الكوكيز "محيطية" (ambient): المتصفح يرفق الكوكي
 * تلقائيًا مع أي طلب إلى النطاق نفسه. بدون فحص الأصل، يستطيع أي موقع أن يُرسل
 * POST إلى `http://localhost:3005/api/conversations` نيابةً عن مستخدم مسجّل.
 *
 * مستخدمو الرمز Bearer (الـ CLI) غير متأثرين: المتصفح لا يضيف ترويسة
 * Authorization أجنبية تلقائيًا، لذا لا تنطبق عليهم هجمات CSRF.
 */

// أنواع Express فقط — لا قيم وقت تشغيل.
import type { NextFunction, Request, Response } from "express";
// ApiError يوحّد شكل استجابة الخطأ (رمز HTTP + code).
import { ApiError } from "../../lib/api-error.js";
// قائمة الأصول الموثوقة تأتي من الإعدادات (env) وليست مضمّنة في الكود،
// كي تختلف بين بيئات التطوير والإنتاج دون تعديل منطقي.
import { env } from "../../lib/env.js";

/**
 * الطرق الآمنة (safe methods) لا تغيّر حالة الخادم، فلا حاجة لفحص الأصل.
 * `OPTIONS` يخص طلبات preflight الخاصة بـ CORS ويجب أن يمر دائمًا.
 */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Middleware يحمي الكتابة من CSRF بالتحقق من `Origin` (أو `Referer` كبديل).
 * يمرّر الخطأ إلى error middleware بدل إرسال استجابة هنا، حفاظًا على التوحيد.
 */
export function originGuard(req: Request, _res: Response, next: NextFunction): void {
  // القراءة مسموحة دائمًا: لا يوجد ما يمكن تعديله عبر GET/HEAD/OPTIONS.
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  // مناداة الـ CLI تحمل Bearer صريحًا؛ لا يمكن لصفحة ويب إرفاقه تلقائيًا،
  // لذا لا خطر CSRF على هذا المسار.
  const authorization = req.headers.authorization;
  if (typeof authorization === "string" && authorization.startsWith("Bearer ")) {
    next();
    return;
  }

  // نستخرج الأصل من Origin، أو نرجع إلى Referer كحل احتياطي.
  const origin = resolveOrigin(req);
  if (!origin) {
    // عميل غير متصفح بلا Origin (curl، الاختبارات، تطبيق أصلي) — لا خطر CSRF.
    next();
    return;
  }

  // مقارنة تامة مع القائمة البيضاء؛ أي أصل آخر يُرفض بـ 403.
  if (env.trustedOrigins.includes(origin)) {
    next();
    return;
  }

  // نُضمّن الأصل في الرسالة لتسهيل التشخيص، فهو ليس سرًا.
  next(ApiError.forbidden(`Origin "${origin}" is not allowed to modify data on this API`));
}

/**
 * يستخرج الأصل (scheme + host + port) من الطلب.
 *
 * نُفضّل `Origin` لأنه الترويسة القياسية التي يرسلها المتصفح في طلبات CORS،
 * ونستخدم `Referer` عند غيابها (بعض المتصفحات أو الوكلاء يحجبون Origin).
 *
 * ملاحظة: عند فشل تحليل Origin نُعيد القيمة الخام كما هي كي تُرفض في المقارنة
 * بدل أن نسمح بها؛ أما Referer المشوّه فيُعاد null (لا أصل موثوق).
 */
function resolveOrigin(req: Request): string | null {
  const origin = req.headers.origin;
  if (typeof origin === "string" && origin.length > 0) {
    try {
      // `URL.origin` يوحّد الصيغة (يحذف المسار والاعتماديات) ويجعل المقارنة عادلة.
      return new URL(origin).origin;
    } catch {
      // قيمة غير صالحة: نُعيدها كما هي لتفشل في فحص القائمة البيضاء.
      return origin;
    }
  }

  const referer = req.headers.referer;
  if (typeof referer === "string" && referer.length > 0) {
    try {
      // من رابط الصفحة الكامل نأخذ الأصل فقط.
      return new URL(referer).origin;
    } catch {
      // Referer مشوّه لا يصلح كدليل على الأصل.
      return null;
    }
  }

  // لا ترويسة أصل إطلاقًا.
  return null;
}
