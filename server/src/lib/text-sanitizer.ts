/**
 * نظافة المخرجات لكل ما يعود إلى سياق النموذج: مخرجات الطرفية، الصفحات
 * المُنزَّلة، ومحتويات الملفات.
 *
 * الدور في المشروع: طبقة تنظيف نهائية قبل إرسال أي نص إلى الذكاء الاصطناعي،
 * توحّد إزالة محارف التحكم وتقصّ المخرجات الطويلة وتحوّل HTML إلى نص.
 *
 * لماذا هو مهم: تسلسلات ANSI تسمح لملف أو أمر خبيث بإعادة كتابة الطرفية أو
 * إخفاء محتوى، ومحارف التحكم تفعل الشيء نفسه بالسجلات. كما أن مخرجات طويلة
 * هي أسرع طريق لاستنزاف نافذة سياق النموذج وفاتورة الرموز.
 */

// تعطيل القاعدة عمداً: النمط أدناه يطابق محارف تحكم مقصودة (ESC)، وهو
// بالضبط ما نريد إزالته — وليس خطأً في التعبير النمطي.
// eslint-disable-next-line no-control-regex
const ANSI_PATTERN = /\u001B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;
// تعطيل مقصود آخر: نستهدف محارف تحكم C0 (باستثناء tab/newline/CR) وDEL.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** يزيل تسلسلات ANSI فقط مع إبقاء بقية النص كما هو. */
export function stripAnsi(text: string): string {
  // استبدال فارغ (وليس مسافة) لأن تسلسل ANSI تعليمات عرض لا محتوى.
  return text.replace(ANSI_PATTERN, "");
}

/** يزيل تسلسلات ANSI ومحارف التحكم الشاردة، لكنه يبقي tab/newline. */
export function sanitizeTerminalOutput(text: string): string {
  // الترتيب مقصود: إزالة ANSI أولاً تمنع بقايا أجزاء التسلسل من الظهور
  // كنص عادي، ثم تُزال محارف التحكم المتبقية.
  return stripAnsi(text).replace(CONTROL_CHARS, "");
}

/** نتيجة القص: النص النهائي، وهل قُصّ فعلاً، والطول الأصلي للمقارنة. */
export interface TruncateResult {
  text: string;
  truncated: boolean;
  originalLength: number;
}

/**
 * ميزانية الأحرف لنتائج الأدوات. المخرجات الطويلة هي أسرع طريقة لتفجير
 * نافذة سياق النموذج (وفاتورة الرموز الخاصة بالمستخدم).
 */
export function truncate(text: string, maxChars: number): TruncateResult {
  // الحالة الشائعة: لا نسخ ولا تعديل إن كان النص ضمن الحد.
  if (text.length <= maxChars) {
    return { text, truncated: false, originalLength: text.length };
  }
  // نضيف علامة واضحة بالقطع كي يعرف النموذج أن المعلومة ناقصة ولا يبني
  // استنتاجات على نهاية مبتورة تبدو مكتملة.
  return {
    text: `${text.slice(0, maxChars)}\n… (truncated — showed ${maxChars} of ${text.length} chars)`,
    truncated: true,
    originalLength: text.length,
  };
}

/** يختزل مستند HTML إلى نص عادي مقروء. */
export function stripHtml(html: string): string {
  // الترتيب مهم: نحذف script/style/noscript أولاً كي لا تتسرب أكوادها أو
  // نصوصها إلى الناتج، ثم التعليقات، ثم كل الوسوم المتبقية.
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    // نفك الكيانات بعد إزالة الوسوم كي لا يتحول `&lt;b&gt;` إلى وسم حقيقي
    // فيُحذف مع بقية الوسوم ويضيع النص المقصود.
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    // ضغط المسافات الأفقية فقط، مع الحفاظ على فواصل الأسطر كي تبقى البنية
    // (قوائم، فقرات) مفهومة للنموذج.
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}