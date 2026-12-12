#!/usr/bin/env node

import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SERVER_ROOT = path.resolve(__dirname, "..");

const SCHEMA_RELATIVE = "prisma/schema.prisma";

const SCHEMA_PATH = path.resolve(SERVER_ROOT, SCHEMA_RELATIVE);

const PRISMA_CLI = path.resolve(SERVER_ROOT, "node_modules/prisma/build/index.js");

const ENV_PATH = path.resolve(SERVER_ROOT, ".env");

if (process.env.BOB_SKIP_POSTINSTALL === "1") {
  console.log("[bob] BOB_SKIP_POSTINSTALL=1 — skipping `prisma generate`.");
  process.exit(0);
}

if (!existsSync(SCHEMA_PATH)) {
  console.log(
    `[bob] No ${SCHEMA_RELATIVE} in this install — skipping \`prisma generate\` (CLI-only install).`
  );
  process.exit(0);
}

if (existsSync(ENV_PATH)) {
  dotenv.config({ path: ENV_PATH });
}

if (!process.env.DATABASE_URL) {
  if (existsSync(ENV_PATH)) {
    console.error("[bob] DATABASE_URL is not set in server/.env — cannot run `prisma generate`.");
    console.error("[bob] Fill DATABASE_URL in server/.env, then run:");
    console.error("[bob]   npx prisma generate");
    process.exit(1);
  }

  console.log(
    "[bob] No server/.env and no DATABASE_URL — skipping `prisma generate` (CLI-only install)."
  );
  process.exit(0);
}

try {

  execFileSync(
    process.execPath,
    [PRISMA_CLI, "generate", "--schema", SCHEMA_PATH],
    { cwd: SERVER_ROOT, stdio: "inherit", env: process.env }
  );
} catch (error) {
  const detail = error instanceof Error ? error.message : String(error);
  console.warn(`[bob] \`prisma generate\` failed: ${detail}`);
  console.warn("[bob] Re-run it manually inside server/: npx prisma generate");
}
