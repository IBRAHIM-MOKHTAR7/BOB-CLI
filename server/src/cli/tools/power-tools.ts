import { tool } from "ai";
import { z } from "zod";

import { exec, execFile, type ExecOptions } from "node:child_process";
import { promisify } from "node:util";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

import chalk from "chalk";
import { confirm, isCancel } from "@clack/prompts";

import { resolveJailedPath, resolveWritablePath } from "../../lib/safe-path.js";
import { analyzeShellCommand, parseArgv, type ShellAnalysis } from "../../lib/shell-command-guard.js";
import { sanitizeTerminalOutput, truncate } from "../../lib/text-sanitizer.js";
import { fetchGuardedUrl } from "../../lib/ssrf-guard.js";
import { logger } from "../../lib/logger.js";

const execAsync = promisify(exec);
const log = logger.child("tools");

const MAX_TERMINAL_OUTPUT = 10_000;
const MAX_FILE_READ = 20_000;
const MAX_FILE_WRITE = 1_000_000;
const MAX_LIST_ENTRIES = 500;
const MAX_COMMAND_LENGTH = 2_000;
const TERMINAL_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024;

interface ExecFailure extends Error {
  killed?: boolean;
  code?: number | string | null;
  stdout?: string | Buffer;
  stderr?: string | Buffer;
}

function isExecFailure(error: unknown): error is ExecFailure {
  return error instanceof Error;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function tryResolvePath(
  resolver: () => string,
  fallback: string = "Invalid path"
): { ok: true; path: string } | { ok: false; error: string } {
  try {
    return { ok: true, path: resolver() };
  } catch (error) {
    return { ok: false, error: errorMessage(error, fallback) };
  }
}

async function readUtf8TextFile(
  absolutePath: string,
  binaryError: string
): Promise<{ ok: true; content: string } | { ok: false; error: string }> {
  try {
    const raw = await fs.readFile(absolutePath, "utf-8");
    if (raw.includes("\u0000")) {
      return { ok: false, error: binaryError };
    }
    return { ok: true, content: raw };
  } catch (error) {
    return { ok: false, error: errorMessage(error, "Failed to read the file") };
  }
}

function toText(value: string | Buffer | undefined): string {
  if (typeof value === "string") return value;
  if (Buffer.isBuffer(value)) return value.toString("utf8");
  return "";
}

const SECRET_ENV_PATTERN =
  /(^|_)(KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIALS?)(_|$)|DATABASE_URL|CONNECTION_STRING/i;

function buildChildEnv(): NodeJS.ProcessEnv {
  if (process.env["BOB_TERMINAL_ALLOW_ENV"] === "true") return process.env;

  const env: NodeJS.ProcessEnv = {};
  let stripped = 0;
  for (const [key, value] of Object.entries(process.env)) {

    if (SECRET_ENV_PATTERN.test(key)) {
      stripped += 1;
      continue;
    }
    env[key] = value;
  }
  if (stripped > 0) log.debug(`Hid ${stripped} secret env var(s) from the child process`);
  return env;
}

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

async function approveCommand(
  command: string,
  workDir: string,
  analysis: ShellAnalysis
): Promise<boolean> {

  console.log("\n" + chalk.yellow.bold("⚠️  The AI wants to run this command on YOUR machine:"));
  console.log(chalk.cyan(`   ${sanitizeTerminalOutput(command)}`));
  console.log(chalk.gray(`   cwd: ${workDir}`));
  console.log(chalk.gray(`   risk: ${analysis.reason}\n`));

  const answer = await confirm({ message: "Allow execution?", initialValue: false });

  if (isCancel(answer) || !answer) {
    console.log(chalk.red("    Denied by user.\n"));
    return false;
  }
  console.log(chalk.green("   ✓ Approved.\n"));
  return true;
}

export function createTerminalTool(cwd: string = process.cwd()) {
  return tool({
    description:
      "Run ONE shell command on the user's machine (build, test, git, installs, inspection). " +
      "The user sees the command and must approve it before it runs — a denied command means: explain and offer an alternative, do not retry silently. " +
      "Prefer single non-interactive commands ('npm test', 'git status'). Never propose destructive commands. Output is truncated, so prefer focused commands.",

    inputSchema: z.object({
      command: z.string().max(MAX_COMMAND_LENGTH).describe("Single non-interactive shell command (no chained destructive ops)"),
      cwd: z
        .string()
        .optional()
        .describe("Optional working directory (relative to the project root)"),
    }),

    execute: async ({ command, cwd: subCwd }) => {
      const resolvedCwd = tryResolvePath(
        () => (subCwd ? resolveJailedPath(cwd, subCwd, { allowRoot: true }) : path.resolve(cwd)),
        "Invalid working directory"
      );
      if (!resolvedCwd.ok) return { error: resolvedCwd.error };
      const workDir = resolvedCwd.path;

      const analysis = analyzeShellCommand(command);

      if (analysis.risk === "fatal") {
        log.warn(`Refused command (${analysis.reason}): ${command}`);
        return { refused: true, reason: `REFUSED: ${analysis.reason}.` };
      }

      const approved = await approveCommand(command, workDir, analysis);
      if (!approved) return { denied: true, message: "User denied execution." };

      const options: ExecOptions = {
        cwd: workDir,
        timeout: TERMINAL_TIMEOUT_MS,
        maxBuffer: 1024 * 1024,
        windowsHide: true,
        env: buildChildEnv(),
      };

      const argv = analysis.shellFree ? parseArgv(command) : null;
      const useShellFree = argv !== null && process.platform !== "win32";

      try {
        const { stdout, stderr } = useShellFree
          ? await runWithoutShell(argv[0]!, argv.slice(1), options)
          : await execAsync(command, { ...options, encoding: "utf8" });

        return {
          stdout: truncate(sanitizeTerminalOutput(stdout), MAX_TERMINAL_OUTPUT).text,
          stderr: truncate(sanitizeTerminalOutput(stderr), MAX_TERMINAL_OUTPUT).text,
          cwd: workDir,

          executionMode: useShellFree ? "argv" : "shell",
        };
      } catch (error) {

        if (!isExecFailure(error)) {
          return { error: "Command failed with an unknown error" };
        }
        const stdout = truncate(sanitizeTerminalOutput(toText(error.stdout)), MAX_TERMINAL_OUTPUT).text;
        const stderr = truncate(sanitizeTerminalOutput(toText(error.stderr)), MAX_TERMINAL_OUTPUT).text;

        if (error.killed) {
          return { error: `Command timed out after ${TERMINAL_TIMEOUT_MS / 1000}s`, stdout, stderr };
        }
        return { error: error.message, exitCode: error.code ?? null, stdout, stderr };
      }
    },
  });
}

export function createDownloadFileTool(cwd: string = process.cwd()) {
  return tool({
    description:
      "Download a file from a public URL and save it inside the working directory. " +
      "Max size 50MB. The filename must be relative (no absolute paths) and cannot " +
      "target secrets, .git or node_modules.",

    inputSchema: z.object({
      url: z.string().url().describe("Direct URL of the file to download"),
      filename: z
        .string()
        .describe("Relative filename to save as, e.g. 'data.json' or 'img/logo.png'"),
    }),

    execute: async ({ url, filename }) => {
      const resolvedTarget = tryResolvePath(
        () => resolveWritablePath(cwd, filename),
        "Invalid filename"
      );
      if (!resolvedTarget.ok) return { error: resolvedTarget.error };
      const target = resolvedTarget.path;

      let response: Response;
      try {
        response = await fetchGuardedUrl(url, {
          signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
          headers: { "User-Agent": "Mozilla/5.0 (BOB-CLI download_file)" },
        });
      } catch (error) {
        return { error: errorMessage(error, "Download failed") };
      }

      if (!response.ok) return { error: `HTTP ${response.status} while downloading ${url}` };
      if (!response.body) return { error: "The server returned an empty response body" };

      const declaredSize = Number(response.headers.get("content-length") || 0);
      if (declaredSize > MAX_DOWNLOAD_BYTES) {
        return {
          error: `File too large (${(declaredSize / 1e6).toFixed(1)}MB > ${MAX_DOWNLOAD_BYTES / 1e6}MB limit)`,
        };
      }

      await fs.mkdir(path.dirname(target), { recursive: true });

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

        const webBody = response.body as unknown as Parameters<typeof Readable.fromWeb>[0];
        await pipeline(Readable.fromWeb(webBody), sizeGuard, createWriteStream(target));
      } catch (error) {
        await fs.rm(target, { force: true });
        return { error: errorMessage(error, "Failed to save the download") };
      }

      return {
        saved: true,
        path: path.relative(cwd, target),
        size: `${(written / 1024).toFixed(1)}KB`,
      };
    },
  });
}

export function createReadFileTool(cwd: string = process.cwd()) {
  return tool({
    description: "Read a text file from the working directory (relative path). ALWAYS read a file before overwriting it, and re-read after writing to confirm.",

    inputSchema: z.object({
      path: z.string().describe("Relative file path you already listed or were given, e.g. 'src/index.js'"),
    }),

    execute: async ({ path: filePath }) => {
      const resolved = tryResolvePath(() => resolveJailedPath(cwd, filePath));
      if (!resolved.ok) return { error: resolved.error };

      const readResult = await readUtf8TextFile(
        resolved.path,
        "Refusing to read a binary file as text"
      );
      if (!readResult.ok) return { error: readResult.error };

      const result = truncate(readResult.content, MAX_FILE_READ);
      return { path: filePath, content: result.text, truncated: result.truncated };
    },
  });
}

export function createWriteFileTool(cwd: string = process.cwd()) {
  return tool({
    description:
      "Create or overwrite a text file with COMPLETE content (relative path; parent folders auto-created). " +
      "Only write files you have read (or that are new). Never truncate with placeholders — always full content. " +
      "Secrets, .git and node_modules paths are refused.",

    inputSchema: z.object({
      path: z.string().describe("Relative file path to create (must be inside the working directory)"),
      content: z.string().max(MAX_FILE_WRITE).describe("FULL file content — complete, runnable, no TODOs or '...' sections"),
    }),

    execute: async ({ path: filePath, content }) => {
      const resolved = tryResolvePath(() => resolveWritablePath(cwd, filePath));
      if (!resolved.ok) return { error: resolved.error };

      try {
        await fs.mkdir(path.dirname(resolved.path), { recursive: true });
        await fs.writeFile(resolved.path, content, "utf-8");
        return { written: true, path: filePath, bytes: Buffer.byteLength(content, "utf8") };
      } catch (error) {
        return { error: errorMessage(error, "Failed to write the file") };
      }
    },
  });
}

export function createListFilesTool(cwd: string = process.cwd()) {
  return tool({
    description:
      "List files and folders of the working project (default: root). " +
      "Call this FIRST for any code task — then read package.json and entry files before acting.",

    inputSchema: z.object({
      path: z.string().optional().describe("Relative directory to list (default: '.')"),
    }),

    execute: async ({ path: dirPath = "." }) => {
      const resolved = tryResolvePath(() => resolveJailedPath(cwd, dirPath, { allowRoot: true }));
      if (!resolved.ok) return { error: resolved.error };

      try {
        const entries = await fs.readdir(resolved.path, { withFileTypes: true });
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
        return { error: errorMessage(error, "Failed to list the directory") };
      }
    },
  });
}

export function createEditFileTool(cwd: string = process.cwd()) {
  return tool({
    description:
      "Edit a text file by replacing an exact snippet with new content (relative path). " +
      "PREFER this over write_file for modifications: read the file first, then pass the exact " +
      "old_string to replace. old_string must match uniquely unless replace_all is true. " +
      "Secrets, .git and node_modules paths are refused.",

    inputSchema: z.object({
      path: z.string().describe("Relative file path to edit (must be inside the working directory)"),
      old_string: z.string().min(1).describe("Exact text to find — copy it verbatim from a recent read_file result"),
      new_string: z.string().describe("Replacement text (empty string deletes the snippet)"),
      replace_all: z.boolean().optional().describe("Replace every occurrence instead of failing on multiple matches"),
    }),

    execute: async ({ path: filePath, old_string, new_string, replace_all }) => {
      const resolved = tryResolvePath(() => resolveWritablePath(cwd, filePath));
      if (!resolved.ok) return { error: resolved.error };

      const readResult = await readUtf8TextFile(
        resolved.path,
        "Refusing to edit a binary file"
      );
      if (!readResult.ok) return { error: readResult.error };
      const content = readResult.content;

      const occurrences = content.split(old_string).length - 1;
      if (occurrences === 0) {
        return { error: "old_string not found — re-read the file and copy the exact text" };
      }
      if (occurrences > 1 && !replace_all) {
        return { error: `${occurrences} matches found — provide more surrounding context in old_string, or set replace_all: true` };
      }

      const updated = replace_all
        ? content.split(old_string).join(new_string)
        : content.replace(old_string, () => new_string);

      try {
        await fs.writeFile(resolved.path, updated, "utf-8");
      } catch (error) {
        return { error: errorMessage(error, "Failed to write the file") };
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
