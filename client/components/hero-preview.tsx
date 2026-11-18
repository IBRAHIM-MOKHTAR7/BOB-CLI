/**
 * معاينة واجهة BOB CLI داخل قسم البطل (Hero).
 *
 * لماذا مكوّن منفصل؟ لأن المعاينة تفصيلية (شريط جانبي، رسائل، خطة، صندوق إدخال)
 * ووضعها داخل page.tsx كان سيجعل الملف طويلاً وصعب القراءة. المكوّن ثابت
 * (Server Component) ولا يحتاج أي JavaScript في المتصفح، فهو مجرد عرض بصري.
 *
 * الأهمية التسويقية: بدل شرح الأداة بالنص فقط، يرى الزائر شكل التجربة الفعلي
 * في أول شاشة، فيفهم فوراً أنها محادثة منظمة مع خطة وتنفيذ، لا مجرد صندوق دردشة.
 */

// أيقونات الواجهة المستخدمة في المحاكاة.
import {
  Bot,
  Check,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react"

// عناوين المحادثات الوهمية في الشريط الجانبي.
const SIDEBAR_ITEMS = [
  "Todo API with auth",
  "Refactor auth middleware",
  "Explain Prisma error",
]

// خطوات الخطة المعروضة في رسالة BOB.
const PLAN_STEPS = [
  "Scaffold an Express + TypeScript server",
  "Add Prisma schema and migrations",
  "Implement GitHub OAuth and todo routes",
  "Write integration tests",
]

/**
 * نافذة معاينة تشبه تطبيق سطح مكتب/ويب: شريط عنوان، شريط جانبي للمحادثات،
 * ثم محادثة توضّح وضع التخطيط (Plan mode).
 */
export function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-4xl">
      {/* هالة ضوئية خلف النافذة: تفصلها عن خلفية Three.js وتضيف عمقاً */}
      <div
        aria-hidden
        className="absolute -inset-8 rounded-[2.5rem] bg-gradient-to-r from-indigo-500/25 via-cyan-400/10 to-pink-400/25 blur-3xl"
      />

      {/* النافذة الرئيسية: خلفية داكنة دائمة لأنها تحاكي طرفية/تطبيق مطوّر */}
      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-950/90 shadow-2xl shadow-black/40 backdrop-blur-xl">
        {/* شريط العنوان: أزرار النافذة، المسار، وشارة الوضع الحالي */}
        <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
          <span className="size-2.5 rounded-full bg-red-400/80" />
          <span className="size-2.5 rounded-full bg-amber-400/80" />
          <span className="size-2.5 rounded-full bg-emerald-400/80" />
          <div className="ml-3 hidden items-center gap-2 rounded-md bg-white/5 px-2.5 py-1 text-[11px] text-zinc-400 sm:flex">
            <Terminal className="size-3" />
            bob — ~/projects/acme
          </div>
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-medium text-emerald-300">
            <span className="size-1.5 rounded-full bg-emerald-400" />
            Plan mode
          </span>
        </div>

        <div className="grid md:grid-cols-[200px_1fr]">
          {/* الشريط الجانبي: قائمة محادثات سابقة تعطي إحساس الاستمرارية */}
          <aside className="hidden border-r border-white/10 p-3 md:block">
            <div className="mb-3 flex w-full items-center gap-2 rounded-lg bg-white/5 px-2.5 py-2 text-xs text-zinc-300">
              <Plus className="size-3.5" />
              New conversation
            </div>
            <div className="mb-2 flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] text-zinc-500">
              <Search className="size-3" />
              Search
            </div>
            <p className="px-2 pt-2 text-[10px] font-medium tracking-wider text-zinc-600 uppercase">
              Today
            </p>
            {SIDEBAR_ITEMS.map((title, index) => (
              <div
                key={title}
                className={`mt-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] ${
                  index === 0 ? "bg-white/10 text-zinc-200" : "text-zinc-500"
                }`}
              >
                <MessageSquare className="size-3 shrink-0" />
                <span className="truncate">{title}</span>
              </div>
            ))}
          </aside>

          {/* منطقة المحادثة */}
          <div className="flex min-h-[340px] flex-col p-4 sm:p-5">
            <div className="flex-1 space-y-4">
              {/* رسالة المستخدم: محاذاة لليمين وخلفية بنفسجية للتمييز */}
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-indigo-500 px-4 py-2.5 text-sm text-white shadow-lg shadow-indigo-500/20">
                  Build a REST API for a todo app with GitHub auth.
                </div>
              </div>

              {/* رد BOB: أيقونة، شرح، خطة مرقّمة، ثم شارتان للحالة */}
              <div className="flex gap-3">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 text-white">
                  <Bot className="size-4" />
                </span>
                <div className="min-w-0 flex-1 space-y-3">
                  <p className="text-sm text-zinc-300">
                    I&apos;ll plan this first. Here&apos;s what I&apos;m going to do:
                  </p>

                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    {PLAN_STEPS.map((item, index) => (
                      <div key={item} className="flex items-center gap-2 text-xs text-zinc-400">
                        <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 font-mono text-[9px] text-zinc-500">
                          {index + 1}
                        </span>
                        {item}
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-medium text-emerald-300">
                      <Check className="size-3" />
                      Plan ready
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] text-zinc-400">
                      <Sparkles className="size-3" />
                      4 tools selected
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* صندوق الإدخال: يوحي بأن المحادثة جاهزة للخطوة التالية */}
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
              <span className="font-mono text-xs text-indigo-300">›</span>
              <span className="flex-1 truncate text-xs text-zinc-500">
                Ask BOB to build, explain, or refactor…
              </span>
              <kbd className="hidden rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 sm:inline">
                ⏎
              </kbd>
              <span className="flex size-7 items-center justify-center rounded-lg bg-indigo-500 text-white">
                <Send className="size-3.5" />
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* صف ثقة أسفل النافذة: رسالتان مختصرتان تدعمان قرار التثبيت */}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-emerald-500" />4 providers connected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="size-3.5 text-cyan-600 dark:text-cyan-300" />
          Keys stay on your machine
        </span>
      </div>
    </div>
  )
}
