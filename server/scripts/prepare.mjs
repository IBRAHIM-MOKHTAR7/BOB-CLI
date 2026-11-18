#!/usr/bin/env node
/**
 * حارس البناء (build guard) للتثبيت المحلي ومن Git.
 *
 * تنقل `npm install -g .` و `npm i -g github:you/BOB-CLI` الحزمة من المصدر،
 * بينما يرفق `package.json#files` مجلد `dist/` **فقط** — ولا يرفق `src/` أبداً.
 * مدخل `bin` هو `./dist/cli/main.js`، لذا التثبيت قبل البناء ينتج حزمةً ملفّ
 * أمرها غير موجود (تبدو المشكلة كأن أمر `BOB` مفقود، دون أي إشارة إلى الحاجة للبناء).
 *
 * يشغّل npm الخطوة `prepare` في هاتين الحالتين لكن **ليس** عند التثبيت من
 * السجل (registry)، وهذا هو الفصل المطلوب بالضبط.
 *
 * خيار `npm install --omit=dev` سيتركنا دون `typescript`؛ في هذه الحالة نطبع
 * تحذيراً ونتخطى البناء بدلاً من إفشال التثبيت. أما خطأ الترجمة الحقيقي فيُفشل
 * البناء بصوت عالٍ، لأن نشر `dist/` معطوب أسوأ من فشل التثبيت.
 *
 * أهمية الملف: يضمن أن التثبيت من المصدر يبني المشروع أولاً، فلا تُثبَّت حزمة
 * بلا ملف تنفيذي صالح، مع الحفاظ على تجربة تثبيت مرنة في بيئات الإنتاج.
 */

// استيراد أدوات النظام: فحص وجود الملفات وتنفيذ الأوامر.
import { existsSync } from "node:fs";
import { execSync } from "node:child_process";

// فحص توفر TypeScript: نجرّب عدة مسارات محتملة لأن تخطيط الحزم يختلف بين الأنظمة.
/** @returns {boolean} */
function hasTypeScript() {
  // مسارات المرشّحين لملف مترجم TypeScript داخل node_modules.
  const candidates = [
    "node_modules/typescript/bin/tsc",
    "node_modules/typescript/lib/tsc.js",
    "node_modules/.bin/tsc",
  ];
  return candidates.some((candidate) => existsSync(candidate));
}

// حماية: عند التثبيت بـ --omit=dev لا يوجد TypeScript، لذا نتخطى البناء مع تحذير.
if (!hasTypeScript()) {
  console.log(
    "[bob] typescript is not installed (--omit=dev?), skipping the build. " +
      "Run `npm run build` before installing this package globally."
  );
  process.exit(0);
}

// معالجة الأخطاء: فشل البناء الحقيقي يجب أن يُفشل التثبيت بوضوح،
// لأن نشر مجلد dist/ معطوب أسوأ من فشل التثبيت نفسه.
try {
  execSync("npm run build", { stdio: "inherit", env: process.env });
} catch (/** @type {any} */ error) {
  console.error(`[bob] build failed: ${error?.message ?? error}`);
  process.exit(1);
}