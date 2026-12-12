import chalk from "chalk";
import boxen from "boxen";

import yoctoSpinner from "yocto-spinner";

import type { ToolSet } from "ai";

import { AIService } from "../ai/ai-service.js";

import { chatService } from "../services/chat.service.js";

import { renderMarkdown } from "./markdown.js";

import { logger } from "../../lib/logger.js";

export { chatService };

const log = logger.child("chat");

export interface AssistantTurnOptions {

  conversationId: string;

  system: string;

  tools?: ToolSet;

  live?: boolean;

  thinkingLabel?: string;

  persist?: boolean;
}

export async function recordUserTurn(
  conversationId: string,
  userInput: string
): Promise<void> {
  await chatService.addMessage(conversationId, "user", userInput);
}

export async function runAssistantTurn(options: AssistantTurnOptions): Promise<string> {

  const spinner = yoctoSpinner({
    text: options.thinkingLabel ?? "AI is thinking...",
    color: "cyan",
  }).start();

  try {
    const aiService = await AIService.create();

    const rawMessages = await chatService.getMessages(options.conversationId);

    const formatted = chatService.formatMessagesForAI(rawMessages);

    const result = await aiService.stream({
      messages: formatted,
      system: options.system,
      tools: options.tools,
      onTextChunk: (chunk) => {

        if (!options.live) return;

        if (spinner.isSpinning) spinner.stop();
        process.stdout.write(chunk);
      },
      onToolCall: (call) => {

        if (spinner.isSpinning) spinner.stop();
        console.log(chalk.cyan(`\n🔧 Using tool: ${chalk.bold(call.toolName)}\n`));
        spinner.start();
      },
      onStatus: (message) => {

        if (spinner.isSpinning) spinner.stop();
        console.log(chalk.gray(`\n${message}`));
        spinner.start();
      },
    });

    if (spinner.isSpinning) spinner.success("Done");

    const answer = result.content.trim();
    if (options.live) {

      console.log("\n");
    } else {

      console.log(
        boxen(renderMarkdown(answer || "(empty response)"), {
          padding: 1,
          margin: { left: 2, bottom: 1 },
          borderStyle: "round",
          borderColor: "green",
          title: "🤖 Assistant",
          titleAlignment: "left",
        })
      );
    }

    if (options.persist !== false && answer.length > 0) {
      await chatService.addMessage(options.conversationId, "assistant", answer);
    }
    if (result.toolCalls.length > 0) {

      log.debug(
        `Turn used ${result.toolCalls.length} tool call(s) over ${result.steps} step(s)`
      );
    }

    return answer;
  } catch (error) {

    if (spinner.isSpinning) spinner.error("The AI request failed");
    throw error;
  }
}
