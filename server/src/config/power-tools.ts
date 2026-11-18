// أدوات "الطاقة" (power tools) التي تمنح النموذج قدرات فعلية على جهاز المستخدم:
// تنفيذ أوامر الطرفية، تنزيل الملفات، وقراءة/كتابة/تعديل/سرد الملفات. أهمية الملف:
// يوفر هذه القدرات مع طبقات حماية متعددة (موافقة المستخدم، فحص الأوامر، حصر
// المسارات، حجب الأسرار، حماية SSRF، وحدود الحجم والوقت).

// استيراد أدوات AI SDK وZod لتعريف الأدوات والتحقق من مدخلاتها.
import { tool } from "ai";
import { z } from "zod";
// استيراد أدوات Node.js لتنفيذ الأوامر والتعامل مع الملفات والتدفقات.
import { exec, execFile, type ExecOptions } from "node:child_process";
import { promisify } from "node:util";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
// استيراد مكتبات الطرف الثالث: التلوين وطلبات التأكيد التفاعلية.
import chalk from "chalk";
import { confirm, isCancel } from "@clack/prompts";
// استيراد أدوات المشروع: حصر المسارات، فحص الأوامر، تنظيف النصوص، وحماية SSRF.
import { resolveJailedPath, resolveWritablePath } from "../lib/safe-path.js";
import { analyzeShellCommand, parseArgv, type ShellAnalysis } from "../lib/shell-command-guard.js";
import { sanitizeTerminalOutput, truncate } from "../lib/text-sanitizer.js";
import { fetchGuardedUrl } from "../lib/ssrf-guard.js";
import { logger } from "../lib/logger.js";

// نسخة معدّة مسبقاً من exec تعيد Promise، وسجل خاص بأدوات هذه الوحدة.
const execAsync = promisify(exec);
const log = logger.child("tools");

// حدود قصوى تحمي سياق النموذج وموارد الجهاز من المخرجات أو الملفات الضخمة.
const MAX_TERMINAL_OUTPUT = 10_000; // حرف — يحمي نافذة سياق النموذج
const MAX_FILE_READ = 20_000; // حرف
const MAX_FILE_WRITE = 1_000_000; // حرف (~1 ميغابايت من النص)
const MAX_LIST_ENTRIES = 500;
const MAX_COMMAND_LENGTH = 2_000;
const TERMINAL_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024; // 50 ميغابايت

/* ------------------------------------------------------------------ */
/*  مساعدات تنفيذ الأوامر (Shell helpers)                              */
/* ------------------------------------------------------------------ */

// شكل خطأ تنفيذ الأمر كما يعيده child_process، مع مخرجات stdout/stderr المرفقة.
interface ExecFailure extends Error {
  killed?: boolean;
  code?: number | string | null;
  stdout?: string | Buffer;
  stderr?: string | Buffer;
}

// فحص نوعي (type guard) للتأكد من أن الخطأ كائن Error قبل قراءة خصائصه.
function isExecFailure(error: unknown): error is ExecFailure {
  return error instanceof Error;
}

// تحويل مخرجات الأمر إلى نص موحّد أياً كان نوعها (string أو Buffer).
function toText(value: string | Buffer | undefined): string {
  if (typeof value === "string") return value;
  if (Buffer.isBuffer(value)) return value.toString("utf8");
  return "";
}

/**
 * متغيرات البيئة المخفية عن العمليات الفرعية.
 * لولا ذلك لطبع أمر مثل `env` (أو سكربت خبيث) مفاتيح API الخاصة بالمستخدم
 * مباشرةً في سجل المحادثة.
 */
const SECRET_ENV_PATTERN =
  /(^|_)(KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIALS?)(_|$)|DATABASE_URL|CONNECTION_STRING/i;

/** يمكن تعطيل الحجب عبر `BOB_TERMINAL_ALLOW_ENV=true` إذا احتاج سكربت البيئة الحقيقية. */
function buildChildEnv(): NodeJS.ProcessEnv {
  if (process.env["BOB_TERMINAL_ALLOW_ENV"] === "true") return process.env;

  const env: NodeJS.ProcessEnv = {};
  let stripped = 0;
  for (const [key, value] of Object.entries(process.env)) {
    // حماية: استبعاد أي متغير يطابق نمط الأسرار قبل تمريره للعملية الفرعية.
    if (SECRET_ENV_PATTERN.test(key)) {
      stripped += 1;
      continue;
    }
    env[key] = value;
  }
  if (stripped > 0) log.debug(`Hid ${stripped} secret env var(s) from the child process`);
  return env;
}

/** تشغيل أمر دون shell (أنظمة POSIX فقط — Windows يحتاج `cmd.exe`). */
function runWithoutShell(
  file: string,
  args: string[],
  options: ExecOptions
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { ...options, encoding: "utf8" }, (error, stdout, stderr) => {
      if (error) {
        Object.assign(error, { stdout, stderr });
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

/** بوابة موافقة بشرية: لا يُنفَّذ أي أمر دون موافقة صريحة من المستخدم. */
async function approveCommand(
  command: string,
  workDir: string,
  analysis: ShellAnalysis
): Promise<boolean> {
  // عرض الأمر ومجلد العمل ومستوى الخطورة قبل طلب الموافقة.
  console.log("\n" + chalk.yellow.bold("⚠️  The AI wants to run this command on YOUR machine:"));
  console.log(chalk.cyan(`   ${sanitizeTerminalOutput(command)}`));
  console.log(chalk.gray(`   cwd: ${workDir}`));
  console.log(chalk.gray(`   risk: ${analysis.reason}\n`));

  // الموافقة الافتراضية هي الرفض (initialValue: false) لحماية المستخدم.
  const answer = await confirm({ message: "Allow execution?", initialValue: false });

  // رفض المستخدم أو إلغاء الطلب يعني عدم التنفيذ.
  if (isCancel(answer) || !answer) {
    console.log(chalk.red("    Denied by user.\n"));
    return false;
  }
  console.log(chalk.green("   ✓ Approved.\n"));
  return true;
}

/* ------------------------------------------------------------------ */
/*  terminal (الطرفية)                                                 */
/* ------------------------------------------------------------------ */

// أداة الطرفية: تنفيذ أمر واحد على جهاز المستخدم بعد موافقته، مع فحص أمني مسبق.
export function createTerminalTool(cwd: string = process.cwd()) {
  return tool({
    description:
      "Run ONE shell command on the user's machine (build, test, git, installs, inspection). " +
      "The user sees the command and must approve it before it runs — a denied command means: explain and offer an alternative, do not retry silently. " +
      "Prefer single non-interactive commands ('npm test', 'git status'). Never propose destructive commands. Output is truncated, so prefer focused commands.",
    // مخطط Zod لمدخلات الطرفية: أمر نصي محدود الطول ومجلد عمل اختياري.
    inputSchema: z.object({
      command: z.string().max(MAX_COMMAND_LENGTH).describe("Single non-interactive shell command (no chained destructive ops)"),
      cwd: z
        .string()
        .optional()
        .describe("Optional working directory (relative to the project root)"),
    }),
    // التنفيذ: حصر مجلد العمل، فحص الأمر، طلب الموافقة، ثم التشغيل.
    execute: async ({ command, cwd: subCwd }) => {
      let workDir: string;
      try {
        // حماية: حصر مجلد العمل داخل جذر المشروع ومنع الخروج عنه.
        workDir = subCwd ? resolveJailedPath(cwd, subCwd, { allowRoot: true }) : path.resolve(cwd);
      } catch (error) {
        // معالجة الأخطاء: مسار غير صالح يعيد رسالة بدلاً من إسقاط الأداة.
        return { error: error instanceof Error ? error.message : "Invalid working directory" };
      }

      // تحليل الأمر أمنياً قبل أي تنفيذ (كشف الأوامر الخطرة أو المدمرة).
      const analysis = analyzeShellCommand(command);
      // حماية: رفض الأوامر ذات الخطورة القاتلة نهائياً.
      if (analysis.risk === "fatal") {
        log.warn(`Refused command (${analysis.reason}): ${command}`);
        return { refused: true, reason: `REFUSED: ${analysis.reason}.` };
      }

      // بوابة الموافقة البشرية: لا تنفيذ دون موافقة صريحة.
      const approved = await approveCommand(command, workDir, analysis);
      if (!approved) return { denied: true, message: "User denied execution." };

      const options: ExecOptions = {
        cwd: workDir,
        timeout: TERMINAL_TIMEOUT_MS,
        maxBuffer: 1024 * 1024,
        windowsHide: true,
        env: buildChildEnv(),
      };

      // لا معاملات shell + نظام غير Windows ⇒ تنفيذ argv مباشرةً، حتى لا
      // تسمح حيل الاقتباس أو glob بتهريب أمر ثانٍ.
      const argv = analysis.shellFree ? parseArgv(command) : null;
      const useShellFree = argv !== null && process.platform !== "win32";

      try {
        const { stdout, stderr } = useShellFree
          ? await runWithoutShell(argv[0]!, argv.slice(1), options)
          : await execAsync(command, { ...options, encoding: "utf8" });

        // تنظيف المخرجات وتقليصها قبل إعادتها للنموذج.
        return {
          stdout: truncate(sanitizeTerminalOutput(stdout), MAX_TERMINAL_OUTPUT).text,
          stderr: truncate(sanitizeTerminalOutput(stderr), MAX_TERMINAL_OUTPUT).text,
          cwd: workDir,
          executedWithoutShell: useShellFree,
        };
      } catch (error) {
        // معالجة الأخطاء: خطأ غير معروف في التنفيذ.
        if (!isExecFailure(error)) {
          return { error: "Command failed with an unknown error" };
        }
        const stdout = truncate(sanitizeTerminalOutput(toText(error.stdout)), MAX_TERMINAL_OUTPUT).text;
        const stderr = truncate(sanitizeTerminalOutput(toText(error.stderr)), MAX_TERMINAL_OUTPUT).text;

        // تمييز انتهاء المهلة عن فشل الأمر العادي.
        if (error.killed) {
          return { error: `Command timed out after ${TERMINAL_TIMEOUT_MS / 1000}s`, stdout, stderr };
        }
        return { error: error.message, exitCode: error.code ?? null, stdout, stderr };
      }
    },
  });
}

/* ------------------------------------------------------------------ */
/*  download_file (تنزيل ملف)                                          */
/* ------------------------------------------------------------------ */

// أداة تنزيل ملف: تجلب ملفاً من رابط عام وتحفظه داخل مجلد العمل بأمان.
export function createDownloadFileTool(cwd: string = process.cwd()) {
  return tool({
    description:
      "Download a file from a public URL and save it inside the working directory. " +
      "Max size 50MB. The filename must be relative (no absolute paths) and cannot " +
      "target secrets, .git or node_modules.",
    // مخطط Zod لمدخلات التنزيل: رابط مباشر واسم ملف نسبي.
    inputSchema: z.object({
      url: z.string().url().describe("Direct URL of the file to download"),
      filename: z
        .string()
        .describe("Relative filename to save as, e.g. 'data.json' or 'img/logo.png'"),
    }),
    // التنفيذ: حصر مسار الحفظ، جلب الرابط بحماية SSRF، ثم تدفق الملف إلى القرص.
    execute: async ({ url, filename }) => {
      let target: string;
      try {
        // حماية: منع الكتابة خارج مجلد العمل أو في مسارات حساسة.
        target = resolveWritablePath(cwd, filename);
      } catch (error) {
        return { error: error instanceof Error ? error.message : "Invalid filename" };
      }

      let response: Response;
      try {
        // حماية SSRF: fetchGuardedUrl يرفض العناوين الداخلية وغير الآمنة.
        response = await fetchGuardedUrl(url, {
          signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
          headers: { "User-Agent": "Mozilla/5.0 (BOB-CLI download_file)" },
        });
      } catch (error) {
        // معالجة الأخطاء: فشل الشبكة يعيد رسالة واضحة.
        return { error: error instanceof Error ? error.message : "Download failed" };
      }

      // معالجة الأخطاء: استجابة HTTP غير ناجحة أو جسم فارغ.
      if (!response.ok) return { error: `HTTP ${response.status} while downloading ${url}` };
      if (!response.body) return { error: "The server returned an empty response body" };

      // حماية من التنزيلات الضخمة: رفض الملف قبل بدء النقل عند تجاوز الحد.
      const declaredSize = Number(response.headers.get("content-length") || 0);
      if (declaredSize > MAX_DOWNLOAD_BYTES) {
        return {
          error: `File too large (${(declaredSize / 1e6).toFixed(1)}MB > ${MAX_DOWNLOAD_BYTES / 1e6}MB limit)`,
        };
      }

      await fs.mkdir(path.dirname(target), { recursive: true });

      // بثّ الملف إلى القرص مع سقف بايتات صارم بدلاً من تخزين 50MB في الذاكرة.
      let written = 0;
      const sizeGuard = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          written += chunk.length;
          if (written > MAX_DOWNLOAD_BYTES) {
            callback(new Error(`Download exceeds the ${MAX_DOWNLOAD_BYTES / 1e6}MB limit`));
            return;
          }
          callback(null, chunk);
        },
      });

      try {
        // يتوقع `Readable.fromWeb` نوع ReadableStream من node:stream/web؛
        // تعريف DOM-lib الذي يعيده `fetch` مطابق بنيوياً لكنه مختلف اسمياً.
        const webBody = response.body as unknown as Parameters<typeof Readable.fromWeb>[0];
        await pipeline(Readable.fromWeb(webBody), sizeGuard, createWriteStream(target));
      } catch (error) {
        // معالجة الأخطاء: حذف الملف الجزئي عند فشل التنزيل أو تجاوز الحجم.
        await fs.rm(target, { force: true });
        return { error: error instanceof Error ? error.message : "Failed to save the download" };
      }

      return {
        saved: true,
        path: path.relative(cwd, target),
        size: `${(written / 1024).toFixed(1)}KB`,
      };
    },
  });
}

/* ------------------------------------------------------------------ */
/*  read_file / write_file / list_files (قراءة/كتابة/سرد الملفات)      */
/* ------------------------------------------------------------------ */

// أداة قراءة ملف نصي من مجلد العمل مع حصر المسار ورفض الملفات الثنائية.
export function createReadFileTool(cwd: string = process.cwd()) {
  return tool({
    description: "Read a text file from the working directory (relative path). ALWAYS read a file before overwriting it, and re-read after writing to confirm.",
    // مخطط Zod لمدخلات القراءة: مسار ملف نسبي.
    inputSchema: z.object({
      path: z.string().describe("Relative file path you already listed or were given, e.g. 'src/index.js'"),
    }),
    // التنفيذ: حصر المسار، قراءة الملف كنص UTF-8، ثم تقليص المحتوى.
    execute: async ({ path: filePath }) => {
      let absolute: string;
      try {
        // حماية: منع قراءة ملفات خارج مجلد العمل.
        absolute = resolveJailedPath(cwd, filePath);
      } catch (error) {
        return { error: error instanceof Error ? error.message : "Invalid path" };
      }

      try {
        const raw = await fs.readFile(absolute, "utf-8");
        // حماية: رفض الملفات الثنائية بدلاً من إرسال بيانات غير قابلة للقراءة.
        if (raw.includes("\u0000")) {
          return { error: "Refusing to read a binary file as text" };
        }
        const result = truncate(raw, MAX_FILE_READ);
        return { path: filePath, content: result.text, truncated: result.truncated };
      } catch (error) {
        // معالجة الأخطاء: فشل القراءة يعيد رسالة واضحة للنموذج.
        return { error: error instanceof Error ? error.message : "Failed to read the file" };
      }
    },
  });
}

// أداة كتابة ملف: تنشئ ملفاً جديداً أو تستبدل محتواه بالكامل داخل مجلد العمل.
export function createWriteFileTool(cwd: string = process.cwd()) {
  return tool({
    description:
      "Create or overwrite a text file with COMPLETE content (relative path; parent folders auto-created). " +
      "Only write files you have read (or that are new). Never truncate with placeholders — always full content. " +
      "Secrets, .git and node_modules paths are refused.",
    // مخطط Zod لمدخلات الكتابة: مسار نسبي ومحتوى كامل محدود الحجم.
    inputSchema: z.object({
      path: z.string().describe("Relative file path to create (must be inside the working directory)"),
      content: z.string().max(MAX_FILE_WRITE).describe("FULL file content — complete, runnable, no TODOs or '...' sections"),
    }),
    // التنفيذ: حصر مسار الكتابة، إنشاء المجلدات الأب، ثم كتابة الملف.
    execute: async ({ path: filePath, content }) => {
      let absolute: string;
      try {
        // حماية: منع الكتابة خارج مجلد العمل أو في مسارات حساسة.
        absolute = resolveWritablePath(cwd, filePath);
      } catch (error) {
        return { error: error instanceof Error ? error.message : "Invalid path" };
      }

      try {
        await fs.mkdir(path.dirname(absolute), { recursive: true });
        await fs.writeFile(absolute, content, "utf-8");
        return { written: true, path: filePath, bytes: Buffer.byteLength(content, "utf8") };
      } catch (error) {
        // معالجة الأخطاء: فشل الكتابة يعيد رسالة واضحة للنموذج.
        return { error: error instanceof Error ? error.message : "Failed to write the file" };
      }
    },
  });
}

// أداة سرد الملفات: تعرض محتويات مجلد داخل المشروع مع حد أقصى للعناصر.
export function createListFilesTool(cwd: string = process.cwd()) {
  return tool({
    description:
      "List files and folders of the working project (default: root). " +
      "Call this FIRST for any code task — then read package.json and entry files before acting.",
    // مخطط Zod لمدخلات السرد: مجلد نسبي اختياري (الافتراضي جذر المشروع).
    inputSchema: z.object({
      path: z.string().optional().describe("Relative directory to list (default: '.')"),
    }),
    // التنفيذ: حصر المسار، قراءة عناصر المجلد، ثم تقييد عدد النتائج.
    execute: async ({ path: dirPath = "." }) => {
      let absolute: string;
      try {
        // حماية: السماح بجذر المشروع فقط ومنع الخروج إلى مسارات أعلى.
        absolute = resolveJailedPath(cwd, dirPath, { allowRoot: true });
      } catch (error) {
        return { error: error instanceof Error ? error.message : "Invalid path" };
      }

      try {
        const entries = await fs.readdir(absolute, { withFileTypes: true });
        // حد أقصى لعدد العناصر حفاظاً على حجم الاستجابة وسياق النموذج.
        const limited = entries.slice(0, MAX_LIST_ENTRIES);
        return {
          path: dirPath,
          entries: limited.map((entry) => ({
            name: entry.name,
            type: entry.isDirectory() ? "dir" : "file",
          })),
          truncated: entries.length > limited.length,
        };
      } catch (error) {
        // معالجة الأخطاء: فشل السرد يعيد رسالة واضحة للنموذج.
        return { error: error instanceof Error ? error.message : "Failed to list the directory" };
      }
    },
  });
}
/* ------------------------------------------------------------------ */
/*  edit_file (تعديل جزء من ملف)                                       */
/* ------------------------------------------------------------------ */

// أداة تعديل دقيقة: تستبدل نصاً موجوداً داخل ملف بدل إعادة كتابته بالكامل.
// هذا أخف وأأمن من write_file عند تعديل مشروع قائم: لا حاجة لإرسال الملف
// كله في السياق، وخطر كتابة محتوى ناقص أو خاطئ في أجزاء لم يُقصد تغييرها يزول.
export function createEditFileTool(cwd: string = process.cwd()) {
  return tool({
    description:
      "Edit a text file by replacing an exact snippet with new content (relative path). " +
      "PREFER this over write_file for modifications: read the file first, then pass the exact " +
      "old_string to replace. old_string must match uniquely unless replace_all is true. " +
      "Secrets, .git and node_modules paths are refused.",
    // مخطط Zod لمدخلات التعديل: مسار نسبي ونص قديم وجديد ودعم الاستبدال الشامل.
    inputSchema: z.object({
      path: z.string().describe("Relative file path to edit (must be inside the working directory)"),
      old_string: z.string().min(1).describe("Exact text to find — copy it verbatim from a recent read_file result"),
      new_string: z.string().describe("Replacement text (empty string deletes the snippet)"),
      replace_all: z.boolean().optional().describe("Replace every occurrence instead of failing on multiple matches"),
    }),
    // التنفيذ: حصر مسار الكتابة، قراءة الملف، التحقق من عدد التطابقات، ثم الكتابة.
    execute: async ({ path: filePath, old_string, new_string, replace_all }) => {
      let absolute: string;
      try {
        // حماية: نفس حصر write_file — لا تعديل خارج مجلد العمل أو في مسارات حساسة.
        absolute = resolveWritablePath(cwd, filePath);
      } catch (error) {
        return { error: error instanceof Error ? error.message : "Invalid path" };
      }

      let content: string;
      try {
        content = await fs.readFile(absolute, "utf-8");
        if (content.includes("\u0000")) {
          return { error: "Refusing to edit a binary file" };
        }
      } catch (error) {
        return { error: error instanceof Error ? error.message : "Failed to read the file" };
      }

      // عدّ التطابقات حرفياً: التطابق الصفري يعني نصاً قديماً غير متطابق،
      // وأكثر من تطابق بدون replace_all يعني غموضاً قد يعدّل المقطع الخطأ.
      const occurrences = content.split(old_string).length - 1;
      if (occurrences === 0) {
        return { error: "old_string not found — re-read the file and copy the exact text" };
      }
      if (occurrences > 1 && !replace_all) {
        return { error: `${occurrences} matches found — provide more surrounding context in old_string, or set replace_all: true` };
      }

      // split/join حرفي بالكامل، والدالة في replace تمنع تفسير $ في new_string
      // كأنماط استبدال خاصة ($&, $`...) التي قد تفسد الكود المستبدَل.
      const updated = replace_all
        ? content.split(old_string).join(new_string)
        : content.replace(old_string, () => new_string);

      try {
        await fs.writeFile(absolute, updated, "utf-8");
      } catch (error) {
        return { error: error instanceof Error ? error.message : "Failed to write the file" };
      }

      return {
        edited: true,
        path: filePath,
        replacements: replace_all ? occurrences : 1,
        bytes: Buffer.byteLength(updated, "utf8"),
      };
    },
  });
}
