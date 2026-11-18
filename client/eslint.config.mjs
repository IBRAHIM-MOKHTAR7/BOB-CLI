// ملف إعدادات ESLint لواجهة العميل (Next.js).
// يدمج هذا الملف قواعد Next.js الأساسية وقواعد TypeScript في إعداد واحد مسطّح
// (flat config)، ويحدد الملفات والمجلدات المستبعدة من الفحص. أهمية الملف:
// يحافظ على جودة الكود واتساقه ويكشف الأخطاء الشائعة قبل البناء.

// استيراد أدوات ESLint وإعدادات Next.js الجاهزة.
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// دمج إعدادات Next.js الأساسية مع قواعد TypeScript في إعداد ESLint النهائي.
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // تجاوز قوائم التجاهل الافتراضية في eslint-config-next.
  globalIgnores([
    // قوائم التجاهل الافتراضية في eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

// تصدير الإعدادات ليلتقطها ESLint عند تشغيل الفحص.
export default eslintConfig;
