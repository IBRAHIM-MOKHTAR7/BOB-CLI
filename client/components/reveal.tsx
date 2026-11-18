"use client"

/**
 * مكوّن Reveal لتأثير الظهور التدريجي عند التمرير.
 *
 * يلتف حول أي محتوى ويجعله يظهر بانزلاق/تلاشي أول مرة يدخل فيها نطاق الرؤية،
 * اعتماداً على IntersectionObserver وانتقالات CSS فقط دون مكتبات حركة.
 * يُستخدم في صفحة الهبوط لإبراز الأقسام تدريجياً أثناء التمرير.
 */

// hooks React اللازمة للـ ref والحالة والتأثير الجانبي، ونوع ReactNode للأبناء.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react"

// دالة دمج أصناف Tailwind الشرطية.
import { cn } from "cn"

/**
 * غلاف الظهور عند التمرير: يظهر الأبناء بتلاشٍ وانزلاق لأعلى أول مرة
 * يدخلون فيها نطاق الرؤية. يعتمد على انتقالات CSS + IntersectionObserver
 * دون أي مكتبة حركة. يُؤجَّل العرض حتى التركيب (mount) كي تتطابق نتيجة
 * الخادم مع العميل (لا اختلاف hydration بسبب الحالة المخفية الأولية).
 */
export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode
  /** تأخير متدرّج بالمللي ثانية (يُطبَّق على الانتقال فقط، لا على المراقب). */
  delay?: number
  className?: string
}) {
  // مرجع لعنصر الحاوية المطلوب مراقبته.
  const ref = useRef<HTMLDivElement>(null)

  // هل أصبح العنصر مرئياً؟ يتحكم في إضافة صنف reveal-visible.
  const [visible, setVisible] = useState(false)

  // هل اكتمل التركيب في المتصفح؟ useSyncExternalStore يُرجع false على الخادم
  // وtrue في العميل دون setState داخل أثر، فيتطابق SSR مع أول رسم للعميل.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  )

  // في بيئة بلا IntersectionObserver نعتبر العنصر مكشوفاً دائماً. الحساب
  // مشروط بـ mounted كي لا يختلف ناتج SSR عن أول رسم في العميل
  // (على الخادم IntersectionObserver غير معرّفة، فبدون القيد كانت
  // فئة reveal-visible ستُرسم على الخادم وتغيب عن العميل = خطأ hydration).
  const revealed = mounted && (visible || typeof IntersectionObserver === "undefined")

  // إعداد المراقب بعد التركيب فقط، لأنه يعتمد على واجهات المتصفح.
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === "undefined") return

    // مراقبة العنصر: عند أول تقاطع نُظهره ثم نفصل المراقب (يكفي مرة واحدة).
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true)
            observer.disconnect()
          }
        }
      },
      // نعتبر العنصر ظاهراً عند رؤية 15% منه، مع هامش سفلي سالب لبدء التأثير قبل الحافة.
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
    )
    observer.observe(el)
    // تنظيف المراقب عند إزالة المكوّن لتفادي تسريبات الذاكرة.
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      // لا نضيف أصناف الحركة قبل التركيب، ثم نضيف reveal دائماً و reveal-visible عند الظهور.
      className={cn(mounted && "reveal", revealed && "reveal-visible", className)}
      // تأخير الانتقال يُطبَّق فقط عند تمرير قيمة delay موجبة.
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {/* المحتوى الذي يظهر تدريجياً عند دخوله نطاق الرؤية */}
      {children}
    </div>
  )
}
