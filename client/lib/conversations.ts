/**
 * دوال مساعدة لعرض المحادثات في واجهة لوحة التحكم.
 *
 * تجمع هذه الوحدة منطق تحويل بيانات المحادثة الخام (من الـ API) إلى قيم
 * جاهزة للعرض: تسمية الوضع وأيقونته، تاريخ مقروء بصيغة نسبية، ومعاينة
 * مختصرة لأول رسالة. إبقاء هذا المنطق هنا يمنع تكراره في البطاقات وصفحة
 * التفاصيل ويضمن عرضاً موحّداً في كل أنحاء التطبيق.
 */

// دوال وأنواع مشتركة من طبقة الـ API: استخراج النص، الاختصار، ونوع المحادثة.
import { messageText, truncate, type ConversationSummary } from "@/lib/api"

// خريطة أوصاف الأوضاع المدعومة: التسمية المعروضة والأيقونة المرافقة.
// يجب أن تغطي كل قيم server ConversationMode (chat/plan/agent) وإلا سقط
// العرض على الاسم الخام بأيقونة افتراضية غير مناسبة.
export const MODE_META: Record<string, { label: string; icon: string }> = {
  chat: { label: "Chat", icon: "💬" },
  plan: { label: "Plan", icon: "📋" },
  agent: { label: "Agent", icon: "🤖" },
}

/**
 * إرجاع وصف الوضع المناسب لمحادثة.
 * إذا لم يكن الوضع معروفاً (أو كان null) نستخدم تسمية الوضع كما هي
 * مع أيقونة الدردشة كقيمة افتراضية، بدلاً من إخفاء المعلومة أو الانهيار.
 */
export function modeOf(mode?: string | null) {
  if (mode && MODE_META[mode]) return MODE_META[mode]
  return { label: mode || "Chat", icon: "💬" }
}

/**
 * تنسيق تاريخ التحديث بصيغة مقروءة للمستخدم.
 * يعرض "Today" أو "Yesterday" مع الوقت عندما يكون الفارق صغيراً،
 * وإلا يعرض التاريخ الكامل مع الوقت. في حال وجود تاريخ غير صالح
 * نعيد القيمة الأصلية كما هي بدلاً من عرض Invalid Date.
 */
export function formatDate(value: string) {
  try {
    const d = new Date(value)
    const now = new Date()
    // حساب الفرق بالأيام (86,400,000 مللي ثانية في اليوم).
    const diffDays = Math.floor((now.getTime() - d.getTime()) / 86_400_000)
    const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    if (diffDays <= 0) return `Today ${time}`
    if (diffDays === 1) return `Yesterday ${time}`
    return `${d.toLocaleDateString()} ${time}`
  } catch {
    return value
  }
}

/**
 * بناء معاينة نصية قصيرة للمحادثة من أحدث رسالة متاحة.
 * استعلام القائمة في الخادم يعيد آخر رسالة فقط (take:1 بترتيب
 * createdAt التنازلي)، لذا فالـ messages[0] هنا هو الأحدث وليس الأول.
 * تُختصر إلى 120 حرفاً افتراضياً، وتُعرض رسالة بديلة عند عدم وجود رسائل.
 */
export function previewOf(conv: ConversationSummary, max = 120) {
  const last = conv.messages?.[0]?.content
  if (!last) return "(no messages yet)"
  return truncate(messageText(last), max)
}
