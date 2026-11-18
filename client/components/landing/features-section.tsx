/**
 * قسم الميزات (Features) — يترجم وعد الصفحة إلى قدرات ملموسة.
 *
 * البطاقات مرتّبة في شبكة ثلاثية تسهل المسح البصري السريع بدل قائمة
 * نصية طويلة، وتظهر بتتابع بسيط عند التمرير.
 */

// أيقونة شارة القسم.
import { Sparkles } from "lucide-react"
// تأثير الظهور عند التمرير.
import { Reveal } from "@/components/reveal"
// رأس القسم الموحّد وبيانات الميزات.
import { SectionHeader } from "./section-header"
import { FEATURES } from "./landing-data"

export function FeaturesSection() {
  return (
    <section id="features" className="scroll-mt-20 border-b border-border/60">
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <SectionHeader
          icon={Sparkles}
          badge="Everything in one command"
          title="Built for the way developers actually work"
          description="BOB brings the power of modern AI models to your workflow — no browser tabs required."
        />

        {/* نولّد البطاقات من المصفوفة، ونتأخّر ظهور كل بطاقة بمقدار بسيط
            حسب موقعها في الصف لنحصل على تتابع بصري طبيعي عند التمرير */}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature, index) => (
            <Reveal
              key={feature.title}
              delay={(index % 3) * 90}
              className="h-full"
            >
              <div className="group relative h-full overflow-hidden rounded-2xl border border-border bg-card p-6 transition-all duration-300 hover:-translate-y-1 hover:border-indigo-500/30 hover:shadow-xl hover:shadow-indigo-500/5">
                {/* تدرّج خفيف يظهر عند المرور: يضيف عمقاً دون تغيير لون البطاقة */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-gradient-to-br from-indigo-500/5 via-transparent to-cyan-500/5 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                />
                {/* رقم تسلسلي بخط أحادي يعطي إحساس التوثيق التقني */}
                <span className="absolute top-5 right-5 font-mono text-[11px] text-muted-foreground/40">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="mb-4 flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/10 to-cyan-500/10 text-indigo-600 transition-transform duration-300 group-hover:scale-110 dark:text-indigo-300">
                  <feature.icon className="size-5" />
                </span>
                <h3 className="mb-2 font-semibold">{feature.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
