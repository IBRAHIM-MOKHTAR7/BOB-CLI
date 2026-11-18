/**
 * مصادقة الطلبات (Require Auth)
 *
 * يحوّل ترويسات الطلب إلى سياق مصادقة، ويدعم نمطي المصادقة المستخدمين في المشروع:
 *   • تطبيق الويب → كوكي الجلسة (يرسله المتصفح تلقائيًا)
 *   • BOB CLI      → `Authorization: Bearer <session-token>`
 *
 * الفصل بين `resolveAuthContext` و`requireAuth` مقصود: بعض المسارات (مثل
 * `/api/me`) تحتاج معرفة "هل هناك جلسة؟" دون إلزام المستخدم بالدخول، بينما
 * تحتاج بقية المسارات رفض الطلب فورًا عند غياب الجلسة.
 */

// أنواع Express فقط.
import type { NextFunction, Request, Response } from "express";
// fromNodeHeaders يحوّل ترويسات Node (IncomingHttpHeaders) إلى كائن Headers
// قياسي تفهمه واجهة better-auth.
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../../lib/auth.js";
import { ApiError } from "../../lib/api-error.js";
import { logger } from "../../lib/logger.js";
import type { AuthContext } from "../auth-context.js";

// سجل مخصص لمجال المصادقة، لتسهيل تصفية رسائل التشخيص.
const log = logger.child("auth");

/**
 * يبني سياق المصادقة من ترويسات الطلب، أو يعيد null عند غياب جلسة صالحة.
 *
 * لماذا لا نرمي استثناءً هنا؟ لأن غياب الجلسة حالة متوقعة وليست خطأ خادم؛
 * ونريد للمستدعي (مثل `/api/me`) أن يقرر بنفسه شكل الاستجابة.
 */
export async function resolveAuthContext(req: Request): Promise<AuthContext | null> {
  try {
    // better-auth يقرأ الكوكي أو Bearer من الترويسات نفسها، لذا نمررها كما هي.
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session?.user) return null;

    // نُسقط الحقول الإضافية ونُبقي الحد الأدنى المتفق عليه في `AuthContext`،
    // فلا تتسرّب تفاصيل مكتبة المصادقة إلى بقية الطبقات.
    return {
      user: {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        image: session.user.image,
      },
      session: {
        id: session.session.id,
        userId: session.session.userId,
        expiresAt: session.session.expiresAt,
      },
    };
  } catch (error) {
    // رمز منتهي أو مشوّه حالة 401 عادية، وليست خطأ خادم؛
    // نسجّلها بمستوى debug كي لا تُغرق السجلات في الإنتاج.
    log.debug(`Session lookup failed: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** Middleware: يرفق `req.auth` أو يفشل بـ 401 مغلّف. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  // `?? undefined` يحوّل null إلى undefined كي يبقى الحقل اختياريًا في النوع،
  // ويميّز "لم تُجرَ المصادقة" عن "جلسة موجودة".
  req.auth = (await resolveAuthContext(req)) ?? undefined;
  if (!req.auth) {
    // رسالة موحّدة تخبر المستخدم بكيفية تسجيل الدخول من أي واجهة.
    next(ApiError.unauthorized("Unauthorized — sign in with 'BOB login' or the web app"));
    return;
  }
  next();
}

/**
 * مساعد للـ controllers: يعيد السياق المضمون بعد `requireAuth`.
 *
 * يرمي بدل إعادة `undefined` كي يستطيع TypeScript تضييق النوع (narrowing)
 * ولا نضطر إلى فحوص null متكررة في كل معالج.
 */
export function getAuthContext(req: Request): AuthContext {
  if (!req.auth) throw ApiError.unauthorized();
  return req.auth;
}
