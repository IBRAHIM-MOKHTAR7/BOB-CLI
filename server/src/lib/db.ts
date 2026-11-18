/**
 * عميل Prisma المشترك (singleton) لكل السيرفر.
 *
 * الدور في المشروع: كل استعلام على قاعدة البيانات — المحادثات، الرسائل،
 * جلسات Better Auth — يمر عبر هذا الملف. وجود نسخة واحدة فقط يمنع فتح
 * مجموعات اتصالات (connection pools) متعددة تستنزف Postgres.
 *
 * لماذا هو مهم: أثناء التطوير مع إعادة التحميل الساخن (hot reload) يُعاد
 * تنفيذ الوحدة مراراً؛ بدون التخزين على `globalThis` كان كل تحديث يترك
 * عميلاً جديداً واتصالات مفتوحة حتى تنفد اتصالات قاعدة البيانات.
 */

// تحميل .env مبكراً: هذه الوحدة قد تُستورد قبل `env.ts` في بعض السكربتات،
// فنضمن أن DATABASE_URL موجود قبل إنشاء المحوّل (adapter).
import "dotenv/config";
// محوّل سائق pg: يتصل بـ Postgres عبر بروتوكول Node الأصلي بدلاً من محرك
// Prisma الثنائي، وهو الأسلوب المعتمد في Prisma الحديثة للنشر السحابي.
import { PrismaPg } from "@prisma/adapter-pg";
// عميل Prisma المولَّد من المخطط (prisma/schema.prisma).
import { PrismaClient } from "@prisma/client";
// الإعدادات الموثوقة (رابط قاعدة البيانات وبيئة التشغيل) لبناء المحوّل.
import { env } from "./env.js";

// نخزّن العميل على الكائن العام كي تشاركه كل نسخ الوحدة بعد إعادة التحميل.
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// `|| undefined` مقصود: PrismaPg يرفض سلسلة فارغة، لكنه يقبل undefined
// ليستخدم متغيرات البيئة القياسية بدلاً منها.
const adapter = new PrismaPg({
  connectionString: env.databaseUrl || undefined,
});

// نعيد استخدام العميل الموجود إن وُجد، وإلا ننشئ واحداً جديداً.
const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

// التخزين العام مخصص للتطوير فقط: في الإنتاج لا يوجد hot reload، وإبقاء
// المرجع العام قد يمنع جمع القمامة ويصعّب اختبار الإغلاق النظيف.
if (!env.isProduction) globalForPrisma.prisma = prisma;

export default prisma;
