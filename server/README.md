# bob-ai-cli

Terminal AI coding assistant with device-flow login, Plan and Agent modes, saved
conversation history, and multi-provider support:

- Google Gemini
- OpenAI
- Anthropic Claude
- **Ollama** — run fully local, with no API key

This package installs the `BOB` command and also ships the BOB API server used
for authentication and conversation storage. AI requests go directly from your
machine to your chosen provider; the API server never sees your AI keys.

## Install

```bash
npm install -g bob-ai-cli
```

The command you type is `BOB` (also available as `bob`).

## Quick start

```bash
BOB setup     # choose a provider and paste your API key
BOB login     # approve the device code in your browser
BOB up        # start a session and pick a mode
```

## Modes

- **Plan mode** — turn a request into a reviewable, step-by-step plan using
  only the tools you enable for the session.
- **Agent mode** — describe an app and BOB generates the complete file
  structure and code autonomously.

`BOB up` asks which tools to enable before you pick a mode. Switch modes
inside a session with `/plan` or `/agent`.

## Commands

| Command | What it does |
|---|---|
| `BOB login` | Authenticate with GitHub via device flow |
| `BOB up` | Start a chat session and choose a mode |
| `BOB history` | Browse and resume past conversations |
| `BOB setup` | Configure AI providers and defaults |
| `BOB doctor` | Diagnose your configuration and connections |
| `BOB whoami` | Show the signed-in account |
| `BOB logout` | Clear the stored session token |

## Self-hosting the API

The package includes the compiled API server (`dist/index.js`) and the Prisma
schema. See `.env.example` in the package for the required environment
variables, and the root `README.md` for Render/Vercel deployment instructions.

## Security

- Session tokens are encrypted locally with AES-256-GCM.
- AI API keys stay in your local configuration.
  - Deliberate tradeoff: the key is stored **plaintext** in `~/.better-auth/config.json`
    (the OS keychain/keytar was rejected to avoid native dependencies breaking global
    CLI installs). Mitigation: the file is set to `0600` (owner-only) after every write
    on POSIX, and the `~/.better-auth/` directory is excluded from Git/sync just like
    `token.json`.
- The server stores authentication, conversation history, and user settings only.
- `npm audit` reports 0 vulnerabilities in the current release.

## License

ISC — see `LICENSE`.
