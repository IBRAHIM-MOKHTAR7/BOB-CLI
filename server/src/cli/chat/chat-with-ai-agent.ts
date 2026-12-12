import chalk from "chalk";
import boxen from "boxen";

import { text, isCancel, cancel, intro, outro, confirm } from "@clack/prompts";

import { AIService } from "../ai/ai-service.js";

import { generateApplication } from "../agent/agent-generator.js";

import { buildAgentGenerationPrompt } from "./system-prompts.js";

import {
  requireAuthenticatedUser,
  openConversation,
  printUserMessage,
} from "./session-context.js";

import { chatService, recordUserTurn } from "./chat-session.js";

async function agentLoop(
  conversationId: string,
  aiService: AIService
): Promise<string | null | undefined> {

  const helpBox = boxen(
    `${chalk.cyan.bold("What can the agent do?")}\n\n` +
      `${chalk.gray("• Generate complete applications from descriptions (for editing existing projects, use Plan Mode with file tools)")}\n` +
      `${chalk.gray("• Create all necessary files and folders")}\n` +
      `${chalk.gray("• Include setup instructions and commands")}\n` +
      `${chalk.gray("• Generate production-ready code")}\n\n` +
      `${chalk.yellow.bold("Examples:")}\n` +
      `${chalk.white("• \"Build a todo app with React and Tailwind\"")}\n` +
      `${chalk.white("• \"Create a REST API with Express and MongoDB\"")}\n` +
      `${chalk.white("• \"Make a weather app using OpenWeatherMap API\"")}\n\n` +
      `${chalk.gray("Type /plan to switch to Plan Mode anytime")}\n` +
      `${chalk.gray('Type "exit" to end the session')}`,
    {
      padding: 1,
      margin: { bottom: 1 },
      borderStyle: "round",
      borderColor: "cyan",
      title: "💡 Agent Instructions",
    }
  );
  console.log(helpBox);

  while (true) {
    const rawInput = await text({
      message: chalk.magenta("🤖 What would you like to build?"),
      placeholder: "Describe your app...",
    });

    if (isCancel(rawInput)) {

      cancel(chalk.yellow("Agent mode cancelled"));
      process.exit(0);
    }

    const userInput = String(rawInput).trim();

    if (!userInput) continue;

    if (userInput.toLowerCase().startsWith("/")) {
      const slash = userInput.toLowerCase();
      if (slash === "/plan") {

        console.log(chalk.cyan("\n🔄 Switching to Plan Mode...\n"));
        return "plan";
      }
      if (slash === "/help" || slash === "/commands") {
        console.log(helpBox);
        continue;
      }
      console.log(chalk.red(`\n❌ Unknown command: ${slash}\n`));
      continue;
    }

    printUserMessage(userInput, "👤 Your Request");

    await recordUserTurn(conversationId, userInput);

    try {
      await aiService.init();

      const agentPrompt = buildAgentGenerationPrompt(userInput, { platform: process.platform });
      const result = await generateApplication(agentPrompt, aiService, process.cwd());

      if (result && result.success) {

        const responseMessage =
          `Generated application: ${result.folderName}\n` +
          `Files created: ${result.files.length}\n` +
          `Location: ${result.appDir}\n\n` +
          `Setup commands:\n${result.commands.join("\n")}`;
        await chatService.addMessage(conversationId, "assistant", responseMessage);

        const shouldContinue = await confirm({
          message: chalk.cyan("Would you like to generate another application?"),
          initialValue: false,
        });

        if (isCancel(shouldContinue) || !shouldContinue) {

          console.log(chalk.yellow("\n👋 Great! Check your new application.\n"));
          break;
        }
      } else {

        throw new Error("Generation returned no result");
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(chalk.red(`\n❌ Error: ${message}\n`));

      await chatService.addMessage(conversationId, "assistant", `Error: ${message}`);

      const retry = await confirm({
        message: chalk.cyan("Would you like to try again?"),
        initialValue: true,
      });
      if (isCancel(retry) || !retry) break;
    }
  }

  return null;
}

export async function startAgentChat(
  userId?: string,
  conversationId: string | null = null
): Promise<string | null | undefined> {
  try {
    intro(
      boxen(
        chalk.bold.magenta("🤖 BOB AI - Agent Mode\n\n") +
          chalk.gray("Autonomous Application Generator"),
        {
          padding: 1,
          borderStyle: "double",
          borderColor: "magenta",
        }
      )
    );

    if (!userId) await requireAuthenticatedUser();

    const shouldContinue = await confirm({
      message: chalk.yellow("⚠️  The agent will create files and folders in the current directory. Continue?"),
      initialValue: true,
    });

    if (isCancel(shouldContinue) || !shouldContinue) {
      cancel(chalk.yellow("Agent mode cancelled"));
      process.exit(0);
    }

    const conversation = await openConversation(conversationId, "agent", {
      title: "Agent Session",
      borderColor: "magenta",

      activeTools: [],
    });

    const aiService = await AIService.create();
    const nextMode = await agentLoop(conversation.id, aiService);

    if (nextMode) return nextMode;
    outro(chalk.green.bold("\n✨ Thanks for using Agent Mode!"));
  } catch (error: unknown) {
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
