export interface ClientEnv {

  appUrl: string;

  apiUrl: string;
}

const DEFAULT_APP_URL = "http://localhost:3000";
const DEFAULT_API_URL = "http://localhost:3005";
const PRODUCTION_APP_URL = "https://bob-cli-sigma.vercel.app";
const PRODUCTION_API_URL = "https://bob-cli-u2xl.vercel.app";

function readOrigin(envVar: string, fallback: string): string {
  const raw = process.env[envVar]?.trim();
  if (!raw) return fallback;
  try {

    const url = new URL(raw);
    return url.origin;
  } catch {
    throw new Error(
      `Invalid ${envVar}="${raw}" — must be an absolute URL like https://example.com`
    );
  }
}

let cache: ClientEnv | null = null;

export function clientEnv(): ClientEnv {
  if (cache) return cache;

  const production = process.env.NODE_ENV === "production";
  let appUrl = readOrigin(
    "NEXT_PUBLIC_APP_URL",
    production ? PRODUCTION_APP_URL : DEFAULT_APP_URL
  );
  let apiUrl = readOrigin(
    "NEXT_PUBLIC_AUTH_SERVER_URL",
    production ? PRODUCTION_API_URL : DEFAULT_API_URL
  );

  if (typeof window !== "undefined") {
    const hostname = window.location.hostname;
    const deployed = hostname !== "localhost" && hostname !== "127.0.0.1";

    if (deployed) {
      if (new URL(appUrl).hostname === "localhost") {
        appUrl = PRODUCTION_APP_URL;
      }
      if (new URL(apiUrl).hostname === "localhost") {
        apiUrl = PRODUCTION_API_URL;
      }
    }
  }

  cache = { appUrl, apiUrl };
  return cache;
}

if (process.env.NODE_ENV !== "production") {

  try {
    clientEnv();
  } catch (error) {
    console.error(
      `[env] ${error instanceof Error ? error.message : String(error)}\n` +
        "Copy client/.env.example to .env.local and set the required variables."
    );
  }
}
