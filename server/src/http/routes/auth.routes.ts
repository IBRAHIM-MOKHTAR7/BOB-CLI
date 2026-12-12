import { Router } from "express";

import * as authController from "../controllers/auth.controller.js";
import { rateLimitGuard } from "../middleware/rate-limit-guard.js";

export function createAuthRoutes(): Router {
  const router = Router();

  router.get(
    "/me",
    rateLimitGuard({ limit: 60, windowMs: 60_000, bucket: "me" }),
    authController.getCurrentSession
  );

  return router;
}
