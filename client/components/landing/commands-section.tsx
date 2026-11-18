/**
 * قسم الأوامر (Commands) — مرجع مختصر بدل توثيق كامل.
 *
 * الهدف أن يرى المستخدم صِغر سطح الأوامر فيثق أنه يستطيع حفظه بسرعة.
 */

// أيقونة شارة القسم.
import { Terminal } from "lucide-react"
// دمج الأصناف الشرطية لرسم الحدّ بين الصفوف.
import { cn } from "cn"
// تأثير الظهور عند التمرير.
import { Reveal } from "@/components/reveal"
// رأس القسم الموحّد وبيانات الأوامر.
import { SectionHeader } from "./section-header"
import { COMMANDS } from "./landing-data"

export function CommandsSection() {
  return (
    <section id="commands" className="scroll-mt-20 border-b border-border/60">
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <SectionHeader
          icon={Terminal}
          badge="Small surface, sharp tools"
          title="Commands"
          description="A small surface you can actually remember — every command does one thing well."
        />

        {/* نرسم الحدّ العلوي لكل صف بعد الأول فقط، فيبدو الجدول كقائمة
            متصلة بلا خط زائد أعلى أول عنصر */}
        <Reveal delay={120} className="mx-auto max-w-2xl">
          <div className="overflow-hidden rounded-2xl border border-border bg-card/60 transition-shadow duration-300 hover:shadow-xl hover:shadow-indigo-500/5">
            {COMMANDS.map((cmd, index) => (
              <div
                key={cmd.command}
                className={cn(
                  "group flex flex-col gap-1 px-5 py-4 transition-colors hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between",
                  index !== 0 && "border-t border-border"
                )}
              >
                <code className="flex items-center gap-2 font-mono text-sm font-semibold text-foreground">
                  <span className="text-indigo-500 dark:text-indigo-300">$</span>
                  {cmd.command}
                </code>
                <span className="text-sm text-muted-foreground">{cmd.description}</span>
              </div>
            ))}
          </div>
          <p className="mt-4 text-center text-xs text-muted-foreground">
            Run <code className="font-mono text-foreground">BOB --help</code> for the full
            command reference.
          </p>
        </Reveal>
      </div>
    </section>
  )
}
