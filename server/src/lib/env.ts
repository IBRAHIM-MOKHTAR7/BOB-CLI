import "dotenv/config";

export type NodeEnv = "development" | "test" | "production";

export interface AppEnv {
  nodeEnv: NodeEnv;
  isProduction: boolean;
  port: number;

  clientAppUrl: string;

  trustedOrigins: string[];
  databaseUrl: string;
  betterAuthSecret: string;
  betterAuthUrl: string;
  githubClientId: string;
  githubClientSecret: string;

  allowedOrigins: string[];
}

const DEFAULT_PORT = 3005;
const DEFAULT_CLIENT_APP_URL = "http://localhost:3000";
const DEFAULT_AUTH_URL = "http://localhost:3005";

function readNodeEnv(): NodeEnv {
  const value = (process.env.NODE_ENV || "development").toLowerCase();

  if (value === "production" || value === "test") return value;
  return "development";
}

function readPort(): number {

  const raw = process.env["port"] ?? process.env.PORT;
  if (!raw) return DEFAULT_PORT;
  const parsed = Number.parseInt(raw, 10);

  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65_535) {
    throw new Error(`Invalid port "${raw}" — expected a number between 1 and 65535`);
  }
  return parsed;
}

function readUrl(name: string, fallback: string, nodeEnv: NodeEnv): string {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  try {
    const url = new URL(raw);

    if (nodeEnv === "production" && url.protocol !== "https:" && url.hostname !== "localhost") {
      console.warn(`[env] ${name} should use https in production (got ${url.protocol})`);
    }

    return url.origin;
  } catch {
    throw new Error(`[env] ${name} is not a valid URL: "${raw}"`);
  }
}

function validate(env: AppEnv): void {
  const problems: string[] = [];

  if (env.isProduction) {

    if (!env.databaseUrl) problems.push("DATABASE_URL is required in production");
    if (!env.betterAuthSecret) problems.push("BETTER_AUTH_SECRET is required in production");
    if (env.betterAuthSecret && env.betterAuthSecret.length < 32) {

      problems.push("BETTER_AUTH_SECRET must be at least 32 characters (openssl rand -base64 32)");
    }
    if (env.betterAuthSecret.includes("replace-me")) {

      problems.push("BETTER_AUTH_SECRET is still the placeholder value from .env.example");
    }
    if (!env.githubClientId || !env.githubClientSecret) {
      problems.push("GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET are required (CLI login uses GitHub)");
    }
  } else {

    if (!env.betterAuthSecret) {
      console.warn("[env] BETTER_AUTH_SECRET is unset — using an insecure development secret");
    }
    if (!env.databaseUrl) {
      console.warn("[env] DATABASE_URL is unset — database-backed routes will fail");
    }
  }

  if (problems.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n  - ${problems.join("\n  - ")}\n` +
      "See server/.env.example for the expected variables."
    );
  }
}

function loadEnv(): AppEnv {
  const nodeEnv = readNodeEnv();

  const clientAppUrl = readUrl("CLIENT_APP_URL", DEFAULT_CLIENT_APP_URL, nodeEnv);
  const betterAuthUrl = readUrl("BETTER_AUTH_URL", DEFAULT_AUTH_URL, nodeEnv);

  const extraOrigins = (process.env["EXTRA_TRUSTED_ORIGINS"] ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const appEnv: AppEnv = {
    nodeEnv,
    isProduction: nodeEnv === "production",
    port: readPort(),
    clientAppUrl,

    trustedOrigins: [
      clientAppUrl,
      "https://bob-cli-sigma.vercel.app",
      "https://*-ibrahim-mokhtar7s-projects.vercel.app",
      ...extraOrigins,
    ],

    databaseUrl: process.env["DATABASE_URL"]?.trim() ?? "",
    betterAuthSecret: process.env["BETTER_AUTH_SECRET"]?.trim() ?? "",
    betterAuthUrl,
    githubClientId: process.env["GITHUB_CLIENT_ID"]?.trim() ?? "",
    githubClientSecret: process.env["GITHUB_CLIENT_SECRET"]?.trim() ?? "",

    allowedOrigins: (process.env["ALLOWED_ORIGINS"] ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  };

  validate(appEnv);
  return appEnv;
}

export const env: AppEnv = loadEnv();

export function allOrigins(): string[] {
  return [...new Set([...env.trustedOrigins, ...env.allowedOrigins])];
}

function matchesOrigin(origin: string, pattern: string): boolean {
  if (!pattern.includes("*")) return origin === pattern;
  const expression = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, "[^/]*");
  return new RegExp(`^${expression}$`).test(origin);
}

export function isOriginAllowed(origin: string): boolean {
  return allOrigins().some((pattern) => matchesOrigin(origin, pattern));
}

export function betterAuthSecret(): string {
  return env.betterAuthSecret || "bob-cli-development-secret-do-not-use-in-production";
}
