/**
 * مسجّل صغير متعدد المستويات (leveled logger).
 *
 * الدور في المشروع: الواجهة الوحيدة للسجلات في السيرفر. يدعم مستويات
 * debug/info/warn/error/silent، وسجلات فرعية مُسمّاة (scoped) مثل
 * `logger.child("chat")` لتمييز مصدر الرسالة.
 *
 * لماذا هو مهم: يحل محل نداءات `console.log("[DEBUG] …")` المتناثرة التي كانت
 * تعمل دائماً حتى في الإنتاج، فتلوّث مخرجات CLI (المستخدمة في الأنابيب
 * scripts) وتبطئ المسارات الحارة. كما يمنع تسريب تفاصيل تشخيصية افتراضياً.
 */

/** المستويات المدعومة؛ silent مستوى خاص يكتم كل المخرجات. */
export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

// أوزان رقمية للمقارنة: نطبع الرسالة فقط إذا كان مستواها >= المستوى المضبوط.
// قيمة silent عالية جداً (100) لتكون أعلى من كل المستويات وتكتم كل شيء.
const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

/** يحدد المستوى الفعلي من LOG_LEVEL مع افتراضي يعتمد على بيئة التشغيل. */
function resolveLevel(): LogLevel {
  const configured = (process.env.LOG_LEVEL || "").toLowerCase();
  // نتحقق من العضوية في الجدول حتى لا تمر قيمة غير معروفة وتُقارن كـ NaN
  // (وهو ما كان سيكتم كل السجلات بصمت).
  if (configured in LEVEL_WEIGHT) return configured as LogLevel;
  // الافتراضي: info في الإنتاج (أقل ضجيجاً) وdebug في التطوير (أكثر تفصيلاً).
  return process.env.NODE_ENV === "production" ? "info" : "debug";
}

/**
 * واجهة المسجّل التي تعتمد عليها بقية الوحدات: أربع دوال مستويات، ودالة
 * `child` لاشتقاق مسجّل بنطاق أضيق بدل تمرير الاسم يدوياً في كل رسالة.
 */
export interface Logger {
  debug(message: string, ...args: unknown[]): void;
  info(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
  /** مسجّل فرعي مُنسَّق، مثال: `logger.child("chat")`. */
  child(scope: string): Logger;
}

/** يطبع سطراً واحداً إذا كان مستواه يسمح بذلك، مع بادئة النطاق عند وجودها. */
function emit(level: Exclude<LogLevel, "silent">, scope: string, message: string, args: unknown[]): void {
  // الفحص عند الطباعة لا عند الإنشاء: يسمح بتغيير LOG_LEVEL أثناء التشغيل
  // (مفيد في الاختبارات) دون إعادة بناء كل المسجلات.
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[resolveLevel()]) return;
  // البادئة [scope] تجعل تصفية السجلات في الطرفية ممكنة عند تعدد الوحدات.
  const line = scope ? `[${scope}] ${message}` : message;
  // نستخدم الدوال الأصلية حسب المستوى كي تبقى كتابة stderr/stdout صحيحة،
  // فبعض منصات النشر تفصل بينهما (warn/error إلى stderr).
  const sink = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  sink(line, ...args);
}

/** ينشئ مسجلاً بنطاق محدد؛ النطاق الفارغ يعني المسجّل الجذري. */
export function createLogger(scope = ""): Logger {
  return {
    // كل دالة تمرّر المصفوفة كما هي؛ لا نُنسّق الوسائط كي تبقى الكائنات
    // قابلة للتوسّع في مخرجات الطرفية بدلاً من تحويلها إلى نص مسبقاً.
    debug: (message, ...args) => emit("debug", scope, message, args),
    info: (message, ...args) => emit("info", scope, message, args),
    warn: (message, ...args) => emit("warn", scope, message, args),
    error: (message, ...args) => emit("error", scope, message, args),
    // التسلسل بـ ":" يحافظ على قابلية قراءة الأصل: http:auth:session مثلاً.
    child: (childScope) => createLogger(scope ? `${scope}:${childScope}` : childScope),
  };
}

// المسجّل الجذري (بلا نطاق) للاستخدام العام، والمستهلكون يشتقون منه نسخاً.
export const logger = createLogger();