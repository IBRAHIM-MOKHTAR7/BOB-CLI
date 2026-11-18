/**
 * قسم المزوّدين (Providers) — يطمئن المستخدم أنه غير مقيّد بنموذج واحد.
 *
 * يعرض البدائل السحابية والمحلية (Ollama) لمن يهمّه الخصوصية أو العمل
 * بلا مفاتيح API، بشعاراتهم الرسمية.
 */

// أيقونة شارة القسم.
import { Cpu } from "lucide-react"
// دمج الأصناف الشرطية لقلب الشعار الأسود في الوضع الداكن.
import { cn } from "cn"
// تأثير الظهور عند التمرير.
import { Reveal } from "@/components/reveal"
// رأس القسم الموحّد وبيانات المزوّدين.
import { SectionHeader } from "./section-header"
import { PROVIDERS } from "./landing-data"

export function ProvidersSection() {
  return (
    <section id="providers" className="scroll-mt-20 border-b border-border/60 bg-muted/30">
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <SectionHeader
          icon={Cpu}
          badge="Bring your own model"
          title="Use the models you already trust"
          description={
            <>
              BOB works with the providers you already use. Switch anytime with{" "}
              <code className="rounded bg-background px-1.5 py-0.5 font-mono text-xs text-foreground">
                BOB setup
              </code>
              .
            </>
          }
        />

        {/* بطاقات بأربعة أعمدة على الشاشات الكبيرة لأن عدد المزوّدين أربعة،
            فيظهرون في صف واحد يسهل مقارنته بنظرة واحدة */}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PROVIDERS.map((provider, index) => (
            <Reveal key={provider.name} delay={index * 80} className="h-full">
              <div className="group relative h-full overflow-hidden rounded-2xl border border-border bg-card p-6 text-center transition-all duration-300 hover:-translate-y-1 hover:border-indigo-500/30 hover:shadow-xl hover:shadow-indigo-500/5">
                {/* شارة "Local" تميّز Ollama عن مزوّدي السحابة */}
                {provider.local && (
                  <span className="absolute top-4 right-4 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-300">
                    Local
                  </span>
                )}
                {/* شعار المزوّد الرسمي داخل بلاطة موحّدة. نستخدم خلفية CSS
                    بدل <img> حتى لا نحتاج إعداد سماح SVG في next/image،
                    ولنتمكن من قلب الشعار الأسود تلقائياً في الوضع الداكن. */}
                <span
                  aria-hidden
                  className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl border border-border/70 bg-background/70 p-2.5 shadow-sm transition-transform duration-300 group-hover:scale-110"
                >
                  <span
                    className={cn(
                      "block size-full bg-contain bg-center bg-no-repeat",
                      provider.invertInDark && "dark:invert"
                    )}
                    style={{ backgroundImage: `url("${provider.iconSrc}")` }}
                  />
                </span>
                <h3 className="mb-2 font-semibold">{provider.name}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {provider.description}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
