# BOB CLI

A terminal-based AI coding assistant with GitHub device-flow authentication, persistent conversation history, and autonomous app generation — powered by Google Gemini, OpenAI, Anthropic, or a **100% local** Ollama model.

## Features

- **Device-flow login** — authenticate via browser approval, with no passwords in the terminal
- **Plan mode** — select tools (Web Search, Terminal, Code Sandbox, File Management, URL Reader, Download) and collaborate step by step
- **Agent mode** — describe an application and BOB generates the complete file structure and runnable code
- **In-session mode switching** — switch anytime with `/agent` or `/plan` without losing context
- **Conversation history** — list, inspect, resume (in Plan or Agent mode), or delete past conversations via CLI or web dashboard
- **Multi-provider AI** — Google Gemini, OpenAI, Anthropic Claude, or local Ollama (free and offline)
- **Security-first design** — AES-256-GCM encrypted session tokens, workspace path jailing, SSRF guards, and approval-gated shell/file tools

## Project Structure

- `server/` — Express 5 API server, Better Auth + Prisma 7 backend, and the `bob-ai-cli` Node.js CLI
- `client/` — Next.js 16 (App Router) web landing page, device-flow approval UI, and conversation dashboard
- `render.yaml` — Render Blueprint configuration for deploying the API server

## Requirements

- **Node.js** `>= 20.11`
- **PostgreSQL** (local or hosted, e.g., Neon) for the API server
- **GitHub OAuth App** with **Device Flow** enabled

## Quick Start (CLI)

```bash
npm install -g bob-ai-cli
BOB setup
BOB login
BOB up
```

## Commands

| Command | Description |
|---|---|
| `BOB setup` | Configure AI provider, API key, model, and server URL |
| `BOB doctor` | Verify API server, session, and AI provider connectivity |
| `BOB login` | Authenticate with GitHub via OAuth device flow |
| `BOB whoami` | Display the currently authenticated account |
| `BOB logout` | Clear the stored local session |
| `BOB up` (or `BOB wakeup`) | Start an interactive session (Plan Mode / Agent Mode) |
| `BOB history` | Browse, resume, inspect, or delete past conversations |

## Tech Stack

- **CLI:** Node.js (`>=20.11`), Commander, `@clack/prompts`, Vercel AI SDK
- **Server:** Express 5, Better Auth, Prisma 7, PostgreSQL
- **Web:** Next.js 16 (App Router), React 19, Tailwind CSS v4, shadcn/ui

## Local Development

### 1. API Server (`server/`)

```bash
cd server
cp .env.example .env
npm install
npx prisma migrate deploy
npm run dev
```

Fill `DATABASE_URL`, `BETTER_AUTH_SECRET`, `GITHUB_CLIENT_ID`, and `GITHUB_CLIENT_SECRET` in `server/.env`. The server runs on `http://localhost:3005` by default.

### 2. Web Client (`client/`)

```bash
cd client
cp .env.example .env.local
npm install
npm run dev
```

Set `NEXT_PUBLIC_APP_URL=http://localhost:3000` and `NEXT_PUBLIC_AUTH_SERVER_URL=http://localhost:3005` in `client/.env.local`.

### 3. CLI (`server/`)

```bash
cd server
npm run build
npm link
BOB doctor
```

## Verification

```bash
cd server
npm run typecheck
npm test
npm run build
```

```bash
cd client
npx tsc --noEmit
npm run lint
npm run build
```

## Deployment

1. **PostgreSQL:** Create a Postgres database (e.g., Neon) and copy its `DATABASE_URL` (use `sslmode=verify-full` where supported).
2. **GitHub OAuth App:** Create an OAuth App in GitHub Developer Settings, enable **Device Flow**, and set the callback URL to `<YOUR_API_URL>/api/auth/callback/github`.
3. **API Server (Render):** Deploy using `render.yaml` (`rootDir: server`, build: `npm install --include=dev && npm run build && npx prisma generate`, start: `npx prisma migrate deploy && npm start`, health check: `/health`). Set `DATABASE_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `CLIENT_APP_URL`.
4. **Web Client (Vercel):** Import the repository with Root Directory `client`, set `NEXT_PUBLIC_APP_URL` and `NEXT_PUBLIC_AUTH_SERVER_URL`, and deploy.
5. **CLI Package (npm):** Update `DEFAULT_SERVER_URL` in `server/src/cli/lib/user-config.ts` to your hosted API URL, then run `npm publish --access public` inside `server/`.

## Security

- Local CLI session tokens are encrypted with AES-256-GCM using a per-machine key under `~/.better-auth/`.
- AI provider API keys stay local in `~/.better-auth/config.json` (restricted to owner-only `0600` permissions on POSIX) and are never sent to the BOB API server.
- Server endpoints enforce session authentication, strict CORS + Origin CSRF protection, rate limiting, and Zod input validation.

## License

ISC — see [LICENSE](./LICENSE).
