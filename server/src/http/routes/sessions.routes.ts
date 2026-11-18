/**
 * مسارات الجلسات (Sessions Routes)
 *
 * `/api/sessions` — إدارة الأجهزة/الجلسات لصفحة الإعدادات في الويب.
 *
 * الملاحظة الأمنية: المصادقة مطلوبة لكل المسارات، والحد مقيّد بجميع العمليات
 * معًا (bucket واحد) لأن كلها خفيفة ولا داعي لميزانيات منفصلة لكل واحدة.
 */

import { Router } from "express";
import * as sessions from "../controllers/session.controller.js";
import { rateLimitGuard } from "../middleware/rate-limit-guard.js";
import { requireAuth } from "../middleware/require-auth.js";

/** يُنشئ Router الجلسات؛ المصادقة والحد يُطبّقان قبل أي معالج. */
export function createSessionRoutes(): Router {
  const router = Router();

  // بدون جلسة صالحة لا يمكن عرض الجلسات أو إبطالها.
  router.use(requireAuth);
  // 60 عملية/دقيقة كافية لصفحة إعدادات، وتمنع إساءة استخدام حذف الجلسات.
  router.use(rateLimitGuard({ limit: 60, windowMs: 60_000, bucket: "sessions" }));

  // عرض الجلسات: لا يعيد الرموز مطلقًا.
  router.get("/", sessions.listSessions);
  // إبطال جلسة محددة بعد التحقق من ملكيتها في المتحكّم.
  router.delete("/:id", sessions.revokeSession);

  return router;
}
