import type { ModelMessage } from "ai";

export type MessageContent = string | Record<string, unknown> | unknown[];

export function serializeContent(content: MessageContent): string {

  return typeof content === "string" ? content : JSON.stringify(content);
}

export function parseStoredContent(stored: string): MessageContent {
  const trimmed = stored.trim();

  const looksStructured =
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"));
  if (!looksStructured) return stored;

  try {
    const parsed: unknown = JSON.parse(trimmed);

    if (typeof parsed === "object" && parsed !== null) return parsed as MessageContent;
    return stored;
  } catch {

    return stored;
  }
}

export function contentToText(content: MessageContent): string {
  if (typeof content === "string") return content;
  try {
    return JSON.stringify(content);
  } catch {

    return String(content);
  }
}

const PROMPT_ROLES = new Set<ModelMessage["role"]>(["user", "assistant", "system"]);

export function toModelMessages(
  messages: Array<{ role: string; content: MessageContent }>
): ModelMessage[] {
  const result: ModelMessage[] = [];

  for (const message of messages) {
    if (!PROMPT_ROLES.has(message.role as ModelMessage["role"])) continue;
    result.push({
      role: message.role as "user" | "assistant" | "system",

      content: contentToText(message.content),
    });
  }
  return result;
}
