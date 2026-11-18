/**
 * قسم الأوضاع (Modes) — يشرح الفرق بين Plan وAgent بشكل تفاعلي.
 *
 * هذا القسم يجيب عن السؤال الأهم: "كيف تعمل الأداة فعلاً؟" بدل سرد
 * ميزات متفرقة. المكوّن التفاعلي نفسه يعيش في ModeShowcase.
 */

// أيقونة شارة القسم.
import { Terminal } from "lucide-react"
// تأثير الظهور عند التمرير.
import { Reveal } from "@/components/reveal"
// رأس القسم الموحّد + مكوّن العرض التفاعلي.
import { SectionHeader } from "./section-header"
import { ModeShowcase } from "@/components/mode-showcase"

export function ModesSection() {
  return (
    <section
      id="modes"
      className="relative scroll-mt-20 overflow-hidden border-b border-border/60"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <SectionHeader
          icon={Terminal}
          badge="Two modes, one workflow"
          title="Pick your tools. Plan first. Execute with confidence."
          description="Choose the tools BOB can use, then switch between planning and execution without leaving the session. You stay in control at every step."
        />
        <Reveal delay={100}>
          <ModeShowcase />
        </Reveal>
      </div>
    </section>
  )
}
