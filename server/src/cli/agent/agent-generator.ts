import fs from "node:fs/promises";
import path from "node:path";

import chalk from "chalk";
import yoctoSpinner from "yocto-spinner";
import { z, type ZodType } from "zod";

import { resolveWritablePath } from "../../lib/safe-path.js";
import { logger } from "../../lib/logger.js";
import { truncate } from "../../lib/text-sanitizer.js";

const log = logger.child("agent");

const MAX_SETUP_CMD_LEN = 500;
const MAX_FILE_PATH_LEN = 500;
const MAX_FILE_CONTENT_LEN = 5_000_000;
const MAX_FOLDER_NAME_LEN = 64;
const MAX_DESC_LEN = 200;
const MAX_SETUP_COMMANDS = 10;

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

type ApplicationOutput = z.infer<typeof ApplicationSchema>;

export interface AIServiceLike {
  generateStructured<T>(
    schema: ZodType<T>,
    prompt: string,
    options?: { onStatus?: (message: string) => void }
  ): Promise<T>;
}

export interface GenerationResult {
  folderName: string;
  appDir: string;
  files: string[];
  commands: string[];
  success: boolean;
}

function printSystem(message: string): void {
  process.stdout.write(`${message}\n`);
}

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

async function createApplicationFiles(
  baseDir: string,
  folderName: string,
  files: ApplicationOutput["files"]
): Promise<string> {

  const appDir = resolveWritablePath(baseDir, folderName);
  await fs.mkdir(appDir, { recursive: true });
  printSystem(chalk.cyan(`\n📁 Created directory: ${folderName}/`));

  for (const file of files) {

    const absoluteFilePath = resolveWritablePath(appDir, file.path);
    await fs.mkdir(path.dirname(absoluteFilePath), { recursive: true });
    await fs.writeFile(absoluteFilePath, file.content, "utf8");
    printSystem(chalk.green(`  ✓ ${file.path}`));
  }

  return appDir;
}

export async function generateApplication(
  prompt: string,
  aiService: AIServiceLike,
  cwd: string = process.cwd()
): Promise<GenerationResult> {
  try {
    printSystem(chalk.cyan("\n🤖 Agent Mode: Generating your application...\n"));
    printSystem(chalk.gray(`Request: ${truncate(prompt, MAX_DESC_LEN).text}\n`));

    const spinner = yoctoSpinner({
      text: "AI is generating your application...",
      color: "magenta",
    }).start();

    let application: ApplicationOutput;
    try {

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

          onStatus: (message) => printSystem(chalk.gray(`\n${message}`)),
        }
      );
    } finally {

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

    log.error(
      `Agent generation failed: ${error instanceof Error ? error.message : String(error)}`
    );
    throw error;
  }
}
