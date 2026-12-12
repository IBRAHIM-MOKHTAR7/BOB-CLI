#!/usr/bin/env node

import fs from "node:fs";
import path from "path";
import { fileURLToPath } from "url";

import dotenv from "dotenv";

import chalk from "chalk";
import figlet from "figlet";

import { Command } from "commander";

import { login, logout, whoami } from "./commands/auth/login.js";

import { wakeUp } from "./commands/ai/wakeUp.js";
import { history } from "./commands/ai/history.js";
import { setup } from "./commands/ai/setup.js";
import { doctor } from "./commands/ai/doctor.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

dotenv.config();

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

function readVersion(): string {
  try {
    const manifest = path.resolve(__dirname, "../../package.json");
    const parsed = JSON.parse(fs.readFileSync(manifest, "utf8")) as { version?: string };
    return parsed.version ?? "unknown";
  } catch {

    return "unknown";
  }
}

async function main() {

  console.log(
    chalk.cyan(
      figlet.textSync("BOB CLI", {
        font: "Standard",
        horizontalLayout: "default",
      })
    )
  );
  console.log(chalk.gray("A Cli based AI tool \n"));

  const program = new Command("Bob");

  program.version(readVersion(), "-v, --version", "Print the BOB version");
  program.description("BOB — AI coding assistant with device-flow authentication");

  program.addCommand(wakeUp);
  program.addCommand(history);
  program.addCommand(setup);
  program.addCommand(doctor);
  program.addCommand(login);
  program.addCommand(logout);
  program.addCommand(whoami);

  program.action(() => {
    program.help();
  });

  program.parse();
}

main().catch((error) => {

  console.error(chalk.red("Error running Bob CLI:"), error);
  process.exit(1);
});

