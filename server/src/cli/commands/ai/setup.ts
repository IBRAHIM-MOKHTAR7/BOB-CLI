import chalk from "chalk";
import { Command } from "commander";

import { intro, outro, select, text, password, isCancel, cancel } from "@clack/prompts";

import { homedir } from "node:os";
import { readdir } from "node:fs/promises";

import { spawn } from "node:child_process";
import path from "node:path";

import { probeOllamaTags, type OllamaModelInfo } from "../../lib/ollama.js";

const MODEL_SUGGESTIONS: Record<string, string[]> = {
  google: [
    "gemini-3.8-flash",
    "gemini-3.6-flash",
    "gemini-flash-latest",
  ],
  openai: [
    "gpt-4o-mini",
    "gpt-4o",
    "gpt-4.1",
    "gpt-4.1-mini",
    "o4-mini",
  ],
  anthropic: [
    "claude-3-5-sonnet-latest",
    "claude-3-5-haiku-latest",
    "claude-3-7-sonnet-latest",
    "claude-3-opus-latest",
  ],
  ollama: ["llama3.2", "qwen2.5:7b", "deepseek-r1", "mistral", "gemma2"],
};

import {
  AI_PROVIDERS,
  CONFIG_FILE,
  readUserConfig,
  writeUserConfig,
  resolveAIConfig,
} from "../../lib/user-config.js";

async function fetchOllamaModels(
  baseUrl: string
): Promise<{ models: OllamaModelInfo[]; baseUrl: string } | null> {
  const probe = await probeOllamaTags(baseUrl, 4000);
  if (probe.status !== "ok") return null;
  return { models: probe.models, baseUrl: probe.baseUrl };
}

async function pickModel(message: string, defaultModel: string, providerId: string, installedModels: Array<{ id: string; size: string | null }> | null = null) {

  const customOption = {
    value: "__custom__",
    label: "✏️  Other — type it manually",
    hint: "e.g. right after 'ollama pull <model>'",
  };

  const list =
    installedModels && installedModels.length > 0
      ? [

          ...installedModels.map((m) => ({
            value: m.id,
            label: m.id,
            hint: m.size ? `${m.size} installed` : "installed",
          })),
          customOption,
        ]
      : [

          ...(MODEL_SUGGESTIONS[providerId] || []).map((m) => ({ value: m, label: m })),
          customOption,
        ];

  const chosen = await select({
    message,
    initialValue: defaultModel,
    options: list,
  });

  if (isCancel(chosen)) return { cancelled: true, value: "" };
  if (chosen !== "__custom__") return { cancelled: false, value: String(chosen) };

  const typed = await text({
    message: "Model name:",
    placeholder: defaultModel,
    initialValue: defaultModel,
  });
  if (isCancel(typed)) return { cancelled: true, value: "" };
  return { cancelled: false, value: String(typed || defaultModel).trim() };
}

export async function scanOllamaModelsFromDisk(): Promise<
  Array<{ id: string; size: string | null }>
> {
  const manifestsDir = path.join(homedir(), ".ollama", "models", "manifests");
  const models: Array<{ id: string; size: string | null }> = [];
  try {

    const registries = await readdir(manifestsDir, { withFileTypes: true });

    for (const reg of registries.filter((r) => r.isDirectory())) {
      const regDir = path.join(manifestsDir, reg.name);
      const namespaces = await readdir(regDir, { withFileTypes: true });
      for (const ns of namespaces.filter((n) => n.isDirectory())) {
        const nsDir = path.join(regDir, ns.name);
        const modelDirs = await readdir(nsDir, { withFileTypes: true });
        for (const model of modelDirs.filter((m) => m.isDirectory())) {

          const tags = await readdir(path.join(nsDir, model.name));
          for (const tag of tags) {
            const id =
              ns.name === "library"
                ? `${model.name}:${tag}`
                : `${ns.name}/${model.name}:${tag}`;

            models.push({ id, size: null });
          }
        }
      }
    }
  } catch {

  }
  return models;
}

function pullOllamaModel(model: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("ollama", ["pull", model], {

      stdio: "inherit",
      shell: process.platform === "win32",
    });

    child.on("error", () => resolve(false));

    child.on("close", (code) => resolve(code === 0));
  });
}

async function setupAction() {
  intro(chalk.cyan.bold("⚙️  BOB Setup"));

  const current = await readUserConfig();

  const providerId = await select({
    message: "Which AI provider do you want to use?",
    initialValue:
      current.aiProvider ||
      AI_PROVIDERS.find((p) => p.id === "google")?.id,
    options: AI_PROVIDERS.map((p) => ({
      value: p.id,
      label: p.label,
      hint: p.keyHint,
    })),
  });

  if (isCancel(providerId)) {
    cancel("Setup cancelled.");
    return;
  }

  const selectedProviderId = String(providerId);

  const providerMeta = AI_PROVIDERS.find((p) => p.id === selectedProviderId) || AI_PROVIDERS[0];
  const currentModel = current.model || providerMeta.defaultModel;

  let apiKey = current.apiKey || "";
  let ollamaBaseUrl: string | undefined;
  let installedModels: Array<{ id: string; size: string | null }> | null = null;

  if (selectedProviderId === "ollama") {

    const url = await text({
      message: "Ollama base URL:",
      placeholder: current.ollamaBaseUrl || "http://localhost:11434",
      initialValue: current.ollamaBaseUrl || "http://localhost:11434",
    });
    if (isCancel(url)) {
      cancel("Setup cancelled.");
      return;
    }
    ollamaBaseUrl = String(url).trim();

    const { default: spinnerFactory } = await import("yocto-spinner");
    const s = spinnerFactory({ text: "Checking installed models..." }).start();
    const ollamaResult = await fetchOllamaModels(ollamaBaseUrl);
    if (ollamaResult) {

      ollamaBaseUrl = ollamaResult.baseUrl;
      installedModels = ollamaResult.models;
      s.success(
        installedModels.length > 0
          ? `Found ${installedModels.length} installed model(s)`
          : "Ollama is running but has no models yet"
      );
      if (installedModels.length === 0) {
        console.log(
          chalk.gray("   Run: ollama pull llama3.2   then re-run BOB setup")
        );
      }
    } else {

      const onDisk = await scanOllamaModelsFromDisk();
      if (onDisk.length > 0) {
        installedModels = onDisk;

        s.stop();
        console.log(
          chalk.yellow(
            `⚠  Ollama not reachable — found ${onDisk.length} model(s) installed on disk`
          )
        );
        console.log(
          chalk.gray("   Picking from the list below works — it's used once Ollama is running.")
        );
      } else {
        s.error("Can't reach Ollama — you can still type the model name manually");
        console.log(chalk.gray(`   Tried: ${ollamaBaseUrl}`));
        console.log(chalk.gray("   Fixes:"));
        console.log(chalk.gray("   • Start the Ollama desktop app, or run:  ollama serve"));
        console.log(chalk.gray("   • Check it's installed:  ollama list"));
        console.log(chalk.gray(`   • Default address is http://127.0.0.1:11434 (OLLAMA_BASE_URL)`));
      }
    }
  } else {

    const key = await password({
      message: `Enter your ${providerMeta.id} API key:`,

      validate: (value) =>
        value && value.trim().length > 0
          ? undefined
          : "API key is required",
    });

    if (isCancel(key)) {
      cancel("Setup cancelled.");
      return;
    }

    apiKey = String(key).trim();
  }

  const picked = await pickModel(
    "Which model should BOB use?",
    currentModel,
    selectedProviderId,
    selectedProviderId === "ollama" ? installedModels : null
  );

  if (picked.cancelled) {
    cancel("Setup cancelled.");
    return;
  }
  const model = picked.value;

  if (
    selectedProviderId === "ollama" &&
    !installedModels?.some((m) => m.id === model)
  ) {
    const install = await select({
      message: `"${model}" isn't downloaded on this machine. What would you like to do?`,
      options: [
        {
          value: "pull",
          label: "⬇️  Download it now",
          hint: "runs: ollama pull " + model,
        },
        {
          value: "how",
          label: "📖 Show me how to get it",
        },
        {
          value: "skip",
          label: "⏭  Save it anyway — I'll download later",
        },
      ],
    });

    if (isCancel(install)) {
      cancel("Setup cancelled.");
      return;
    }

    if (install === "pull") {

      console.log(chalk.gray(`\nRunning: ollama pull ${model}  (you'll see the download progress)\n`));
      const ok = await pullOllamaModel(model);
      if (ok) {
        console.log(chalk.green(`\n✅ ${model} is ready to use.`));

        const refreshed = await fetchOllamaModels(
          ollamaBaseUrl || "http://127.0.0.1:11434"
        );
        if (refreshed) {
          installedModels = refreshed.models;
          ollamaBaseUrl = refreshed.baseUrl;
        }
      } else {
        console.log(chalk.red(`\n❌ Couldn't download ${model}.`));
        console.log(chalk.gray("   • Is Ollama installed? Get it from https://ollama.com/download"));
        console.log(chalk.gray("   • Or run it yourself in a terminal:  ollama pull " + model));
      }
    } else if (install === "how") {

      console.log(chalk.cyan(`\n📖 How to get "${model}":`));
      console.log(chalk.gray("   1. Install Ollama (if you haven't):  https://ollama.com/download"));
      console.log(chalk.gray("   2. Open a new terminal and run:"));
      console.log(chalk.white.bold(`        ollama pull ${model}`));
      console.log(chalk.gray("   3. Check it downloaded:  ollama list"));
      console.log(chalk.gray("   Model sizes vary (1GB–40GB+); smaller tags like ':1b' download faster."));

      console.log(chalk.gray(`   Tip: browse available models at https://ollama.com/library/${model.split(":")[0]}\n`));
    }

  }

  const resolved = await resolveAIConfig();
  const serverUrl = await text({
    message: "Auth server URL (where BOB logs in):",
    placeholder: resolved.serverUrl,
    initialValue: resolved.serverUrl,
  });

  if (isCancel(serverUrl)) {
    cancel("Setup cancelled.");
    return;
  }

  const configToSave: Record<string, any> = {
    aiProvider: selectedProviderId,
    model,
    serverUrl: String(serverUrl).trim(),
  };

  if (providerMeta.envKey) configToSave.apiKey = apiKey;

  if (ollamaBaseUrl) configToSave.ollamaBaseUrl = ollamaBaseUrl;

  await writeUserConfig(configToSave);

  const summary = [

    `${chalk.bold("Provider:")}  ${providerMeta.label.split(" (")[0]}`,
    `${chalk.bold("Model:")}     ${configToSave.model}`,
    selectedProviderId === "ollama"
      ? `${chalk.bold("Ollama:")}    ${ollamaBaseUrl}`

      : `${chalk.bold("API Key:")}   ${"•".repeat(Math.min(apiKey.length, 20))}`,
    `${chalk.bold("Server:")}    ${configToSave.serverUrl}`,
    "",

    chalk.gray(`Saved to: ${CONFIG_FILE}`),
  ].join("\n");

  console.log(
    "\n" +
      chalk.green.bold("✅ Configuration saved!\n\n") +
      summary +
      "\n"
  );

  outro(chalk.cyan("Verify with 'BOB doctor', then run 'BOB up' 🚀"));
}

export const setup = new Command("setup")
  .description("Configure your AI provider, API key and server (first-run setup)")
  .action(setupAction);
