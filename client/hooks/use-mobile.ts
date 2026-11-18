/**
 * hook لكشف ما إذا كان العرض الحالي يقع ضمن مقاس الهاتف المحمول.
 *
 * يُستخدم في مكوّنات الواجهة (خاصة مكوّنات shadcn/ui) لتبديل التخطيط أو
 * السلوك بين الهاتف وسطح المكتب. يعتمد على matchMedia ويستمع لتغيّر المقاس،
 * لذا يبقى مطابقاً للعرض الفعلي عند تدوير الشاشة أو تغيير حجم النافذة.
 */

// استيراد React لاستخدام useSyncExternalStore لقراءة حالة المتصفح الخارجية.
import * as React from "react"

// حدّ العرض (بالبكسل) الذي نعتبر ما دونه هاتفاً محمولاً؛ يطابق نقطة كسر md في Tailwind.
const MOBILE_BREAKPOINT = 768

/**
 * hook إرجاع true عندما يكون عرض النافذة أصغر من نقطة كسر الهاتف.
 * useSyncExternalStore يقرأ window.matchMedia كمصدر خارجي: يعطي false
 * على الخادم (لا window) ويقيس العرض الحقيقي في العميل، دون setState
 * داخل أثر ودون اختلاف hydration.
 */
export function useIsMobile() {
  return React.useSyncExternalStore(
    // الاشتراك: نربط مستمع التغيّر ونعيد دالة إلغاء الاشتراك.
    (onChange) => {
      const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
      mql.addEventListener("change", onChange)
      return () => mql.removeEventListener("change", onChange)
    },
    // القراءة في العميل: نفس منطق القياس السابق (innerWidth لا mql.matches).
    () => window.innerWidth < MOBILE_BREAKPOINT,
    // القراءة على الخادم: لا window، فنفترض لابتوب (false) لتفادي اختلاف hydration.
    () => false
  )
}
