/**
 * متحكّم الهوية (Auth Controller)
 *
 * يحتوي نقاط النهاية التي تعتمد عليها واجهة الأوامر (`BOB login` و`BOB whoami`)
 * وتدفق الجهاز (device flow) الذي يحوّل المستخدم إلى صفحة الموافقة في الويب.
 *
 * الطبقة هنا رقيقة عن قصد: تتحقق من المدخلات، تستدعي طبقة المصادقة، وتختار
 * رمز الحالة (status code) المناسب. لا منطق أعمال هنا، ولا وصول مباشر إلى
 * قاعدة البيانات.
 */

// أنواع Express فقط (import type) — لا نستورد أي قيمة وقت التشغيل من الحزمة.
import type { Request, Response } from "express";
// asyncHandler يغلّف الدوال غير المتزامنة ويحوّل أي استثناء إلى error middleware
// الموحّد، فلا نحتاج try/catch في كل معالج.
import { asyncHandler } from "../../lib/api-error.js";
// env يوفّر عنوان تطبيق الواجهة الأمامية المستخدم في إعادة التوجيه،
// فلا نُثبّت عنوانًا داخل الكود.
import { env } from "../../lib/env.js";
// parseQuery يتحقق من الـ query string وفق مخطط zod ويرفض القيم غير الصالحة
// قبل أن تصل إلى منطق إعادة التوجيه.
import { parseQuery } from "../../lib/validation-helpers.js";
import { deviceRedirectQuerySchema } from "../../lib/validators.js";
// نستخدم دالة حل السياق المشتركة بدل middleware، لأن هذا المسار عام
// (غير محمي بـ requireAuth) ويحتاج قراءة الجلسة دون إجبار المستخدم على الدخول.
import { resolveAuthContext } from "../middleware/require-auth.js";

/**
 * `GET /api/me` — إعادة المستخدم والجلسة الحاليين.
 *
 * لا نستخدم `requireAuth` هنا لأن أمر `BOB whoami` يحتاج التمييز بين
 * "غير مسجّل الدخول" وخطأ نقل أو خادم؛ لذا نرد بـ 401 واضح وموحّد الشكل.
 */
export const getCurrentSession = asyncHandler(async (req: Request, res: Response) => {
  // نحاول قراءة الجلسة من الكوكي (تطبيق الويب) أو من ترويسة Bearer (الـ CLI).
  const context = await resolveAuthContext(req);
  if (!context) {
    // غياب السياق يعني عدم وجود جلسة صالحة؛ الـ CLI يعرض رسالة تسجيل الدخول.
    res.status(401).json({ error: "No active session", code: "UNAUTHORIZED" });
    return;
  }
  // نُعيد بيانات العرض فقط — لا رموز جلسة ولا أسرار.
  res.json({ user: context.user, session: context.session });
});

/**
 * `GET /device?user_code=XXXX-XXXX` → صفحة الويب التي توافق على دخول الـ CLI.
 *
 * لماذا نتحقق من الكود ثم نبني `URL`؟
 * لأن `user_code` مدخل من المستخدم؛ تمريره كما هو قد يسمح بحقن مسار
 * (path injection) أو الخروج عن أصل (origin) الواجهة الأمامية المهيّأ.
 * التحقق عبر zod ثم استخدام `URL.searchParams` يضمنان البقاء داخل
 * `env.clientAppUrl` مع ترميز آمن للقيمة.
 */
export const deviceRedirect = asyncHandler(async (req: Request, res: Response) => {
  // يفشل الطلب (400) إذا كان الكود مفقودًا أو لا يطابق الصيغة المتوقعة.
  const { user_code } = parseQuery(deviceRedirectQuerySchema, req.query);

  // نبني الرابط انطلاقًا من الأصل المهيّأ، وليس من أي مدخل يتحكم به المستخدم.
  const target = new URL("/device", env.clientAppUrl);
  // searchParams.set يقوم بترميز (encoding) القيمة تلقائيًا، فلا يمكن كسر الرابط.
  if (user_code) target.searchParams.set("user_code", user_code);

  // إعادة توجيه 302 (الافتراضية في Express): المتصفح ينتقل إلى صفحة الموافقة.
  res.redirect(target.toString());
});
