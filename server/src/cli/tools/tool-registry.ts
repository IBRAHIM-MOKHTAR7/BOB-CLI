/**
 * سجل أدوات CLI — المصدر الوحيد لقائمة الأدوات وحالة تفعيلها.
 *
 * أهمية الملف: كل أوضاع الدردشة (Plan/Agent) تبني مجموعة أدواتها من هنا،
 * فأي أداة تُضاف أو تُفعّل تمر عبر هذا السجل. قبل وجوده كانت القائمة ودوال
 * التفعيل/التصفير منسوخة في `chat-with-plan.ts`،
 * وقد انحرفت النسخ عن بعضها (إحداها فيها تسجيل تشخيصي والأخرى لا) وكانت أي
 * أداة جديدة تتطلب تعديل مكانين. التوحيد هنا يضمن سلوكاً متطابقاً في كل وضع.
 */

// chalk لتلوين تحذير فشل تهيئة أداة
import chalk from "chalk";
// google لتوفير النسخ المدمجة (grounding) من أدوات Gemini
import { google } from "@ai-sdk/google";
// ToolSet هو نوع مجموعة الأدوات الذي يفهمه AI SDK
import type { ToolSet } from "ai";
// نقرأ المزوّد الحالي لنعرف هل ندعم نسخة Google المدمجة أم المحلية فقط
import { resolveAIConfig } from "../lib/user-config.js";
// أدوات محلية خفيفة تعمل مع كل المزوّدين (بحث/تنفيذ كود/قراءة رابط)
import {
  createCodeExecutionTool,
  createReadUrlTool,
  createWebSearchTool,
} from "../../config/local-tools.js";
// أدوات "power" التي تلمس جهاز المستخدم (ملفات/طرفية/تنزيل) وتحتاج موافقات
import {
  createDownloadFileTool,
  createEditFileTool,
  createListFilesTool,
  createReadFileTool,
  createTerminalTool,
  createWriteFileTool,
} from "../../config/power-tools.js";

/**
 * الشكل الموحّد لأي أداة في السجل.
 * `local` إلزامية لأنها تعمل مع كل المزوّدين بما فيهم Ollama، بينما `google`
 * اختيارية لأن النسخة المدمجة موجودة لدى Google فقط. حقل `enabled` يعيش مع
 * الأداة نفسها كي تشترك كل الأوضاع في الحالة بدل نسخها في كل ملف.
 */
export interface ToolCatalogEntry {
  id: string;
  name: string;
  description: string;
  /** تنفيذ JS محلي — يعمل مع كل المزوّدين، بما في ذلك Ollama. */
  local: () => ToolSet[string];
  /** نسخة اختيارية يقدمها المزوّد (grounding المدمج في Gemini). */
  google?: () => ToolSet[string];
  enabled: boolean;
}

// نوع مختصر لدالة إنشاء أداة واحدة، يسهّل تمرير المصنع المختار
type ToolFactory = () => ToolSet[string];

/**
 * أدوات grounding المدمجة في Gemini لها حصة خاصة (غالباً صفر في الطبقة
 * المجانية)، لذا التنفيذ المحلي هو الافتراضي.
 * للتفعيل: BOB_PREFER_GROUNDING=true
 */
const preferBuiltInGrounding = process.env["BOB_PREFER_GROUNDING"] === "true";

/**
 * إنشاء قائمة الأدوات الافتراضية.
 *
 * دالة (لا ثابت مباشر) كي تُبنى القائمة عند تحميل الوحدة بترتيب واضح، وكي
 * يسهل لاحقاً إعادة إنشائها في الاختبارات. كل الأدوات تبدأ معطّلة عمداً:
 * لا نمنح أي صلاحية (خصوصاً الطرفية والكتابة) قبل اختيار المستخدم الصريح.
 */
function createCatalog(): ToolCatalogEntry[] {
  return [
    {
      id: "web_search",
      name: "Web Search",
      description: "Search the web for current information, news and real-time facts.",
      // النسخة المدمجة تستخدم حصة Google، والمحلية لا تحتاج مفتاحاً إضافياً
      google: () => google.tools.googleSearch({}),
      local: () => createWebSearchTool(),
      enabled: false,
    },
    {
      id: "code_execution",
      name: "Code Execution",
      description: "Run JavaScript for calculations and data processing (local sandbox).",
      google: () => google.tools.codeExecution({}),
      local: () => createCodeExecutionTool(),
      enabled: false,
    },
    {
      id: "url_context",
      name: "URL Context",
      description: "Fetch and read the text content of any public web page URL.",
      google: () => google.tools.urlContext({}),
      local: () => createReadUrlTool(),
      enabled: false,
    },
    {
      id: "terminal",
      name: "Terminal (approval gate)",
      description: "Run shell commands on your machine — you approve every command.",
      // لا نسخة Google: تنفيذ الأوامر محلي بطبيعته، والموافقة لكل أمر إلزامية
      local: () => createTerminalTool(),
      enabled: false,
    },
    {
      id: "download_file",
      name: "Download File",
      description: "Download a file from a URL into the working directory (max 50 MB).",
      local: () => createDownloadFileTool(),
      enabled: false,
    },
    {
      id: "read_file",
      name: "Read File",
      description: "Read a file's content from the working directory.",
      local: () => createReadFileTool(),
      enabled: false,
    },
    {
      id: "write_file",
      name: "Write File",
      description: "Create or overwrite a file in the working directory.",
      local: () => createWriteFileTool(),
      enabled: false,
    },
    {
      id: "list_files",
      name: "List Files",
      description: "List files and folders of the working project.",
      local: () => createListFilesTool(),
      enabled: false,
    },
    {
      id: "edit_file",
      name: "Edit File",
      description: "Replace an exact snippet inside a file — safer than rewriting whole files.",
      local: () => createEditFileTool(),
      enabled: false,
    },
  ];
}

// النسخة الحيّة الوحيدة من السجل؛ كل الأوضاع تقرأ وتكتب على هذه المصفوفة
export const toolCatalog: ToolCatalogEntry[] = createCatalog();

/**
 * تفعيل مجموعة محددة من الأدوات فقط (وكل ما عداها يُعطَّل).
 * نستخدم Set ليكون الفحص O(1) مهما كبر عدد الأدوات المختارة.
 */
export function setToolSelection(toolIds: string[]): void {
  const wanted = new Set(toolIds);
  for (const entry of toolCatalog) entry.enabled = wanted.has(entry.id);
}

/** تعطيل كل الأدوات — تُستخدم عند بدء جلسة جديدة أو إلغاء الاختيار. */
export function resetTools(): void {
  for (const entry of toolCatalog) entry.enabled = false;
}

/**
 * قلب حالة أداة واحدة وإرجاع الحالة الجديدة.
 * إن لم يوجد المعرّف نعيد false بدل رمي استثناء، لأن معرّفاً خاطئاً قد
 * يأتي من إدخال مستخدم أو حالة قديمة محفوظة.
 */
export function toggleTool(toolId: string): boolean {
  const entry = toolCatalog.find((candidate) => candidate.id === toolId);
  if (!entry) return false;
  entry.enabled = !entry.enabled;
  return entry.enabled;
}

/** أسماء الأدوات المفعّلة — للعرض للمستخدم في ملخص الجلسة. */
export function getEnabledToolNames(): string[] {
  return toolCatalog.filter((entry) => entry.enabled).map((entry) => entry.name);
}

/** معرّفات الأدوات المفعّلة — تُمرَّر إلى setToolSelection أو إلى الـ API. */
export function getEnabledToolIds(): string[] {
  return toolCatalog.filter((entry) => entry.enabled).map((entry) => entry.id);
}

/**
 * اختيار مصنع الأداة المناسب حسب المزوّد.
 * النسخة المدمجة لا تُستخدم إلا بشرط ثلاثة: طلب المستخدم الصريح عبر متغير
 * البيئة، وأن يكون المزوّد Google، وأن تتوفر نسخة مدمجة لهذه الأداة.
 * وإلا نرجع للمحلي لأنه يعمل في كل الحالات.
 */
function selectFactory(entry: ToolCatalogEntry, provider: string): ToolFactory {
  const useBuiltIn =
    preferBuiltInGrounding && provider === "google" && typeof entry.google === "function";
  return useBuiltIn ? (entry.google as ToolFactory) : entry.local;
}

/**
 * بناء مجموعة أدوات AI SDK من الأدوات المفعّلة حالياً.
 * يعيد `undefined` عندما لا شيء مفعّل، كي يستطيع المستدعي حذف حقل `tools`
 * من الطلب بدل إرسال كائن فارغ قد يرفضه بعض المزوّدين.
 */
export async function getEnabledTools(): Promise<ToolSet | undefined> {
  const enabled = toolCatalog.filter((entry) => entry.enabled);
  if (enabled.length === 0) return undefined;

  // المزوّد مطلوب فقط لاختيار بين النسخة المدمجة والمحلية
  const { provider } = await resolveAIConfig();
  const tools: ToolSet = {};

  for (const entry of enabled) {
    try {
      // استدعاء المصنع قد يرمي (ملف مفقود/اعتماد غير مثبت)؛ نعزل كل أداة
      tools[entry.id] = selectFactory(entry, provider)();
    } catch (error) {
      // أداة واحدة معطلة يجب ألا تعطّل الجلسة كلها؛ نطبع تحذيراً ونكمل
      console.error(
        chalk.yellow(
          `⚠️  Tool "${entry.id}" could not be initialised: ` +
            `${error instanceof Error ? error.message : String(error)}`
        )
      );
    }
  }

  // إن فشلت كل الأدوات نعيد undefined بدل كائن فارغ
  return Object.keys(tools).length > 0 ? tools : undefined;
}