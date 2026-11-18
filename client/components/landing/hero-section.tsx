/**
 * قسم البطل (Hero) — أول انطباع وأهم رسالة تسويقية في الصفحة.
 *
 * يجمع الخلفية ثلاثية الأبعاد، شارة الهوية، العنوان والوعد، زرّي الدعوة،
 * شريط الأرقام السريعة، ومعاينة المنتج. فصله في ملف مستقل يبقي page.tsx
 * ملف تركيب فقط، ويجعل تعديل قسم البطل لا يمسّ بقية الأقسام.
 */

// مكوّنات الواجهة: زر أساسي وعبور داخلي للروابط.
import { Button } from "@/components/ui/button"
// انتقال داخلي دون إعادة تحميل الصفحة.
import Link from "next/link"
// أيقونة السهم المرافق لزر "Get started".
import { ArrowRight, Sparkles } from "lucide-react"
// خلفية Three.js تفاعلية في قسم البطل.
import { ThreeHero } from "@/components/three-hero"
// معاينة منتل واقعية بدل كتلة أوامر نصية فقط.
import { HeroPreview } from "@/components/hero-preview"
// بيانات القسم (الأرقام السريعة).
import { STATS } from "./landing-data"

export function HeroSection() {
  return (
    <section className="relative isolate overflow-hidden border-b border-border/60">
      {/* مشهد Three.js: جسيمات وشبكة هيكلية تتفاعل مع المؤشر */}
      <ThreeHero />
      {/* طبقة تعتيم متدرّجة: تُخفت المشهد خلف النص وتندمج مع لون الخلفية */}
      <div aria-hidden className="hero-fade absolute inset-0" />

      <div className="relative mx-auto flex w-full max-w-6xl flex-col items-center px-4 pt-20 pb-24 text-center sm:px-6 sm:pt-28">
        {/* شارة صغيرة تثبّت الهوية: الأداة مفتوحة المصدر وتعمل محلياً،
            وهي رسالة طمأنة للمطوّرين قبل قراءة أي تفصيل آخر */}
        <span className="animate-fade-up mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-background/60 px-4 py-1.5 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur">
          <Sparkles className="size-3.5 text-indigo-500 dark:text-indigo-300" />
          Open-source · Local-first · 4 providers
        </span>

        {/* العنوان الرئيسي: اسم المنتج بتدرّج لوني، والوعد تحته بخط أصغر
            حتى يبقى واضحاً على الشاشات الصغيرة دون ازدحام */}
        <h1 className="animate-fade-up max-w-4xl text-balance text-4xl font-bold tracking-tight sm:text-6xl lg:text-7xl [animation-delay:100ms]">
          Meet <span className="brand-gradient animate-gradient">BOB CLI</span>
          <span className="mt-3 block text-2xl font-medium text-muted-foreground sm:text-3xl lg:text-4xl">
            your AI pair programmer in the terminal
          </span>
        </h1>

        <p className="animate-fade-up mt-6 max-w-2xl text-balance text-base text-muted-foreground sm:text-lg [animation-delay:200ms]">
          Chat with top models, plan and execute multi-step tasks, and keep your conversation
          history with you — all without leaving your shell.
        </p>

        {/* دعوتان متكاملتان: الأولى تحوّل الزائر مباشرة إلى التسجيل،
            والثانية تمنحه مساراً منخفض الالتزام لاستكشاف الميزات أولاً */}
        <div className="animate-fade-up mt-10 flex flex-wrap items-center justify-center gap-3 [animation-delay:300ms]">
          <Button
            size="lg"
            className="group h-11 bg-gradient-to-r from-indigo-600 to-violet-600 px-6 text-sm text-white shadow-lg shadow-indigo-600/20 transition-all hover:-translate-y-0.5 hover:from-indigo-500 hover:to-violet-500"
            nativeButton={false}
            render={<Link href="/sign-in" />}
          >
            Get started free
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="h-11 border-border/80 bg-background/50 px-6 text-sm backdrop-blur transition-transform hover:-translate-y-0.5"
            nativeButton={false}
            render={<Link href="#modes" />}
          >
            See how it works
          </Button>
        </div>

        {/* شريط أرقام سريع: يلخّص حجم الأداة وقيمتها في نظرة واحدة */}
        <div className="animate-fade-up mt-10 grid w-full max-w-2xl grid-cols-2 overflow-hidden rounded-2xl border border-border/60 bg-background/60 shadow-sm backdrop-blur sm:grid-cols-4 sm:divide-x sm:divide-border/60 [animation-delay:350ms]">
          {STATS.map((stat) => (
            <div key={stat.label} className="px-4 py-3 text-center">
              <div className="text-xl font-semibold tracking-tight">{stat.value}</div>
              <div className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
                {stat.label}
              </div>
            </div>
          ))}
        </div>

        {/* معاينة المنتج: تحوّل الوعود المجرّدة إلى واجهة ملموسة،
            وتُظهر شكل المحادثة والخطة قبل التثبيت */}
        <div className="animate-fade-up mt-16 w-full [animation-delay:500ms]">
          <HeroPreview />
        </div>
      </div>
    </section>
  )
}
