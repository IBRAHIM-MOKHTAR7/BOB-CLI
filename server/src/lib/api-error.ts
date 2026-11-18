/**
 * توحيد شكل أخطاء الـ API: نوع واحد للأخطاء، غلاف استجابة واحد، ومعالجات
 * عامة (404 و 500) تُركَّب في نهاية سلسلة Express.
 *
 * الدور في المشروع: كل استجابة فاشلة — سواء رفضها متحكّم صريح أو Zod أو
 * محلل JSON — تمر عبر هذا الملف، فيحصل العميل (تطبيق الويب أو CLI) على
 * `{ error, code }` ثابت الشكل بدلاً من أشكال مختلفة لكل مسار.
 *
 * لماذا هو مهم: التوحيد يسمح للعميل بالتفريع على `code` بدلاً من مطابقة نص
 * الرسالة، ويمنع تسرّب آثار المكدس (stack traces) أو تفاصيل داخلية للمستخدم.
 */

// أنواع Express فقط (type-only): نحتاج توقيعات الوسائط دون أي كود وقت تشغيل.
import type { NextFunction, Request, RequestHandler, Response } from "express";
// ZodError لتمييز أخطاء التحقق عن الأخطاء غير المتوقعة في المعالج العام.
import { ZodError } from "zod";
// المسجّل الموحّد يحترم LOG_LEVEL — console.error كان يطبع دائماً حتى في الإنتاج.
import { logger } from "./logger.js";

/**
 * رموز أخطاء قابلة للقراءة آلياً. كل استجابة فاشلة تحمل واحداً منها كي
 * يستطيع العملاء (تطبيق الويب، CLI) التفريع على `code` بدلاً من مطابقة النصوص.
 */
export type ApiErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "PAYLOAD_TOO_LARGE"
  | "TOO_MANY_REQUESTS"
  | "INTERNAL";

/**
 * الغلاف الوحيد المستخدم في الاستجابات الفاشلة.
 *
 * `error` يبقى نصاً مقروءاً للبشر عمداً: عميل الويب (`client/lib/api.ts`)
 * وCLI كلاهما يقرأ `body.error` مباشرةً ويعرضه للمستخدم.
 */
export interface ApiErrorBody {
  error: string;
  code: ApiErrorCode;
}

/** خطأ يُسقط نفسه على حالة HTTP ورمز محددين. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;

  constructor(status: number, code: ApiErrorCode, message: string) {
    super(message);
    // ضبط الاسم صراحةً: بعض أدوات التسجيل تعتمد عليه بعد ضغط الكود (minify).
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }

  // المصانع الثابتة أدناه تجعل نقاط الرفض في المتحكّمات قصيرة وقابلة للقراءة،
  // وتضمن اقتران الحالة بالرمز الصحيح (لا يمكن كتابة 403 مع NOT_FOUND سهواً).

  /** 400: مدخل غير صالح أو فشل تحقق. */
  static badRequest(message = "Invalid request"): ApiError {
    return new ApiError(400, "BAD_REQUEST", message);
  }

  /** 401: لا توجد جلسة صالحة أو الرمز منتهٍ. */
  static unauthorized(message = "Unauthorized"): ApiError {
    return new ApiError(401, "UNAUTHORIZED", message);
  }

  /** 403: الهوية معروفة لكنها لا تملك الصلاحية. */
  static forbidden(message = "Forbidden"): ApiError {
    return new ApiError(403, "FORBIDDEN", message);
  }

  /** 404: المورد غير موجود أو لا ينتمي للمستخدم. */
  static notFound(message = "Not found"): ApiError {
    return new ApiError(404, "NOT_FOUND", message);
  }

  /** 429: تجاوز الحصة، ويُستخدم مع ترويسات معدل الطلبات. */
  static tooManyRequests(message = "Too many requests — slow down"): ApiError {
    return new ApiError(429, "TOO_MANY_REQUESTS", message);
  }
}

/**
 * يلفّ معالجاً غير متزامن كي تصل الوعود المرفوضة إلى وسيط الأخطاء بدلاً من
 * تعليق الطلب. صحيح أن Express 5 يمرر أخطاء async تلقائياً، لكن اللف يجعل
 * السلوك صريحاً وموحداً ولا يعتمد على تفاصيل الإطار أو على وسيط خارجي.
 */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    // نمرّر الخطأ إلى `next` بدل رميه، لأن الإطار هو من يعرف كيف يصل به
    // إلى معالج الأخطاء المركَّب في نهاية السلسلة.
    handler(req, res, next).catch(next);
  };
}

/** معالج 404 النهائي — يُركَّب بعد كل المسارات. */
export function notFoundHandler(_req: Request, res: Response): void {
  const body: ApiErrorBody = { error: "Route not found", code: "NOT_FOUND" };
  res.status(404).json(body);
}

/** يعيد true للخطأ الذي يرميه `express.json()` عندما يتجاوز الجسم الحد. */
function isPayloadTooLarge(error: unknown): boolean {
  // نتحقق من `type` وليس من نوع الخطأ نفسه، لأن محلل الجسم يرمي كائنات
  // بأصناف مختلفة حسب الإصدار؛ `entity.too.large` هو العلامة المستقرة.
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { type?: unknown }).type === "entity.too.large"
  );
}

/**
 * معالج الأخطاء العام.
 *
 * لا يسرّب آثار المكدس أو الرسائل الداخلية إلى العميل أبداً: الأخطاء غير
 * المعروفة تُسجَّل على الخادم وتُبلَّغ كـ 500 عام، بينما الأخطاء المعروفة
 * (ApiError / ZodError / جسم كبير) تُترجم إلى استجابة دقيقة ومفيدة.
 */
export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  // تم بدء بث الاستجابة بالفعل — لا يمكن تغيير الحالة الآن؛ نترك Express
  // يدمر المقبس (socket) بدلاً من محاولة الكتابة فوق بيانات أُرسلت جزئياً.
  if (res.headersSent) {
    next(error);
    return;
  }

  // أخطاء التطبيق المقصودة: الرسالة آمنة للعرض لأنها كُتبت لنا لا للمستخدم.
  if (error instanceof ApiError) {
    const body: ApiErrorBody = { error: error.message, code: error.code };
    res.status(error.status).json(body);
    return;
  }

  // أخطاء التحقق من Zod: نجمع كل المشاكل في سطر واحد يوضح المسار والسبب،
  // بدلاً من إغراق العميل بكائن ضخم غير مفهوم.
  if (error instanceof ZodError) {
    const summary = error.issues
      .map((issue) => `${issue.path.map(String).join(".") || "body"}: ${issue.message}`)
      .join("; ");
    const body: ApiErrorBody = {
      error: `Validation failed — ${summary}`,
      code: "BAD_REQUEST",
    };
    res.status(400).json(body);
    return;
  }

  // جسم أكبر من `BODY_LIMIT`: نعيد 413 واضحاً بدل تحويله إلى 500 مضلل.
  if (isPayloadTooLarge(error)) {
    const body: ApiErrorBody = {
      error: "Request body is too large",
      code: "PAYLOAD_TOO_LARGE",
    };
    res.status(413).json(body);
    return;
  }

  // ما تبقى خطأ غير متوقع: التفاصيل تبقى في سجل الخادم فقط.
  logger.error("[api] Unhandled error:", error);
  const body: ApiErrorBody = { error: "Internal server error", code: "INTERNAL" };
  res.status(500).json(body);
}