import { getStoredToken, isTokenExpired, type StoredToken } from "../commands/auth/login.js";

import { resolveServerUrl } from "./user-config.js";

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);

    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }

  get isAuthError(): boolean {
    return this.status === 401 || this.status === 403;
  }
}

export interface ApiClientOptions {

  timeoutMs?: number;

  anonymous?: boolean;
}

interface ErrorEnvelope {
  error?: string;
  code?: string;
}

const DEFAULT_TIMEOUT_MS = 15_000;

let cachedServerUrl: string | null = null;

export function setBaseUrl(url: string): void {
  cachedServerUrl = url.replace(/\/+$/, "");
}

export async function getBaseUrl(): Promise<string> {
  if (cachedServerUrl) return cachedServerUrl;

  const resolved = ((await resolveServerUrl()) ?? "").replace(/\/+$/, "");
  cachedServerUrl = resolved;
  return resolved;
}

export async function requireToken(): Promise<StoredToken> {
  const token = await getStoredToken();
  if (!token?.access_token) {
    throw new ApiRequestError(401, "UNAUTHORIZED", "Not signed in. Run 'BOB login' first.");
  }
  if (await isTokenExpired(token)) {
    throw new ApiRequestError(401, "UNAUTHORIZED", "Your session expired — run 'BOB login' again.");
  }
  return token;
}

async function readError(response: Response): Promise<ApiRequestError> {
  let envelope: ErrorEnvelope = {};
  try {
    envelope = (await response.json()) as ErrorEnvelope;
  } catch {

  }
  return new ApiRequestError(
    response.status,
    envelope.code ?? "HTTP_ERROR",
    envelope.error ?? `Request failed (HTTP ${response.status})`
  );
}

export interface RequestOptions extends ApiClientOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;

  query?: Record<string, string | number | undefined>;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const baseUrl = await getBaseUrl();

  const url = new URL(`${baseUrl}${path.startsWith("/") ? path : `/${path}`}`);

  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }

  const headers: Record<string, string> = { Accept: "application/json" };

  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  if (!options.anonymous) {
    const token = await requireToken();
    headers.Authorization = `Bearer ${token.access_token}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),

      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (error) {

    const isTimeout = error instanceof Error && error.name === "TimeoutError";
    throw new ApiRequestError(
      0,
      isTimeout ? "TIMEOUT" : "NETWORK",
      isTimeout
        ? `The server at ${baseUrl} did not respond in time.`
        : `Cannot reach the server at ${baseUrl}. Is it running?`
    );
  }

  if (!response.ok) throw await readError(response);

  if (response.status === 204) return undefined as T;

  try {
    return (await response.json()) as T;
  } catch {

    throw new ApiRequestError(
      response.status,
      "INVALID_RESPONSE",
      "The server returned a malformed JSON response."
    );
  }
}
