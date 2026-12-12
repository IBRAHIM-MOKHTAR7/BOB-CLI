import type { NextFunction, Request, Response } from "express";

import { env } from "../../lib/env.js";

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {

  res.setHeader("X-Content-Type-Options", "nosniff");

  res.setHeader("X-Frame-Options", "DENY");

  res.setHeader("Referrer-Policy", "no-referrer");

  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");

  res.setHeader("Cross-Origin-Resource-Policy", "same-site");

  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");

  if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
  }

  if (env.isProduction) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  next();
}
