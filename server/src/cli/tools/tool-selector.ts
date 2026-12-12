import chalk from "chalk";
import boxen from "boxen";
import { multiselect, isCancel } from "@clack/prompts";

import {
  getEnabledToolIds,
  setToolSelection,
  toolCatalog,
} from "./tool-registry.js";

export async function selectTools(): Promise<string[]> {

  const options = toolCatalog.map((entry) => ({
    value: entry.id,
    label: entry.name,
    hint: entry.description,
  }));

  const selection = await multiselect({
    message: chalk.cyan("🔧 Select tools to enable (Space = toggle, Enter = confirm):"),
    options,

    required: false,
  });

  if (isCancel(selection)) {

    console.log(chalk.yellow("\n Cancelled — no tools selected.\n"));
    process.exit(0);
  }

  const ids = Array.isArray(selection) ? selection.map(String) : [];

  setToolSelection(ids);

  if (ids.length === 0) {

    console.log(chalk.yellow("\n  No tools selected — AI will work without tools.\n"));
  } else {

    console.log(
      boxen(
        chalk.green(
          "Enabled tools:\n" +
            ids
              .map((id) => `  • ${toolCatalog.find((t) => t.id === id)?.name}`)
              .join("\n")
        ),
        {
          padding: 1,
          margin: { top: 1, bottom: 1 },
          borderStyle: "round",
          borderColor: "green",
          title: "🛠️  Active Tools",
          titleAlignment: "center",
        }
      )
    );
  }

  return getEnabledToolIds();
}
