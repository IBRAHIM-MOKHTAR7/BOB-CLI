/**
 * بيانات أقسام صفحة الهبوط (Landing Page).
 *
 * كل المصفوفات هنا ثابتة ولا تتغيّر مع حالة المكوّن، لذلك وُضعت في ملف
 * مستقل: يجعل مكوّنات الأقسام تركّز على العرض فقط، ويجعل تحديث نص أو
 * إضافة ميزة/مزوّد/أمر عملية تعديل بيانات لا لمس لبنية الواجهة.
 */

// أيقونات البطاقات تأتي من lucide-react وتُخزَّن كمرجع للمكوّن.
import {
  Boxes,
  History,
  KeyRound,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Wrench,
  Zap,
} from "lucide-react"

// بيانات الميزات معرّفة خارج المكوّن لأنها ثابتة لا تتغيّر مع الحالة؛
// إبقاؤها هنا يجعل JSX نظيفاً ويسهّل إضافة ميزة جديدة بسطر واحد.
export const FEATURES = [
  {
    icon: MessageSquare,
    title: "Chat with the tools you choose",
    description:
      "Plan Mode pairs a focused conversation with exactly the tools you enable — web search, terminal, files, downloads — nothing runs without your say.",
  },
  {
    icon: Sparkles,
    title: "Plan, then execute",
    description:
      "Turn a vague request into a reviewable plan first, then switch to Agent mode to execute it end-to-end with your approval.",
  },
  {
    icon: Wrench,
    title: "Tools that do the work",
    description:
      "File scaffolding, project generation, and shell-aware tools the model can call — scoped to the project you are working in.",
  },
  {
    icon: History,
    title: "History that follows you",
    description:
      "Every conversation is saved to your account. Pick up old work with BOB history from any machine.",
  },
  {
    icon: ShieldCheck,
    title: "Secure by default",
    description:
      "GitHub device-flow login, local API keys, and explicit approval before any command touches your machine.",
  },
  {
    icon: Zap,
    title: "Fast and lightweight",
    description:
      "A single global command, streaming responses, and sensible defaults so you can go from install to answer in a minute.",
  },
]

// مزوّدو النماذج المدعومون. نستخدم شعاراتهم الرسمية من public/icons بدل
// أيقونات عامة، لأن الشعار الحقيقي يمنح القسم مصداقية بصرية فورية.
// invertInDark: الشعارات السوداء (OpenAI/Ollama) تحتاج قلباً في الوضع الداكن
// حتى لا تختفي فوق البطاقة الداكنة، أما الشعارات الملوّنة فتبقى كما هي.
export const PROVIDERS = [
  {
    name: "OpenAI",
    description: "GPT models for everyday coding questions and code generation.",
    iconSrc: "/icons/openai.svg",
    invertInDark: true,
    local: false,
  },
  {
    name: "Anthropic Claude",
    description: "Claude models for long-context reasoning and agentic workflows.",
    iconSrc: "/icons/claude.svg",
    invertInDark: false,
    local: false,
  },
  {
    name: "Google Gemini",
    description: "Gemini models with a generous free tier for quick tasks.",
    iconSrc: "/icons/gemini.svg",
    invertInDark: false,
    local: false,
  },
  {
    name: "Ollama",
    description: "Run open models like Qwen on your own machine — free, private, no API key.",
    iconSrc: "/icons/ollama.svg",
    invertInDark: true,
    local: true,
  },
]

// مرجع سريع لأوامر CLI. فصله في مصفوفة يضمن اتساق العرض ويجعل إضافة أمر
// جديد عملية إضافة عنصر فقط دون لمس بنية الواجهة.
export const COMMANDS = [
  { command: "BOB login", description: "Authenticate with GitHub via device flow" },
  { command: "BOB up", description: "Start a chat session and pick a mode" },
  { command: "BOB history", description: "Browse and resume past conversations" },
  { command: "BOB setup", description: "Configure AI providers and defaults" },
  { command: "BOB doctor", description: "Diagnose your configuration and session" },
  { command: "BOB whoami", description: "Show the currently signed-in account" },
  { command: "BOB logout", description: "Clear the stored session token" },
]

// أرقام سريعة تحت أزرار البطل: تعطي الزائر ملخصاً قبل قراءة التفاصيل.
export const STATS = [
  { value: "4", label: "AI providers" },
  { value: "2", label: "working modes" },
  { value: "1", label: "install command" },
  { value: "100%", label: "open source" },
]

// عناصر قسم الأمان: كل بطاقة تعالج اعتراضاً محتملاً لدى المطوّر
// (أين مفاتيحي؟ كيف أسجّل الدخول؟ ما الذي تستطيع الأدوات لمسه؟).
export const SECURITY = [
  {
    icon: KeyRound,
    title: "Your keys never leave your machine",
    description:
      "API keys live in your local environment or config file. BOB reads them when needed and never ships them to the web dashboard.",
  },
  {
    icon: ShieldCheck,
    title: "Device-flow authentication",
    description:
      "Sign in from the browser, approve the device code, and keep the session token on your machine. No passwords in the terminal.",
  },
  {
    icon: Boxes,
    title: "Tools stay inside your project",
    description:
      "File and shell tools operate on the project you opened, and every action is shown before it runs.",
  },
]

// خطوات التثبيت الثلاث: تُعرّف هنا لأنها تُستخدم في هذا القسم فقط،
// وترقيمها يمنح الزائر خريطة طريق واضحة من التثبيت إلى أول محادثة.
export const INSTALL_STEPS = [
  {
    step: "1",
    title: "Install globally",
    description: "One npm command puts the BOB binary on your PATH.",
  },
  {
    step: "2",
    title: "Sign in with GitHub",
    description: "BOB opens your browser — approve the device code and you're in.",
  },
  {
    step: "3",
    title: "Start building",
    description: "Run BOB up, pick a mode, and describe what you want to build.",
  },
]

// عناصر قائمة التذييل السفلية وروابط أقسامها المقابلة.
export const FOOTER_LINKS = [
  { href: "/#modes", label: "Modes" },
  { href: "/#features", label: "Features" },
  { href: "/#providers", label: "Providers" },
  { href: "/#security", label: "Security" },
  { href: "/#install", label: "Install" },
  { href: "/#commands", label: "Commands" },
]

