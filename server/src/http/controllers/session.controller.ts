/**
 * متحكّم الجلسات (Session Controller)
 *
 * إدارة الأجهزة/الجلسات لصفحة "الإعدادات" في الويب.
 *
 * قاعدة أمنية أساسية: رموز الجلسات (session tokens) لا تظهر في أي استجابة.
 * المستودع يختار حقولًا محددة فقط، وهذا المتحكّم يبني كائنًا صريحًا بدل
 * إعادة صفوف قاعدة البيانات كما هي، حتى لا يتسرّب حقل جديد بالخطأ مستقبلًا.
 */

// أنواع Express فقط.
import type { Request, Response } from "express";
// asyncHandler للتعامل الموحّد مع الاستثناءات؛ ApiError لرموز HTTP الواضحة.
import { asyncHandler, ApiError } from "../../lib/api-error.js";
import { parseParams } from "../../lib/validation-helpers.js";
import { idParamSchema } from "../../lib/validators.js";
// المستودع لا يختار عمود `token` مطلقًا (قائمة حقول آمنة).
import { sessionRepository } from "../../repositories/session.repository.js";
import { getAuthContext } from "../middleware/require-auth.js";

/** `GET /api/sessions` — جلسات المستخدم الحالي مع تمييز الجلسة الحالية. */
export const listSessions = asyncHandler(async (req: Request, res: Response) => {
  // نحتاج `session` لمعرفة أي جلسة في القائمة هي المستخدمة الآن.
  const { user, session } = getAuthContext(req);

  const sessions = await sessionRepository.listForUser(user.id);
  res.json({
    sessions: sessions.map((item) => ({
      id: item.id,
      ipAddress: item.ipAddress,
      userAgent: item.userAgent,
      createdAt: item.createdAt,
      expiresAt: item.expiresAt,
      // المقارنة بالمعرّف فقط؛ لا نُعيد الرمز نفسه أبدًا.
      current: item.id === session.id,
    })),
  });
});

/** `DELETE /api/sessions/:id` — إبطال جلسة أخرى للمستخدم نفسه. */
export const revokeSession = asyncHandler(async (req: Request, res: Response) => {
  const { user, session } = getAuthContext(req);
  const { id } = parseParams(idParamSchema, req.params);

  // فحص الملكية أولًا: يمنع إبطال جلسة مستخدم آخر عبر تخمين المعرّف.
  // الاستعلام مقيّد بـ user.id، لذا لا يكشف حتى وجود الجلسة.
  const target = await sessionRepository.findOwned(id, user.id);
  if (!target) {
    throw ApiError.notFound("Session not found");
  }

  // إبطال الجلسة الحالية عبر هذه النقطة قد يترك العميل في حالة غير متوقعة؛
  // لذلك نطلب منه استخدام تسجيل الخروج بدلًا من ذلك.
  if (target.id === session.id) {
    throw ApiError.badRequest("This is your current session — use sign out instead");
  }

  // الحذف بعد التحقق من الملكية؛ لا حاجة لإعادة فحص userId هنا.
  await sessionRepository.revoke(target.id);
  res.json({ revoked: true });
});
