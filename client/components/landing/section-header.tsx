/**
 * رأس موحّد لأقسام صفحة الهبوط.
 *
 * كان نمط "شارة صغيرة + عنوان + وصف" مكرراً يدوياً في خمسة أقسام.
 * تجميعه هنا يضمن اتساق المسافات والنصوص، ويجعل تغيير أسلوب الأقسام
 * كلها process تعديلاً واحداً.
 */

// نوع أيقونة Lucide — نستخدم LucideIcon حتى يقبل أي أيقونة من المكتبة.
import type { LucideIcon } from "lucide-react"
// نوع ReactNode لأن الوصف قد يحتوي عناصر JSX (مثل وسم code في قسم المزوّدين).
import type { ReactNode } from "react"
// غلاف الظهور التدريجي عند التمرير المستخدم في بقية أقسام الصفحة.
import { Reveal } from "@/components/reveal"

export function SectionHeader({
  icon: Icon,
  badge,
  title,
  description,
  className = "mb-12",
}: {
  /** أيقونة الشارة الجانبية للعنوان. */
  icon: LucideIcon
  /** نص الشارة العلوية ( pill label ). */
  badge: string
  /** عنوان القسم الرئيسي. */
  title: string
  /** سطر الوصف التوضيحي أسفل العنوان (نص أو JSX). */
  description?: ReactNode
  /** أصناف إضافية على غلاف Reveal (افتراضياً هامش سفلي موحّد). */
  className?: string
}) {
  return (
    <Reveal className={className}>
      <div className="text-center">
        <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-medium text-muted-foreground">
          <Icon className="size-3.5" />
          {badge}
        </span>
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
        {description && (
          <p className="mx-auto mt-4 max-w-2xl text-muted-foreground">{description}</p>
        )}
      </div>
    </Reveal>
  )
}
