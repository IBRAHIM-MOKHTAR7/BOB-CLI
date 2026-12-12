import { Router } from "express";

import { createAuthRoutes } from "./auth.routes.js";
import { createConversationRoutes } from "./conversations.routes.js";
import { createSessionRoutes } from "./sessions.routes.js";

export function createApiRouter(): Router {
  const router = Router();

  router.use(createAuthRoutes());

  router.use("/conversations", createConversationRoutes());

  router.use("/sessions", createSessionRoutes());

  return router;
}
