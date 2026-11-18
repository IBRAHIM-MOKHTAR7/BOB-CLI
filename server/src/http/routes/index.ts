/**
 * مجمّع مسارات الـ API (API Router)
 *
 * يجمع سطح الـ API بالكامل. يُركّب تحت `/api` في `app.ts`، بحيث يملك كل ملف
 * مسارات موردًا واحدًا ويبقى قابلًا للاختبار بشكل مستقل.
 *
 * هذا الفصل يمنع تضخّم `app.ts` ويجعل إضافة مورد جديد عملية موضعية:
 * ملف مسارات + سطر تركيب هنا.
 */

import { Router } from "express";
// كل مصنع يُنشئ Router خاصًا بمورده، دون حالة مشتركة بين الطلبات.
import { createAuthRoutes } from "./auth.routes.js";
import { createConversationRoutes } from "./conversations.routes.js";
import { createSessionRoutes } from "./sessions.routes.js";

/** يبني شجرة المسارات النهائية التي تُركّب تحت `/api`. */
export function createApiRouter(): Router {
  const router = Router();

  // مسارات الهوية تُركّب على الجذر (`/me`)، لذا لا تحتاج بادئة.
  router.use(createAuthRoutes());
  // بادئة المورد تحدد مساحة الأسماء: `/api/conversations/...`.
  router.use("/conversations", createConversationRoutes());
  // إدارة الأجهزة/الجلسات: `/api/sessions/...`.
  router.use("/sessions", createSessionRoutes());

  return router;
}
