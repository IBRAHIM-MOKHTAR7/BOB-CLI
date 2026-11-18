"use client"

/**
 * مكوّن "الأوضاع" التفاعلي في صفحة الهبوط.
 *
 * يعرض أوضاع BOB (Plan / Agent) كتبويبات، ولكل وضع شرح مختصر
 * ومعاينة طرفية مختلفة. الهدف هو تحويل قائمة ميزات ثابتة إلى تجربة يجرّبها
 * الزائر بنفسه، فيفهم الفرق بين التخطيط والتنفيذ قبل التثبيت.
 *
 * الأهمية الهندسية:
 * - الحالة محلية بالكامل (useState) فلا حاجة لأي طلب شبكة.
 * - التبويبات تتبع نمط ARIA الصحيح (tablist/tab/tabpanel) وتدعم الأسهم.
 * - المحتوى يُعاد تركيبه بمفتاح key عند تغيير الوضع لإعادة تشغيل حركة الظهور.
 */

// hooks: الحالة المحلية ومراجع أزرار التبويبات للتنقل بلوحة المفاتيح،
// ونوع ComponentType لوصف أيقونة قابلة للتبديل بين الأوضاع.
import {
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react"

// أيقونات الأوضاع والعلامات المستخدمة في الشرح والمعاينة.
import { Bot, Check, ClipboardList, Terminal } from "lucide-react"

// دمج الأصناف الشرطية.
import { cn } from "cn"

// نوع أيقونة مبسّط: يكفينا className لأن كل أيقونات lucide تقبلها.
type IconComponent = ComponentType<{ className?: string }>

// معرّفات الأوضاع المتاحة؛ نوع اتحاد يمنع تمرير قيمة غير معروفة.
type ModeId = "plan" | "agent"

// أنواع أسطر المعاينة الطرفية، ولكل نوع لون ومعالجة عرض مختلفة.
type TerminalLineKind = "cmd" | "muted" | "user" | "bob" | "ok" | "note" | "warn"

type TerminalLine = {
  kind: TerminalLineKind
  text: string
}

type Mode = {
  id: ModeId
  label: string
  kicker: string
  title: string
  description: string
  points: string[]
  icon: IconComponent
  /** تدرّج خلفية الأيقونة (أصناف كاملة حتى يلتقطها Tailwind). */
  iconBg: string
  /** تدرّج الهالة خلف نافذة الطرفية. */
  glow: string
  /** أصناف شارة الوضع داخل شريط النافذة. */
  badge: string
  /** أصناف علامة الصح في قائمة النقاط. */
  check: string
  terminal: TerminalLine[]
}

// بيانات الأوضاع. الأصناف مكتوبة كاملة (لا تركيب ديناميكي)
// حتى يستطيع ماسح Tailwind توليدها في ملف CSS النهائي.
const MODES: Mode[] = [
  {
    id: "plan",
    label: "Plan",
    kicker: "Think first",
    title: "Plan mode",
    description:
      "Turn a vague request into a reviewable, step-by-step plan before a single file changes.",
    points: [
      "Breaks the task into ordered, understandable steps",
      "Shows which tools the model wants to use",
      "Nothing executes until you approve the plan",
    ],
    icon: ClipboardList,
    iconBg: "from-indigo-500 to-violet-500",
    glow: "from-indigo-500/40 to-violet-500/10",
    badge: "border-indigo-400/20 bg-indigo-400/10 text-indigo-300",
    check: "bg-indigo-500/15 text-indigo-400",
    terminal: [
      { kind: "cmd", text: "BOB up" },
      { kind: "muted", text: "? Select tools › Web Search, Terminal, Files" },
      { kind: "muted", text: "? Select a mode › Plan" },
      { kind: "user", text: "Build a REST API for a todo app with GitHub auth." },
      { kind: "bob", text: "Planning the work…" },
      { kind: "note", text: "  1. Scaffold Express + TypeScript" },
      { kind: "note", text: "  2. Add Prisma schema and migrations" },
      { kind: "note", text: "  3. Implement OAuth + todo routes" },
      { kind: "note", text: "  4. Write integration tests" },
      { kind: "ok", text: "Plan ready. Switch to Agent to execute? (y/N)" },
    ],
  },
  {
    id: "agent",
    label: "Agent",
    kicker: "Execute safely",
    title: "Agent mode",
    description:
      "Hand the approved plan to BOB and watch it scaffold files, install dependencies, and verify the result.",
    points: [
      "Creates and edits files inside your project",
      "Runs commands only with your approval",
      "Reports every action, diff, and test result",
    ],
    icon: Bot,
    iconBg: "from-emerald-500 to-cyan-500",
    glow: "from-emerald-500/40 to-cyan-500/10",
    badge: "border-emerald-400/20 bg-emerald-400/10 text-emerald-300",
    check: "bg-emerald-500/15 text-emerald-400",
    terminal: [
      { kind: "cmd", text: "BOB up" },
      { kind: "muted", text: "? Select tools › (none needed)" },
      { kind: "muted", text: "? Select a mode › Agent" },
      { kind: "user", text: "Build a REST API for a todo app with GitHub auth." },
      { kind: "bob", text: "Executing the approved plan…" },
      { kind: "ok", text: "Created server/src/index.ts" },
      { kind: "ok", text: "Created prisma/schema.prisma" },
      { kind: "ok", text: "Installed dependencies" },
      { kind: "ok", text: "12 tests passing" },
      { kind: "note", text: "Done in 48s. Review the diff? (y/N)" },
    ],
  },
]

/**
 * عرض سطر واحد من المعاينة الطرفية حسب نوعه.
 * فصل هذا المنطق يبقي JSX الرئيسي مقروءاً ويسهّل إضافة أنواع أسطر جديدة.
 */
function TerminalLineView({ line }: { line: TerminalLine }) {
  switch (line.kind) {
    case "cmd":
      return (
        <div>
          <span className="text-emerald-400">$</span>{" "}
          <span className="text-zinc-100">{line.text}</span>
        </div>
      )
    case "muted":
      return <div className="text-zinc-500">{line.text}</div>
    case "user":
      return (
        <div>
          <span className="text-indigo-300">You</span>{" "}
          <span className="text-zinc-600">›</span>{" "}
          <span className="text-zinc-200">{line.text}</span>
        </div>
      )
    case "bob":
      return (
        <div>
          <span className="text-cyan-300">BOB</span>{" "}
          <span className="text-zinc-600">›</span>{" "}
          <span className="text-zinc-300">{line.text}</span>
        </div>
      )
    case "ok":
      return (
        <div className="flex items-start gap-2 text-emerald-300">
          <Check className="mt-0.5 size-3 shrink-0" />
          <span>{line.text}</span>
        </div>
      )
    case "warn":
      return <div className="text-amber-300">{line.text}</div>
    case "note":
    default:
      return <div className="whitespace-pre-wrap text-zinc-400">{line.text}</div>
  }
}

/**
 * الواجهة الرئيسية: تبويبات في الأعلى، ثم لوحة مقسومة إلى شرح (يسار)
 * ومعاينة طرفية (يمين) على الشاشات الكبيرة.
 */
export function ModeShowcase() {
  // الوضع النشط حالياً؛ Plan هو الافتراضي لأنه أول خطوة في سير العمل.
  const [activeId, setActiveId] = useState<ModeId>("plan")

  // مراجع أزرار التبويبات لتنفيذ التنقل بالأسهم (roving tabindex).
  const tabRefs = useRef<Partial<Record<ModeId, HTMLButtonElement | null>>>({})

  // الوضع المطابق للمعرّف النشط. non-null assertion آمنة لأن كل id في MODES.
  const activeMode = MODES.find((mode) => mode.id === activeId) ?? MODES[0]

  // نستخرج الأيقونة في متغيّر يبدأ بحرف كبير لاستخدامها كمكوّن JSX.
  const ActiveIcon = activeMode.icon

  /**
   * التنقل بين التبويبات بالأسهم اليمين/اليسار مع لفّ الدوران.
   * ننقل التركيز أيضاً حتى يبقى المستخدم على التبويب الجديد.
   */
  function handleTabKeyDown(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number
  ) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return
    event.preventDefault()
    const direction = event.key === "ArrowRight" ? 1 : -1
    const nextMode = MODES[(index + direction + MODES.length) % MODES.length]
    setActiveId(nextMode.id)
    tabRefs.current[nextMode.id]?.focus()
  }

  return (
    <div className="mx-auto w-full max-w-5xl">
      {/* شريط التبويبات: خلفية كبسولة وزجاجية، والتبويب النشط يبرز بلون الوضع */}
      <div
        role="tablist"
        aria-label="BOB modes"
        className="mx-auto mb-10 flex w-full max-w-md items-center gap-1 rounded-2xl border border-border bg-card/70 p-1.5 shadow-sm backdrop-blur"
      >
        {MODES.map((mode, index) => {
          const isActive = mode.id === activeMode.id
          return (
            <button
              key={mode.id}
              ref={(node) => {
                tabRefs.current[mode.id] = node
              }}
              type="button"
              role="tab"
              id={`mode-tab-${mode.id}`}
              aria-selected={isActive}
              aria-controls="mode-panel"
              tabIndex={isActive ? 0 : -1}
              onClick={() => setActiveId(mode.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={cn(
                "flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                isActive
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-background/60 hover:text-foreground"
              )}
            >
              <mode.icon className="size-4" />
              {mode.label}
            </button>
          )
        })}
      </div>

      {/* لوحة المحتوى: شرح على اليسار ومعاينة طرفية على اليمين */}
      <div
        role="tabpanel"
        id="mode-panel"
        aria-labelledby={`mode-tab-${activeMode.id}`}
        tabIndex={0}
        className="grid items-center gap-10 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:grid-cols-[0.9fr_1.1fr]"
      >
        {/* جانب الشرح: يتغيّر بالكامل مع الوضع النشط */}
        <div key={`${activeMode.id}-copy`} className="animate-fade-up">
          <div className="mb-4 flex items-center gap-3">
            <span
              className={cn(
                "flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg",
                activeMode.iconBg
              )}
            >
              <ActiveIcon className="size-6" />
            </span>
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                {activeMode.kicker}
              </p>
              <h3 className="text-2xl font-bold tracking-tight">{activeMode.title}</h3>
            </div>
          </div>

          <p className="text-muted-foreground">{activeMode.description}</p>

          <ul className="mt-6 space-y-3">
            {activeMode.points.map((point) => (
              <li key={point} className="flex items-start gap-3">
                <span
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
                    activeMode.check
                  )}
                >
                  <Check className="size-3" />
                </span>
                <span className="text-sm text-muted-foreground">{point}</span>
              </li>
            ))}
          </ul>

          {/* تذكير بأن التبديل بين الأوضاع متاح داخل الجلسة نفسها */}
          <div className="mt-8 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            <Terminal className="size-4 text-primary" />
            Switch anytime with
            <code className="rounded bg-background px-1.5 py-0.5 font-mono text-xs text-foreground">
              /plan
            </code>
            or
            <code className="rounded bg-background px-1.5 py-0.5 font-mono text-xs text-foreground">
              /agent
            </code>
          </div>
        </div>

        {/* جانب المعاينة: نافذة طرفية داكنة مع هالة بلون الوضع */}
        <div className="relative">
          <div
            aria-hidden
            className={cn(
              "absolute -inset-5 rounded-[2rem] bg-gradient-to-br opacity-30 blur-2xl",
              activeMode.glow
            )}
          />
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-950/95 shadow-2xl shadow-black/30">
            {/* شريط عنوان النافذة */}
            <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
              <span className="size-2.5 rounded-full bg-red-400/80" />
              <span className="size-2.5 rounded-full bg-amber-400/80" />
              <span className="size-2.5 rounded-full bg-emerald-400/80" />
              <span className="ml-3 hidden items-center gap-2 text-[11px] text-zinc-500 sm:flex">
                <Terminal className="size-3" />
                bob — ~/projects/acme
              </span>
              <span
                className={cn(
                  "ml-auto rounded-full border px-2.5 py-1 text-[10px] font-medium",
                  activeMode.badge
                )}
              >
                {activeMode.label} mode
              </span>
            </div>

            {/* أسطر المعاينة: key يعيد تركيب المحتوى لتشغيل حركة الظهور */}
            <div
              key={`${activeMode.id}-terminal`}
              className="animate-fade-up space-y-1.5 p-5 font-mono text-[12.5px] leading-relaxed"
            >
              {activeMode.terminal.map((line, index) => (
                <TerminalLineView key={`${line.kind}-${index}`} line={line} />
              ))}
              {/* مؤشر وميض في نهاية الطرفية يوحي بأن الجلسة ما زالت حية */}
              <div className="pt-1">
                <span className="text-emerald-400">$</span>{" "}
                <span className="animate-blink inline-block h-3.5 w-1.5 translate-y-0.5 bg-zinc-300" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
