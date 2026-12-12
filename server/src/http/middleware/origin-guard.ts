import type { NextFunction, Request, Response } from "express";

import { ApiError } from "../../lib/api-error.js";

import { allOrigins } from "../../lib/env.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function originGuard(req: Request, _res: Response, next: NextFunction): void {

  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const authorization = req.headers.authorization;
  if (typeof authorization === "string" && authorization.startsWith("Bearer ")) {
    next();
    return;
  }

  const origin = resolveOrigin(req);
  if (!origin) {

    next();
    return;
  }

  if (allOrigins().includes(origin)) {
    next();
    return;
  }

  next(ApiError.forbidden(`Origin "${origin}" is not allowed to modify data on this API`));
}

function resolveOrigin(req: Request): string | null {
  const origin = req.headers.origin;
  if (typeof origin === "string" && origin.length > 0) {
    try {

      return new URL(origin).origin;
    } catch {

      return origin;
    }
  }

  const referer = req.headers.referer;
  if (typeof referer === "string" && referer.length > 0) {
    try {

      return new URL(referer).origin;
    } catch {

      return null;
    }
  }

  return null;
}
