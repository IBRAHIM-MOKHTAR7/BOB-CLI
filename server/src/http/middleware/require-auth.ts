import type { NextFunction, Request, Response } from "express";

import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../../lib/auth.js";
import { ApiError } from "../../lib/api-error.js";
import { logger } from "../../lib/logger.js";
import type { AuthContext } from "../auth-context.js";

const log = logger.child("auth");

export async function resolveAuthContext(req: Request): Promise<AuthContext | null> {
  try {

    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session?.user) return null;

    return {
      user: {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        image: session.user.image,
      },
      session: {
        id: session.session.id,
        userId: session.session.userId,
        expiresAt: session.session.expiresAt,
      },
    };
  } catch (error) {

    log.debug(`Session lookup failed: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {

  req.auth = (await resolveAuthContext(req)) ?? undefined;
  if (!req.auth) {

    next(ApiError.unauthorized("Unauthorized — sign in with 'BOB login' or the web app"));
    return;
  }
  next();
}

export function getAuthContext(req: Request): AuthContext {
  if (!req.auth) throw ApiError.unauthorized();
  return req.auth;
}
