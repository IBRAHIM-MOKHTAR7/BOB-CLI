/**
 * إعدادات المستخدم على مستوى الجهاز (`~/.better-auth/config.json`).
 *
 * أهمية الملف: CLI قد يُثبَّت عالمياً (npm i -g) ويعمل من أي مجلد، فلا يوجد
 * `.env` مشروع يقرأ منه. هذا الملف هو المكان الوحيد الذي يحفظ اختيار المزوّد
 * والنموذج والمفتاح وعنوان الخادم بين الجلسات، وتقرأه كل الأوامر عبر الدوال
 * أدناه. أي خطأ في الدمج أو الأولوية هنا ينعكس مباشرة على كل أوامر AI.
 *
 * أولوية كل إعداد: ملف المستخدم > متغير البيئة > القيمة الافتراضية.
 */

import fs from "fs/promises";
import os from "os";
import path from "path";

// مجلد إعداد المستخدم، مشترك مع توكن المصادقة (login.ts)
export const CONFIG_DIR = path.join(os.homedir(), ".better-auth");
// ملف إعدادات AI (JSON) — منفصل عن token.json كي لا يختلط السر بالإعداد
export const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");

/** غيّر هذا عند نشر خادم API فعلياً (Railway/Render/Fly) */
export const DEFAULT_SERVER_URL = "http://localhost:3005";

/**
 * كتالوج مزوّدي AI المدعومين.
 * كل عنصر يجمع ما يحتاجه الإعداد والتشغيل في مكان واحد: اسم العرض، النموذج
 * الافتراضي والاحتياطي، أسماء متغيرات البيئة، وتلميح الحصول على المفتاح.
 * هذا يمنع تكرار المعرفة عن المزوّدين في setup وdoctor وطبقة الدردشة.
 */
export const AI_PROVIDERS = [
  {
    id: "google",
    label: "Google Gemini (free tier available)",
    defaultModel: "gemini-3.6-flash",
    /**
     * يُجرَّب تلقائياً عندما يكون النموذج المختار محمّلاً فوق طاقته (HTTP 503).
     * `gemini-flash-latest` هو اسم بديل من Google لأحدث إصدار Flash مستقر،
     * فيتقدم تلقائياً مع إصدار نماذج جديدة — وهذا بالضبط ما نريده عند حدوث
     * ذروة "high demand" على إصدار محدد.
     */
    fallbackModel: "gemini-flash-latest",
    // أسماء متغيرات البيئة تتيح إعداداً مؤقتاً بلا تعديل ملف المستخدم
    envKey: "GOOGLE_GENERATIVE_AI_API_KEY",
    envModel: "GOOGLE_MODEL",
    keyHint: "Get a free key at https://aistudio.google.com/apikey",
  },
  {
    id: "openai",
    label: "OpenAI (GPT)",
    defaultModel: "gpt-4o-mini",
    // gpt-4o أقدر لكنه أغلى؛ يُستخدم فقط عند تعطل النموذج الافتراضي
    fallbackModel: "gpt-4o",
    envKey: "OPENAI_API_KEY",
    envModel: "OPENAI_MODEL",
    keyHint: "Get a key at https://platform.openai.com/api-keys",
  },
  {
    id: "anthropic",
    label: "Anthropic (Claude)",
    defaultModel: "claude-haiku-4-5",
    // Sonnet بديل أعلى جودة عند انشغال Haiku
    fallbackModel: "claude-sonnet-4-5",
    envKey: "ANTHROPIC_API_KEY",
    envModel: "ANTHROPIC_MODEL",
    keyHint: "Get a key at https://console.anthropic.com/settings/keys",
  },
  {
    id: "ollama",
    label: "Ollama — 100% local & free (no API key)",
    defaultModel: "llama3.2",
    /** النماذج المحلية تعمل على جهازك — لا توجد سعة سحابية يمكن الرجوع إليها. */
    fallbackModel: null,
    // لا مفتاح API لـ Ollama؛ null يخبر الإعداد بعدم طلب مفتاح
    envKey: null,
    envModel: "OLLAMA_MODEL",
    keyHint: "Install from https://ollama.com then run: ollama pull llama3.2",
  },
];

/**
 * قراءة ملف إعداد المستخدم (تعيد {} إن لم يوجد).
 * السبب: أول تشغيل لا يملك ملفاً، وغيابه حالة طبيعية لا خطأ؛ إرجاع كائن
 * فارغ يسمح لكل المستدعين بالعمل بلا فحص وجود الملف.
 */
export async function readUserConfig() {
  try {
    const data = await fs.readFile(CONFIG_FILE, "utf-8");
    return JSON.parse(data);
  } catch {
    // ملف مفقود أو JSON تالف — نبدأ من إعداد فارغ بدل إسقاط CLI
    return {};
  }
}

/**
 * دمج إعدادات جزئية في ملف المستخدم.
 * الدمج (لا الاستبدال) مقصود: `BOB setup` يغيّر المزوّد فقط ويجب ألا يمسح
 * مفتاحاً أو عنوان خادم لم يعدّله المستخدم في هذه الجلسة.
 */
export async function writeUserConfig(partial: Record<string, any>) {
  // recursive آمنة حتى لو كان المجلد موجوداً
  await fs.mkdir(CONFIG_DIR, { recursive: true });
  const current = await readUserConfig();
  // ترتيب النشر يجعل القيم الجديدة تتغلب على القديمة عند التعارض
  const merged = { ...current, ...partial };
  // تنسيق بمسافتين يجعل الملف قابلاً للقراءة والتصحيح يدوياً
  await fs.writeFile(CONFIG_FILE, JSON.stringify(merged, null, 2), "utf-8");
  return merged;
}

/**
 * حل إعداد AI الكامل من كل المصادر.
 * الأولوية: ~/.better-auth/config.json > متغيرات البيئة > القيم الافتراضية.
 *
 * لماذا هذا الترتيب: ملف المستخدم يمثل اختياراً صريحاً، ومتغير البيئة غالباً
 * تجاوز مؤقت لجلسة واحدة (CI أو تجربة)، والافتراضي يضمن عملاً بلا إعداد.
 */
export async function resolveAIConfig() {
  const userCfg = await readUserConfig();

  // "google" افتراضي لأنه يملك طبقة مجانية فيعمل CLI فور التثبيت
  const provider =
    userCfg.aiProvider || process.env.AI_PROVIDER || "google";

  // البحث عن بيانات المزوّد؛ fallback يحمي من قيمة قديمة/خاطئة في الملف
  const meta = AI_PROVIDERS.find((p) => p.id === provider) || AI_PROVIDERS[0];

  // مفتاح API: ملف المستخدم أولاً، ثم متغير البيئة الخاص بالمزوّد، ثم فراغ
  const apiKey =
    userCfg.apiKey || (meta.envKey ? process.env[meta.envKey] : "") || "";

  // النموذج: اختيار المستخدم، ثم متغير بيئة المزوّد، ثم الافتراضي
  const model =
    userCfg.model ||
    (meta.envModel ? process.env[meta.envModel] : "") ||
    meta.defaultModel;

  // نموذج احتياطي من المزوّد نفسه يُستخدم عند حمولة مؤقتة (HTTP 503).
  // نستخدم !== undefined كي يستطيع المستخدم تعطيله صراحةً بقيمة null.
  const fallbackModel: string | null =
    userCfg.fallbackModel !== undefined ? userCfg.fallbackModel : meta.fallbackModel;

  // عنوان Ollama المحلي؛ متغير OLLAMA_BASE_URL يفيد عند تشغيله على منفذ آخر
  const ollamaBaseUrl =
    userCfg.ollamaBaseUrl || process.env.OLLAMA_BASE_URL || "http://localhost:11434";

  // الخادم الذي يصادق عليه CLI (API مستضاف أو محلي أثناء التطوير)
  const serverUrl =
    userCfg.serverUrl ||
    process.env.BETTER_AUTH_URL ||
    DEFAULT_SERVER_URL;

  return { provider, apiKey, model, fallbackModel, ollamaBaseUrl, serverUrl };
}

/**
 * حل عنوان خادم المصادقة (بنفس أولوية resolveAIConfig).
 * مفصولة كي تستطيع تدفقات المصادقة استخدامها دون سحب إعدادات AI كلها
 * أو الاعتماد على وجود مفتاح/نموذج صالح.
 */
export async function resolveServerUrl() {
  const { serverUrl } = await resolveAIConfig();
  return serverUrl;
}
