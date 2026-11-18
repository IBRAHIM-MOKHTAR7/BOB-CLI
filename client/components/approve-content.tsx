"use client";

/**
 * مكوّن صفحة الموافقة على تفويض الجهاز (Device Authorization).
 *
 * يظهر هذا المكوّن عندما يطلب جهاز جديد (مثل طرفية BOB CLI) الوصول إلى حساب
 * المستخدم عبر تدفّق تفويض الجهاز في OAuth 2.0. يقرأ رمز المستخدم (user_code)
 * من معاملات الاستعلام، ويتحقق من وجود جلسة تسجيل دخول صالحة، ثم يتيح
 * للمستخدم الموافقة على الجهاز أو رفضه. هذه الخطوة جوهرية أمنياً لأنها تمنع
 * أي جهاز من الوصول إلى الحساب دون موافقة صريحة من صاحبه.
 */

// مكوّنات واجهة مشتركة (زر ومؤشر تحميل) مبنية على shadcn/ui.
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

// عميل المصادقة الموحّد الخاص بـ better-auth، ويوفّر جلسة المستخدم وعمليات الأجهزة.
import { authClient } from "@/lib/auth-client";

// أدوات التوجيه في Next.js: قراءة معاملات الرابط والتنقل بين الصفحات.
import { useRouter, useSearchParams } from "next/navigation";

// hooks أساسية من React لإدارة الحالة والتأثيرات الجانبية.
import { useEffect, useState } from "react";

// أيقونات الحالة والجهاز المستخدمة في الواجهة.
import { CheckCircle, XCircle, Smartphone } from "lucide-react";

// إشعارات toast لعرض حالة الطلب للمستخدم.
import { toast } from "sonner";

/**
 * المكوّن الرئيسي لصفحة تفويض الجهاز.
 * يعتمد على جلسة better-auth لتحديد المستخدم الحالي، ويستخدم حالة داخلية
 * لتعطيل الأزرار أثناء إرسال الطلب ومنع النقر المزدوج.
 */
export default function DeviceApprovalContent() {
    // جلسة المستخدم الحالية؛ isPending يعني أن التحقق من الجلسة ما زال جارياً.
    const { data, isPending } = authClient.useSession();

    // كائن التوجيه لانتقال المستخدم بعد الموافقة أو الرفض أو عند غياب الجلسة.
    const router = useRouter();

    // قراءة معاملات الاستعلام من الرابط الحالي.
    const searchParams = useSearchParams();

    // رمز المستخدم الذي يولّده خادم المصادقة ويُمرَّر ضمن رابط صفحة التفويض.
    const userCode = searchParams.get("user_code");

    // لا يوجد user_code في الرابط: الطلب غير صالح ولا معنى للموافقة عليه.
    // نعطّل الزرين بدل إرسال undefined إلى الـ API.
    const hasUserCode = Boolean(userCode)

    // حالة معالجة كل طلب على حدة؛ نعطّل زر العملية الجارية فقط ونُبقي الآخر متاحاً.
    const [isProcessing, setIsProcessing] = useState({
        approve: false,
        deny: false,
    });

    // حماية الصفحة: إذا انتهى التحقق من الجلسة دون وجود مستخدم مسجّل، أعِد توجيهه لصفحة الدخول.
    useEffect(() => {
        if (!isPending && !data?.session && !data?.user) {
            router.push("/sign-in");
        }
    }, [isPending, data, router]);

    // أثناء التحقق من الجلسة نعرض مؤشر تحميل فقط، لتجنّب ظهور محتوى غير مصرّح به لحظياً.
    if (isPending) {
        return (
            <div className="flex flex-col items-center justify-center h-screen bg-background">
                <Spinner />
            </div>
        );
    }

    // لا نعرض شيئاً أثناء إعادة التوجيه الجارية للمستخدم غير المسجّل.
    if (!data?.session && !data?.user) {
        return null;
    }

    /**
     * إرسال طلب الموافقة على الجهاز إلى خادم المصادقة.
     * يقرأ رمز الجهاز من رابط الصفحة، ويعرض إشعار تحميل ثم إشعار نجاح،
     * وبعدها يعيد توجيه المستخدم إلى الصفحة الرئيسية.
     */
    const handleApprove = async () => {
        // حماية إضافية: لا ننفّذ الطلب بدون رمز صالح حتى لو استُدعي المعالج مباشرة.
        if (!userCode) return
        // تعطيل زر الموافقة وإبقاء زر الرفض فعّالاً.
        setIsProcessing({ approve: true, deny: false });
        try {
            // إشعار تحميل بمعرّف ثابت كي يمكن إغلاقه لاحقاً بدقة.
            toast.loading("Approving device...", { id: "loading" });
            // استدعاء API الخاص بـ better-auth للموافقة على الجهاز باستخدام رمز المستخدم.
            await authClient.device.approve({ userCode });
            // إغلاق إشعار التحميل وإظهار نتيجة النجاح ثم الانتقال للرئيسية.
            toast.dismiss("loading");
            toast.success("Device approved successfully!");
            router.push("/");
        } catch {
            // في حال فشل الطلب نُبقي المستخدم في الصفحة ونعرض رسالة خطأ.
            toast.error("Failed to approve device");
        }
        // إعادة تفعيل الأزرار في جميع الحالات (نجاح أو فشل).
        setIsProcessing({ approve: false, deny: false });
    };

    /**
     * إرسال طلب رفض الجهاز إلى خادم المصادقة.
     * الرفض يمنع الجهاز من الحصول على جلسة، ثم يعيد المستخدم للصفحة الرئيسية.
     */
    const handleDeny = async () => {
        // حماية إضافية: لا ننفّذ الطلب بدون رمز صالح حتى لو استُدعي المعالج مباشرة.
        if (!userCode) return
        // تعطيل زر الرفض وإبقاء زر الموافقة فعّالاً.
        setIsProcessing({ approve: false, deny: true });
        try {
            // إشعار تحميل مستقل بمعرّف خاص بعملية الرفض.
            toast.loading("Denying device...", { id: "deny" });
            // استدعاء API الخاص بـ better-auth لرفض طلب الجهاز.
            await authClient.device.deny({ userCode });
            // إغلاق إشعار التحميل وإظهار نتيجة الرفض ثم الانتقال للرئيسية.
            toast.dismiss("deny");
            toast.success("Oops! Device denied to approve!");
            router.push("/");
        } catch {
            // عند تعذّر تنفيذ الرفض نعرض رسالة خطأ ونُبقي المستخدم في الصفحة.
            toast.error("Failed to deny device");
        }
        // إعادة تفعيل الأزرار في جميع الحالات.
        setIsProcessing({ approve: false, deny: false });
    };

    // واجهة الصفحة: بطاقات متراصة تعرض هوية الجهاز ورمزه وتحذيراً أمنياً ثم أزرار القرار.
    return (
        <div className="flex min-h-screen items-center justify-center bg-background font-sans">
            <div className="w-full max-w-md px-4">
                <div className="space-y-8">
                    {/* بطاقة العنوان: توضح أن جهازاً جديداً يطلب الوصول إلى الحساب */}
                    <div className="border-2 border-dashed border-zinc-700 rounded-2xl p-8 bg-zinc-900/50 backdrop-blur-sm text-center">
                        <div className="flex justify-center mb-6">
                            <div className="relative">
                                {/* أيقونة الجهاز مع شارة تنبيه صغيرة للفت الانتباه إلى الطلب */}
                                <div className="w-24 h-24 rounded-2xl border-2 border-dashed border-zinc-600 bg-zinc-800 flex items-center justify-center">
                                    <Smartphone className="w-12 h-12 text-cyan-400" />
                                </div>
                                <div className="absolute -top-2 -right-2 w-8 h-8 bg-orange-500 rounded-full border-2 border-zinc-900 flex items-center justify-center">
                                    <span className="text-xs text-white font-bold">!</span>
                                </div>
                            </div>
                        </div>
                        <div className="space-y-3">
                            <h1 className="text-3xl font-bold text-zinc-50">Device Authorization</h1>
                            <p className="text-sm text-zinc-400">A new device is requesting access to your account</p>
                        </div>
                    </div>
                    {/* بطاقة رمز الجهاز: تعرض الرمز الذي يجب مطابقته مع الجهاز الطالب */}
                    <div className="border-2 border-dashed border-zinc-700 rounded-2xl p-6 bg-zinc-900/50 backdrop-blur-sm space-y-4">
                        <div className="space-y-2">
                            <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Authorization Code</p>
                            {/* عرض الرمز بخط أحادي المسافة، مع بديل بصري عندما لا يوجد رمز في الرابط */}
                            <div className="bg-zinc-800 rounded-lg p-4 border border-zinc-700">
                                <p className="text-xl font-mono font-bold text-cyan-400 text-center tracking-widest">
                                    {userCode || "---"}
                                </p>
                            </div>
                            <p className="text-xs text-zinc-600 text-center">Share this code with the requesting device</p>
                        </div>
                    </div>
                    {/* بطاقة معلومات الأمان: تؤكد الحساب المسجّل وتذكّر المستخدم بعدم مشاركة الرمز */}
                    <div className="border-2 border-dashed border-zinc-700 rounded-2xl p-6 bg-zinc-900/50 backdrop-blur-sm">
                        <div className="space-y-3">
                            <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                                Account: {data?.user?.email}
                            </p>
                            <div className="bg-zinc-800/50 rounded-lg p-4 border border-zinc-700">
                                <p className="text-sm text-zinc-300">
                                    Only approve this request if you initiated it. For security, never share this code with others.
                                </p>
                            </div>
                        </div>
                    </div>
                    {/* أزرار القرار: الموافقة أو الرفض، مع مؤشر تحميل داخل الزر الجاري تنفيذه */}
                    <div className="space-y-3">
                        <Button
                            onClick={handleApprove}
                            disabled={isProcessing.approve || !hasUserCode}
                            className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
                        >
                            {isProcessing.approve ? (
                                <>
                                    <Spinner className="w-4 h-4" />
                                    <span>Approving...</span>
                                </>
                            ) : (
                                <>
                                    <CheckCircle className="w-5 h-5" />
                                    <span>Approve Device</span>
                                </>
                            )}
                        </Button>
                        <Button
                            onClick={handleDeny}
                            disabled={isProcessing.deny || !hasUserCode}
                            className="w-full h-11 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
                        >
                            {isProcessing.deny ? (
                                <>
                                    <Spinner className="w-4 h-4" />
                                    <span>Denying...</span>
                                </>
                            ) : (
                                <>
                                    <XCircle className="w-5 h-5" />
                                    <span>Deny Device</span>
                                </>
                            )}
                        </Button>
                    </div>
                    {/* فاصل بصري ختامي مع عبارة تذكيرية */}
                    <div className="flex items-center gap-3">
                        <div className="flex-1 h-px border-t border-dashed border-zinc-700"></div>
                        <span className="text-xs text-zinc-600">Choose wisely</span>
                        <div className="flex-1 h-px border-t border-dashed border-zinc-700"></div>
                    </div>
                </div>
            </div>
        </div>
    );
}