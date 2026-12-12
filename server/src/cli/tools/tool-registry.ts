import chalk from "chalk";

import { google } from "@ai-sdk/google";

import type { ToolSet } from "ai";

import { resolveAIConfig } from "../lib/user-config.js";

import {
  createCodeExecutionTool,
  createReadUrlTool,
  createWebSearchTool,
} from "./local-tools.js";

import {
  createDownloadFileTool,
  createEditFileTool,
  createListFilesTool,
  createReadFileTool,
  createTerminalTool,
  createWriteFileTool,
} from "./power-tools.js";

let providerCache: { provider: string; expiresAt: number } | null = null;
const PROVIDER_CACHE_TTL_MS = 5_000;

async function resolveProviderCached(): Promise<string> {
  if (providerCache && Date.now() < providerCache.expiresAt) return providerCache.provider;
  const { provider } = await resolveAIConfig();
  providerCache = { provider, expiresAt: Date.now() + PROVIDER_CACHE_TTL_MS };
  return provider;
}

export interface ToolCatalogEntry {
  id: string;
  name: string;
  description: string;

  local: () => ToolSet[string];

  google?: () => ToolSet[string];
  enabled: boolean;
}

type ToolFactory = () => ToolSet[string];

const preferBuiltInGrounding = process.env["BOB_PREFER_GROUNDING"] === "true";

function createCatalog(): ToolCatalogEntry[] {
  return [
    {
      id: "web_search",
      name: "Web Search",
      description: "Search the web for current information, news and real-time facts.",

      google: () => google.tools.googleSearch({}),
      local: () => createWebSearchTool(),
      enabled: false,
    },
    {
      id: "code_execution",
      name: "Code Execution",
      description: "Run JavaScript for calculations and data processing (local sandbox).",
      google: () => google.tools.codeExecution({}),
      local: () => createCodeExecutionTool(),
      enabled: false,
    },
    {
      id: "url_context",
      name: "URL Context",
      description: "Fetch and read the text content of any public web page URL.",
      google: () => google.tools.urlContext({}),
      local: () => createReadUrlTool(),
      enabled: false,
    },
    {
      id: "terminal",
      name: "Terminal (approval gate)",
      description: "Run shell commands on your machine — you approve every command.",

      local: () => createTerminalTool(),
      enabled: false,
    },
    {
      id: "download_file",
      name: "Download File",
      description: "Download a file from a URL into the working directory (max 50 MB).",
      local: () => createDownloadFileTool(),
      enabled: false,
    },
    {
      id: "read_file",
      name: "Read File",
      description: "Read a file's content from the working directory.",
      local: () => createReadFileTool(),
      enabled: false,
    },
    {
      id: "write_file",
      name: "Write File",
      description: "Create or overwrite a file in the working directory.",
      local: () => createWriteFileTool(),
      enabled: false,
    },
    {
      id: "list_files",
      name: "List Files",
      description: "List files and folders of the working project.",
      local: () => createListFilesTool(),
      enabled: false,
    },
    {
      id: "edit_file",
      name: "Edit File",
      description: "Replace an exact snippet inside a file — safer than rewriting whole files.",
      local: () => createEditFileTool(),
      enabled: false,
    },
  ];
}

export const toolCatalog: ToolCatalogEntry[] = createCatalog();

export function setToolSelection(toolIds: string[]): void {
  const wanted = new Set(toolIds);
  for (const entry of toolCatalog) entry.enabled = wanted.has(entry.id);
}

export function resetTools(): void {
  for (const entry of toolCatalog) entry.enabled = false;
}

export function toggleTool(toolId: string): boolean {
  const entry = toolCatalog.find((candidate) => candidate.id === toolId);
  if (!entry) return false;
  entry.enabled = !entry.enabled;
  return entry.enabled;
}

export function getEnabledToolNames(): string[] {
  return toolCatalog.filter((entry) => entry.enabled).map((entry) => entry.name);
}

export function getEnabledToolIds(): string[] {
  return toolCatalog.filter((entry) => entry.enabled).map((entry) => entry.id);
}

function selectFactory(entry: ToolCatalogEntry, provider: string): ToolFactory {
  const useBuiltIn =
    preferBuiltInGrounding && provider === "google" && typeof entry.google === "function";
  return useBuiltIn ? (entry.google as ToolFactory) : entry.local;
}

export async function getEnabledTools(): Promise<ToolSet | undefined> {
  const enabled = toolCatalog.filter((entry) => entry.enabled);
  if (enabled.length === 0) return undefined;

  const provider = await resolveProviderCached();
  const tools: ToolSet = {};

  for (const entry of enabled) {
    try {

      tools[entry.id] = selectFactory(entry, provider)();
    } catch (error) {

      console.error(
        chalk.yellow(
          `⚠️  Tool "${entry.id}" could not be initialised: ` +
          `${error instanceof Error ? error.message : String(error)}`
        )
      );
    }
  }

  return Object.keys(tools).length > 0 ? tools : undefined;
}
