/**
 * نقطة الدخول لعملية تشغيل السيرفر: بدء خادم HTTP وإغلاقه بشكل نظيف.
 *
 * الدور في المشروع: هذا الملف هو المسؤول الوحيد عن دورة حياة العملية
 * (lifecycle) — الاستماع على المنفذ، التعامل مع إشارات الإيقاف، وفصل اتصال
 * قاعدة البيانات. أما كل التوجيه (routing) فيعيش في `app.ts`، والفصل بينهما
 * مقصود حتى يبقى هذا الملف صغيراً ويسهل اختبار التطبيق دون تشغيل عملية كاملة.
 *
 * لماذا هو مهم: أي خطأ هنا (منفذ غير صالح، إغلاق غير نظيف، معالجة خاطئة
 * للاستثناءات) يمنع السيرفر من الإقلاع أو يترك اتصالات قاعدة البيانات معلّقة.
 */

// استيراد النوع فقط (type-only) لوصف كائن الخادم دون تحميل أي كود إضافي وقت التشغيل.
import type { Server } from "node:http";
// مصنع تطبيق Express؛ يفصل بناء التطبيق عن عملية الاستماع كي يمكن اختباره وحده.
import { createApp } from "./app.js";
// عميل Prisma المشترك؛ نحتاجه هنا حصراً لقطع الاتصال بأمان أثناء الإغلاق.
import prisma from "./lib/db.js";
// الإعدادات المُتحقَّق منها عند الإقلاع (المنفذ وبيئة التشغيل وغيرها).
import { env } from "./lib/env.js";
// المسجّل الموحّد بدلاً من console.* المباشر حتى يمكن التحكم بمستوى السجلات.
import { logger } from "./lib/logger.js";

// مسجّل مُنسَّق (scoped) باسم "server" لتمييز سجلات دورة الحياة عن سجلات HTTP.
const log = logger.child("server");

// بناء التطبيق مرة واحدة؛ إعادة بنائه لكل طلب ستكرر الوسطاء والمسارات بلا داعٍ.
const app = createApp();

// `app.listen` يعيد كائن Server فوراً بينما يكتمل الربط (bind) لاحقاً.
// نخزّن المرجع لأن دالة الإغلاق تحتاج استدعاء `close()` عليه.
const server: Server = app.listen(env.port, () => {
  log.info(`BOB API listening on http://localhost:${env.port} (${env.nodeEnv})`);
});

/**
 * إغلاق رشيق (graceful): Render/Railway/Fly ترسل SIGTERM قبل قتل الحاوية.
 *
 * الترتيب مهم: نتوقف عن قبول اتصالات جديدة أولاً، ثم نفصل Prisma، ثم نخرج.
 */
async function shutdown(signal: string, exitCode = 0): Promise<void> {
  log.info(`Received ${signal} — shutting down`);

  // حارس أخير: لو علِق `server.close` (اتصال طويل الأمد مثلاً) لا نريد أن تظل
  // الحاوية معلّقة إلى أن تقتلها المنصّة؛ بعد 10 ثوانٍ نخرج قسراً برمز فشل.
  const forceExit = setTimeout(() => {
    log.error("Shutdown timed out after 10s — forcing exit");
    process.exit(1);
  }, 10_000);
  // `unref` يمنع المؤقّت وحده من إبقاء حلقة الأحداث حيّة إذا انتهى كل شيء آخر.
  forceExit.unref();

  // `close` لا يستدعي callback إلا بعد انتهاء كل الطلبات الجارية (أو انتهاء
  // مهلة الخادم)؛ عندها فقط يكون آمنًا فصل قاعدة البيانات.
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } catch (error) {
      // فشل الفصل لا يجب أن يمنع الخروج؛ نسجّله فقط كي لا يمر بصمت.
      log.error(`Prisma disconnect failed: ${error instanceof Error ? error.message : error}`);
    }
    log.info("Shutdown complete");
    process.exit(exitCode);
  });
}

// SIGINT من Ctrl+C في التطوير، وSIGTERM من منصّات النشر؛ نحوّل كليهما إلى
// نفس مسار الإغلاق حتى لا يختلف السلوك حسب بيئة التشغيل.
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

// وعد مرفوض بلا `catch`: نسجّله ولا نسقط العملية، لأن كثيراً من المكتبات
// تطلق وعوداً غير حرجة؛ إسقاط السيرفر بسببها يقطع الخدمة عن كل المستخدمين.
process.on("unhandledRejection", (reason) => {
  log.error(
    `Unhandled promise rejection: ${reason instanceof Error ? reason.stack : String(reason)}`
  );
});

// استثناء غير ملتقط يعني أن حالة العملية قد تكون تالفة، لذا نسجّله ثم نغلق
// بشكل رشيق بدل ترك الخادم في حالة غير معروفة. نخرج برمز 1 (وليس 0) حتى
// تعيد المنصّات تشغيل الحاوية — الخروج بنجاح كان سيُقرأ كإيقاف مقصود.
process.on("uncaughtException", (error) => {
  log.error(`Uncaught exception: ${error.stack ?? error.message}`);
  void shutdown("uncaughtException", 1);
});