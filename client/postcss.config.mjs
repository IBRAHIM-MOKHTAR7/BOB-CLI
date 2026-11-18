// ملف إعدادات PostCSS لواجهة العميل.
// يفعّل هذا الملف إضافة Tailwind CSS لمعالجة الأنماط وتحويل توجيهات Tailwind
// إلى CSS عادي أثناء البناء. أهمية الملف: بدونه لا تعمل أنماط Tailwind
// المستخدمة في واجهة Next.js.

// كائن الإعدادات: يسجل إضافة Tailwind CSS كمعالج PostCSS.
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

// تصدير الإعدادات ليلتقطها PostCSS أثناء البناء.
export default config;
