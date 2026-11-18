/**
 * أغلفة رقيقة حول `schema.parse` من Zod.
 *
 * الدور في المشروع: تمنح المتحكّمات دوال قصيرة لتحليل الجسم/الاستعلام/المسار
 * بدلاً من تكرار كود التحقق، وتُحوّل خطأ Zod الخام إلى `ApiError` بحالة 400
 * ورسالة مختصرة.
 *
 * لماذا هو مهم: `safeParse` هنا (وليس `parse`) يمنع رمي ZodError غير المتوقع
 * من داخل المتحكّم، فتصل كل أخطاء التحقق بنفس الشكل `{ error, code }` الذي
 * يتوقعه العميل، وتشرح للمستخدم أي حقل فشل ولماذا.
 */

// نوع المخطط فقط: الدوال هنا عامة ولا تحتاج تحميل Zod كاملاً.
import type { ZodType } from "zod";
// نحوّل فشل التحقق إلى 400 موحّد بدل تسريب ZodError إلى طبقة HTTP.
import { ApiError } from "./api-error.js";

/** نواة التحقق المشتركة: تعيد القيمة المحللة أو ترمي 400 بملخص واضح. */
function parse<T>(schema: ZodType<T>, value: unknown, source: string): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;

  // نبني ملخصاً من كل المشاكل: المسار (أو اسم المصدر إذا كان الحقل في الجذر)
  // متبوعاً برسالة Zod. هذا أفضل من رمي كائن ضخم لا يفهمه المستخدم.
  const summary = result.error.issues
    .map((issue) => `${issue.path.map(String).join(".") || source}: ${issue.message}`)
    .join("; ");
  throw ApiError.badRequest(`Invalid ${source} — ${summary}`);
}

/** يتحقق من جسم الطلب ويعيد نوعه المشتق من المخطط. */
export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  return parse(schema, body, "request body");
}

/** يتحقق من معاملات الاستعلام (تصل دائماً كنصوص قبل التحويل). */
export function parseQuery<T>(schema: ZodType<T>, query: unknown): T {
  return parse(schema, query, "query parameters");
}

/** يتحقق من معاملات المسار (مثل :id) قبل استخدامها في الاستعلامات. */
export function parseParams<T>(schema: ZodType<T>, params: unknown): T {
  return parse(schema, params, "path parameters");
}