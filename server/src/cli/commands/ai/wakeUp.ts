import chalk from "chalk";
import { Command } from "commander";

import yoctoSpinner from "yocto-spinner";

import { getStoredToken, isTokenExpired } from "../auth/login.js";

import { select, isCancel, cancel } from "@clack/prompts";

import { startPlanChat } from "../../chat/chat-with-plan.js";
import { startAgentChat } from "../../chat/chat-with-ai-agent.js";

import { selectTools } from "../../tools/tool-selector.js";

import { apiRequest } from "../../lib/api-client.js";

const wakeUpAction = async () => {

  const token = await getStoredToken();

  if (!token?.access_token) {
    console.log(chalk.red("❌ Not authenticated. Please run 'BOB login' first."));
    return;
  }

  if (await isTokenExpired(token)) {
    console.log(chalk.yellow("⏳ Your session has expired. Please run 'BOB login' again."));
    return;
  }

  const spinner = yoctoSpinner({ text: "Fetching User Information..." });
  spinner.start();

  let user: { name?: string } | null = null;
  try {
    const data = await apiRequest<{ user?: { name?: string } }>("/api/me");
    user = data?.user ?? null;
  } catch {

  }

  spinner.stop();

  if (!user) {
    console.log(chalk.yellow("⚠️  User session not found or expired. Please run 'BOB login' again."));
    return;
  }

  console.log(chalk.green(`\n👋 Welcome back, ${chalk.bold(user.name || "Developer")}!\n`));

  const toolIds = await selectTools();

  const choice = await select({
    message: "Select a mode (switch anytime with /plan /agent):",
    options: [
      {
        value: "plan",
        label: "Plan Mode",
        hint: "Select tools → chat with AI using your chosen tools",
      },
      {
        value: "agent",
        label: "Agent Mode",
        hint: "Autonomous application generator",
      },
    ],
  });

  if (isCancel(choice)) {
    cancel("Operation cancelled.");
    return;
  }

  let nextMode: string | null | undefined = String(choice);
  let pendingToolIds: string[] | undefined = toolIds;
  while (nextMode) {
    let next: string | null | undefined = null;
    switch (nextMode) {
      case "plan":
        next = pendingToolIds
          ? await startPlanChat(null, { toolIds: pendingToolIds })
          : await startPlanChat();
        pendingToolIds = undefined;
        break;
      case "agent":
        next = await startAgentChat();
        break;
      default:

        return;
    }
    nextMode = next;
  }
};

export const wakeUp = new Command("wakeup")
  .aliases(["up"])
  .description("Wake up the AI assistant")
  .action(wakeUpAction);
