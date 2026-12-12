import express, { type Express } from "express";

import cors, { type CorsOptions } from "cors";

import { toNodeHandler } from "better-auth/node";

import { auth } from "./lib/auth.js";

import { env, allOrigins } from "./lib/env.js";

import { applyRateLimitHeaders, rateLimiter, rateLimitKey } from "./lib/rate-limit.js";

import { ApiError, errorHandler, notFoundHandler } from "./lib/api-error.js";

import { logger } from "./lib/logger.js";

import { originGuard } from "./http/middleware/origin-guard.js";

import { securityHeaders } from "./http/middleware/security-headers.js";

import { deviceRedirect } from "./http/controllers/auth.controller.js";

import { createApiRouter } from "./http/routes/index.js";

const log = logger.child("http");

const BODY_LIMIT = "512kb";

const GLOBAL_RATE_LIMIT = {
  limit: env.isProduction ? 300 : 2_000,
  windowMs: 60_000,
  bucket: "global",
} as const;

function corsOptions(): CorsOptions {

  const allowed = new Set(allOrigins());

  return {
    origin(origin, callback) {
      if (!origin) {

        callback(null, true);
        return;
      }

      callback(null, allowed.has(origin));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],

    maxAge: 600,
  };
}

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");

  app.set("trust proxy", 1);

  app.use(securityHeaders);

  app.use(cors(corsOptions()));

  app.all("/api/auth/*splat", toNodeHandler(auth));

  app.use(express.json({ limit: BODY_LIMIT }));

  app.use(originGuard);

  app.use((req, res, next) => {
    const result = rateLimiter.check(rateLimitKey(req), GLOBAL_RATE_LIMIT);

    applyRateLimitHeaders(res, result);
    if (!result.allowed) {
      next(ApiError.tooManyRequests("Too many requests — slow down and try again shortly"));
      return;
    }
    next();
  });

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "bob-api", env: env.nodeEnv });
  });

  app.get("/device", deviceRedirect);

  app.use("/api", createApiRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  log.debug(`CORS allow-list: ${env.trustedOrigins.join(", ")}`);
  return app;
}
