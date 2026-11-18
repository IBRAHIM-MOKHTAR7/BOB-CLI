/**
 * قسم الأمان (Security) — يعالج أكبر اعتراض لدى المطوّر قبل تثبيت
 * أداة تصل إلى ملفاته: أين تُخزَّن المفاتيح؟ وما الذي تستطيع الأدوات فعله؟
 *
 * تخطيط مختلف عن بقية الأقسام: نص تسويقي على اليسار وبطاقات مفصّلة
 * على اليمين، لذا لا يستخدم SectionHeader الموحّد.
 */

// أيقونات: قفل الشارة وعلامة الصح في قائمة المزايا.
import { Check, Lock } from "lucide-react"
// تأثير الظهور عند التمرير.
import { Reveal } from "@/components/reveal"
// بيانات بطاقات الأمان.
import { SECURITY } from "./landing-data"

// وعود الأمان الثلاثة المعروضة كقائمة تحقق تحت النص الرئيسي.
const SECURITY_CHECKLIST = [
  "No passwords typed into the terminal",
  "No API keys sent to the dashboard",
  "No hidden commands running in the background",
]

export function SecuritySection() {
  return (
    <section id="security" className="relative scroll-mt-20 overflow-hidden border-b border-border/60">
      {/* شبكة نقاط خفيفة في الخلفية، تتلاشى نحو الحواف */}
      <div aria-hidden className="dot-grid absolute inset-0 opacity-60" />
      <div className="relative mx-auto grid w-full max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:items-center">
        <Reveal>
          <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-background/60 px-3 py-1 text-xs font-medium text-muted-foreground">
            <Lock className="size-3.5" />
            Security by default
          </span>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Your code and keys stay yours.
          </h2>
          <p className="mt-4 max-w-xl text-muted-foreground">
            BOB is designed for developers who care where their data goes. Authentication
            happens in the browser, keys stay local, and every tool action is visible before it
            runs.
          </p>
          <ul className="mt-6 space-y-2.5">
            {SECURITY_CHECKLIST.map((item) => (
              <li key={item} className="flex items-center gap-2.5 text-sm text-muted-foreground">
                <span className="flex size-5 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Check className="size-3" />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </Reveal>

        {/* بطاقات الأمان: ثلاث بطاقات متراصة عمودياً على اليمين */}
        <div className="grid gap-4">
          {SECURITY.map((item, index) => (
            <Reveal key={item.title} delay={index * 90}>
              <div className="group flex gap-4 rounded-2xl border border-border bg-card/80 p-5 backdrop-blur transition-all duration-300 hover:border-emerald-500/30 hover:shadow-lg hover:shadow-emerald-500/5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 transition-transform duration-300 group-hover:scale-110 dark:text-emerald-400">
                  <item.icon className="size-5" />
                </span>
                <div>
                  <h3 className="mb-1 font-semibold">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
