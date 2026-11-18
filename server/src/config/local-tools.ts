// أدوات محلية (local tools) تعمل على جهاز المستخدم: البحث في الويب، وتنفيذ
// JavaScript داخل صندوق رمل، وقراءة صفحة ويب. أهمية الملف: يمنح النموذج قدرات
// حقيقية دون الاعتماد على أدوات مزوّد معيّن، مع حمايات ضد SSRF وضد استهلاك
// الذاكرة أو تجاوز المهلة الزمنية.

// استيراد أدوات AI SDK وZod لتعريف الأدوات والتحقق من مدخلاتها.
import { tool } from "ai";
import { z } from "zod";
// استيراد أدوات Node.js: صندوق الرمل الافتراضي وفحص القيم.
import vm from "node:vm";
import { inspect } from "node:util";
// استيراد أدوات المشروع: تنظيف النصوص وحماية الطلبات من SSRF.
import { stripHtml, truncate } from "../lib/text-sanitizer.js";
import { fetchGuardedUrl } from "../lib/ssrf-guard.js";

/**
 * أدوات مستقلة عن المزوّد — أدوات AI SDK قياسية بتطبيقات حقيقية
 * بلغة JavaScript تعمل على جهاز المستخدم. تعمل مع Google وOpenAI وAnthropic
 * ونماذج Ollama المحلية (على عكس أدوات grounding المدمجة في Google).
 */

// حدود زمنية وحجمية تحمي تجربة المستخدم وموارد الجهاز من الطلبات البطيئة أو الضخمة.
const SEARCH_TIMEOUT_MS = 10_000;
const READ_TIMEOUT_MS = 10_000;
const MAX_SEARCH_RESULTS = 6;
const MAX_PAGE_CHARS = 8_000;
const MAX_PAGE_BYTES = 2 * 1024 * 1024; // لا نسحب صفحات بحجم عدة ميغابايت إلى الذاكرة
const CODE_TIMEOUT_MS = 5_000;
const MAX_SANDBOX_LOGS = 100;

// نتيجة بحث واحدة كما تُعاد إلى النموذج.
interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

// الشكل المتوقع لوحدة البحث الاختيارية عند تحميلها ديناميكياً.
interface ScrapeModule {
  search?: (
    query: string
  ) => Promise<{ results?: Array<{ title: string; url: string; description: string }> }>;
}

/**
 * تبعية اختيارية. يبقى اسم الحزمة في متغير حتى لا تفشل ترجمة TypeScript عند
 * غياب الحزمة — عندها تتراجع الأداة إلى نقطة النهاية HTML التي لا تحتاج مفتاحاً.
 */
const OPTIONAL_SCRAPER_MODULE = "duck-duck-scrape";

// محاولة البحث عبر الحزمة الاختيارية أولاً؛ وأي فشل يعني العودة إلى البحث المباشر.
async function searchWithOptionalPackage(query: string, maxResults: number): Promise<SearchHit[]> {
  try {
    const mod = (await import(OPTIONAL_SCRAPER_MODULE)) as ScrapeModule;
    if (typeof mod.search !== "function") return [];
    const response = await mod.search(query);
    return (response.results ?? []).slice(0, maxResults).map((result) => ({
      title: result.title,
      url: result.url,
      snippet: result.description,
    }));
  } catch {
    return []; // الحزمة غير مثبتة — يعود المستدعي إلى كشط HTML
  }
}

// بحث احتياطي عبر صفحة DuckDuckGo بصيغة HTML، دون الحاجة إلى مفتاح API.
// تمر الطلبات عبر fetchGuardedUrl لمنع SSRF حتى مع عناوين ثابتة.
async function searchDuckDuckGoHtml(query: string, maxResults: number): Promise<SearchHit[]> {
  const response = await fetchGuardedUrl("https://html.duckduckgo.com/html/", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "Mozilla/5.0 (BOB-CLI web_search)",
    },
    body: new URLSearchParams({ q: query }).toString(),
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
  });
  // معالجة الأخطاء: فشل HTTP يوقف البحث برسالة واضحة.
  if (!response.ok) throw new Error(`Search failed (HTTP ${response.status})`);

  const html = await response.text();
  const results: SearchHit[] = [];
  const snippets: string[] = [];

  // استخراج المقتطفات النصية من نتائج DuckDuckGo.
  const snippetPattern = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
  let match: RegExpExecArray | null;
  while ((match = snippetPattern.exec(html))) snippets.push(stripHtml(match[1] ?? ""));

  // استخراج روابط النتائج وعناوينها، مع الالتزام بالحد الأقصى للنتائج.
  const linkPattern = /<a[^>]+class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let index = 0;
  while ((match = linkPattern.exec(html)) && results.length < maxResults) {
    const rawHref = match[1] ?? "";
    const redirectMatch = rawHref.match(/[?&]uddg=([^&]+)/);
    let href = rawHref;
    if (redirectMatch?.[1]) {
      try {
        // فك ترميز رابط إعادة التوجيه للوصول إلى العنوان الأصلي.
        href = decodeURIComponent(redirectMatch[1]);
      } catch {
        // إذا فشل فك الترميز نستخدم الرابط الخام كما هو.
        href = rawHref;
      }
    }
    results.push({ title: stripHtml(match[2] ?? ""), url: href, snippet: snippets[index] ?? "" });
    index += 1;
  }

  return results;
}

// ── web_search (بدون مفتاح — DuckDuckGo) ──────────────────────────
// أداة البحث في الويب: تعيد عنوان كل نتيجة ورابطها ومقتطفاً منها.
export function createWebSearchTool() {
  return tool({
    description:
      "Search the web for CURRENT information (docs, versions, news, error messages). " +
      "Returns title, url and snippet per result. Best for facts you do not know or that may have changed. " +
      "After searching, open the best result with url_context for detail, and cite the source in your answer.",
    // مخطط Zod لمدخلات البحث: استعلام نصي غير فارغ.
    inputSchema: z.object({
      query: z.string().min(1).describe("Focused search query with keywords and versions (e.g. 'prisma 7 adapter-pg setup')"),
    }),
    // التنفيذ: نجرب الحزمة الاختيارية أولاً، ثم نعود إلى كشط HTML عند الحاجة.
    execute: async ({ query }) => {
      const fromPackage = await searchWithOptionalPackage(query, MAX_SEARCH_RESULTS);
      if (fromPackage.length > 0) return { source: "duck-duck-scrape", results: fromPackage };

      const scraped = await searchDuckDuckGoHtml(query, MAX_SEARCH_RESULTS);
      if (scraped.length === 0) return { results: [], note: "No search results found" };
      return { source: "duckduckgo-html", results: scraped };
    },
  });
}

// ── code_execution (صندوق رمل JavaScript) ────────────────────────
// ملاحظة: node:vm وسيلة عزل مساعدة وليست حداً أمنياً صارماً.
// هذا التنفيذ يجري على جهاز المستخدم نفسه وبناءً على طلبه.
interface SandboxResult {
  result?: string;
  logs: string[];
  error?: string;
}

// تنفيذ كود JavaScript داخل سياق معزول مع التقاط مخرجات console.
function executeJavaScript(code: string): SandboxResult {
  const logs: string[] = [];
  const format = (value: unknown): string =>
    typeof value === "string" ? value : inspect(value, { depth: 3 });

  // كائنات مسموح بها فقط داخل الصندوق الرمل، ومجمّدة لمنع العبث بها.
  const sandbox = Object.freeze({
    console: Object.freeze({
      log: (...args: unknown[]) => logs.push(args.map(format).join(" ")),
      error: (...args: unknown[]) => logs.push("ERROR: " + args.map(format).join(" ")),
      warn: (...args: unknown[]) => logs.push("WARN: " + args.map(format).join(" ")),
    }),
    Math,
    JSON,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    isNaN,
    parseInt,
    parseFloat,
  });

  try {
    // تشغيل الكود بمهلة زمنية محددة لمنع الحلقات اللانهائية.
    const value: unknown = vm.runInNewContext(code, sandbox, {
      timeout: CODE_TIMEOUT_MS,
      // منع eval() وnew Function() داخل الصندوق الرمل.
      contextCodeGeneration: { strings: false, wasm: false },
    });
    return { result: format(value), logs };
  } catch (error) {
    // معالجة الأخطاء: نعيد رسالة الخطأ بدلاً من إسقاط الأداة بالكامل.
    return { error: error instanceof Error ? error.message : "Code execution failed", logs };
  }
}

// أداة تنفيذ الكود: تتيح للنموذج إجراء حسابات أو التحقق من منطق قبل كتابة الملفات.
export function createCodeExecutionTool() {
  return tool({
    description:
      "Execute JavaScript to calculate, transform data, or verify a snippet's logic. " +
      "Runs in a sandbox with console capture and a 5s timeout. " +
      "Use it to double-check logic before writing files. Return the final value to see it.",
    // مخطط Zod لمدخلات التنفيذ: كود JavaScript مكتفٍ ذاتياً.
    inputSchema: z.object({
      code: z.string().min(1).describe("Self-contained JavaScript source (no imports, no file/network access)"),
    }),
    // التنفيذ: تشغيل الكود ثم تقليص النتيجة والسجلات قبل إعادتها للنموذج.
    execute: async ({ code }) => {
      const outcome = executeJavaScript(code);
      return {
        result:
          outcome.result !== undefined ? truncate(outcome.result, MAX_PAGE_CHARS).text : undefined,
        logs: outcome.logs.slice(0, MAX_SANDBOX_LOGS),
        error: outcome.error,
      };
    },
  });
}

// ── url_context / read_url (قراءة رابط) ──────────────────────────
// أداة قراءة صفحة ويب واحدة بعمق، مع تحويل HTML إلى نص وتقليص الحجم.
export function createReadUrlTool() {
  return tool({
    description:
      "Deep-read ONE public web page (HTML stripped to text). " +
      "Only open URLs returned by web_search or given by the user — never guess URLs. " +
      "Use after web_search to read the best result in detail.",
    // مخطط Zod لمدخلات القراءة: رابط http(s) مطلق فقط.
    inputSchema: z.object({
      url: z.string().url().describe("Absolute http(s) URL from a search result or the user"),
    }),
    // التنفيذ: جلب الصفحة عبر fetchGuardedUrl لحمايتها من SSRF.
    execute: async ({ url }) => {
      // حماية أمنية: fetchGuardedUrl يرفض العناوين المحلية أو غير المسموح بها.
      const response = await fetchGuardedUrl(url, {
        headers: { "User-Agent": "Mozilla/5.0 (BOB-CLI url-context)" },
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      });
      // معالجة الأخطاء: فشل الجلب يوقف العملية برسالة واضحة.
      if (!response.ok) throw new Error(`Failed to fetch ${url} (HTTP ${response.status})`);

      const contentType = response.headers.get("content-type") ?? "";
      // حماية: نقبل الأنواع النصية فقط، ونرفض المحتوى الثنائي لأنه غير قابل للقراءة كنص.
      const readableType =
        contentType.startsWith("text/") ||
        contentType.includes("json") ||
        contentType.includes("xml");
      if (!readableType) {
        return { url, note: `Binary content (${contentType}) — not readable as text` };
      }

      // حماية من استهلاك الذاكرة: رفض الصفحات الكبيرة قبل تنزيلها.
      const declaredSize = Number(response.headers.get("content-length") || 0);
      if (declaredSize > MAX_PAGE_BYTES) {
        return {
          url,
          note: `Page too large (${(declaredSize / 1e6).toFixed(1)}MB) — refused to read it into memory`,
        };
      }

      const body = await response.text();
      // حماية إضافية: الحد الأقصى للحجم بعد التنزيل، تحسباً لغياب content-length.
      if (Buffer.byteLength(body, "utf8") > MAX_PAGE_BYTES) {
        return { url, note: "Page larger than 2MB — refused to read it into memory" };
      }

      // تحويل HTML إلى نص عادي، ثم تقليص المحتوى قبل إعادته للنموذج.
      const text = contentType.includes("html") ? stripHtml(body) : body;
      return { url, content: truncate(text, MAX_PAGE_CHARS).text };
    },
  });
}

// تجميع الأدوات المحلية في كائن واحد يستخدمه سجل الأدوات في CLI.
export function createLocalTools() {
  return {
    web_search: createWebSearchTool(),
    code_execution: createCodeExecutionTool(),
    url_context: createReadUrlTool(),
  };
}