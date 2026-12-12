import chalk from "chalk";
import boxen from "boxen";

import { text, isCancel, intro, outro } from "@clack/prompts";

import {
  requireAuthenticatedUser,
  openConversation,
  printUserMessage,
} from "./session-context.js";

import { recordUserTurn, runAssistantTurn } from "./chat-session.js";

import { buildPlanSystemPrompt } from "./system-prompts.js";

import { selectTools } from "../tools/tool-selector.js";

import {
  toolCatalog,
  setToolSelection,
  getEnabledToolIds,
  getEnabledToolNames,
  getEnabledTools,
} from "../tools/tool-registry.js";

import type { ToolSet } from "ai";

function buildSystemPrompt(enabledIds: string[]): string {

  const enabled = toolCatalog
    .filter((t) => enabledIds.includes(t.id))
    .map((t) => ({ id: t.id, name: t.name, description: t.description }));
  return buildPlanSystemPrompt({
    cwd: process.cwd(),
    platform: process.platform,
    enabledTools: enabled,
  });
}

async function planLoop(conversationId: string): Promise<string | null | undefined> {
  const enabledNames = getEnabledToolNames();
  const helpBox = boxen(
    `${chalk.gray("• Type your message and press Enter")}\n` +
      `${chalk.gray("• AI has access to:")} ${enabledNames.length > 0 ? enabledNames.join(", ") : "No tools"}\n` +
      `${chalk.gray('• Type "exit" to end the session')}\n` +
      `${chalk.gray("• Type /agent to switch to Agent Mode")}\n` +
      `${chalk.gray("• Press Ctrl+C to quit anytime")}`,
    {
      padding: 1,
      margin: { bottom: 1 },
      borderStyle: "round",
      borderColor: "gray",
      dimBorder: true,
    }
  );
  console.log(helpBox);

  while (true) {
    const rawInput = await text({
      message: chalk.cyan("💬 Your message"),
      placeholder: "Type your message...",

      validate: (v) => (!v || !v.trim()) ? "Message cannot be empty" : undefined,
    });

    if (isCancel(rawInput)) process.exit(0);
    const userInput = String(rawInput).trim();

    if (userInput.toLowerCase() === "exit") {

      console.log(
        boxen(chalk.yellow("Plan session ended. Goodbye! 👋"), {
          padding: 1,
          margin: 1,
          borderStyle: "round",
          borderColor: "yellow",
        })
      );
      break;
    }

    const slash = userInput.toLowerCase();

    if (slash.startsWith("/")) {
      if (slash === "/agent") {

        console.log(chalk.cyan("\n🔄 Switching to Agent Mode...\n"));
        return "agent";
      }
      if (slash === "/plan") {
        console.log(chalk.yellow("\n📋 You're already in Plan Mode.\n"));
        continue;
      }
      if (slash === "/help" || slash === "/commands") {
        console.log(helpBox);
        continue;
      }
      console.log(chalk.red(`\n❌ Unknown command: ${slash}\n`));
      continue;
    }

    printUserMessage(userInput);

    await recordUserTurn(conversationId, userInput);

    const toolIds = getEnabledToolIds();

    const tools: ToolSet | undefined = toolIds.length > 0 ? await getEnabledTools() : undefined;
    const systemPrompt = buildSystemPrompt(toolIds);

    await runAssistantTurn({
      conversationId,
      system: systemPrompt,
      tools,
      live: true,
      thinkingLabel: "BOB is thinking...",
    });
  }
}

export interface PlanChatOptions {

  toolIds?: string[];
}

export async function startPlanChat(
  conversationId: string | null = null,
  options: PlanChatOptions = {}
): Promise<string | null | undefined> {
  try {
    intro(
      boxen(chalk.bold.cyan("📋 BOB AI — Plan Mode"), {
        padding: 1,
        borderStyle: "double",
        borderColor: "cyan",
      })
    );

    await requireAuthenticatedUser();

    if (options.toolIds) {
      setToolSelection(options.toolIds);
    } else {
      await selectTools();
    }

    const conversation = await openConversation(conversationId, "plan", {
      title: "Plan Mode Session",
      borderColor: "cyan",
      activeTools: getEnabledToolNames(),
    });

    const nextMode = await planLoop(conversation.id);

    setToolSelection([]);

    if (nextMode) return nextMode;
    outro(chalk.green("✨ Thanks for using Plan Mode!"));
  } catch (error: unknown) {

    setToolSelection([]);
    const message = error instanceof Error ? error.message : String(error);
    console.log(
      boxen(chalk.red(`❌ Error: ${message}`), {
        padding: 1,
        margin: 1,
        borderStyle: "round",
        borderColor: "red",
      })
    );

    process.exit(1);
  }
}
