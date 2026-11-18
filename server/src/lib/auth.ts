/**
 * تهيئة Better Auth: مزوّد الهوية الوحيد للسيرفر (ويب + CLI).
 *
 * الدور في المشروع: هذا الملف يبني كائن `auth` الذي يعتمد عليه كل من
 * `toNodeHandler` في `app.ts` و`auth.api.getSession` في وسيط `requireAuth`.
 * يحدد أين تُخزَّن الجلسات (Prisma/Postgres)، ما الأصول الموثوقة، وكيف
 * يسجّل مستخدمو CLI الدخول (device flow + Bearer token).
 *
 * لماذا هو مهم: أي تغيير هنا يمسّ الأمان مباشرةً — سر التوقيع، قائمة
 * الأصول الموثوقة، وصلاحيات الرموز. الخطأ في هذه القيم يعني جلسات قابلة
 * للتزوير أو تسجيل دخول معطّل لكل عملاء CLI.
 */

// الدالة الأساسية التي تبني كائن المصادقة من كائن الإعدادات أدناه.
import { betterAuth } from "better-auth";
// محوّل Prisma: يجعل Better Auth يقرأ ويكتب جداول المستخدم/الجلسة عبر نفس
// عميل Prisma المشترك، فلا نحتاج اتصالاً ثانياً بقاعدة البيانات.
import { prismaAdapter } from "better-auth/adapters/prisma";
// عميل قاعدة البيانات المشترك الذي يمر عبره كل وصول لجداول المصادقة.
import prisma from "./db.js";
// deviceAuthorization: تدفق تسجيل الدخول من الأجهزة/الطرفية (CLI).
// bearer: يسمح بقراءة الجلسة من ترويسة Authorization بدلاً من الكوكيز فقط.
import { deviceAuthorization, bearer } from "better-auth/plugins";
// سر التوقيع (مع بديل تطوير واضح) والإعدادات البيئية الموثوقة.
import { betterAuthSecret, env } from "./env.js";

// نسخة واحدة مشتركة: كل طلب في السيرفر يجب أن يستخدم نفس الإعدادات والسر.
export const auth = betterAuth({
  // الجلسات والمستخدمون في PostgreSQL عبر Prisma؛ يجب أن يطابق المزوّد
  // ما في `prisma/schema.prisma` وإلا فشلت الاستعلامات وقت التشغيل.
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  // العنوان العام الذي يوقّع به Better Auth الروابط ويعيد التوجيه إليها.
  baseURL: env.betterAuthUrl,
  // يجب أن يطابق المسار الذي ركّبنا عليه `toNodeHandler` في `app.ts`.
  basePath: "/api/auth",
  // سر توقيع الكوكيز والرموز؛ في الإنتاج يفرض `env.ts` طولاً كافياً ويرفض
  // القيمة النائبة، وهنا نستخدم البديل التطويري عند غيابه فقط.
  secret: betterAuthSecret(),
  // قائمة الأصول التي يُقبل منها الطلب؛ نفس قائمة CORS كي لا ينشأ تعارض
  // بين ما يسمح به المتصفح وما يثق به خادم المصادقة.
  trustedOrigins: [...env.trustedOrigins, ...env.allowedOrigins],
  plugins: [
    deviceAuthorization({
      expiresIn: "30m", // مدة صلاحية رمز الجهاز
      interval: "5s", // الحد الأدنى للفاصل بين محاولات الاستقصاء (polling)
    }),
    // مطلوب كي يحترم `auth.api.getSession` ترويسة `Authorization: Bearer <token>`.
    // إضافة deviceAuthorization وحدها تصدر رموز جلسة Better Auth كـ
    // `access_token` في OAuth، ويرسلها CLI عبر ترويسة Bearer — وبدون هذه
    // الإضافة يقرأ `getSession` الكوكيز فقط، فتفشل كل طلبات CLI بـ 401.
    bearer(),
  ],
  socialProviders: {
    // GitHub هو مزوّد الهوية الوحيد؛ CLI يعتمد عليه في device flow.
    github: {
      clientId: env.githubClientId,
      clientSecret: env.githubClientSecret,
    },
  },
  // `debug` كان يسجّل حمولات المصادقة كاملة (بما فيها الرموز) على stdout؛
  // نُبقيه اختيارياً عبر LOG_LEVEL=debug بدلاً من تشغيله الدائم.
  logger: {
    level: (process.env.LOG_LEVEL || "warn").toLowerCase() === "debug" ? "debug" : "warn",
  },
});