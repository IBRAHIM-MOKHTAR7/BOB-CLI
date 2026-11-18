// ملف إعدادات Next.js لواجهة العميل.
// يضبط هذا الملف سلوك بناء Next.js وتشغيله، وأهم ما فيه السماح بتحميل صور
// المستخدمين من نطاقات خارجية محددة فقط عبر next/image. أهمية الملف: يتحكم
// في الأمان والأداء عند عرض الصور والموارد البعيدة في الواجهة.

// استيراد نوع NextConfig للحصول على تحقق نوعي كامل لإعدادات Next.js.
import type { NextConfig } from "next";

// إعدادات Next.js الفعلية المطبقة على المشروع.
const nextConfig: NextConfig = {
  images: {
    // قائمة النطاقات الخارجية المسموح لـ next/image بجلب الصور منها.
    remotePatterns: [
      // صور GitHub الرمزية (تعيدها جلسات OAuth عبر better-auth)
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
    ],
  },
};

// تصدير الإعدادات ليلتقطها Next.js عند البناء والتشغيل.
export default nextConfig;

