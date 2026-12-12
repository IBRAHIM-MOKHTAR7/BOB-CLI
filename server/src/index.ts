import type { Server } from "node:http";

import { createApp } from "./app.js";

import prisma from "./lib/db.js";

import { env } from "./lib/env.js";

import { logger } from "./lib/logger.js";

const log = logger.child("server");

const app = createApp();

const server: Server = app.listen(env.port, () => {
  log.info(`BOB API listening on http://localhost:${env.port} (${env.nodeEnv})`);
});

async function shutdown(signal: string, exitCode = 0): Promise<void> {
  log.info(`Received ${signal} — shutting down`);

  const forceExit = setTimeout(() => {
    log.error("Shutdown timed out after 10s — forcing exit");
    process.exit(1);
  }, 10_000);

  forceExit.unref();

  server.close(async () => {
    try {
      await prisma.$disconnect();
    } catch (error) {

      log.error(`Prisma disconnect failed: ${error instanceof Error ? error.message : error}`);
    }
    log.info("Shutdown complete");
    process.exit(exitCode);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

process.on("unhandledRejection", (reason) => {
  log.error(
    `Unhandled promise rejection: ${reason instanceof Error ? reason.stack : String(reason)}`
  );
});

process.on("uncaughtException", (error) => {
  log.error(`Uncaught exception: ${error.stack ?? error.message}`);
  void shutdown("uncaughtException", 1);
});
