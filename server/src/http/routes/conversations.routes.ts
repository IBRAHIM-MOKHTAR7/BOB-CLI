import { Router } from "express";
import * as conversations from "../controllers/conversation.controller.js";
import { rateLimitGuard } from "../middleware/rate-limit-guard.js";
import { requireAuth } from "../middleware/require-auth.js";

const MINUTE = 60_000;

export function createConversationRoutes(): Router {
  const router = Router();

  router.use(requireAuth);

  router.get(
    "/",
    rateLimitGuard({ limit: 120, windowMs: MINUTE, bucket: "conversations:list" }),
    conversations.listConversations
  );

  router.post(
    "/",
    rateLimitGuard({ limit: 30, windowMs: MINUTE, bucket: "conversations:create" }),
    conversations.createConversation
  );

  router.get(
    "/:id",
    rateLimitGuard({ limit: 120, windowMs: MINUTE, bucket: "conversations:get" }),
    conversations.getConversation
  );

  router.get(
    "/:id/messages",
    rateLimitGuard({ limit: 120, windowMs: MINUTE, bucket: "conversations:messages" }),
    conversations.listConversationMessages
  );

  router.post(
    "/:id/messages",
    rateLimitGuard({ limit: 120, windowMs: MINUTE, bucket: "conversations:message" }),
    conversations.addMessage
  );

  router.delete(
    "/:id",
    rateLimitGuard({ limit: 30, windowMs: MINUTE, bucket: "conversations:delete" }),
    conversations.deleteConversation
  );

  router.patch(
    "/:id",
    rateLimitGuard({ limit: 60, windowMs: MINUTE, bucket: "conversations:rename" }),
    conversations.renameConversation
  );

  return router;
}
