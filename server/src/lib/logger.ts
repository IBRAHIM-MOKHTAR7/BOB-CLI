export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

function resolveLevel(): LogLevel {
  const configured = (process.env.LOG_LEVEL || "").toLowerCase();

  if (configured in LEVEL_WEIGHT) return configured as LogLevel;

  return process.env.NODE_ENV === "production" ? "info" : "debug";
}

export interface Logger {
  debug(message: string, ...args: unknown[]): void;
  info(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;

  child(scope: string): Logger;
}

function emit(level: Exclude<LogLevel, "silent">, scope: string, message: string, args: unknown[]): void {

  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[resolveLevel()]) return;

  const line = scope ? `[${scope}] ${message}` : message;

  const sink = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  sink(line, ...args);
}

export function createLogger(scope = ""): Logger {
  return {

    debug: (message, ...args) => emit("debug", scope, message, args),
    info: (message, ...args) => emit("info", scope, message, args),
    warn: (message, ...args) => emit("warn", scope, message, args),
    error: (message, ...args) => emit("error", scope, message, args),

    child: (childScope) => createLogger(scope ? `${scope}:${childScope}` : childScope),
  };
}

export const logger = createLogger();
