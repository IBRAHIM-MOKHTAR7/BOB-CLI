import chalk from "chalk";
import { Command } from "commander";

import yoctoSpinner from "yocto-spinner";
import boxen from "boxen";

import { select, confirm, isCancel, cancel } from "@clack/prompts";

import { startPlanChat } from "../../chat/chat-with-plan.js";
import { startAgentChat } from "../../chat/chat-with-ai-agent.js";

import { requireAuthenticatedUser, chatService } from "../../chat/session-context.js";

import { formatStoredDate } from "../../lib/date-formatter.js";

const MODE_ICONS: Record<string, string> = { plan: "📋", agent: "🤖" };

async function getCurrentUser() {
  try {
    return await requireAuthenticatedUser();
  } catch {
    return null;
  }
}

function formatDate(date: string | Date): string {
  return formatStoredDate(date);
}

async function viewMessages(
  conversationId: string,
  title: string,
  mode: string
) {
  const spinner = yoctoSpinner({ text: "Loading messages..." }).start();
  const messages = await chatService.getMessages(conversationId);

  spinner.stop();

  const formatted = messages
    .map((msg) => {

      const who = msg.role === "user" ? "👤 You" : "🤖 Assistant";
      const raw = msg.content;
      let preview: string;
      if (typeof raw === "string") {
        preview = raw;
      } else {

        try {
          preview = JSON.stringify(raw);
        } catch {
          preview = String(raw);
        }
      }

      if (preview.length > 300) preview = preview.slice(0, 300) + "…";
      return `${who}:\n${preview}`;
    })
    .join("\n\n");

  console.log(
    boxen(formatted || "(empty conversation)", {
      padding: 1,
      margin: 1,
      borderStyle: "round",
      borderColor: "cyan",

      title: `${MODE_ICONS[mode] || "💬"} ${title}`,
    })
  );
}

async function historyAction() {
  console.log(chalk.cyan.bold("\n📜 Conversation History\n"));

  const user = await getCurrentUser();
  if (!user) {
    console.log(chalk.red("❌ Not authenticated. Please run 'BOB login' first."));
    return;
  }

  const spinner = yoctoSpinner({ text: "Loading conversations..." }).start();

  const conversations = await chatService.list(100);
  spinner.stop();

  if (!conversations || conversations.length === 0) {
    console.log(chalk.yellow("No conversations yet. Start one with 'BOB wake-up'!"));
    return;
  }

  const selectedId = await select({
    message: "Select a conversation:",
    options: conversations.map((conv) => {

      const lastMsg = conv.messages?.[conv.messages.length - 1]?.content;
      let preview = "(no messages)";
      if (lastMsg !== undefined && lastMsg !== null) {

        const text = typeof lastMsg === "string" ? lastMsg : JSON.stringify(lastMsg);
        preview = text.length > 60 ? text.slice(0, 60) + "…" : text;
      }
      return {
        value: conv.id,
        label: `${MODE_ICONS[conv.mode] || "💬"} ${conv.title || "Untitled"}`,

        hint: `${formatDate(conv.updatedAt ?? conv.createdAt)} — ${preview}`,
      };
    }),
  });

  if (isCancel(selectedId)) {
    cancel("History closed.");
    return;
  }

  const conv = conversations.find((c) => c.id === selectedId);
  if (!conv) return;

  const action = await select({
    message: "What do you want to do?",
    options: [
      { value: "resume-plan", label: "📋 Resume in Plan Mode" },
      { value: "resume-agent", label: "🤖 Resume in Agent Mode" },
      { value: "view", label: "👁️  View messages" },
      { value: "delete", label: "🗑️  Delete conversation" },
    ],
  });

  if (isCancel(action)) {
    cancel("History closed.");
    return;
  }

  if (action === "view") {
    await viewMessages(conv.id, conv.title || "Untitled", conv.mode);
    return;
  }

  if (action === "delete") {

    const sure = await confirm({
      message: `Delete "${conv.title || "Untitled"}" and all its messages? This cannot be undone.`,
      initialValue: false,
    });
    if (isCancel(sure) || !sure) {
      cancel("Deletion cancelled.");
      return;
    }
    const deleteSpinner = yoctoSpinner({ text: "Deleting..." }).start();

    await chatService.deleteConversation(conv.id);
    deleteSpinner.success("Conversation deleted");
    return;
  }

  console.log(chalk.cyan(`\n🔄 Resuming "${conv.title || "Untitled"}"...\n`));

  let nextMode: string | null | undefined = null;
  switch (action) {
    case "resume-plan":
      nextMode = await startPlanChat(conv.id);
      break;
    case "resume-agent":
      nextMode = await startAgentChat(user.id, conv.id);
      break;
  }

  while (nextMode) {
    let next: string | null | undefined = null;
    switch (nextMode) {
      case "plan":
        next = await startPlanChat(conv.id);
        break;
      case "agent":
        next = await startAgentChat(user.id, conv.id);
        break;
      default:

        return;
    }
    nextMode = next;
  }
}

export const history = new Command("history")
  .description("List, view, resume or delete past conversations")
  .action(historyAction);
