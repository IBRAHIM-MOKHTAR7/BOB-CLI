/**
 * تحويل محتوى الرسائل بين التخزين النصي وشكل رسائل AI SDK.
 *
 * الدور في المشروع: محتوى الرسالة محفوظ في عمود TEXT واحد، فقد يكون نصاً
 * عادياً أو JSON مُهيكلاً (أجزاء أداة، استدعاءات...). هذا الملف هو الطبقة
 * الوحيدة التي تعرف كيف تُسلسَل هذه القيمة وتُقرأ وتُحوَّل إلى رسائل نموذج.
 *
 * لماذا هو مهم: الاعتماد على `JSON.parse` لكل شيء كان يغيّر معنى السجل بصمت:
 * النص `123` يعود رقماً، و`"hello"` يعود بلا علامات اقتباس، وكلمة `null`
 * تعود قيمة null. هذا الملف يضمن أن النصوص العادية تبقى نصوصاً حرفياً.
 */

// نوع رسالة AI SDK فقط؛ لا نستورد كود المكتبة هنا كي تبقى هذه الوحدة خفيفة.
import type { ModelMessage } from "ai";

/** الأشكال الممكنة للمحتوى: نص خام، أو كائن JSON، أو مصفوفة JSON. */
export type MessageContent = string | Record<string, unknown> | unknown[];

/** يُسلسل قبل التخزين (عملية متكررة بلا أثر عند تمرير نص). */
export function serializeContent(content: MessageContent): string {
  // النص يُخزَّن كما هو بدل تغليفه بـ JSON، كي يبقى قابلاً للقراءة في قاعدة
  // البيانات وتعمل الاستعلامات النصية عليه، مع الحفاظ على الحجم أصغر.
  return typeof content === "string" ? content : JSON.stringify(content);
}

/**
 * يقرأ المحتوى المخزَّن ويعيده لشكله الأصلي. القيم التي تنجح في رحلة
 * ذهاب وعودة *و* تكون مُهيكلة (كائن/مصفوفة) فقط تُعامَل كـ JSON، وما عداها
 * يبقى نصاً.
 */
export function parseStoredContent(stored: string): MessageContent {
  const trimmed = stored.trim();
  // فحص سريع للأطراف يغني عن محاولة JSON.parse على كل نص عادي (وهو مكلف
  // في سجلات المحادثات الطويلة)، ويحافظ على النصوص التي تشبه JSON جزئياً.
  const looksStructured =
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"));
  if (!looksStructured) return stored;

  try {
    const parsed: unknown = JSON.parse(trimmed);
    // حتى لو نجح التحليل، نرفض القيم الأولية (رقم/منطقي/null) ونعيد النص
    // الأصلي: هذا هو جوهر الإصلاح المذكور أعلاه.
    if (typeof parsed === "object" && parsed !== null) return parsed as MessageContent;
    return stored;
  } catch {
    // ليس JSON صالحاً رغم مظهره (نص يبدأ بـ { مثلاً): نتعامل معه كنص.
    return stored;
  }
}

/** يحوّل أي محتوى مخزَّن إلى نص عادي لاستخدامه في المطالبات (prompts). */
export function contentToText(content: MessageContent): string {
  if (typeof content === "string") return content;
  try {
    return JSON.stringify(content);
  } catch {
    // حماية احتياطية ضد بنى دائرية أو قيم غير قابلة للتسلسل (BigInt مثلاً):
    // الأفضل إرسال نص تقريبي بدل إسقاط الطلب بالكامل.
    return String(content);
  }
}

// الأدوار المسموح بتمريرها للنموذج. `tool` مستبعد عمداً: مخرجاته ليست
// تعليمات مستخدم، وتمريرها كـ "user" يفتح باب حقن المطالبات (prompt injection).
const PROMPT_ROLES = new Set<ModelMessage["role"]>(["user", "assistant", "system"]);

/**
 * يحوّل السجل المخزَّن إلى رسائل AI SDK.
 *
 * الأدوار غير المعروفة (`tool`) تُسقَط بدلاً من تحويلها إلى `"user"`، وهو
 * ما كان سابقاً يجعل مخرجات الأدوات تبدو للنموذج كأنها تعليمات من المستخدم.
 */
export function toModelMessages(
  messages: Array<{ role: string; content: MessageContent }>
): ModelMessage[] {
  const result: ModelMessage[] = [];
  // حلقة صريحة بدل `filter/map`: تسمح بتجاهل الأدوار غير المدعومة دون
  // إنشاء مصفوفات وسيطة، مع تحويل النوع مرة واحدة بعد الفحص.
  for (const message of messages) {
    if (!PROMPT_ROLES.has(message.role as ModelMessage["role"])) continue;
    result.push({
      role: message.role as "user" | "assistant" | "system",
      // المحتوى المُهيكل يُمرَّر كنص JSON لأن واجهة النموذج هنا تتوقع نصاً
      // بسيطاً؛ تحويله إلى أجزاء (parts) يتم في طبقة أخرى عند الحاجة.
      content: contentToText(message.content),
    });
  }
  return result;
}