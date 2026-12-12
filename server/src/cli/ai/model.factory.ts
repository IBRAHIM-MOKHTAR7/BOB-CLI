import chalk from "chalk";

import type { LanguageModel } from "ai";

import { resolveAIConfig } from "../lib/user-config.js";

export interface ResolvedAIConfig {

  provider: string;

  apiKey: string;

  model: string;

  fallbackModel: string | null;

  ollamaBaseUrl: string;

  serverUrl: string;
}

export type ProviderId = "google" | "openai" | "anthropic" | "ollama";

interface GoogleModule {
  createGoogleGenerativeAI(settings?: { apiKey?: string }): (modelId: string) => LanguageModel;
}

interface OpenAIModule {
  createOpenAI(settings?: { apiKey?: string }): (modelId: string) => LanguageModel;
}

interface AnthropicModule {
  createAnthropic(settings?: { apiKey?: string }): (modelId: string) => LanguageModel;
}

interface OpenAICompatibleModule {
  createOpenAICompatible(settings: {
    name: string;
    baseURL: string;
  }): (modelId: string) => LanguageModel;
}

const PACKAGE_BY_PROVIDER: Record<ProviderId, string> = {
  google: "@ai-sdk/google",
  openai: "@ai-sdk/openai",
  anthropic: "@ai-sdk/anthropic",

  ollama: "@ai-sdk/openai-compatible",
};

async function loadProviderModule<T extends object>(
  packageName: string,
  providerId: string,
  expectedExport: string
): Promise<T> {
  let module: Record<string, unknown>;
  try {

    module = (await import(packageName)) as Record<string, unknown>;
  } catch (error) {

    throw new Error(
      `The "${providerId}" provider needs the "${packageName}" package.\n` +
        `   Install it with:  npm install ${packageName}\n` +
        `   (Original error: ${error instanceof Error ? error.message : String(error)})`
    );
  }

  if (typeof module[expectedExport] !== "function") {
    throw new Error(
      `Package "${packageName}" does not export "${expectedExport}" — ` +
        `it is probably incompatible with this version of the "ai" package.`
    );
  }

  return module as T;
}

export async function createModel(cfg: ResolvedAIConfig): Promise<LanguageModel> {
  switch (cfg.provider as ProviderId) {
    case "google": {
      const mod = await loadProviderModule<GoogleModule>(
        PACKAGE_BY_PROVIDER.google,
        "google",
        "createGoogleGenerativeAI"
      );

      return mod.createGoogleGenerativeAI(cfg.apiKey ? { apiKey: cfg.apiKey } : {})(cfg.model);
    }

    case "openai": {
      const mod = await loadProviderModule<OpenAIModule>(
        PACKAGE_BY_PROVIDER.openai,
        "openai",
        "createOpenAI"
      );

      return mod.createOpenAI({ apiKey: cfg.apiKey })(cfg.model);
    }

    case "anthropic": {
      const mod = await loadProviderModule<AnthropicModule>(
        PACKAGE_BY_PROVIDER.anthropic,
        "anthropic",
        "createAnthropic"
      );

      return mod.createAnthropic({ apiKey: cfg.apiKey })(cfg.model);
    }

    case "ollama": {

      const mod = await loadProviderModule<OpenAICompatibleModule>(
        PACKAGE_BY_PROVIDER.ollama,
        "ollama",
        "createOpenAICompatible"
      );

      const baseURL = `${cfg.ollamaBaseUrl.replace(/\/+$/, "")}/v1`;
      return mod.createOpenAICompatible({ name: "ollama", baseURL })(cfg.model);
    }

    default:

      throw new Error(
        `Unknown AI provider: "${cfg.provider}". Run 'BOB setup' to choose a valid provider.`
      );
  }
}

export interface ModelBundle {

  model: LanguageModel;

  config: ResolvedAIConfig;
}

export async function createModelFromUserConfig(): Promise<ModelBundle> {
  const config = (await resolveAIConfig()) as ResolvedAIConfig;

  if (config.provider !== "ollama" && !config.apiKey) {

    throw new Error(
      `No API key configured for the "${config.provider}" provider.\n` +
        `   Fix: run 'BOB setup' to enter your key`
    );
  }

  if (config.provider === "ollama") {

    console.log(chalk.gray("ℹ️  Using local Ollama — no API key needed."));
  }

  return { model: await createModel(config), config };
}
