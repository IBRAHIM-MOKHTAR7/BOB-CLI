# Deploying BOB CLI

This guide covers the production setup:

- **Database:** Neon (or any PostgreSQL provider)
- **API + auth server:** Render (or Railway/Fly.io)
- **Web client:** Vercel
- **CLI package:** npm

> For the full Arabic architecture and rebuild walkthrough, see
> [`PROJECT_MANUAL.md`](./PROJECT_MANUAL.md). This file is the short, English
> deployment checklist.

---

## 1. Create the database

1. Create a PostgreSQL database on [Neon](https://neon.tech) (or Render Postgres).
2. Copy the connection string. Keep TLS verification enabled:
   `?sslmode=verify-full&channel_binding=require`
3. From `server/`, apply the Prisma migrations against the production database:

   ```bash
   cd server
   DATABASE_URL="postgresql://..." npx prisma migrate deploy
   ```

   If you are creating a throwaway environment and do not need migration
   history, `npx prisma db push` also works. Prefer `migrate deploy` in
   production.

---

## 2. Create the GitHub OAuth app

Create a GitHub OAuth App at <https://github.com/settings/developers>:

| Field | Value |
|---|---|
| Application name | `BOB CLI` (or your fork name) |
| Homepage URL | Your web client URL, e.g. `https://bob-app.vercel.app` |
| Authorization callback URL | `https://<your-api-host>/api/auth/callback/github` |

Enable **Device Flow** in the app settings — `BOB login` uses it.

For local development, use:

- Homepage URL: `http://localhost:3000`
- Callback URL: `http://localhost:3005/api/auth/callback/github`

---

## 3. Deploy the API server (Render)

Create a **Web Service** from the repository:

| Setting | Value |
|---|---|
| Root Directory | `server` |
| Runtime | Node |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Health Check Path | `/health` |

`npm install` runs both lifecycle scripts:

- `prepare.mjs` compiles `src/` to `dist/`
- `postinstall.mjs` runs `prisma generate` when `DATABASE_URL` is available

Set these environment variables:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Your Neon/Postgres connection string |
| `BETTER_AUTH_URL` | Your Render service URL, e.g. `https://bob-api.onrender.com` |
| `BETTER_AUTH_SECRET` | A random string of **32+ characters** (`openssl rand -base64 32`) |
| `GITHUB_CLIENT_ID` | From the GitHub OAuth app |
| `GITHUB_CLIENT_SECRET` | From the GitHub OAuth app |
| `CLIENT_APP_URL` | Your Vercel URL, e.g. `https://bob-app.vercel.app` |
| `EXTRA_TRUSTED_ORIGINS` | Optional extra Better Auth origins, comma-separated |
| `ALLOWED_ORIGINS` | Optional extra CORS origins, comma-separated |

Do **not** set `PORT` manually on Render — it is injected automatically. The
server accepts both `PORT` and `port`.

After the first deploy:

```bash
curl https://<your-api-host>/health
```

You should get a healthy JSON response.

### Applying migrations on future deploys

Render's free plan does not include a pre-deploy command. Run migrations
manually before deploying schema changes:

```bash
cd server
DATABASE_URL="postgresql://..." npx prisma migrate deploy
```

On paid plans, add that command as a **Pre-Deploy Command**.

---

## 4. Deploy the web client (Vercel)

Import the repository into Vercel:

| Setting | Value |
|---|---|
| Root Directory | `client` |
| Framework Preset | Next.js |
| Build Command | `npm run build` |
| Output Directory | `.next` (default) |

Set these environment variables (Production and Preview as needed):

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Your Vercel URL, e.g. `https://bob-app.vercel.app` |
| `NEXT_PUBLIC_AUTH_SERVER_URL` | Your Render API URL, e.g. `https://bob-api.onrender.com` |

Both are `NEXT_PUBLIC_*`, so they are inlined at build time. Changing either
requires a new deployment, not just a restart.

After deploying, update:

1. The GitHub OAuth **Homepage URL** to the Vercel URL.
2. The Render `CLIENT_APP_URL` to the Vercel URL.
3. The GitHub OAuth **callback URL** if the API host changed.

---

## 5. Publish the CLI to npm

From `server/`:

```bash
npm login
npm pack --dry-run   # confirm dist/, prisma/, scripts/, .env.example; no .env
npm publish --access public
```

`prepublishOnly` runs `npm run typecheck && npm run build` automatically.

The published package is `bob-ai-cli`, and the installed command is `BOB`
(also aliased as `bob`).

After publishing, users install it with:

```bash
npm install -g bob-ai-cli
BOB setup
BOB login
BOB up
```

---

## 6. Point the CLI at production

`BOB setup` stores the API URL in the user's local config. Enter your Render
URL when prompted:

```text
https://<your-api-host>
```

Then verify:

```bash
BOB doctor
BOB login
BOB whoami
BOB up
```

`BOB doctor` checks the API health endpoint, authentication, and the configured
AI provider in one pass.

---

## 7. Post-deploy checklist

- [ ] `https://<api-host>/health` returns healthy
- [ ] GitHub OAuth callback URL matches `BETTER_AUTH_URL`
- [ ] `CLIENT_APP_URL` is the exact Vercel origin (no trailing slash)
- [ ] `BETTER_AUTH_SECRET` is 32+ random characters, not the placeholder
- [ ] `DATABASE_URL` uses TLS (`sslmode=verify-full`)
- [ ] Web sign-in works and `/dashboard` loads conversations
- [ ] `BOB login` completes the device flow
- [ ] `BOB doctor` passes
- [ ] `npm pack --dry-run` does not include `.env`
- [ ] No real secrets are committed to Git

---

## Security notes

- AI provider keys live on the user's machine; the API server never receives
  them.
- Session tokens are encrypted locally with AES-256-GCM.
- Never commit `server/.env` or `client/.env.local`.
- Rotate `BETTER_AUTH_SECRET` and the GitHub client secret immediately if they
  were ever exposed in a screenshot, log, or commit.
