# BOB CLI

A terminal-based AI assistant with device-flow authentication, saved conversation history,
built-in Google tools, and full agentic app generation — powered by Google Gemini,
OpenAI, Anthropic, or a **100% local** Ollama model.

> 📖 **للدليل الشامل المعماري وخطوات النشر وإعادة البناء بالعربية:** راجع ملف [PROJECT_MANUAL.md](./PROJECT_MANUAL.md).

## Features

- 🔐 **Device-flow login** — authenticate from the browser, no passwords in the terminal
- 📋 **Plan mode** — select tools (Web Search, Terminal, Code Sandbox, File Management) and chat with AI using your tools
- 🤖 **Agent mode** — describe an app, BOB generates the complete file structure and code autonomously
- 🔄 **Switch modes anytime** — type `/agent` or `/plan` without leaving the session
- 📜 **History** — list, view, resume (in Plan or Agent mode) or delete past conversations (`BOB history`)
- 🧠 **Multi-provider AI** — Google Gemini, OpenAI, Anthropic, or **local Ollama** (free, offline)
- 🛡️ **Resilient AI calls** — retry with backoff plus an automatic fallback model when a provider is overloaded (503 "high demand")
- 🩺 **Doctor** — one command that verifies your whole setup with real connection checks
- 🔒 **Encrypted local session** — tokens stored AES-256-GCM with a per-machine key

## Architecture

```
┌──────────┐  device flow   ┌──────────────┐  prisma  ┌──────────┐
│  BOB CLI │◄──────────────►│  API server  │◄────────►│   Neon   │
└──────────┘                │ Express +    │          │ Postgres │
      │                     │ Better Auth  │          └──────────┘
      │ AI calls (your key, └──────▲───────┘
      ▼ your machine)             │ approves
┌──────────┐                      │
│ Gemini / │               ┌──────┴───────┐
│ OpenAI / │               │  Web client  │  (device approval page)
│ Claude / │◄─────────────►│  (Next.js)   │
│  Ollama  │               └──────────────┘
└──────────┘
```

**Important:** AI requests go directly from *your machine* to your chosen
provider using *your* API key (or a fully local Ollama model). The API server
only handles authentication and conversation storage — it never sees your AI
usage or quota.

## Quick Start (as a user)

### 0. Install the CLI

Once the package is on npm, it is one command:

```bash
npm install -g bob-ai-cli
```

Then `BOB setup` → `BOB login` → `BOB up`. (Shortcut: `npx bob-ai-cli doctor`
works without installing, if you just want to smoke-test it.)

> The npm package is `bob-ai-cli`, not `bob-cli` — the name `bob-cli` already
> belongs to a different author on npm, and installing it would give you *their*
> tool. The command you type is still `BOB`.

**Before it is published**, or to run your own fork:

```bash
git clone https://github.com/<you>/BOB-CLI.git
cd BOB-CLI/server
npm install
npm install -g .
```

There is no separate build step: `npm install` triggers the `prepare` script,
which compiles `src/` → `dist/` for you, and `postinstall` generates the Prisma
client the CLI needs. `npm install -g .` copies `dist/` (never `src/`), which is
exactly why that build has to happen first.

`npm install -g github:<you>/BOB-CLI` does **not** work — npm cannot target the
`server/` subdirectory of a monorepo. See [DEPLOY.md](./DEPLOY.md) for the
deployment guide and the supported install paths.

### 1. Configure
```bash
BOB setup
```
Interactive wizard: pick your AI provider, enter your API key (or point at your
local Ollama), choose a model from the list, and set the server URL.

| Provider | Needs | Free option |
|---|---|---|
| Google Gemini | [API key](https://aistudio.google.com/apikey) | ✅ generous free tier |
| OpenAI | [API key](https://platform.openai.com/api-keys) | ❌ |
| Anthropic | [API key](https://console.anthropic.com/settings/keys) | ❌ |
| Ollama | [Install](https://ollama.com/download) + `ollama pull llama3.2` | ✅ 100% local & offline |

### 2. Verify
```bash
BOB doctor
```
Real connection checks: API server, session, and AI provider — each with a
fix hint if something is wrong.

### 3. Login
```bash
BOB login
```
A browser page opens with a device code — approve it, and the session token is
stored encrypted at `~/.better-auth/token.json`.

### 4. Wake up BOB
```bash
BOB up        
```
Choose **Plan Mode** or **Agent Mode** and start building.

## Commands

| Command | Description |
|---|---|
| `BOB setup` | Configure AI provider, key, model and server (interactive) |
| `BOB doctor` | Verify server, session and AI connections with live checks |
| `BOB login` | Device-flow authentication (`--server-url` overrides the saved config) |
| `BOB whoami` | Show the currently logged-in user (`--server-url` supported) |
| `BOB logout` | Clear the stored session |
| `BOB wakeup` | Start the AI assistant (Plan Mode / Agent Mode). `BOB up` is an alias |
| `BOB history` | Browse, resume (Plan/Agent), view or delete past conversations |
| `BOB -v` | Print the version — read from the installed `package.json`, never hardcoded |

## Inside a session

```
/plan   → switch to Plan Mode (tool-assisted AI chat)
/agent  → switch to Agent Mode (autonomous application generator)
/help   → show available commands
exit    → leave (or Ctrl+C anytime)
```

**Agent mode example:**
```
◆  What would you like to build?
│  Build a todo app with html
```
BOB generates the full project — files, folder structure and run instructions —
in your current directory.

## Setup (as a developer)

```bash
git clone https://github.com/<you>/BOB-CLI.git
cd BOB-CLI

# API server
cd server
cp .env.example .env        # fill in DATABASE_URL first (see table below)
npm install                 # runs: prepare (tsc build) + postinstall (prisma generate)
npx prisma db push          # create tables in your database

# Web client
cd ../client
npm install
cp .env.example .env.local  # point it at your API server

# Run everything
cd ../server && npm run dev      # API on :3005
cd ../client && npm run dev      # Web on :3000
```

### Environment variables (server/.env)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres/Neon connection string (`sslmode=verify-full`) |
| `BETTER_AUTH_URL` | Public URL of the API server |
| `BETTER_AUTH_SECRET` | Session signing secret (`openssl rand -base64 32`) |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | GitHub OAuth App ([create one](https://github.com/settings/developers)) |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Optional fallback AI key (users bring their own via `BOB setup`) |
| `GOOGLE_MODEL` | Default model (e.g. `gemini-3.6-flash`) |
| `CLIENT_APP_URL` | Web client URL (CORS + trusted origins) |
| `port` | Server port (default 3005) |

The GitHub OAuth App callback URL must be:
`<BETTER_AUTH_URL>/api/auth/callback/github`

### Environment variables (client/.env.local)

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Public URL of this web app (device-approval redirect target) |
| `NEXT_PUBLIC_AUTH_SERVER_URL` | Base URL of the API server (Better Auth client + REST calls) |

> Both are `NEXT_PUBLIC_*`, so Next.js **inlines them at build time** — changing
> them requires a rebuild/redeploy, not just a restart.

### The web client (`client/`)

Next.js 16 App Router app serving:

| Route | What it does |
|---|---|
| `/` | Marketing landing page — interactive Three.js hero, product preview, Plan/Agent/Chat showcase, provider logos, one-command install (copy-to-clipboard), and command reference |
| `/sign-in` | GitHub sign-in (Better Auth client) |
| `/approve` | Device-flow approval page the CLI opens during `BOB login` |
| `/device` | Manual device-code entry |
| `/dashboard`, `/dashboard/[id]` | Saved conversations: list, search, detail, delete |
| `/profile`, `/settings` | Account and preferences |

The landing page is built around three focused components:

- `client/components/three-hero.tsx` — a dynamically imported Three.js scene with capped DPR,
  off-screen/tab-hidden pause, `prefers-reduced-motion` support, theme-aware opacity, and full
  GPU resource disposal on unmount.
- `client/components/hero-preview.tsx` — a static product mockup that shows a real Plan-mode
  conversation, so visitors see the experience before installing.
- `client/components/mode-showcase.tsx` — accessible Plan/Agent/Chat tabs with arrow-key
  navigation and a terminal preview for each mode.

Provider logos live in `client/public/icons/` and are rendered as CSS backgrounds, which keeps
the SVGs out of `next/image` optimization and lets dark-mode-only inversion work with a class.

## Deployment

See **[DEPLOY.md](./DEPLOY.md)** for the full guide: API server on
Render/Railway, web client on Vercel, and pointing the CLI at your hosted
server (one line in `server/src/cli/lib/user-config.ts`).

## Security notes

- Session tokens stored **AES-256-GCM encrypted** with a per-machine key
- Tokens are never printed to the terminal or server logs
- AI API keys stay in the user's local config — the server never touches them
- `npm audit` in `server/`: **0 vulnerabilities**
- `npm audit --omit=dev` in `client/`: **0 production vulnerabilities**; the four
  remaining moderate advisories are confined to the `shadcn` CLI dev dependency

## Tech stack

- **CLI:** Node.js (>=20.11), commander, @clack/prompts, chalk, yocto-spinner, boxen, marked
- **AI:** Vercel AI SDK v7 + @ai-sdk/google, @ai-sdk/openai, @ai-sdk/anthropic, @ai-sdk/openai-compatible (Ollama)
- **Server:** Express 5, Better Auth (device authorization), Prisma 7, PostgreSQL
- **Web:** Next.js 16 (App Router), React 19, Tailwind CSS v4, shadcn/ui, Three.js, Better Auth React client, ESLint 9

### Install scripts (server/scripts/)

The two lifecycle scripts — `postinstall.mjs` (guarded `prisma generate`) and
`prepare.mjs` (build guard) — are deliberately plain `.mjs`: npm runs them
*before* TypeScript exists, so they must be runnable by bare `node`. They are
still fully type-checked via `tsconfig.scripts.json` (`checkJs` + JSDoc
annotations); `npm test` runs the source typecheck **and** the scripts
typecheck. Publishing additionally runs `prepublishOnly`
(typecheck + build), so a broken tree cannot reach npm.

