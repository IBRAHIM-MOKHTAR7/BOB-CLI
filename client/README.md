# BOB CLI — Web Client

Next.js 16 (App Router) frontend for BOB CLI: the marketing landing page,
device-flow sign-in/approval, and the authenticated dashboard for browsing
conversations saved by the terminal CLI.

This app never talks to the database directly — all data goes through the
BOB API server (`server/`) via `lib/api.ts`, authenticated by Better Auth
session cookies.

## Getting started

```bash
npm install
cp .env.example .env.local   # point it at your API server
npm run dev                  # http://localhost:3000
```

The API server must be running (`cd ../server && npm run dev`, port 3005) for
sign-in and dashboard data to work.

## Environment variables

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Public URL of this app (device-approval redirect target) |
| `NEXT_PUBLIC_AUTH_SERVER_URL` | Base URL of the API server |

Both are `NEXT_PUBLIC_*`, so they are **inlined at build time** — changing
them requires a rebuild/redeploy, not just a restart.

## Routes

| Route | What it does |
|---|---|
| `/` | Landing page — hero, modes, features, providers, security, install, commands |
| `/sign-in` | GitHub sign-in (Better Auth) |
| `/device` | Manual device-code entry for CLI login |
| `/approve` | Device-flow approval page opened during `BOB login` |
| `/dashboard`, `/dashboard/[id]` | Saved conversations: list, search, detail, delete |
| `/profile`, `/settings` | Account info and session/device management |

## Layout

- `app/` — routes (App Router); `(auth)/` groups auth pages without a URL segment
- `components/` — feature components; `components/landing/` holds the landing
  page sections, `components/ui/` holds shadcn/ui primitives
- `lib/` — `api.ts` (typed fetch wrapper), `auth-client.ts` (Better Auth React
  client), `conversations.ts` (display helpers), `env.ts` (env validation)
- `hooks/` — shared client hooks

## Scripts

```bash
npm run dev     # development server
npm run build   # production build
npm run lint    # ESLint
npx tsc --noEmit  # typecheck
```

See the repository root `README.md` and `DEPLOY.md` for the full stack
(server + client + CLI) and deployment instructions.
