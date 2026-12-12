import { cancel, confirm, intro, isCancel, outro } from "@clack/prompts";

import { logger } from "better-auth";

import { createAuthClient } from "better-auth/client";
import { deviceAuthorizationClient } from "better-auth/client/plugins";
import chalk from "chalk";

import crypto from "crypto";
import { Command } from "commander";

import fs from "fs/promises";

import open from "open";

import os from "os";
import path from "path";
import yoctoSpinner from "yocto-spinner";

import { z } from "zod";

import { fileURLToPath } from "url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

import { resolveServerUrl, DEFAULT_SERVER_URL } from "../../lib/user-config.js";

import { ensureOwnerOnlyPermissions } from "../../lib/file-permissions.js";

const DEFAULT_CLI_CLIENT_ID = "bob-cli";
const CLIENT_ID = process.env.GITHUB_CLIENT_ID || DEFAULT_CLI_CLIENT_ID;

export const CONFIG_DIR = path.join(os.homedir(), ".better-auth");

export const TOKEN_FILE = path.join(CONFIG_DIR, "token.json");

const KEY_FILE = path.join(CONFIG_DIR, ".machine-key");

async function getMachineKey() {
  try {
    return await fs.readFile(KEY_FILE);
  } catch (error: any) {

    if (error?.code !== "ENOENT") {
      throw new Error(
        `Cannot read machine key at ${KEY_FILE} (${error?.code ?? error?.message}). ` +
        `Fix the file permissions and retry.`
      );
    }
    await fs.mkdir(CONFIG_DIR, { recursive: true });
    const key = crypto.randomBytes(32);
    await fs.writeFile(KEY_FILE, key);
    await ensureOwnerOnlyPermissions(KEY_FILE);
    return key;
  }
}

function encrypt(plain: string, key: Buffer) {

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);

  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64");
}

function decrypt(payload: string, key: Buffer) {
  const buf = Buffer.from(payload, "base64");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const data = buf.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export interface StoredToken {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  scope?: string;
  expires_at?: string | null;
  created_at?: string;
}

export async function getStoredToken(): Promise<StoredToken | null> {
  try {
    const data = await fs.readFile(TOKEN_FILE, "utf-8");

    let json: any;
    if (data.trimStart().startsWith("{")) {

      json = JSON.parse(data);
      try {
        await storeToken(json);
      } catch {

      }
      return json;
    }

    const key = await getMachineKey();
    json = JSON.parse(decrypt(data.trim(), key));
    return json;
  } catch (error: any) {

    if (error instanceof Error && error.message.startsWith("Cannot read machine key")) {
      throw error;
    }

    if (error?.code !== "ENOENT") {

      console.error(
        chalk.yellow(
          "⚠️  Stored session is unreadable (possibly from another machine). Run 'BOB login' again."
        )
      );
    }
    return null;
  }
}

export async function storeToken(token: any): Promise<boolean> {
  try {

    await fs.mkdir(CONFIG_DIR, { recursive: true });

    const tokenData = {
      access_token: token.access_token,
      refresh_token: token.refresh_token,
      token_type: token.token_type || "Bearer",
      scope: token.scope,

      expires_at: token.expires_in
        ? new Date(Date.now() + token.expires_in * 1000).toISOString()
        : token.expires_at || null,
      created_at: new Date().toISOString(),
    };

    const key = await getMachineKey();

    await fs.writeFile(TOKEN_FILE, encrypt(JSON.stringify(tokenData, null, 2), key), "utf-8");

    await ensureOwnerOnlyPermissions(TOKEN_FILE);
    return true;
  } catch (error: any) {
    console.error(chalk.red("Failed to store token:"), error.message);
    return false;
  }
}

export async function clearStoredToken(): Promise<boolean> {
  try {
    await fs.unlink(TOKEN_FILE);
    return true;
  } catch {
    return false;
  }
}

export async function isTokenExpired(token: StoredToken | null = null): Promise<boolean> {
  const t = token || (await getStoredToken());
  if (!t || !t.expires_at) {

    return true;
  }

  const expiresAt = new Date(t.expires_at);
  const now = new Date();

  return expiresAt.getTime() - now.getTime() < 5 * 60 * 1000;
}

export async function requireAuth(): Promise<StoredToken> {
  const token = await getStoredToken();

  if (!token) {
    console.log(
      chalk.red("❌ Not authenticated. Please run 'BOB login' first.")
    );
    process.exit(1);
  }

  if (await isTokenExpired(token)) {
    console.log(
      chalk.yellow("⚠️  Your session has expired. Please login again.")
    );
    console.log(chalk.gray("   Run: BOB login\n"));
    process.exit(1);
  }

  return token;
}

export async function loginAction(opts: any) {

  const options = z
    .object({
      serverUrl: z.string().optional(),
      clientId: z.string().optional(),
    })
    .parse(opts);

  const serverUrl = options.serverUrl || (await resolveServerUrl()) || DEFAULT_SERVER_URL;
  const clientId = options.clientId || CLIENT_ID;

  intro(chalk.bold("🔐 Better Auth CLI Login"));

  if (!clientId) {

    logger.error("CLIENT_ID is empty");
    console.log(
      chalk.red("\n❌ Invalid --client-id value. Omit it or pass a non-empty client ID.")
    );
    process.exit(1);
  }

  const existingToken = await getStoredToken();
  const expired = await isTokenExpired();

  if (existingToken && !expired) {
    const shouldReauth = await confirm({
      message: "You're already logged in. Do you want to log in again?",
      initialValue: false,
    });

    if (isCancel(shouldReauth) || !shouldReauth) {
      cancel("Login cancelled");
      process.exit(0);
    }
  }

  const authClient = createAuthClient({
    baseURL: serverUrl,
    plugins: [deviceAuthorizationClient()],
  });

  const spinner = yoctoSpinner({ text: "Requesting device authorization..." });
  spinner.start();

  try {

    const { data, error } = await authClient.device.code({
      client_id: clientId,
      scope: "openid profile email",
    });

    spinner.stop();

    if (error || !data) {
      logger.error(
        `Failed to request device authorization: ${(error as any)?.error_description || (error as any)?.message || "Unknown error"
        }`
      );

      if (error?.status === 404) {
        console.log(chalk.red("\n❌ Device authorization endpoint not found."));
        console.log(chalk.yellow("   Make sure your auth server is running."));
      } else if (error?.status === 400) {
        console.log(
          chalk.red("\n❌ Bad request - check your CLIENT_ID configuration.")
        );
      }

      process.exit(1);
    }

    const {
      device_code,
      user_code,
      verification_uri,
      verification_uri_complete,
      interval = 5,
      expires_in,
    } = data;

    console.log("");
    console.log(chalk.cyan("📱 Device Authorization Required"));
    console.log("");

    console.log(
      `Please visit: ${chalk.underline.blue(
        verification_uri_complete || verification_uri
      )}`
    );
    console.log(`Enter code: ${chalk.bold.green(user_code)}`);
    console.log("");

    const shouldOpen = await confirm({
      message: "Open browser automatically?",
      initialValue: true,
    });

    if (!isCancel(shouldOpen) && shouldOpen) {
      const urlToOpen = verification_uri_complete || verification_uri;
      await open(urlToOpen);
    }

    console.log(
      chalk.gray(
        `Waiting for authorization (expires in ${Math.floor(
          (expires_in || 1800) / 60
        )} minutes)...`
      )
    );

    const token = await pollForToken(
      authClient,
      device_code,
      clientId,
      interval,

      expires_in || 1800
    );

    if (token) {

      const saved = await storeToken(token);

      if (!saved) {
        console.log(
          chalk.red("\n❌ Login succeeded, but the token could not be saved.")
        );
        console.log(
          chalk.red("   Run 'BOB login' again after fixing the storage issue.")
        );
        process.exit(1);
      }

      const { data: session } = await authClient.getSession({
        fetchOptions: {
          headers: {
            Authorization: `Bearer ${(token as any).access_token}`,
          },
        },
      });

      outro(
        chalk.green(
          `✅ Login successful! Welcome ${session?.user?.name || session?.user?.email || "User"
          }`
        )
      );

      console.log(chalk.gray(`\n📁 Token saved to: ${TOKEN_FILE}`));
      console.log(
        chalk.gray("   You can now use AI commands without logging in again.\n")
      );
    }
  } catch (err: any) {

    spinner.stop();
    console.error(chalk.red("\nLogin failed:"), err.message);
    process.exit(1);
  }
}

export function pollForToken(
  authClient: any,
  deviceCode: string,
  clientId: string,
  initialInterval: number,
  expiresIn: number
) {
  let pollingInterval = initialInterval;
  const spinner = yoctoSpinner({ text: "", color: "cyan" });
  let dots = 0;

  return new Promise((resolve, reject) => {

    const deadlineMs = Date.now() + expiresIn * 1000;

    const isExpired = () => {
      if (Date.now() <= deadlineMs) return false;
      spinner.stop();
      logger.error("The device code has expired (expired_token).");
      reject(
        new Error("expired_token: the login code expired — run login again")
      );
      return true;
    };

    const poll = async () => {

      if (isExpired()) return;

      dots = (dots + 1) % 4;
      spinner.text = chalk.gray(
        `Polling for authorization${".".repeat(dots)}${" ".repeat(3 - dots)}`
      );
      if (!spinner.isSpinning) spinner.start();

      try {
        const { data, error } = await authClient.device.token({

          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
          device_code: deviceCode,
          client_id: clientId,
          fetchOptions: {
            headers: {

              "user-agent": `Better Auth CLI`,
            },
          },
        });

        if (data?.access_token) {
          spinner.stop();
          console.log(chalk.green("✅ Authenticated successfully!"));

          resolve(data);
          return;
        } else if (error) {
          switch ((error as any).error) {
            case "authorization_pending":

              break;
            case "slow_down":

              pollingInterval += 5;
              break;
            case "access_denied":

              spinner.stop();
              logger.error("Access was denied by the user");
              reject(
                new Error("access_denied: the user denied the authorization")
              );
              return;
            case "expired_token":

              spinner.stop();
              logger.error("The device code has expired. Please try again.");
              reject(
                new Error(
                  "expired_token: the login code expired — run login again"
                )
              );
              return;
            default:

              spinner.stop();
              logger.error(`Error: ${(error as any).error_description}`);
              reject(
                new Error(
                  (error as any).error_description || "Unknown token endpoint error"
                )
              );
              return;
          }
        }

      } catch (err: any) {

        spinner.stop();
        logger.error(`Network error: ${err.message}`);
        reject(new Error(`Network error during polling: ${err.message}`));
        return;
      }

      if (Date.now() + pollingInterval * 1000 > deadlineMs) {
        spinner.stop();
        logger.error("The device code has expired (expired_token).");
        reject(
          new Error("expired_token: the login code expired — run login again")
        );
        return;
      }

      setTimeout(poll, pollingInterval * 1000);
    };

    if (Date.now() + pollingInterval * 1000 > deadlineMs) {
      spinner.stop();
      reject(
        new Error("expired_token: the login code expired — run login again")
      );
      return;
    }

    setTimeout(poll, pollingInterval * 1000);
  });
}

export async function logoutAction() {
  intro(chalk.bold("👋 Logout"));

  const token = await getStoredToken();

  if (!token) {

    console.log(chalk.yellow("You're not logged in."));
    process.exit(0);
  }

  const shouldLogout = await confirm({
    message: "Are you sure you want to logout?",
    initialValue: false,
  });

  if (isCancel(shouldLogout) || !shouldLogout) {
    cancel("Logout cancelled");
    process.exit(0);
  }

  const cleared = await clearStoredToken();

  if (cleared) {
    outro(chalk.green("✅ Successfully logged out!"));
  } else {

    console.log(chalk.yellow("⚠️  Could not clear token file."));
  }
}

export async function whoamiAction(opts: any) {

  const options = z
    .object({
      serverUrl: z.string().optional(),
    })
    .parse(opts);

  const token = await requireAuth();
  if (!token?.access_token) {
    console.log("No access token found. Please login.");
    process.exit(1);
  }

  const serverUrl = options.serverUrl || (await resolveServerUrl()) || DEFAULT_SERVER_URL;

  try {
    const res = await fetch(`${serverUrl.replace(/\/+$/, "")}/api/me`, {
      headers: {
        Authorization: `Bearer ${token.access_token}`,
      },
    });

    if (!res.ok) {

      console.log(chalk.yellow("\nUser session not found or expired. Please run 'BOB login' again."));
      return;
    }

    const data: any = await res.json();
    const user = data?.user;

    if (user) {
      console.log(
        chalk.bold.greenBright(`\n👤 User: ${user.name || "Developer"}
📧 Email: ${user.email}
👤 ID: ${user.id}`)
      );
    } else {

      console.log(chalk.yellow("\nUser not found for this session token."));
    }
  } catch (err: any) {

    console.error(chalk.red("Failed to fetch user details:"), err.message);
  }
}

export const login = new Command("login")
  .description("Login to Better Auth")
  .option("--server-url <url>", "The Better Auth server URL (defaults to BOB setup config)")
  .option("--client-id <id>", "The OAuth client ID", CLIENT_ID)
  .action(loginAction);

export const logout = new Command("logout")
  .description("Logout and clear stored credentials")
  .action(logoutAction);

export const whoami = new Command("whoami")
  .description("Show current authenticated user")
  .option("--server-url <url>", "The Better Auth server URL (defaults to BOB setup config)")
  .action(whoamiAction);
