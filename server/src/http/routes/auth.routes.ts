/**
 * مسارات الهوية (Auth Routes)
 *
 * تسجّل `/api/me` — نقطة الهوية التي يستخدمها الـ CLI وتطبيق الويب.
 *
 * لماذا لا نحميها بـ `requireAuth`؟ لأنها يجب أن تُعيد 401 واضحًا بدل أن تفرض
 * على المستدعي التمييز بين "غير مسجّل الدخول" وخطأ نقل. المتحكّم نفسه يقرر
 * الاستجابة، ويستخدم `resolveAuthContext` التي لا ترمي استثناءً عند غياب الجلسة.
 */

import { Router } from "express";
// كل معالجات الهوية في وحدة واحدة، ما يسهّل ربط المسارات دون تكرار الاستيراد.
import * as authController from "../controllers/auth.controller.js";
import { rateLimitGuard } from "../middleware/rate-limit-guard.js";

/** يُنشئ Router مستقلًا للهوية، ويُركّب لاحقًا في `createApiRouter`. */
export function createAuthRoutes(): Router {
  const router = Router();

  // حد 60 طلبًا في الدقيقة لكل عميل: كافٍ لاستدعاءات `whoami` المتكررة،
  // ويمنع استخدام النقطة لاستنزاف المصادقة أو قاعدة البيانات.
  router.get(
    "/me",
    rateLimitGuard({ limit: 60, windowMs: 60_000, bucket: "me" }),
    authController.getCurrentSession
  );

  return router;
}
