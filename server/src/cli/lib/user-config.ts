import fs from "fs/promises";
import os from "os";
import path from "path";

import { ensureOwnerOnlyPermissions } from "./file-permissions.js";

export const CONFIG_DIR = path.join(os.homedir(), ".better-auth");

export const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");

export const DEFAULT_SERVER_URL = "http://localhost:3005";

export const AI_PROVIDERS = [
  {
    id: "google",
    label: "Google Gemini (free tier available)",
    defaultModel: "gemini-3.6-flash",

    fallbackModel: "gemini-flash-latest",

    envKey: "GOOGLE_GENERATIVE_AI_API_KEY",
    envModel: "GOOGLE_MODEL",
    keyHint: "Get a free key at https://aistudio.google.com/apikey",
  },
  {
    id: "openai",
    label: "OpenAI (GPT)",
    defaultModel: "gpt-4o-mini",

    fallbackModel: "gpt-4o",
    envKey: "OPENAI_API_KEY",
    envModel: "OPENAI_MODEL",
    keyHint: "Get a key at https://platform.openai.com/api-keys",
  },
  {
    id: "anthropic",
    label: "Anthropic (Claude)",
    defaultModel: "claude-3-5-haiku-latest",

    fallbackModel: "claude-3-5-sonnet-latest",
    envKey: "ANTHROPIC_API_KEY",
    envModel: "ANTHROPIC_MODEL",
    keyHint: "Get a key at https://console.anthropic.com/settings/keys",
  },
  {
    id: "ollama",
    label: "Ollama — 100% local & free (no API key)",
    defaultModel: "llama3.2",

    fallbackModel: null,

    envKey: null,
    envModel: "OLLAMA_MODEL",
    keyHint: "Install from https://ollama.com then run: ollama pull llama3.2",
  },
];

export async function readUserConfig() {
  try {
    const data = await fs.readFile(CONFIG_FILE, "utf-8");
    return JSON.parse(data);
  } catch {

    return {};
  }
}

export async function writeUserConfig(partial: Record<string, any>) {

  await fs.mkdir(CONFIG_DIR, { recursive: true });
  const current = await readUserConfig();

  const merged = { ...current, ...partial };

  await fs.writeFile(CONFIG_FILE, JSON.stringify(merged, null, 2), "utf-8");

  await ensureOwnerOnlyPermissions(CONFIG_FILE);
  return merged;
}

export async function resolveAIConfig() {
  const userCfg = await readUserConfig();

  const provider =
    userCfg.aiProvider || process.env.AI_PROVIDER || "google";

  const meta = AI_PROVIDERS.find((p) => p.id === provider) || AI_PROVIDERS[0];

  const apiKey =
    userCfg.apiKey || (meta.envKey ? process.env[meta.envKey] : "") || "";

  const model =
    userCfg.model ||
    (meta.envModel ? process.env[meta.envModel] : "") ||
    meta.defaultModel;

  const fallbackModel: string | null =
    userCfg.fallbackModel !== undefined ? userCfg.fallbackModel : meta.fallbackModel;

  const ollamaBaseUrl =
    userCfg.ollamaBaseUrl || process.env.OLLAMA_BASE_URL || "http://localhost:11434";

  const serverUrl =
    userCfg.serverUrl ||
    process.env.BETTER_AUTH_URL ||
    DEFAULT_SERVER_URL;

  return { provider, apiKey, model, fallbackModel, ollamaBaseUrl, serverUrl };
}

export async function resolveServerUrl() {
  const { serverUrl } = await resolveAIConfig();
  return serverUrl;
}
