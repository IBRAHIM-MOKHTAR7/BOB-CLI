/**
 * مسارات المحادثات (Conversations Routes)
 *
 * `/api/conversations` — خلفية سجل المحادثات المشتركة بين الـ CLI وتطبيق الويب.
 *
 * سياسة الحدود: القراءات رخيصة ومتكررة فلها سقف مرتفع، أما الكتابات فمحدودة
 * بشكل منفصل كي لا يستنزف عميل خارج عن السيطرة قاعدة البيانات.
 */

import { Router } from "express";
import * as conversations from "../controllers/conversation.controller.js";
import { rateLimitGuard } from "../middleware/rate-limit-guard.js";
import { requireAuth } from "../middleware/require-auth.js";

// ثابت للوضوح: كل النوافذ هنا دقيقة واحدة، وتغييره في مكان واحد يطبّقه على الكل.
const MINUTE = 60_000;

/** يُنشئ Router المحادثات، وكل مساراته محمية بالمصادقة. */
export function createConversationRoutes(): Router {
  const router = Router();

  // حماية جماعية: لا يمكن الوصول إلى أي مسار محادثة دون جلسة صالحة.
  // وضعها هنا أفضل من تكرارها في كل مسار، ويمنع نسيانها عند إضافة مسار جديد.
  router.use(requireAuth);

  // قراءة القائمة: 120/دقيقة.
  router.get(
    "/",
    rateLimitGuard({ limit: 120, windowMs: MINUTE, bucket: "conversations:list" }),
    conversations.listConversations
  );

  // إنشاء محادثة: 30/دقيقة لأنها تكتب صفًا جديدًا في قاعدة البيانات.
  router.post(
    "/",
    rateLimitGuard({ limit: 30, windowMs: MINUTE, bucket: "conversations:create" }),
    conversations.createConversation
  );

  // قراءة محادثة واحدة ورسائلها: 120/دقيقة.
  router.get(
    "/:id",
    rateLimitGuard({ limit: 120, windowMs: MINUTE, bucket: "conversations:get" }),
    conversations.getConversation
  );

  // إضافة رسالة: 120/دقيقة؛ كل رسالة كتابة مستقلة لكنها جزء من تدفق دردشة طبيعي.
  router.post(
    "/:id/messages",
    rateLimitGuard({ limit: 120, windowMs: MINUTE, bucket: "conversations:message" }),
    conversations.addMessage
  );

  // الحذف: 30/دقيقة لأنه عملية تدميرية ولا تحتاج تكرارًا كبيرًا.
  router.delete(
    "/:id",
    rateLimitGuard({ limit: 30, windowMs: MINUTE, bucket: "conversations:delete" }),
    conversations.deleteConversation
  );

  // إعادة التسمية: 60/دقيقة؛ الـ CLI قد يزامن العنوان أكثر من مرة أثناء الجلسة.
  router.patch(
    "/:id",
    rateLimitGuard({ limit: 60, windowMs: MINUTE, bucket: "conversations:rename" }),
    conversations.renameConversation
  );

  return router;
}
