import type { Request, Response } from "express";

import { asyncHandler, ApiError } from "../../lib/api-error.js";
import { parseParams } from "../../lib/validation-helpers.js";
import { idParamSchema } from "../../lib/validators.js";

import { sessionRepository } from "../../repositories/session.repository.js";
import { getAuthContext } from "../middleware/require-auth.js";

export const listSessions = asyncHandler(async (req: Request, res: Response) => {

  const { user, session } = getAuthContext(req);

  const sessions = await sessionRepository.listForUser(user.id);
  res.json({
    sessions: sessions.map((item) => ({
      id: item.id,
      ipAddress: item.ipAddress,
      userAgent: item.userAgent,
      createdAt: item.createdAt,
      expiresAt: item.expiresAt,

      current: item.id === session.id,
    })),
  });
});

export const revokeSession = asyncHandler(async (req: Request, res: Response) => {
  const { user, session } = getAuthContext(req);
  const { id } = parseParams(idParamSchema, req.params);

  const target = await sessionRepository.findOwned(id, user.id);
  if (!target) {
    throw ApiError.notFound("Session not found");
  }

  if (target.id === session.id) {
    throw ApiError.badRequest("This is your current session — use sign out instead");
  }

  await sessionRepository.revoke(target.id);
  res.json({ revoked: true });
});
