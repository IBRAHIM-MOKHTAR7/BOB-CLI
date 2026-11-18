// ملف إعدادات وضع الوكيل (Agent Mode): يطلب من النموذج اللغوي مواصفات تطبيق كامل،
// يتحقق من بنيتها عبر Zod، ثم يكتب الملفات المولّدة على القرص داخل مسار آمن
// ويعرض شجرة المشروع وأوامر التشغيل. أهمية الملف: يحوّل مخرجات النموذج النصية
// إلى مشروع فعلي قابل للتشغيل على جهاز المستخدم، مع حدود أمان واضحة.

// استيراد أدوات النظام للتعامل مع الملفات والمسارات.
import fs from "node:fs/promises";
import path from "node:path";
// استيراد مكتبات الطرف الثالث: تلوين الطرفية، مؤشر التحميل، والتحقق من المخططات.
import chalk from "chalk";
import yoctoSpinner from "yocto-spinner";
import { z, type ZodType } from "zod";
// استيراد أدوات المشروع الداخلية: حماية المسارات، التسجيل، وتنظيف النصوص.
import { resolveWritablePath } from "../lib/safe-path.js";
import { logger } from "../lib/logger.js";
import { truncate } from "../lib/text-sanitizer.js";

// سجل خاص بوحدة الوكيل، لتتبع الأخطاء والعمليات دون خلطها بسجلات بقية الوحدات.
const log = logger.child("agent");

// حدود قصوى تمنع النموذج من كتابة أوامر أو مسارات أو محتوى غير محدود الحجم إلى القرص.
const MAX_SETUP_CMD_LEN = 500;
const MAX_FILE_PATH_LEN = 500;
const MAX_FILE_CONTENT_LEN = 5_000_000;
const MAX_FOLDER_NAME_LEN = 64;
const MAX_DESC_LEN = 200;
const MAX_SETUP_COMMANDS = 10;

/**
 * مخطط Zod لتوليد تطبيق منظم.
 * تحدّ حدود الأحجام من انفلات النموذج وكتابة حمولات ضخمة بلا سقف إلى القرص.
 * أوصاف الحقول بمستوى التعليمات: ترسلها generateObject() إلى النموذج، لذا
 * يعيد كل وصف تذكيره بمعيار الجودة (بلا عناصر نائبة، قابل للتشغيل، تسمية
 * متسقة) عند نقطة القرار نفسها.
 */
const ApplicationSchema = z.object({
  folderName: z
    .string()
    .min(1)
    .max(MAX_FOLDER_NAME_LEN)
    .regex(/^[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?$/, "Must be a kebab-case relative path")
    .describe("Kebab-case project folder (e.g. 'todo-app'). Relative only, forward slashes, no absolute paths."),
  description: z.string().max(MAX_DESC_LEN).describe("One or two sentences: what the app does and the stack chosen."),
  files: z
    .array(
      z.object({
        path: z.string().min(1).max(MAX_FILE_PATH_LEN).describe("Relative POSIX path (e.g. 'src/index.ts'). Must match every import exactly — no invented paths."),
        content: z.string().min(1).max(MAX_FILE_CONTENT_LEN).describe("COMPLETE runnable file content. No TODOs, no placeholders, no truncated sections. Typed, commented, with error handling."),
      })
    )
    .min(1)
    .describe("Every file the app needs to run: entry point, sources, styles, README.md, package.json + configs when Node is used."),
  setupCommands: z
    .array(z.string().max(MAX_SETUP_CMD_LEN).describe("One non-interactive run command, e.g. 'cd <folder> && npm install && npm run dev'. No destructive or deploy commands."))
    .max(MAX_SETUP_COMMANDS)
    .describe("Minimal ordered commands that take the project from files to running. Empty only for pure static pages opened directly."),
});

// نوع مخرجات المخطط، مستنبط تلقائياً من ApplicationSchema لضمان تطابق الأنواع.
type ApplicationOutput = z.infer<typeof ApplicationSchema>;

/**
 * عقد بسيط: وضع الوكيل يحتاج فقط إلى التوليد المنظم من AIService.
 *
 * ليس `{ model: LanguageModel }` عمداً. فخاصية `AIService.model` خاصة (private)،
 * وطلبها كان يجبر كل مستدعٍ على استخدام `as any` ويدفع وضع الوكيل إلى استدعاء
 * AI SDK مباشرةً — متجاوزاً ميزانية إعادة المحاولة وتنسيق الأخطاء في
 * `AIService.generateStructured()`.
 */
export interface AIServiceLike {
  generateStructured<T>(
    schema: ZodType<T>,
    prompt: string,
    options?: { onStatus?: (message: string) => void }
  ): Promise<T>;
}

// نتيجة عملية التوليد: بيانات المشروع الذي أُنشئ فعلياً، وتُعاد إلى من يستدعي الدالة.
export interface GenerationResult {
  folderName: string;
  appDir: string;
  files: string[];
  commands: string[];
  success: boolean;
}

// كتابة سطر واحد إلى stdout (يتجنب تداخل console.log في الاختبارات).
function printSystem(message: string): void {
  process.stdout.write(`${message}\n`);
}

// عرض شجرة مختصرة للملفات التي أنتجها النموذج، مجمّعة حسب المجلد.
function displayFileTree(files: ApplicationOutput["files"], folderName: string): void {
  printSystem(chalk.cyan("\n📂 Project Structure:"));
  printSystem(chalk.white(`${folderName}/`));

  const filesByDir: Record<string, string[]> = {};
  for (const file of files) {
    const parts = file.path.split("/");
    const dir = parts.length > 1 ? parts.slice(0, -1).join("/") : "";
    if (!filesByDir[dir]) filesByDir[dir] = [];
    filesByDir[dir].push(parts[parts.length - 1]!);
  }

  for (const dir of Object.keys(filesByDir).sort()) {
    if (dir) {
      printSystem(chalk.white(`├── ${dir}/`));
      for (const file of filesByDir[dir]!) {
        printSystem(chalk.white(`│   └── ${file}`));
      }
    } else {
      for (const file of filesByDir[dir]!) {
        printSystem(chalk.white(`├── ${file}`));
      }
    }
  }
}

/**
 * كتابة الملفات المولّدة إلى القرص داخل حدود `baseDir` الآمنة.
 * تعيد `resolveWritablePath` استخدام الحماية نفسها الموجودة في أداة write_file:
 * فلا يمكن لمخرجات النموذج الخروج من مجلد العمل أو لمس secrets أو .git أو node_modules.
 */
async function createApplicationFiles(
  baseDir: string,
  folderName: string,
  files: ApplicationOutput["files"]
): Promise<string> {
  // حماية أمنية: التحقق من اسم المجلد وحصره داخل baseDir قبل إنشائه.
  const appDir = resolveWritablePath(baseDir, folderName);
  await fs.mkdir(appDir, { recursive: true });
  printSystem(chalk.cyan(`\n📁 Created directory: ${folderName}/`));

  for (const file of files) {
    // حماية أمنية: كل مسار ملف يمر عبر resolveWritablePath لمنع الهروب من مجلد التطبيق.
    const absoluteFilePath = resolveWritablePath(appDir, file.path);
    await fs.mkdir(path.dirname(absoluteFilePath), { recursive: true });
    await fs.writeFile(absoluteFilePath, file.content, "utf8");
    printSystem(chalk.green(`  ✓ ${file.path}`));
  }

  return appDir;
}

/**
 * وضع الوكيل: يطلب من النموذج اللغوي مواصفات تطبيق كامل، ثم يكتب الملفات
 * إلى مجلد العمل (داخل حدود آمنة)، ويطبع أوامر الخطوات التالية.
 */
export async function generateApplication(
  prompt: string,
  aiService: AIServiceLike,
  cwd: string = process.cwd()
): Promise<GenerationResult> {
  try {
    printSystem(chalk.cyan("\n🤖 Agent Mode: Generating your application...\n"));
    printSystem(chalk.gray(`Request: ${truncate(prompt, MAX_DESC_LEN).text}\n`));

    // مؤشر تحميل مرئي أثناء انتظار استجابة النموذج.
    const spinner = yoctoSpinner({
      text: "AI is generating your application...",
      color: "magenta",
    }).start();

    let application: ApplicationOutput;
    try {
      // يمر الطلب عبر AIService (وليس AI SDK مباشرةً) ليتشارك وضع الوكيل مع
      // وضع الخطة (Plan Mode) ميزانية إعادة المحاولة وتنسيق الأخطاء. النص المرسل
      // هو مواصفات الجودة الكاملة التي يبنيها buildAgentGenerationPrompt()
      // في جهة المستدعي — أما قائمة التحقق القصيرة أدناه فهي تذكير أخير
      // يبقى بجوار المخطط.
      application = await aiService.generateStructured(
        ApplicationSchema,
        [
          prompt,
          "",
          "FINAL CHECK BEFORE ANSWERING:",
          "- Every file listed is COMPLETE and runnable (no TODO/placeholder).",
          "- Imports match real file paths; package.json has real versions + scripts.",
          "- README explains how to run; setupCommands are ordered and non-interactive.",
        ].join("\n"),
        {
          // إبلاغ المستخدم عند تحوّل BOB إلى نموذج آخر أثناء الطلب
          // (مثلاً عندما يرد النموذج الأساسي بالخطأ 503 "high demand").
          onStatus: (message) => printSystem(chalk.gray(`\n${message}`)),
        }
      );
    } finally {
      // إيقاف المؤشر في كل الحالات، سواء نجح التوليد أو فشل.
      spinner.stop();
    }

    printSystem(chalk.green(`\n✅ Generated: ${application.folderName}\n`));
    printSystem(chalk.gray(`Description: ${truncate(application.description, 200).text}\n`));
    printSystem(chalk.green(`Files: ${application.files.length}\n`));

    displayFileTree(application.files, application.folderName);

    printSystem(chalk.cyan("\n📝 Creating files...\n"));
    const appDir = await createApplicationFiles(cwd, application.folderName, application.files);

    printSystem(chalk.green.bold("\n✨ Application created successfully!\n"));
    printSystem(chalk.cyan(`📁 Location: ${chalk.bold(appDir)}\n`));

    if (application.setupCommands.length > 0) {
      printSystem(chalk.cyan("📋 Next Steps:\n"));
      printSystem(chalk.white("```bash"));
      for (const cmd of application.setupCommands) {
        printSystem(chalk.white(truncate(cmd, MAX_SETUP_CMD_LEN).text));
      }
      printSystem(chalk.white("```\n"));
    } else {
      printSystem(chalk.yellow("ℹ️  No setup commands provided\n"));
    }

    return {
      folderName: application.folderName,
      appDir,
      files: application.files.map((f) => f.path),
      commands: application.setupCommands,
      success: true,
    };
  } catch (error: unknown) {
    // حلقة الوكيل هي التي تعرض صندوق الخطأ وتقترح إعادة المحاولة، لذا نكتفي
    // بالتسجيل هنا — الطباعة في المكانين كانت تكرر الرسالة على الشاشة.
    log.error(
      `Agent generation failed: ${error instanceof Error ? error.message : String(error)}`
    );
    throw error;
  }
}