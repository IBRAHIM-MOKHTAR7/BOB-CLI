import { tool } from "ai";
import { z } from "zod";

import vm from "node:vm";
import { inspect } from "node:util";

import { stripHtml, truncate } from "../../lib/text-sanitizer.js";
import { fetchGuardedUrl } from "../../lib/ssrf-guard.js";

const SEARCH_TIMEOUT_MS = 10_000;
const READ_TIMEOUT_MS = 10_000;
const MAX_SEARCH_RESULTS = 6;
const MAX_PAGE_CHARS = 8_000;
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const CODE_TIMEOUT_MS = 5_000;
const MAX_SANDBOX_LOGS = 100;

interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

interface ScrapeModule {
  search?: (
    query: string
  ) => Promise<{ results?: Array<{ title: string; url: string; description: string }> }>;
}

const OPTIONAL_SCRAPER_MODULE = "duck-duck-scrape";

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
    return [];
  }
}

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

  if (!response.ok) throw new Error(`Search failed (HTTP ${response.status})`);

  const html = await response.text();
  const results: SearchHit[] = [];
  const snippets: string[] = [];

  const snippetPattern = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
  let match: RegExpExecArray | null;
  while ((match = snippetPattern.exec(html))) snippets.push(stripHtml(match[1] ?? ""));

  const linkPattern = /<a[^>]+class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let index = 0;
  while ((match = linkPattern.exec(html)) && results.length < maxResults) {
    const rawHref = match[1] ?? "";
    const redirectMatch = rawHref.match(/[?&]uddg=([^&]+)/);
    let href = rawHref;
    if (redirectMatch?.[1]) {
      try {

        href = decodeURIComponent(redirectMatch[1]);
      } catch {

        href = rawHref;
      }
    }
    results.push({ title: stripHtml(match[2] ?? ""), url: href, snippet: snippets[index] ?? "" });
    index += 1;
  }

  return results;
}

export function createWebSearchTool() {
  return tool({
    description:
      "Search the web for CURRENT information (docs, versions, news, error messages). " +
      "Returns title, url and snippet per result. Best for facts you do not know or that may have changed. " +
      "After searching, open the best result with url_context for detail, and cite the source in your answer.",

    inputSchema: z.object({
      query: z.string().min(1).describe("Focused search query with keywords and versions (e.g. 'prisma 7 adapter-pg setup')"),
    }),

    execute: async ({ query }) => {
      const fromPackage = await searchWithOptionalPackage(query, MAX_SEARCH_RESULTS);
      if (fromPackage.length > 0) return { source: "duck-duck-scrape", results: fromPackage };

      const scraped = await searchDuckDuckGoHtml(query, MAX_SEARCH_RESULTS);
      if (scraped.length === 0) return { results: [], note: "No search results found" };
      return { source: "duckduckgo-html", results: scraped };
    },
  });
}

interface SandboxResult {
  result?: string;
  logs: string[];
  error?: string;
}

function executeJavaScript(code: string): SandboxResult {
  const logs: string[] = [];
  const format = (value: unknown): string =>
    typeof value === "string" ? value : inspect(value, { depth: 3 });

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

    const value: unknown = vm.runInNewContext(code, sandbox, {
      timeout: CODE_TIMEOUT_MS,

      contextCodeGeneration: { strings: false, wasm: false },
    });
    return { result: format(value), logs };
  } catch (error) {

    return { error: error instanceof Error ? error.message : "Code execution failed", logs };
  }
}

export function createCodeExecutionTool() {
  return tool({
    description:
      "Execute JavaScript to calculate, transform data, or verify a snippet's logic. " +
      "Runs in a sandbox with console capture and a 5s timeout. " +
      "Use it to double-check logic before writing files. Return the final value to see it.",

    inputSchema: z.object({
      code: z.string().min(1).describe("Self-contained JavaScript source (no imports, no file/network access)"),
    }),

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

export function createReadUrlTool() {
  return tool({
    description:
      "Deep-read ONE public web page (HTML stripped to text). " +
      "Only open URLs returned by web_search or given by the user — never guess URLs. " +
      "Use after web_search to read the best result in detail.",

    inputSchema: z.object({
      url: z.string().url().describe("Absolute http(s) URL from a search result or the user"),
    }),

    execute: async ({ url }) => {

      const response = await fetchGuardedUrl(url, {
        headers: { "User-Agent": "Mozilla/5.0 (BOB-CLI url-context)" },
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      });

      if (!response.ok) throw new Error(`Failed to fetch ${url} (HTTP ${response.status})`);

      const contentType = response.headers.get("content-type") ?? "";

      const readableType =
        contentType.startsWith("text/") ||
        contentType.includes("json") ||
        contentType.includes("xml");
      if (!readableType) {
        return { url, note: `Binary content (${contentType}) — not readable as text` };
      }

      const declaredSize = Number(response.headers.get("content-length") || 0);
      if (declaredSize > MAX_PAGE_BYTES) {
        return {
          url,
          note: `Page too large (${(declaredSize / 1e6).toFixed(1)}MB) — refused to read it into memory`,
        };
      }

      const body = await response.text();

      if (Buffer.byteLength(body, "utf8") > MAX_PAGE_BYTES) {
        return { url, note: "Page larger than 2MB — refused to read it into memory" };
      }

      const text = contentType.includes("html") ? stripHtml(body) : body;
      return { url, content: truncate(text, MAX_PAGE_CHARS).text };
    },
  });
}

export function createLocalTools() {
  return {
    web_search: createWebSearchTool(),
    code_execution: createCodeExecutionTool(),
    url_context: createReadUrlTool(),
  };
}
