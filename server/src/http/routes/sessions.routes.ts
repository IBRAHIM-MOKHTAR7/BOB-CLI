import { Router } from "express";
import * as sessions from "../controllers/session.controller.js";
import { rateLimitGuard } from "../middleware/rate-limit-guard.js";
import { requireAuth } from "../middleware/require-auth.js";

export function createSessionRoutes(): Router {
  const router = Router();

  router.use(requireAuth);

  router.use(rateLimitGuard({ limit: 60, windowMs: 60_000, bucket: "sessions" }));

  router.get("/", sessions.listSessions);

  router.delete("/:id", sessions.revokeSession);

  return router;
}
