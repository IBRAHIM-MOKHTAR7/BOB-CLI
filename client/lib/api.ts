import { clientEnv } from "@/lib/env";

const API_URL = clientEnv().apiUrl;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);

    this.name = "ApiError";
  }
}

export type ConversationMode = "chat" | "agent" | "plan";

export type MessageContent = string | Record<string, unknown> | unknown[] | null;

export interface MessageRecord {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "system" | "tool";
  content: MessageContent;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  title: string | null;
  mode: ConversationMode;
  createdAt: string;
  updatedAt: string;
  messages: MessageRecord[];
}

export interface ConversationDetail {
  id: string;
  title: string | null;
  mode: ConversationMode;
  createdAt: string;
  updatedAt: string;
  messages?: MessageRecord[];
}

export interface SessionRecord {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,

    credentials: "include",

    cache: "no-store",
    headers: {
      "Content-Type": "application/json",

      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(
      response.status,
      body?.error || body?.message || `Request failed (${response.status})`,
    );
  }

  return (await response.json()) as T;
}

export function listConversations() {
  return apiFetch<{ conversations: ConversationSummary[] }>("/api/conversations");
}

export function getConversation(id: string) {
  return apiFetch<{ conversation: ConversationDetail & { messages: MessageRecord[] } }>(
    `/api/conversations/${encodeURIComponent(id)}`,
  );
}

export function deleteConversation(id: string) {
  return apiFetch<{ deleted: number }>(
    `/api/conversations/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function listSessions() {
  return apiFetch<{ sessions: SessionRecord[] }>("/api/sessions");
}

export function revokeSession(id: string) {
  return apiFetch<{ revoked: boolean }>(
    `/api/sessions/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function messageText(content: unknown, role?: string): string {

  if (role === "user" && typeof content === "string") return content;

  if (typeof content !== "string") {
    if (content === null || content === undefined) return "";
    try {
      return JSON.stringify(content);
    } catch {
      return String(content);
    }
  }

  const trimmed = content.trim();

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === "string") return parsed;

      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const candidate =
          (parsed as Record<string, unknown>).text ??
          (parsed as Record<string, unknown>).content ??
          (parsed as Record<string, unknown>).message;
        if (typeof candidate === "string") return candidate;
      }
    } catch {

    }
  }

  return content;
}

export function truncate(value: string, max = 140): string {

  const collapsed = value.replace(/\s+/g, " ").trim();
  if (collapsed.length <= max) return collapsed;

  return `${collapsed.slice(0, max).trimEnd()}…`;
}
