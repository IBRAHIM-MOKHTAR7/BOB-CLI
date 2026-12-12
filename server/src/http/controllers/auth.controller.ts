import type { Request, Response } from "express";

import { asyncHandler } from "../../lib/api-error.js";

import { env } from "../../lib/env.js";

import { parseQuery } from "../../lib/validation-helpers.js";
import { deviceRedirectQuerySchema } from "../../lib/validators.js";

import { resolveAuthContext } from "../middleware/require-auth.js";

export const getCurrentSession = asyncHandler(async (req: Request, res: Response) => {

  const context = await resolveAuthContext(req);
  if (!context) {

    res.status(401).json({ error: "No active session", code: "UNAUTHORIZED" });
    return;
  }

  res.json({ user: context.user, session: context.session });
});

export const deviceRedirect = asyncHandler(async (req: Request, res: Response) => {

  const { user_code } = parseQuery(deviceRedirectQuerySchema, req.query);

  const target = new URL("/device", env.clientAppUrl);

  if (user_code) target.searchParams.set("user_code", user_code);

  res.redirect(target.toString());
});
