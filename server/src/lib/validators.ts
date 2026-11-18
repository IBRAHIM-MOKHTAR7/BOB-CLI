/**
 * مخططات Zod للطلبات المشتركة بين متحكّمات HTTP.
 *
 * الدور في المشروع: هذه هي الحدود (boundary) التي تتحقق من كل مدخل قبل أن
 * يصل إلى Prisma. كل مسار يتحقق من جسمه/استعلامه/معاملاته عبر مخطط من هنا،
 * فتصبح أنواع TypeScript مشتقة من نفس المصدر ولا تنفصل عن الواقع.
 *
 * لماذا هو مهم: قبل هذه المخططات كانت الأجسام تُقرأ كـ `req.body || {}`
 * وتُمرَّر مباشرة إلى Prisma — فقيمة `mode` بأي طول، أو `content` بحجم 50MB،
 * أو `role` مفقود، كانت كلها تصل إلى طبقة قاعدة البيانات. هنا تُرفض مبكراً
 * برسالة 400 واضحة وبتكلفة صغيرة.
 */

// Zod هو مصدر الحقيقة الوحيد للتحقق والأنواع المشتقة في هذا الملف.
import { z } from "zod";

// الأوضاع المدعومة الوحيدة: Plan وAgent؛ `as const` يجعل Zod يستنتج
// اتحاداً حرفياً (literal union) بدل string عام. محادثات قديمة قد تحمل
// "chat" وتبقى قابلة للقراءة، لكن لا يمكن إنشاء جديدة بهذا الوضع.
export const CONVERSATION_MODES = ["plan", "agent"] as const;
// أدوار الرسائل المخزَّنة؛ `tool` يمثل مخرجات أداة وليس رسالة مستخدم.
export const MESSAGE_ROLES = ["user", "assistant", "system", "tool"] as const;

const MAX_MESSAGE_CHARS = 100_000; // ~100 KB من النص لكل رسالة
// حد عنوان المحادثة: يمنع عناوين ضخمة تُثقل القوائم والواجهة.
const MAX_TITLE_CHARS = 200;

/** معرّف آمن بصيغ cuid()/uuid/nanoid: بلا شرطات مائلة أو نقاط أو مسافات. */
export const idParamSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    // قصر المسموح على محارف المعرّفات يمنع حقن مسارات أو استعلامات عبر `id`
    // حتى لو استُخدم لاحقاً في اسم ملف أو مفتاح تخزين.
    .regex(/^[A-Za-z0-9_-]+$/, "Invalid id format"),
});

/** جسم إنشاء محادثة: الوضع وعنوان اختياري. */
export const createConversationSchema = z.object({
  // الافتراضي "plan" هو الأقل تكلفة/خطورة: لا ينفّذ أدوات ولا يعدّل ملفات.
  mode: z.enum(CONVERSATION_MODES).default("plan"),
  // `nullish` تسمح بالغياب أو null (محادثة بلا عنوان)؛ و`trim` تمنع عناوين
  // مكوّنة من مسافات فقط من اجتياز فحص `min(1)`.
  title: z.string().trim().min(1).max(MAX_TITLE_CHARS).nullish(),
});

/**
 * محتوى الرسالة إما نص عادي أو حمولة JSON (استدعاءات أدوات، أجزاء).
 * كل الأشكال محدودة الحجم كي لا يستنزف طلب واحد الذاكرة.
 */
export const messageContentSchema = z.union([
  z.string().max(MAX_MESSAGE_CHARS),
  // كائن بلا حد لحجمه الظاهر، لكنه محمي بحد جسم الطلب 512kb في `app.ts`.
  z.record(z.string(), z.unknown()),
  // المصفوفة محدودة بعدد العناصر لمنع بناء هياكل ضخمة متداخلة.
  z.array(z.unknown()).max(200),
]);

/** جسم إضافة رسالة إلى محادثة: الدور والمحتوى. */
export const addMessageSchema = z.object({
  // `tool` مسموح هنا لأن مخرجات الأدوات تُخزَّن كرسائل، لكن `toModelMessages`
  // يُسقطها عند بناء سياق النموذج كي لا تُفسَّر كتعليمات مستخدم.
  role: z.enum(MESSAGE_ROLES),
  content: messageContentSchema,
});

/** جسم إعادة تسمية محادثة: عنوان إلزامي غير فارغ. */
export const renameConversationSchema = z.object({
  // إعادة التسمية تتطلب عنواناً فعلياً (لا null ولا فراغاً) بخلاف الإنشاء.
  title: z.string().trim().min(1).max(MAX_TITLE_CHARS),
});

/** معامل `?limit=` لنقطة قائمة المحادثات. */
export const listConversationsQuerySchema = z.object({
  // `coerce` ضروري لأن قيم الاستعلام تصل دائماً كنصوص؛ والحد الأعلى 100
  // يمنع طلباً واحداً من تحميل كل محادثات المستخدم في الذاكرة.
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** معاملات رابط /device: رمز الجهاز الاختياري بصيغة محددة. */
export const deviceRedirectQuerySchema = z.object({
  user_code: z
    .string()
    .trim()
    // صيغة رمز الجهاز: أحرف كبيرة/أرقام/شرطة، بطول معقول. التحقق هنا يمنع
    // تمرير قيمة عشوائية إلى تطبيق الويب في رابط إعادة التوجيه (open redirect
    // أو حقن معاملات).
    .regex(/^[A-Z0-9-]{4,32}$/i, "Invalid device code format")
    // اختياري: الزيارة المباشرة لـ /device بلا رمز تعرض صفحة إرشادية بدلاً
    // من رفضها بـ 400.
    .optional(),
});

// أنواع مشتقة من المخططات نفسها: أي تعديل على قواعد التحقق ينعكس تلقائياً
// على توقيعات المتحكّمات دون نسخ يدوي. وهي أيضاً عقد الإدخال للمتحكّمات.
/** مدخل إنشاء محادثة كما يصل بعد التحقق. */
export type CreateConversationInput = z.infer<typeof createConversationSchema>;
/** مدخل إضافة رسالة كما يصل بعد التحقق. */
export type AddMessageInput = z.infer<typeof addMessageSchema>;
/** معاملات استعلام قائمة المحادثات بعد التحقق والتحويل. */
export type ListConversationsQuery = z.infer<typeof listConversationsQuerySchema>;