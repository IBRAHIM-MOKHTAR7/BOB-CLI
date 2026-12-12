import chalk from "chalk";
import { Command } from "commander";
import { intro, outro } from "@clack/prompts";

import { resolveAIConfig } from "../../lib/user-config.js";
import { probeOllamaTags } from "../../lib/ollama.js";

import { scanOllamaModelsFromDisk } from "./setup.js";

import { getStoredToken, isTokenExpired } from "../auth/login.js";

const OK = chalk.green.bold(" ✓ ");
const BAD = chalk.red.bold(" ✗ ");
const WARN = chalk.yellow.bold(" ⚠ ");

async function fetchJson(url: string, options: RequestInit = {}, timeoutMs: number = 6000) {
  try {
    const res = await fetch(url, {
      ...options,

      signal: AbortSignal.timeout(timeoutMs),
    });
    return { reachable: true, ok: res.ok, status: res.status, body: res };
  } catch {

    return { reachable: false, ok: false, status: 0, body: null };
  }
}

async function doctorAction() {
  intro(chalk.cyan.bold("🩺 BOB Doctor — checking your setup"));

  const cfg = await resolveAIConfig();

  let failures = 0;
  let warnings = 0;

  const fail = (msg: string) => { console.log(BAD + msg); failures++; };
  const warn = (msg: string) => { console.log(WARN + msg); warnings++; };
  const ok = (msg: string) => console.log(OK + msg);

  console.log(chalk.bold("\n1️⃣  Configuration"));
  console.log(`   provider: ${chalk.cyan(cfg.provider)}`);
  console.log(`   model:    ${chalk.cyan(cfg.model)}`);
  console.log(`   server:   ${chalk.cyan(cfg.serverUrl)}`);
  if (cfg.provider === "ollama") {
    console.log(`   ollama:   ${chalk.cyan(cfg.ollamaBaseUrl)}`);
  }

  console.log(chalk.bold("\n2️⃣  Auth server"));
  const base = cfg.serverUrl.replace(/\/+$/, "");
  const health = await fetchJson(`${base}/health`);
  if (health.ok) {
    ok(`API server is up at ${base}`);
  } else if (health.reachable) {

    warn(`Server responds but /health not found (older build?) — ${base}`);
  } else {
    fail(`Cannot reach API server: ${base}`);
    console.log(chalk.gray("      → Start it locally: cd server && npm run dev"));
    console.log(chalk.gray("      → Or run 'BOB setup' and set the hosted server URL"));
  }

  console.log(chalk.bold("\n3️⃣  Session"));
  const token = await getStoredToken();
  if (!token?.access_token) {
    fail("Not logged in — run 'BOB login'");
  } else if (await isTokenExpired(token)) {
    warn("Session expired — run 'BOB login' again");
  } else {
    ok("Valid session found");
  }

  console.log(chalk.bold("\n4️⃣  AI provider"));

  if (cfg.provider === "ollama") {
    const probe = await probeOllamaTags(cfg.ollamaBaseUrl, 6000);
    if (probe.status === "ok") {
      const models = probe.models.map((m) => m.id);
      if (models.length === 0) {
        warn("Ollama is running but has NO models — run: ollama pull llama3.2");
      } else if (models.some((m) => m.startsWith(cfg.model))) {
        ok(`Ollama running at ${probe.baseUrl} — model "${cfg.model}" found`);
      } else {
        warn(`Ollama running, but model "${cfg.model}" is not installed`);
        console.log(chalk.gray(`      → installed: ${models.join(", ")}`));
        console.log(chalk.gray(`      → run: ollama pull ${cfg.model}`));
      }
    } else if (probe.status === "invalid") {
      warn(`Ollama running but returned unexpected data at ${probe.baseUrl}`);
    } else {
      fail(`Cannot reach Ollama at ${probe.baseUrl}`);
      console.log(chalk.gray("      → install: https://ollama.com/download"));
      console.log(chalk.gray("      → start the Ollama app or run: ollama serve"));
      console.log(chalk.gray("      → then run: ollama pull llama3.2"));

      const onDisk = await scanOllamaModelsFromDisk();
      if (onDisk.length > 0) {
        console.log(
          chalk.gray(
            `      → installed on disk: ${onDisk.map((m) => m.id).join(", ")}`
          )
        );
      }
    }
  } else {

    if (!cfg.apiKey) {
      fail(`No API key configured for "${cfg.provider}" — run 'BOB setup'`);
    } else if (cfg.provider === "google") {

      const g = await fetchJson(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${cfg.apiKey}`
      );
      if (g.ok) ok("Google Gemini API key is valid");
      else if (g.reachable) {
        fail(`Google rejected the API key (HTTP ${g.status})`);
        console.log(chalk.gray("      → check the key at https://aistudio.google.com/apikey"));
      } else {
        fail("No internet connection to generativelanguage.googleapis.com");
      }
    } else if (cfg.provider === "openai") {
      const o = await fetchJson("https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
      });
      if (o.ok) ok("OpenAI API key is valid");
      else if (o.reachable) {
        fail(`OpenAI rejected the API key (HTTP ${o.status})`);
      } else {
        fail("No internet connection to api.openai.com");
      }
    } else if (cfg.provider === "anthropic") {

      ok("Anthropic key is present (verification happens on your first message)");
      console.log(chalk.gray("      → full verification happens on your first message"));
    }
  }

  console.log(chalk.bold("\n📋 Summary"));
  if (failures === 0 && warnings === 0) {
    outro(chalk.green.bold("✅ Everything is connected — you're good to go!"));
  } else {
    console.log(
      chalk.yellow(`   ${failures} error(s), ${warnings} warning(s)`) +
      chalk.gray("  — fix the ✗ items above, then run 'BOB doctor' again")
    );
    outro(chalk.cyan("Run 'BOB setup' to change provider/server settings"));
  }
}

export const doctor = new Command("doctor")
  .description("Check connections: auth server, session and AI provider")
  .action(doctorAction);
