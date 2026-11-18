/**
 * مصنع نماذج الذكاء الاصطناعي (Model Factory) لواجهة الأوامر.
 *
 * أهميته: يحوّل إعدادات المستخدم النصية (المزوّد + المفتاح + اسم النموذج) إلى
 * كائن `LanguageModel` جاهز لـ AI SDK، ويحمّل حزمة المزوّد عند الحاجة فقط.
 * بذلك يبقى CLI قابلاً للتشغيل حتى لو لم تُثبّت حزم كل المزوّدين.
 */

// استيراد chalk لعرض رسائل إرشادية ملوّنة في الطرفية (مثل تنبيه عدم الحاجة لمفتاح Ollama).
import chalk from "chalk";
// نوع LanguageModel من AI SDK هو التجريد الذي يقبله streamText/generateObject.
import type { LanguageModel } from "ai";
// قراءة إعدادات المستخدم (المزوّد، المفتاح، النموذج، عنوان الخادم) من ملف الإعداد المحلي.
import { resolveAIConfig } from "../lib/user-config.js";

/**
 * مصنع النماذج متعدد المزوّدين (multi-provider model factory).
 *
 * يقرأ مزوّد الذكاء الاصطناعي وإعداداته من إعدادات المستخدم، ثم يُعيد كائن
 * `LanguageModel` من AI SDK صالحاً للاستخدام مع `streamText` و`generateObject`.
 *
 * لماذا الاستيراد الديناميكي (dynamic imports)؟ لأن CLI قد يُثبّت عالمياً
 * دون حزم المزوّدين الاختيارية. لو استوردناها بشكل ثابت لفشل تشغيل CLI بالكامل
 * حتى لو كان المستخدم يستخدم مزوّداً واحداً فقط. بهذه الطريقة لا يظهر الخطأ
 * إلا عند *اختيار* المزوّد الناقص، وتكون الرسالة قابلة للتنفيذ (أمر npm install).
 */

/**
 * الإعدادات النهائية المستخدمة لبناء النموذج.
 * هذه هي نتيجة دمج ملف الإعداد المحلي مع القيم الافتراضية والمتغيرات البيئية.
 */
export interface ResolvedAIConfig {
  /** معرّف المزوّد: google أو openai أو anthropic أو ollama. */
  provider: string;
  /** مفتاح API (فارغ أو غير مستخدم مع Ollama المحلي). */
  apiKey: string;
  /** معرّف النموذج المطلوب، مثل gemini-2.5-pro أو gpt-4o. */
  model: string;
  /**
   * نموذج بديل من المزوّد نفسه يُستخدم عند زيادة الحمل (overload) على النموذج المختار (HTTP 503).
   * القيمة `null` للمزوّدين الذين لا يملكون بديلاً منطقياً (مثل Ollama المحلي)،
   * لأن تشغيل نموذج محلي آخر قد لا يكون مُحمّلاً أصلاً.
   */
  fallbackModel: string | null;
  /** عنوان خادم Ollama المحلي (غالباً http://localhost:11434). */
  ollamaBaseUrl: string;
  /** عنوان خادم BOB الذي تُحفظ عليه المحادثات ويُتحقق منه المستخدم. */
  serverUrl: string;
}

/** المزوّدون المدعومون حالياً؛ يُستخدم كقائمة مقيدة عند التحقق من الإعدادات. */
export type ProviderId = "google" | "openai" | "anthropic" | "ollama";

/*
 * الأشكال البنيوية الدنيا لوحدات المزوّدين التي نستهلكها.
 * نكتفي بتوقيع الدالة التي نستدعيها بدل استيراد أنواع الحزم اختيارياً،
 * لأن هذه الحزم قد لا تكون مثبتة، بينما نحتاج فحص التصدير وقت التشغيل.
 */

/** الشكل المتوقع من حزمة @ai-sdk/google. */
interface GoogleModule {
  createGoogleGenerativeAI(settings?: { apiKey?: string }): (modelId: string) => LanguageModel;
}
/** الشكل المتوقع من حزمة @ai-sdk/openai. */
interface OpenAIModule {
  createOpenAI(settings?: { apiKey?: string }): (modelId: string) => LanguageModel;
}
/** الشكل المتوقع من حزمة @ai-sdk/anthropic. */
interface AnthropicModule {
  createAnthropic(settings?: { apiKey?: string }): (modelId: string) => LanguageModel;
}
/**
 * الشكل المتوقع من حزمة @ai-sdk/openai-compatible.
 * نستخدمها مع Ollama لأنها تُغني عن حزمة خاصة وتتيح ضبط baseURL.
 */
interface OpenAICompatibleModule {
  createOpenAICompatible(settings: {
    name: string;
    baseURL: string;
  }): (modelId: string) => LanguageModel;
}

/**
 * ربط كل مزوّد باسم الحزمة التي تُنفّذه.
 * وجود الخريطة في مكان واحد يمنع تكرار أسماء الحزم في رسائل الخطأ وفي الاستيراد،
 * ويجعل إضافة مزوّد جديد تغييراً في سطرين بدل البحث في الملف كله.
 */
const PACKAGE_BY_PROVIDER: Record<ProviderId, string> = {
  google: "@ai-sdk/google",
  openai: "@ai-sdk/openai",
  anthropic: "@ai-sdk/anthropic",
  // Ollama يتحدث بروتوكول OpenAI-compatible، لذا نستخدم الحزمة العامة.
  ollama: "@ai-sdk/openai-compatible",
};

/**
 * استيراد حزمة مزوّد ديناميكياً والتحقق من التصدير الذي نعتمد عليه.
 *
 * التحويل (cast) مقصود: مسار الحزمة غير معروف إلا وقت التشغيل، لذا الفحص
 * الفعلي لوجود `expectedExport` كدالة هو ما يضمن الشكل وليس TypeScript.
 * الفحص يمنع أخطاء غامضة لاحقة مثل "createGoogleGenerativeAI is not a function"
 * ويُحوّلها إلى رسالة تشرح سبب المشكلة وإصدار الحزمة غير المتوافق.
 */
async function loadProviderModule<T extends object>(
  packageName: string,
  providerId: string,
  expectedExport: string
): Promise<T> {
  let module: Record<string, unknown>;
  try {
    // الاستيراد الديناميكي هنا ضروري: الحزمة قد تكون غير مثبتة ونحن لا نريد كسر CLI.
    module = (await import(packageName)) as Record<string, unknown>;
  } catch (error) {
    // نُضيف أمر التثبيت وسبب الخطأ الأصلي حتى يستطيع المستخدم الإصلاح فوراً.
    throw new Error(
      `The "${providerId}" provider needs the "${packageName}" package.\n` +
        `   Install it with:  npm install ${packageName}\n` +
        `   (Original error: ${error instanceof Error ? error.message : String(error)})`
    );
  }

  // التحقق من التصدير يكتشف عدم توافق نسخة الحزمة مع نسخة "ai" المثبتة.
  if (typeof module[expectedExport] !== "function") {
    throw new Error(
      `Package "${packageName}" does not export "${expectedExport}" — ` +
        `it is probably incompatible with this version of the "ai" package.`
    );
  }

  return module as T;
}

/**
 * بناء كائن نموذج AI SDK وفق إعدادات المزوّد المُحلّة.
 * الدالة هي نقطة التحويل الوحيدة من "إعدادات نصية" إلى "كائن نموذج" قابل للاستدعاء،
 * لذا أي اختلاف في طريقة تهيئة مزوّد يُعالج هنا فقط.
 */
export async function createModel(cfg: ResolvedAIConfig): Promise<LanguageModel> {
  switch (cfg.provider as ProviderId) {
    case "google": {
      const mod = await loadProviderModule<GoogleModule>(
        PACKAGE_BY_PROVIDER.google,
        "google",
        "createGoogleGenerativeAI"
      );
      // @ai-sdk/google v4 أزال وسيط الإعدادات من `google(modelId, settings?)`؛
      // يجب تمرير المفتاح عبر المصنع (factory). بالاستدعاء القديم كان apiKey
      // يُتجاهل بصمت، ولا ينجح الطلب إلا إذا وُجد GOOGLE_GENERATIVE_AI_API_KEY
      // في البيئة (مثل .env الخاص بخادم محلي) — وكل مستخدم آخر كان يصطدم
      // برسالة "API key is missing" عند أول طلب.
      return mod.createGoogleGenerativeAI(cfg.apiKey ? { apiKey: cfg.apiKey } : {})(cfg.model);
    }

    case "openai": {
      const mod = await loadProviderModule<OpenAIModule>(
        PACKAGE_BY_PROVIDER.openai,
        "openai",
        "createOpenAI"
      );
      // OpenAI يستخدم المصنع نفسه لتمرير المفتاح ثم اسم النموذج.
      return mod.createOpenAI({ apiKey: cfg.apiKey })(cfg.model);
    }

    case "anthropic": {
      const mod = await loadProviderModule<AnthropicModule>(
        PACKAGE_BY_PROVIDER.anthropic,
        "anthropic",
        "createAnthropic"
      );
      // النمط نفسه: تمرير المفتاح عبر المصنع ثم استدعاء الناتج بمعرّف النموذج.
      return mod.createAnthropic({ apiKey: cfg.apiKey })(cfg.model);
    }

    case "ollama": {
      // Ollama يوفّر نقطة نهاية متوافقة مع OpenAI على المسار /v1.
      const mod = await loadProviderModule<OpenAICompatibleModule>(
        PACKAGE_BY_PROVIDER.ollama,
        "ollama",
        "createOpenAICompatible"
      );
      // إزالة أي شرطة مائلة أخيرة قبل إضافة /v1 لمنع عنوان مثل //v1.
      const baseURL = `${cfg.ollamaBaseUrl.replace(/\/+$/, "")}/v1`;
      return mod.createOpenAICompatible({ name: "ollama", baseURL })(cfg.model);
    }

    default:
      // مزوّد غير معروف = إعداد تالف أو قديم؛ نُوجّه المستخدم لإعادة الاختيار.
      throw new Error(
        `Unknown AI provider: "${cfg.provider}". Run 'BOB setup' to choose a valid provider.`
      );
  }
}

/** حزمة النموذج مع إعداداته، حتى لا يعيد المستدعي قراءة الإعدادات مرة أخرى. */
export interface ModelBundle {
  /** كائن النموذج الجاهز للتمرير إلى AI SDK. */
  model: LanguageModel;
  /** الإعدادات التي بُني عليها النموذج (تُستخدم للنموذج البديل وللعرض). */
  config: ResolvedAIConfig;
}

/**
 * قراءة إعدادات المستخدم وبناء النموذج في خطوة واحدة، مع رسالة ودّية عند غياب المفتاح.
 *
 * التحقق من المفتاح هنا (وليس داخل createModel) يجعل رسالة الخطأ قابلة للتنفيذ
 * قبل الوصول إلى مزوّد خارجي، ويستثني Ollama لأنه محلي ولا يحتاج مفتاحاً.
 */
export async function createModelFromUserConfig(): Promise<ModelBundle> {
  const config = (await resolveAIConfig()) as ResolvedAIConfig;

  if (config.provider !== "ollama" && !config.apiKey) {
    // إرشاد مباشر بدل خطأ شبكة غامض لاحقاً.
    throw new Error(
      `No API key configured for the "${config.provider}" provider.\n` +
        `   Fix: run 'BOB setup' to enter your key`
    );
  }

  if (config.provider === "ollama") {
    // إخبار المستخدم أن غياب المفتاح طبيعي هنا يمنع الارتباك.
    console.log(chalk.gray("ℹ️  Using local Ollama — no API key needed."));
  }

  return { model: await createModel(config), config };
}