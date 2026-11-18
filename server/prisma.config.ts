/**
 * إعداد Prisma CLI (migrate / generate / studio) لهذا المشروع.
 *
 * الدور في المشروع: يحدد مكان مخطط قاعدة البيانات ومجلد الترحيلات (migrations)
 * ويوفر رابط الاتصال الذي تستخدمه أوامر Prisma، بعيداً عن كود التطبيق.
 *
 * لماذا هو مهم: `prisma migrate` و`prisma db pull` يقرآن هذا الملف بدلاً من
 * مخطط قديم مضمّن في package.json. أي خطأ في المسارات يعني ترحيلات تُنشأ في
 * مكان خاطئ أو فشل الاتصال بقاعدة البيانات أثناء التطوير والنشر.
 */

// تحميل .env يدوياً: Prisma CLI قد يعمل خارج عملية السيرفر، فلا يفترض أن
// أحداً حمّل المتغيرات قبل تشغيله.
import "dotenv/config";
// دالة Prisma الرسمية لتعريف الإعداد بشكل مُنمَّط وقابل للتحقق.
import { defineConfig } from "prisma/config";

export default defineConfig({
  // المسارات نسبية إلى جذر مجلد server (حيث يُشغَّل الأمر عادةً).
  schema: "prisma/schema.prisma",
  // مجلد الترحيلات الذي يقرأه ويكتبه `prisma migrate`.
  migrations: {
    path: "prisma/migrations",
  },
  // مصدر البيانات الذي تستخدمه أوامر CLI للاتصال بقاعدة البيانات.
  datasource: {
    // نقرأ المتغير مباشرةً بدل استيراد `env.ts`: ملف الإعداد يُقيَّم في سياق
    // CLI حيث قد لا تتوفر كل متغيرات التطبيق (أسرار OAuth مثلاً).
    url: process.env["DATABASE_URL"],
  },
});
