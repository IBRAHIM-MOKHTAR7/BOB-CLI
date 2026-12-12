import chalk from "chalk";
import boxen from "boxen";

import yoctoSpinner from "yocto-spinner";

import { chatService } from "./chat-session.js";

import { apiRequest } from "../lib/api-client.js";

import { renderMarkdown } from "./markdown.js";

import type { CliConversation, StoredMessage } from "./types.js";

export interface CliUser {

  id: string;

  name?: string | null;

  email?: string | null;
}

interface MeResponse {
  user?: CliUser;
}

export async function requireAuthenticatedUser(): Promise<CliUser> {

  const spinner = yoctoSpinner({ text: "Authenticating..." }).start();

  try {
    const body = await apiRequest<MeResponse>("/api/me", { timeoutMs: 10_000 });

    if (!body.user?.id) {
      spinner.error("Unexpected identity response");
      throw new Error("The server did not return a user. Run 'BOB login'.");
    }

    spinner.success(`Welcome back, ${body.user.name || body.user.email || "there"}!`);
    return body.user;
  } catch (error) {

    if (spinner.isSpinning) spinner.error("Could not reach the server");
    throw error;
  }
}

export interface ConversationHeaderOptions {

  title: string;

  borderColor: string;

  activeTools: string[];
}

export async function openConversation(
  conversationId: string | null,
  mode: string,
  header: ConversationHeaderOptions
): Promise<CliConversation> {
  const spinner = yoctoSpinner({ text: "Loading conversation..." }).start();

  const rawConversation = await chatService.getOrCreateConversation(
    conversationId,
    mode
  );

  const conversation = {
    ...rawConversation,

    title: rawConversation.title ?? "Untitled",
    messages: rawConversation.messages?.map((m) => ({
      id: m.id,
      role: m.role,
      content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
      createdAt: m.createdAt,
    })),
  } as CliConversation;

  spinner.success("Conversation loaded");

  const toolsLine =
    header.activeTools.length > 0
      ? chalk.gray("Tools: ") + header.activeTools.join(", ")
      : chalk.gray("Tools: none");

  console.log(
    boxen(
      `${chalk.bold(conversation.title)}\n` +
      `${chalk.gray(`ID: ${conversation.id}`)}\n` +
      `${chalk.gray(`Mode: ${conversation.mode}`)}\n` +
      toolsLine,
      {
        padding: 1,
        margin: { top: 1, bottom: 1 },
        borderStyle: "round",
        borderColor: header.borderColor,
        title: header.title,
        titleAlignment: "center",
      }
    )
  );

  if (conversation.messages?.length) {

    console.log(chalk.yellow(`📜 Restored ${conversation.messages.length} message(s)\n`));
    renderHistory(conversation.messages);
  }

  return conversation;
}

export function renderHistory(messages: StoredMessage[]): void {
  for (const message of messages) {

    if (message.role === "user") {
      console.log(
        boxen(chalk.white(message.content), {
          padding: 1,
          margin: { left: 2, bottom: 1 },
          borderStyle: "round",
          borderColor: "blue",
          title: "👤 You",
          titleAlignment: "left",
        })
      );
      continue;
    }

    if (message.role === "assistant") {
      console.log(
        boxen(renderMarkdown(message.content), {
          padding: 1,
          margin: { left: 2, bottom: 1 },
          borderStyle: "round",
          borderColor: "green",
          title: "🤖 Assistant",
          titleAlignment: "left",
        })
      );
    }

  }
}

export function printUserMessage(text: string, title = "👤 You"): void {
  console.log(
    boxen(chalk.white(text), {
      padding: 1,
      margin: { left: 2, top: 1, bottom: 1 },
      borderStyle: "round",
      borderColor: "blue",
      title,
      titleAlignment: "left",
    })
  );
}

export { chatService };
