/**
 * التخطيط الجذري (Root Layout) لتطبيق Next.js.
 *
 * يغلّف كل صفحات الموقع، ومسؤول عن الأمور التي يجب أن توجد مرة واحدة فقط:
 * وسم <html>، تحميل الخط، استيراد الأنماط العامة، مزوّد السمة (فاتح/داكن)،
 * وحاوية الإشعارات (Toaster). أي تغيير هنا ينعكس على كل الصفحات، لذلك
 * نبقيه بسيطاً وخالياً من منطق خاص بصفحة معيّنة.
 */

// نوع Metadata من Next.js لتعريف عنوان الصفحة ووصفها لمحركات البحث
import type { Metadata } from "next";
// خط Poppins من Google Fonts: يُحمّل ويُحسّن تلقائياً بواسطة Next.js بدل <link> يدوي
import { Poppins } from "next/font/google";
// الأنماط العامة (Tailwind والمتغيّرات) يجب أن تُستورد في التخطيط الجذري مرة واحدة
import "./globals.css";
// مزوّد السمة يضيف/يزيل class على <html> وفق اختيار المستخدم أو تفضيل النظام
import { ThemeProvider } from "@/components/theme-provider";
// مكوّن الإشعارات (sonner) متاح لكل الصفحات لأن استدعاءاته موزّعة في التطبيق
import { Toaster } from "@/components/ui/sonner";

// بيانات وصفية للموقع؛ تظهر في تبويب المتصفح ونتائج البحث وبطاقات المشاركة.
// نستخدم قالب عنوان موحّداً حتى تحصل الصفحات الفرعية على اسم المنتج تلقائياً.
export const metadata: Metadata = {
  title: {
    default: "BOB CLI — AI pair programmer in your terminal",
    template: "%s · BOB CLI",
  },
  description:
    "Chat with top AI models, plan and execute multi-step tasks, and build complete apps from your terminal. Open source, multi-provider, and local-first.",
  keywords: [
    "AI CLI",
    "terminal assistant",
    "coding assistant",
    "AI pair programmer",
    "OpenAI",
    "Anthropic",
    "Google Gemini",
    "Ollama",
    "developer tools",
  ],
  authors: [{ name: "BOB CLI" }],
  openGraph: {
    type: "website",
    siteName: "BOB CLI",
    title: "BOB CLI — AI pair programmer in your terminal",
    description:
      "Plan, build, and ship from your shell with the AI models you already trust. Open source and local-first.",
  },
  twitter: {
    card: "summary_large_image",
    title: "BOB CLI — AI pair programmer in your terminal",
    description:
      "Plan, build, and ship from your shell with the AI models you already trust. Open source and local-first.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

// إعداد الخط: نطلب الأوزان التسعة لأن العناوين والنصوص تستخدم أوزاناً مختلفة،
// ونربطه بمتغيّر CSS اسمه --font-poppins ليستخدمه Tailwind في كل المكوّنات
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["100", "200", "300", "400", "500", "600", "700", "800", "900"],
  variable: "--font-poppins",

})

// المكوّن الجذري: يستقبل محتوى كل صفحة عبر children ويضعه داخل
// <html>/<body> بعد تجهيز الخط والسمة والإشعارات
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning مطلوب لأن مزوّد السمة يعدّل class على <html>
    // قبل الترطيب (hydration)، ما يمنع تحذير عدم تطابق الخادم مع العميل
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${poppins.variable} ${poppins.className} antialiased`}
      >
        {/* نضع السمة في الجذر لتشمل كل الصفحات؛ الوضع الداكن هو الافتراضي
            لأن الأداة موجّهة للمطوّرين، مع السماح باتباع تفضيل النظام */}
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          {/* حاوية الإشعارات تُركّب مرة واحدة هنا كي تستطيع أي صفحة استدعاء toast */}
          <Toaster />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}