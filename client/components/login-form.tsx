"use client";

/**
 * مكوّن نموذج تسجيل الدخول إلى BOB CLI.
 *
 * يعرض صفحة الدخول الرئيسية ويقود المستخدم خلال مصادقة GitHub عبر OAuth
 * (تدفّق better-auth)، ثم يعيده إلى التطبيق عبر callbackURL. هذا المكوّن هو
 * البوابة الأولى لربط طرفية المستخدم بحسابه، لذا يحرص على توضيح حالة الاتصال
 * ومنع النقر المتكرر أثناء بدء المصادقة.
 */

// مكوّن الصور المحسّن من Next.js لعرض الشعار والرسم التوضيحي.
import Image from "next/image";

// hook الحالة المحلية لتعطيل الزر أثناء بدء تسجيل الدخول.
import { useState } from "react";

// مكوّنات shadcn/ui الأساسية: الزر والبطاقة ومؤشر التحميل.
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";

// عميل المصادقة الموحّد الذي يوفّر signIn.social.
import { authClient } from "@/lib/auth-client";

// بيئة مُتحقق منها: تعطي عنوان التطبيق مع قيمة افتراضية للتطوير المحلي.
import { clientEnv } from "@/lib/env";

// أيقونات توضيحية لشاشة الدخول.
import { ShieldCheck, Terminal, Sparkles, Lock } from "lucide-react";

// إشعارات toast لعرض أخطاء بدء تسجيل الدخول.
import { toast } from "sonner";

/**
 * مكوّن نموذج تسجيل الدخول.
 * لا يملك حقول إدخال؛ كل ما يفعله هو بدء تدفّق OAuth مع GitHub.
 */
export function LoginForm() {
  // هل طلب تسجيل الدخول قيد التنفيذ؟ يمنع النقر المتكرر ويبدّل نص الزر.
  const [isLoading, setIsLoading] = useState(false);

  /**
   * بدء تسجيل الدخول عبر GitHub.
   * يستخدم callbackURL للعودة إلى عنوان التطبيق بعد نجاح المصادقة،
   * ويحوّل أي خطأ إلى رسالة مفهومة عبر toast.
   */
  const onLogin = async () => {
    // تعطيل الزر فوراً لمنع إرسال طلبات متعددة.
    setIsLoading(true);
    try {
      // استدعاء API المصادقة الاجتماعي في better-auth مع تحديد مزوّد GitHub.
      await authClient.signIn.social({
        provider: "github",
        // العودة إلى عنوان التطبيق بعد نجاح المصادقة.
        callbackURL: clientEnv().appUrl,
      });
     } catch (err: unknown) {
       // استخراج رسالة الخطأ إن كان كائن Error، وإلا استخدام نص افتراضي.
       const message = err instanceof Error ? err.message : "Failed to initiate GitHub login";
       toast.error(message);
      // إعادة تفعيل الزر بعد الفشل كي يتمكن المستخدم من المحاولة مجدداً.
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center px-4 py-12 relative overflow-hidden">
      {/* توهجات خلفية زخرفية */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-indigo-500/10 rounded-full blur-3xl pointer-events-none -z-10" />
      <div className="absolute bottom-1/4 left-1/3 -translate-x-1/2 w-[350px] h-[350px] bg-cyan-500/10 rounded-full blur-3xl pointer-events-none -z-10" />

      <div className="w-full max-w-lg flex flex-col items-center gap-6">
        {/* شارة تقنية علوية تعرّف المنتج وتُظهر مؤشر اتصال نابضاً */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-zinc-700/80 bg-zinc-900/80 backdrop-blur-md shadow-sm">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <Terminal className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-xs font-mono font-medium text-zinc-300 tracking-wider">
            BOB // AI CLI AGENT
          </span>
        </div>

        {/* رسم توضيحي متجهي يعرض صورة الدخول */}
        <div className="relative w-full max-w-sm aspect-[500/300] flex items-center justify-center">
          <Image
            src="/login.svg"
            alt="BOB CLI Authentication"
            width={460}
            height={280}
            priority
            className="w-full h-auto drop-shadow-2xl select-none"
          />
        </div>

        {/* عنوان الصفحة والوصف التعريفي */}
        <div className="text-center space-y-2">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-zinc-100">
            Welcome Back! to <span className="bg-gradient-to-r from-indigo-400 via-cyan-400 to-purple-400 bg-clip-text text-transparent">BOB CLI</span>
          </h1>
          <p className="text-sm text-zinc-400 max-w-sm mx-auto">
            Authorize your terminal to start interacting with the AI agent seamlessly.
          </p>
        </div>

        {/* بطاقة إجراء الدخول: تحتوي زر GitHub الوحيد في الصفحة */}
        <Card className="w-full border-2 border-dashed border-zinc-700/80 bg-zinc-900/60 backdrop-blur-xl shadow-2xl rounded-2xl overflow-hidden">
          <CardContent className="p-6 sm:p-8 space-y-5">
            <div className="space-y-3">
              {/* زر الدخول: يعرض Spinner ونص "Connecting" أثناء انتظار بدء المصادقة */}
              <Button
                variant="outline"
                className="w-full h-12 text-sm font-semibold border-zinc-600/80 bg-zinc-800/80 hover:bg-zinc-700/90 text-zinc-100 hover:text-white rounded-xl transition-all duration-200 shadow-md hover:shadow-indigo-500/10 flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
                type="button"
                disabled={isLoading}
                onClick={onLogin}
              >
                {isLoading ? (
                  <>
                    <Spinner className="w-4 h-4 text-zinc-200" />
                    <span>Connecting with GitHub...</span>
                  </>
                ) : (
                  <>
                    {/* شعار GitHub باللون الأبيض ليتناسب مع الخلفية الداكنة */}
                    <Image
                      src="/github.svg"
                      alt="GitHub"
                      width={18}
                      height={18}
                      className="size-4.5 dark:invert brightness-0 invert"
                    />
                    <span>Continue with GitHub</span>
                  </>
                )}
              </Button>
            </div>

            {/* تنبيه أمني: يوضح آلية التفويض وطبيعة الجلسة */}
            <div className="pt-2 border-t border-dashed border-zinc-800 flex items-center justify-between text-[11px] text-zinc-500 font-mono">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                OAuth 2.0 Device Flow
              </span>
              <span className="flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-cyan-400" />
                Encrypted Session
              </span>
            </div>
          </CardContent>
        </Card>

        {/* معلومات التذييل: مزوّد المصادقة وسمعة السرعة والأمان */}
        <div className="flex items-center gap-4 text-xs text-zinc-500">
          <span className="flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" /> Powered by Better Auth
          </span>
          <span>•</span>
          <span>Fast & Secure</span>
        </div>
      </div>
    </div>
  );
}