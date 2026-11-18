/**
 * قسم التثبيت (Install) — يقلّل حاجز الدخول إلى أدنى حد.
 *
 * يعرض أمراً واحداً فقط ثم يوضّح الخطوات الثلاث المتبقية حتى لا يبدو
 * الأمر وكأنه صندوق أسود.
 */

// أيقونة شارة القسم.
import { Zap } from "lucide-react"
// تأثير الظهور عند التمرير.
import { Reveal } from "@/components/reveal"
// كتلة أمر التثبيت مع زر النسخ.
import { InstallCommand } from "@/components/install-command"
// رأس القسم الموحّد وبيانات الخطوات.
import { SectionHeader } from "./section-header"
import { INSTALL_STEPS } from "./landing-data"

export function InstallSection() {
  return (
    <section id="install" className="scroll-mt-20 border-b border-border/60">
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <SectionHeader
          icon={Zap}
          badge="Up and running in a minute"
          title="One command to install"
          description="BOB ships as a single npm package — no Docker, no config files, no manual setup."
        />

        <Reveal delay={100} className="mx-auto max-w-xl">
          <InstallCommand />
        </Reveal>

        {/* خط زمني أفقي خفيف يربط الخطوات الثلاث على الشاشات الكبيرة */}
        <div className="relative mx-auto mt-14 grid max-w-4xl gap-6 sm:grid-cols-3">
          <div
            aria-hidden
            className="absolute top-5 right-[16.66%] left-[16.66%] hidden h-px bg-gradient-to-r from-transparent via-border to-transparent sm:block"
          />
          {INSTALL_STEPS.map((item, index) => (
            <Reveal key={item.step} delay={index * 100} className="h-full">
              <div className="relative h-full rounded-2xl border border-border bg-card p-6 text-center transition-all duration-300 hover:-translate-y-1 hover:border-indigo-500/30 hover:shadow-xl hover:shadow-indigo-500/5">
                <span className="mx-auto mb-4 flex size-10 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 font-mono text-sm font-bold text-white shadow-lg shadow-indigo-600/20">
                  {item.step}
                </span>
                <h3 className="mb-2 font-semibold">{item.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal delay={150} className="mt-10 text-center">
          <p className="text-sm text-muted-foreground">
            Requires Node.js 18+. The web dashboard is optional — everything runs in your
            terminal.
          </p>
        </Reveal>
      </div>
    </section>
  )
}
