#!/usr/bin/env node
/**
 * خطوة `prisma generate` المحمية التي تعمل بعد التثبيت (post-install).
 *
 * يجب أن يولّد `npm install` في المستودع Prisma Client، لأن الخادم يستورد
 * `@prisma/client` عند بدء التشغيل. لكن ملف package.json نفسه هو أيضاً ما
 * يُبنى منه CLI المثبّت عالمياً — وهناك، تشغيل `prisma generate` على مخطط
 * غير مرفق مع الحزمة سيُفشل التثبيت برسالة خطأ مربكة.
 *
 * لذلك: نولّد العميل عند وجود المخطط ووجود DATABASE_URL، ونتخطى الخطوة
 * بهدوء عند غياب المخطط أو عند تثبيت CLI فقط (لا .env ولا DATABASE_URL).
 * مخرج طوارئ لـ CI: BOB_SKIP_POSTINSTALL=1
 *
 * أهمية الملف: يضمن أن التثبيت من المستودع ينتج Prisma Client صالحاً،
 * دون أن يمنع تثبيت حزمة CLI عالمياً لا تملك إعداد قاعدة بيانات محلياً.
 */

// استيراد أدوات النظام: فحص وجود الملفات وتنفيذ الأوامر، وبناء مسار مطلق.
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
// تحميل متغيرات البيئة من ملف server/.env قبل فحص DATABASE_URL.
import dotenv from "dotenv";

// __dirname غير متاح مباشرة في وحدات ESM، لذا نشتقه من import.meta.url.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// جذر حزمة الخادم؛ نستخدمه كـ cwd ثابت لكل الأوامر.
const SERVER_ROOT = path.resolve(__dirname, "..");

// المسار النسبي للعرض في الرسائل فقط.
const SCHEMA_RELATIVE = "prisma/schema.prisma";

// مسار مطلق لمخطط Prisma، لا يتأثر بمجلد التشغيل الحالي (cwd).
// هذا يمنع فشل السكربت عند تشغيله من جذر المستودع أو من أي مجلد آخر.
const SCHEMA_PATH = path.resolve(SERVER_ROOT, SCHEMA_RELATIVE);

// نستخدم نسخة Prisma المحلية المثبتة مع المشروع، لا أي نسخة عامة في PATH.
// الاعتماد على `prisma` المجرد قد يشغّل إصداراً قديماً (5.x) لا يفهم
// prisma.config.ts ولا يدعم Prisma 7، فيفشل التوليد برسالة مضللة.
const PRISMA_CLI = path.resolve(SERVER_ROOT, "node_modules/prisma/build/index.js");

// مسار ملف البيئة المحلي؛ نستخدمه للتمييز بين تثبيت المطوّر وتثبيت CLI فقط.
const ENV_PATH = path.resolve(SERVER_ROOT, ".env");

// حماية: السماح بتخطي التوليد بالكامل في بيئات CI أو عند التثبيت كـ CLI فقط.
if (process.env.BOB_SKIP_POSTINSTALL === "1") {
  console.log("[bob] BOB_SKIP_POSTINSTALL=1 — skipping `prisma generate`.");
  process.exit(0);
}

// حماية: غياب المخطط يعني تثبيت CLI فقط، لذا نتخطى التوليد بهدوء.
if (!existsSync(SCHEMA_PATH)) {
  console.log(
    `[bob] No ${SCHEMA_RELATIVE} in this install — skipping \`prisma generate\` (CLI-only install).`
  );
  process.exit(0);
}

// يقرأ `prisma generate` ملف prisma.config.ts الذي يقرأ DATABASE_URL.
// التوليد لا يفتح اتصالاً فعلياً، لكن Prisma يرفض العمل دون وجود المتغير.
// نحمّل .env من مسار مطلق أولاً، لأن cwd قد يكون جذر المستودع لا مجلد server.
if (existsSync(ENV_PATH)) {
  dotenv.config({ path: ENV_PATH });
}

// لا نستخدم رابطاً وهمياً: القيمة الوهمية كانت تخفي غياب التكوين الحقيقي.
// التمييز مهم:
// - DATABASE_URL موجود (من .env أو من بيئة النشر مثل Render) => نولّد العميل.
// - غائب مع وجود .env => إعداد ناقص: نفشل برسالة واضحة.
// - غائب مع غياب .env => تثبيت CLI فقط: نتخطى التوليد بهدوء.
if (!process.env.DATABASE_URL) {
  if (existsSync(ENV_PATH)) {
    console.error("[bob] DATABASE_URL is not set in server/.env — cannot run `prisma generate`.");
    console.error("[bob] Fill DATABASE_URL in server/.env, then run:");
    console.error("[bob]   npx prisma generate");
    process.exit(1);
  }

  console.log(
    "[bob] No server/.env and no DATABASE_URL — skipping `prisma generate` (CLI-only install)."
  );
  process.exit(0);
}

// معالجة الأخطاء: فشل التوليد لا يجب أن يُعطّل `npm install`؛
// سيطبع الخادم رسالة واضحة عند الإقلاع تطلب من المطوّر إعادة تشغيله.
try {
  // نستدعي Prisma المحلي عبر Node مباشرة، مع cwd ثابت ومخطط مطلق.
  execFileSync(
    process.execPath,
    [PRISMA_CLI, "generate", "--schema", SCHEMA_PATH],
    { cwd: SERVER_ROOT, stdio: "inherit", env: process.env }
  );
} catch (/** @type {any} */ error) {
  // فشل التوليد يجب ألا يُعطّل `npm install`: يطبع الخادم خطأً واضحاً
  // عند الإقلاع يطلب من المطوّر تشغيله مرة أخرى.
  console.warn(`[bob] \`prisma generate\` failed: ${error?.message ?? error}`);
  console.warn("[bob] Re-run it manually inside server/: npx prisma generate");
}