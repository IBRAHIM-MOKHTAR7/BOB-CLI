/**
 * ملف خدمة الذكاء الاصطناعي (AI Service) — القلب الذي يربط واجهة الأوامر بـ AI SDK.
 *
 * أهميته: كل الأوضاع (Plan وAgent والمحادثة) تمرّ من هنا، لذا فإن أي تحسين في
 * البث (streaming) أو إعادة المحاولة أو معالجة أخطاء الحصص ينعكس عليها جميعاً.
 * كما يعزل بقية الكود عن تفاصيل المزوّدين ونسخ AI SDK المختلفة.
 */

// أدوات AI SDK الأساسية: streamText للبث، generateObject للمخرجات المهيكلة،
// وisStepCount لتحويل عدد الخطوات إلى شرط إيقاف تفهمه نسخة v5+.
import { generateObject, isStepCount, streamText } from "ai";
// أنواع فقط: LanguageModel وModelMessage وToolSet تُستخدم في توقيعات الواجهة.
import type { LanguageModel, ModelMessage, ToolSet } from "ai";
// ZodType يمثّل مخطط التحقق الذي نطلبه من النموذج في generateStructured.
import type { ZodType } from "zod";
// سجل موحّد (structured logger) لتصحيح الأخطاء دون إغراق الطرفية.
import { logger } from "../../lib/logger.js";
// مصنع النموذج وإعداداته: نقطة الربط الوحيدة مع مزوّدي AI.
import {
  createModel,
  createModelFromUserConfig,
  type ResolvedAIConfig,
} from "./model.factory.js";

/**
 * خدمة ذكاء اصطناعي مستقلة عن المزوّد (provider-agnostic) خاصة بواجهة الأوامر.
 *
 * لماذا أُعيدت كتابتها؟ الملف القديم `google-service.ts` كان يحتوي ثلاثة أخطاء
 * صامتة سببها كائنات إعدادات مكتوبة بـ `as any`:
 *
 *   1. `maxTokens`  — أُعيدت تسميته إلى `maxOutputTokens` في AI SDK v5+؛
 *                     كانت القيمة تُتجاهل، فتُقطع الإجابات الطويلة.
 *   2. `instructions` — خيار v5+ الخاص بموجّه النظام (system prompt)؛ الكود القديم
 *                     كان يرسل `system` داخل `messages`، وهو ما ترفضه v7.
 *   3. `maxSteps`   — أُزيل لصالح `stopWhen: isStepCount(n)`؛ وبدونه كانت حلقة
 *                     الأدوات لا تتقدّم بعد الخطوة الأولى.
 *
 * تعريفات الأدوات الممرّرة هنا يجب أن تستخدم `inputSchema` (v5+)؛ الخيار
 * `parameters` يُتجاهل بصمت في v7، لذا لا تعتمد عليه.
 *
 * الفائدة المعمارية: كل الأوضاع (Plan/Agent/Chat) تمرّ من هذه الخدمة، فأي
 * إصلاح في البث أو إعادة المحاولة أو معالجة الحصص يصل إليها جميعاً دفعة واحدة.
 */

/** سجل فرعي باسم "ai" حتى يسهل تمييز رسائل هذه الخدمة عند التصحيح. */
const log = logger.child("ai");

/**
 * درجة حرارة منخفضة = مخرجات حتمية ودقيقة للكود. موجّهات Plan/Agent تطلب
 * البنية أصلاً؛ النموذج "الساخن" (0.7) يخترع واجهات برمجية وينحرف عن المطلوب.
 * جولات Agent وPlan لا تمرّر تجاوزات خاصة إلا في المحادثة المفتوحة؛ أما العمل
 * المعتمد على الأدوات فيبقى بارداً عبر القيم الافتراضية لكل طلب أدناه.
 */
const PLAN_TEMPERATURE = 0.3;
/** حرارة أعلى قليلاً للمحادثة العادية: مرونة في الصياغة دون فقدان الدقة. */
const CHAT_TEMPERATURE = 0.5;
/**
 * سقف سخي — نماذج "التفكير" (Gemini 3.x وo-series) تستهلك جزءاً من الميزانية
 * في الاستدلال قبل الظهور النهائي للإجابة، فسقف صغير يقطع الإجابة في منتصفها.
 */
const DEFAULT_MAX_OUTPUT_TOKENS = 32_768;
/**
 * حلقات الأدوات متعددة الخطوات تحتاج مساحة: استكشاف (list/read) ← تنفيذ
 * (write/run) ← تحقّق (re-read/run). عشر خطوات كانت تقطع المهام الحقيقية في
 * منتصفها؛ وعشرون تغطي دورة قراءة-كتابة-تحقق كاملة دون تكلفة مفرطة
 * (كل خطوة تنفيذ أوامر طرفية ما تزال تتطلب موافقة المستخدم).
 */
const DEFAULT_MAX_STEPS = 20;
/**
 * إعادة المحاولة تعتمد على التراجع الأسي (exponential backoff) في AI SDK
 * (≈1s ← 2s ← 4s). هذا ما يجعل الطلب يعبر ارتفاعاً قصيراً لدى المزوّد —
 * أخطاء 503 "high demand" من Google تتعافى عادة في ثوانٍ — بينما فشل الحصة
 * الصريح (429) يتوقف بعد أربع محاولات سريعة بدل التعليق إلى الأبد.
 */
const MAX_RETRIES = 3;

/** ملخّص استدعاء أداة واحد، يُمرّر إلى واجهة المستخدم عند حدوث tool call. */
export interface ToolCallSummary {
  /** اسم الأداة كما يعرفه النموذج (مثل write_file). */
  toolName: string;
  /** معرّف الاستدعاء الذي يربط الطلب بنتيجته. */
  toolCallId: string;
  /** المدخلات التي أنتجها النموذج للأداة (غير معروفة الشكل مسبقاً). */
  input: unknown;
}

/** بديل مُنمّط (typed) عن حمولة نتائج الأدوات القديمة `unknown[]`. */
export interface ToolResultSummary {
  /** اسم الأداة التي أنتجت النتيجة. */
  toolName: string;
  /** نفس معرّف الاستدعاء، لمطابقة النتيجة بالطلب. */
  toolCallId: string;
  /** المخرجات التي أعادتها الأداة. */
  output: unknown;
}

/**
 * طلب بث واحد. الحقول الاختيارية تسمح لكل وضع (Plan/Agent/Chat) بضبط ما يحتاجه
 * دون تكرار منطق الاتصال بالنموذج.
 */
export interface StreamRequest {
  /** تاريخ المحادثة بصيغة AI SDK؛ لا يشمل رسالة النظام عن قصد. */
  messages: ModelMessage[];
  /** موجّه النظام / التعليمات (يُبقى خارج `messages` عمداً كما تطلب v5+). */
  system?: string;
  /** الأدوات المتاحة في هذه الجولة؛ وجودها يغيّر درجة الحرارة الافتراضية. */
  tools?: ToolSet;
  /** رد نداء يُستدعى لكل جزء نصي أثناء البث لعرضه فورياً. */
  onTextChunk?: (chunk: string) => void;
  /** رد نداء يُستدعى عند كل استدعاء أداة لاكتمال دورة الخطوات. */
  onToolCall?: (call: ToolCallSummary) => void;
  /**
   * درجة حرارة أخذ العينات. الافتراضي PLAN_TEMPERATURE (0.3) عند وجود أدوات
   * (استدعاءات دقيقة)، وCHAT_TEMPERATURE (0.5) للمحادثة العادية.
   * مرّر قيمة صريحة لتجاوز الافتراضي.
   */
  temperature?: number;
  /** سقف رموز المخرجات؛ الافتراضي DEFAULT_MAX_OUTPUT_TOKENS. */
  maxOutputTokens?: number;
  /** أقصى عدد خطوات في حلقة الأدوات؛ الافتراضي DEFAULT_MAX_STEPS. */
  maxSteps?: number;
  /** إشارة إلغاء تسمح للمستخدم بمقاطعة الطلب (Ctrl+C) دون ترك اتصال مفتوح. */
  abortSignal?: AbortSignal;
  /**
   * خطاف تقدّم يُستدعى عند تبديل النموذج البديل بعد فشل الحمل الزائد (503).
   * بدونه قد يظن المستخدم أن الطرفية تجمّدت أثناء إعادة المحاولة.
   */
  onStatus?: (message: string) => void;
}

/** نتيجة جولة بث مكتملة: النص النهائي والأدوات والاستخدام وسبب التوقف. */
export interface StreamResult {
  /** النص الكامل الذي جُمع من البث (بعد اكتمال كل الخطوات). */
  content: string;
  /** سبب إنهاء النموذج: stop، length، tool-calls... (نصّي للعرض). */
  finishReason: string;
  /** إحصاءات الاستخدام (رموز الإدخال/الإخراج) كما يعيدها المزوّد. */
  usage: unknown;
  /** كل استدعاءات الأدوات عبر جميع الخطوات. */
  toolCalls: ToolCallSummary[];
  /** كل نتائج الأدوات، مرتبطة بمعرّفات استدعائها. */
  toolResults: ToolResultSummary[];
  /** عدد الخطوات التي نُفّذت فعلاً (مفيد لقياس تكلفة الجولة). */
  steps: number;
}

/** خيارات `generateStructured()`. */
export interface StructuredGenerationOptions {
  /**
   * خطاف تقدّم يسمح لـ CLI بإخبار المستخدم بما يحدث عندما يكون النموذج المختار
   * محمّلاً فوق طاقته وتبدأ إعادة المحاولة على النموذج البديل.
   */
  onStatus?: (message: string) => void;
}

/** فشل الحصة/حد المعدل يستحق رسالة قابلة للتنفيذ، لا تتبّع مكدّس (stack trace). */
function isQuotaError(error: unknown): boolean {
  // الحالة الأولى: خطأ ليس كائناً (نص أو قيمة بدائية) — نفحص نصه مباشرة.
  if (typeof error !== "object" || error === null) {
    return /quota|RESOURCE_EXHAUSTED|429/i.test(String(error));
  }
  const status = (error as { statusCode?: number }).statusCode;
  const message = (error as { message?: string }).message ?? "";
  // نفحص رمز الحالة أولاً ثم النص، لأن بعض المزوّدين يضعون الكود في الرسالة فقط.
  return status === 429 || /quota|RESOURCE_EXHAUSTED|429/i.test(message);
}

/**
 * المزوّد خارج الطاقة مؤقتاً (HTTP 503 / UNAVAILABLE).
 * Google تصيغها: "This model is currently experiencing high demand.
 * Spikes in demand are usually temporary." — وهذا عكس خطأ الحصة تماماً:
 * الانتظار وإعادة المحاولة (أو نموذج مختلف) هو الرد الصحيح.
 */
function isOverloadedError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if (/high demand|overloaded|UNAVAILABLE/i.test(message)) return true;
  if (typeof error !== "object" || error === null) return false;
  return (error as { statusCode?: number }).statusCode === 503;
}

/**
 * فشل النموذج في إنتاج كائن مطابق للمخطط (NoObjectGeneratedError).
 * Gemini وأمثالها ترد أحياناً بنص تمهيدي أو JSON ناقص الحقول مع المخططات
 * الكبيرة — حالة عابرة تستحق إعادة واحدة بتعليمات أوضح بدل إسقاط الطلب.
 */
function isSchemaMismatchError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : "";
  return (
    name === "NoObjectGeneratedError" ||
    /did not match schema|No object generated/i.test(message)
  );
}

/** تحويل أي خطأ إلى نص مقروء للعرض، مع بديل آمن للقيم غير المتوقعة. */
function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Unknown AI provider error";
}

/**
 * الخدمة الرئيسية: تغلّف AI SDK وتُوفّر واجهة بث ونموذجاً احتياطياً موحّدين.
 * تُنشأ عادةً عبر `AIService.create()` (تهيئة كسولة) بدل `new` مباشرة.
 */
export class AIService {
  /** النموذج الأساسي بعد التهيئة؛ null يعني أن init لم تكتمل بعد. */
  private model: LanguageModel | null = null;
  /** يُبنى بكسل (lazily) — فقط عندما يُبلّغ النموذج الأساسي عن حمل زائد (503). */
  private fallbackModelInstance: LanguageModel | null = null;
  /** الإعدادات المُحلّة التي بُني عليها النموذج؛ تُستخدم للنموذج البديل وللعرض. */
  private config: ResolvedAIConfig | null = null;
  /** وعد التهيئة الجارية؛ يمنع إنشاء النموذج أكثر من مرة عند الطلبات المتزامنة. */
  private initPromise: Promise<void> | null = null;

  /**
   * حل إعدادات المزوّد وبناء النموذج. العملية Idempotent وآمنة للانتظار
   * بشكل متزامن — يُنشأ النموذج مرة واحدة فقط حتى لو نوديت init عدة مرات.
   */
  async init(): Promise<this> {
    if (this.model) return this;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        const { model, config } = await createModelFromUserConfig();
        this.model = model;
        this.config = config;
        log.debug(`provider=${config.provider} model=${config.model}`);
      })().catch((error: unknown) => {
        this.initPromise = null; // السماح بإعادة المحاولة بعد فشل التهيئة
        throw error;
      });
    }
    await this.initPromise;
    return this;
  }

  /** إنشاء الخدمة وتهيئتها في خطوة واحدة، وهو المسار المفضّل في بقية الملفات. */
  static async create(): Promise<AIService> {
    return new AIService().init();
  }

  /** اسم المزوّد الحالي، أو null قبل اكتمال التهيئة. */
  get provider(): string | null {
    return this.config?.provider ?? null;
  }

  /** معرّف النموذج الحالي، أو null قبل اكتمال التهيئة. */
  get modelId(): string | null {
    return this.config?.model ?? null;
  }

  /** بث إكمال (completion) مع استدعاء ردود النداء فور وصول النص/الأدوات. */
  async stream(request: StreamRequest): Promise<StreamResult> {
    // نضمن بناء النموذج قبل أول استخدام؛ init آمنة للاستدعاء المتكرر.
    await this.init();

    // نتتبّع ما وصل إلى المستخدم فعلاً؛ لا يجوز إعادة المحاولة على نموذج
    // بديل بعد أن يكون جزء من الرد قد طُبع أو أداة نُفّذت — تكرار النص
    // أو تنفيذ أمر طرفية مرتين أسوأ من إظهار الخطأ.
    let emittedOutput = false;
    const guarded: StreamRequest = {
      ...request,
      onTextChunk: (chunk) => {
        emittedOutput = true;
        request.onTextChunk?.(chunk);
      },
      onToolCall: (call) => {
        emittedOutput = true;
        request.onToolCall?.(call);
      },
    };

    try {
      return await this.performStream(guarded);
    } catch (error) {
      if (isQuotaError(error)) {
        // رسالة الحصة قابلة للتنفيذ: إما نموذج بطبقة مجانية أو تفعيل الفوترة.
        throw new Error(
          "AI provider quota exceeded (HTTP 429). " +
            "Run 'BOB setup' to pick a model with a free tier, or enable billing on the provider.",
          { cause: error }
        );
      }
      // ارتفاع 503 "high demand" قبل خروج أي نص: نجرّب النموذج البديل مرة
      // واحدة — نفس منطق generateStructured — حتى تعبر محادثات Plan/Agent
      // فترة الذروة بدل إفشال الجولة بالكامل.
      if (isOverloadedError(error) && !emittedOutput) {
        const recovered = await this.streamWithFallbackModel(request);
        if (recovered.ok) return recovered.value;
        throw new Error(
          `The model "${this.config?.model}" is temporarily overloaded ` +
            `(HTTP 503 — "high demand"). It usually recovers within a minute; ` +
            `try again, or run 'BOB setup' to switch models.`,
          { cause: error }
        );
      }
      // أي فشل آخر: نُغلّفه برسالة موحّدة مع الحفاظ على الخطأ الأصلي في cause.
      throw new Error(`AI request failed: ${describeError(error)}`, { cause: error });
    }
  }

  /**
   * تنفيذ فعلي لجولة البث على نموذج محدّد. يرمي الأخطاء الخام (لا يغلّفها)
   * ليتولى `stream()` قرار التراجع أو التغليف — الفصل بينهما يسمح بإعادة
   * المحاولة على النموذج البديل دون تكرار منطق التجميع.
   */
  private async performStream(
    request: StreamRequest,
    model: LanguageModel = this.model as LanguageModel
  ): Promise<StreamResult> {
    let streamError: unknown = null;
    // بارد افتراضياً عند ربط الأدوات (استدعاءات حتمية)، وأدفأ قليلاً للمحادثة
    // العادية. القيمة الصريحة في request.temperature تتفوّق دائماً على الافتراضي.
    const hasTools = request.tools !== undefined && Object.keys(request.tools).length > 0;
    const result = streamText({
      model,
      // system منفصل عن messages: هذا ما تتوقعه v5+ ويُفعّل التعليمات بشكل صحيح.
      system: request.system,
      messages: request.messages,
      tools: request.tools,
      temperature: request.temperature ?? (hasTools ? PLAN_TEMPERATURE : CHAT_TEMPERATURE),
      maxOutputTokens: request.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      // إعادة المحاولة التلقائية للتعامل مع ارتفاع مؤقت لدى المزوّد.
      maxRetries: MAX_RETRIES,
      // بديل v5+ لـ maxSteps: التوقف بعد عدد خطوات محدد بدل التوقف عند أول خطوة.
      stopWhen: isStepCount(request.maxSteps ?? DEFAULT_MAX_STEPS),
      abortSignal: request.abortSignal,
      onError: ({ error }) => {
        // إظهار الأخطاء عبر رد النداء يُبقيها على سلسلة الوعد نفسها بدل أن
        // تتحوّل إلى unhandled rejection لا يراها المستخدم.
        streamError = error;
      },
    });

    try {
      let content = "";
      // textStream يُنتج أجزاء نصية متتابعة؛ نراكمها ونمررها للعرض الحيّ.
      for await (const chunk of result.textStream) {
        content += chunk;
        request.onTextChunk?.(chunk);
      }

      // بعد انتهاء النص ننتظر الخطوات كاملة لمعرفة الأدوات التي نُفّذت ونتائجها.
      const steps = await result.steps;
      const toolCalls: ToolCallSummary[] = [];
      const toolResults: ToolResultSummary[] = [];

      for (const step of steps) {
        // كل خطوة قد تحتوي عدة استدعاءات أدوات، وكل استدعاء قد يُعاد في خطوات لاحقة.
        for (const toolCall of step.toolCalls ?? []) {
          const summary: ToolCallSummary = {
            toolName: toolCall.toolName,
            toolCallId: toolCall.toolCallId,
            input: toolCall.input,
          };
          toolCalls.push(summary);
          // إبلاغ الواجهة لحظياً كي تُظهر "Using tool: ..." أثناء التنفيذ.
          request.onToolCall?.(summary);
        }
        for (const toolResult of step.toolResults ?? []) {
          toolResults.push({
            toolName: toolResult.toolName,
            toolCallId: toolResult.toolCallId,
            output: toolResult.output,
          });
        }
      }

      // نطلب السبب والاستخدام بالتوازي لتقليل زمن الانتظار بعد نهاية النص.
      const [finishReason, usage] = await Promise.all([result.finishReason, result.usage]);

      // خطأ التدفق قد يصل متأخراً؛ نُعيد إطلاقه قبل إرجاع نتيجة ناقصة.
      if (streamError) throw streamError;

      return {
        content,
        finishReason: String(finishReason),
        usage,
        toolCalls,
        toolResults,
        steps: steps.length,
      };
    } catch (error) {
      // نمرّر الخطأ خاماً؛ stream() هو من يقرر (حصة/حمل زائد/تغليف عام).
      throw error;
    }
  }

  /** غلاف بسيط لغير البث (non-streaming) يُعيد النص فقط. */
  async complete(request: Omit<StreamRequest, "onTextChunk" | "onToolCall">): Promise<string> {
    const result = await this.stream(request);
    return result.content;
  }

  /** توليد مهيكل مُنمّط (typed) — بديل الحقل القديم `schema: any`. */
  async generateStructured<T>(
    schema: ZodType<T>,
    prompt: string,
    options: StructuredGenerationOptions = {}
  ): Promise<T> {
    await this.init();
    try {
      const result = await generateObject({
        model: this.model as LanguageModel,
        schema,
        prompt,
        maxRetries: MAX_RETRIES,
      });
      return result.object as T;
    } catch (error) {
      // يعكس سلوك `stream()`: خطأ 429 يحصل على التلميح القابل للتنفيذ بدل رسالة
      // المزوّد الخام (وضع Agent يصل إلى المستخدمين عبر هذا المسار أيضاً).
      if (isQuotaError(error)) {
        throw new Error(
          "AI provider quota exceeded (HTTP 429). " +
            "Run 'BOB setup' to pick a model with a free tier, or enable billing on the provider.",
          { cause: error }
        );
      }
      // ارتفاع 503 "high demand" على النموذج المختار: نجرّب النموذج البديل مرة
      // واحدة قبل الاستسلام، حتى يعبر وضع Agent فترة الذروة بدل إفشال الطلب.
      if (isOverloadedError(error)) {
        const recovered = await this.retryWithFallbackModel(
          schema,
          prompt,
          options.onStatus
        );
        if (recovered.ok) return recovered.value;
        throw new Error(
          `The model "${this.config?.model}" is temporarily overloaded ` +
            `(HTTP 503 — "high demand"). It usually recovers within a minute; ` +
            `try again, or run 'BOB setup' to switch models.`,
          { cause: error }
        );
      }
      // عدم تطابق المخطط ليس فشلاً شبكياً: النموذج ردّ لكن بشكل غير صالح.
      // إعادة واحدة بتعليمة JSON صارمة تحلّ أغلب الحالات (نص تمهيدي أو markdown)
      // دون إضعاف التحقق — generateObject يظل يفرض المخطط كما هو.
      if (isSchemaMismatchError(error)) {
        options.onStatus?.("↻ Response did not match schema — retrying with stricter JSON instructions…");
        const strictPrompt = [
          prompt,
          "",
          "IMPORTANT: Reply with ONLY one JSON object that exactly matches the required schema.",
          "No markdown, no code fences, no commentary before or after the JSON.",
        ].join("\n");
        try {
          const retry = await generateObject({
            model: this.model as LanguageModel,
            schema,
            prompt: strictPrompt,
            maxRetries: MAX_RETRIES,
          });
          return retry.object as T;
        } catch (retryError) {
          throw new Error(`Structured generation failed: ${describeError(retryError)}`, { cause: retryError });
        }
      }
      // فشل بنيوي آخر (اعتراض شبكة...) — نُبقيه واضحاً للمستخدم.
      throw new Error(`Structured generation failed: ${describeError(error)}`, { cause: error });
    }
  }

  /**
   * يبني (أو يعيد استخدام) النموذج البديل للمزوّد الحالي. يُخزَّن في
   * `fallbackModelInstance` لبقية الجلسة حتى لا ندفع تكلفة التحميل
   * الديناميكي في كل محاولة. يعيد null عندما لا بديل معرّف أو فشل بناؤه.
   */
  private async ensureFallbackModel(): Promise<LanguageModel | null> {
    const config = this.config;
    const fallbackId = config?.fallbackModel;
    // لا بديل معرّف، أو البديل هو النموذج نفسه: لا فائدة من المحاولة.
    if (!config || !fallbackId || fallbackId === config.model) {
      return null;
    }
    if (!this.fallbackModelInstance) {
      try {
        // نحتفظ بإعدادات المزوّد ونبدّل معرّف النموذج فقط.
        this.fallbackModelInstance = await createModel({ ...config, model: fallbackId });
      } catch (error) {
        // اسم بديل غير معروف يجب ألا يحجب خطأ الحمل الأصلي؛ نكتفي بتسجيل تصحيحي.
        log.debug(`Could not build fallback model "${fallbackId}": ${describeError(error)}`);
        return null;
      }
    }
    return this.fallbackModelInstance ?? null;
  }

  /**
   * إعادة محاولة بث على النموذج البديل بعد فشل 503 قبل خروج أي نص.
   * يُستدعى فقط من `stream()` بعد أن يتأكد أن `emittedOutput` ما زال false.
   */
  private async streamWithFallbackModel(
    request: StreamRequest
  ): Promise<{ ok: true; value: StreamResult } | { ok: false }> {
    const fallbackModel = await this.ensureFallbackModel();
    if (!fallbackModel) return { ok: false };

    const fallbackId = this.config?.fallbackModel;
    // إعلام المستخدم بالتبديل حتى لا يظن أن الطلب تجمّد أثناء الانتظار.
    request.onStatus?.(
      `🔁 "${this.config?.model}" is overloaded — retrying stream with "${fallbackId}"…`
    );

    try {
      return { ok: true, value: await this.performStream(request, fallbackModel) };
    } catch (error) {
      // فشل البديل أيضاً: نُعيد ok=false ليتولى المستدعي رسالة 503 الأصلية.
      log.debug(`Fallback model "${fallbackId}" also failed: ${describeError(error)}`);
      return { ok: false };
    }
  }

  /**
   * محاولة أخيرة على النموذج البديل للمزوّد عندما يستمر المختار في الرد بـ
   * 503 "high demand". يستخدم نفس `ensureFallbackModel` حتى لا يتكرر
   * منطق البناء بين مساري البث والمخرجات المهيكلة.
   */
  private async retryWithFallbackModel<T>(
    schema: ZodType<T>,
    prompt: string,
    onStatus?: (message: string) => void
  ): Promise<{ ok: true; value: T } | { ok: false }> {
    const config = this.config;
    const fallbackId = config?.fallbackModel;
    const fallbackModel = await this.ensureFallbackModel();
    if (!config || !fallbackModel || !fallbackId) {
      return { ok: false };
    }

    // إعلام المستخدم بالتبديل حتى لا يظن أن الطلب تجمّد أثناء الانتظار.
    onStatus?.(`🔁 "${config.model}" is overloaded — retrying with "${fallbackId}"…`);

    try {
      const result = await generateObject({
        model: fallbackModel,
        schema,
        prompt,
        maxRetries: MAX_RETRIES,
      });
      return { ok: true, value: result.object as T };
    } catch (error) {
      // فشل البديل أيضاً: نُعيد ok=false ليتولى المستدعي رسالة 503 الأصلية.
      log.debug(`Fallback model "${fallbackId}" also failed: ${describeError(error)}`);
      return { ok: false };
    }
  }
}