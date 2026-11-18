/**
 * حارس تحديد المعدل (Rate Limit Guard)
 *
 * غلاف (middleware) حول محدّد النافذة الثابتة المشترك في `lib/rate-limit.ts`.
 * صُمّم على مستوى المسار (route-level) كي يعلن كل مسار ميزانيته الخاصة:
 *
 *   `router.post("/", rateLimitGuard({ limit: 60, windowMs: 60_000 }), handler)`
 *
 * لماذا في middleware منفصل؟ لأن الحدود تختلف حسب تكلفة العملية: القراءة
 * الرخيصة تسمح بعدد أكبر، والكتابة أو الحذف بعدد أقل. إبقاء الإعدادات بجوار
 * تعريف المسار يجعل السياسة واضحة وقابلة للمراجعة.
 */

// أنواع Express: RequestHandler هو نوع الدالة التي يعيدها المصنع.
import type { NextFunction, Request, RequestHandler, Response } from "express";
// enforceRateLimit ينفّذ العدّ ويرمي خطأ 429 عند التجاوز؛ RateLimitOptions نوع الإعدادات.
import { enforceRateLimit, type RateLimitOptions } from "../../lib/rate-limit.js";

/**
 * يُنشئ middleware لتحديد المعدل بإعدادات محددة.
 * @param options سقف الطلبات ونافذة الزمن ومفتاح التجميع (bucket).
 */
export function rateLimitGuard(options: RateLimitOptions): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      // يرمي استثناءً (429) إذا تجاوز الطالب الحد؛ وإلا يكمل الطلب طبيعيًا.
      enforceRateLimit(req, options);
      next();
    } catch (error) {
      // نمرّر الخطأ إلى error middleware الموحّد بدل كتابة استجابة هنا،
      // حتى يبقى شكل أخطاء الـ API واحدًا في كل الطبقات.
      next(error);
    }
  };
}
