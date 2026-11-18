"use client"
/**
 * صفحة إدخال كود تفويض الجهاز.
 *
 * تُستخدم في تدفّق Device Flow: أداة CLI تعرض كوداً قصيراً، فيفتح المستخدم
 * هذه الصفحة على المتصفح ويُدخل الكود ليؤكد أن الجهاز الذي يطلب الوصول هو
 * جهازه فعلاً. الصفحة لا تسجّل الدخول بنفسها، بل تتحقق من صلاحية الكود ثم
 * تنقل المستخدم إلى صفحة الموافقة النهائية (/approve).
 *
 * لماذا صفحة منفصلة عن /approve؟ لأن هذه مرحلة "التحقق من الكود"، وتلك
 * مرحلة "منح الصلاحية"، وفصلهما يسمح بإظهار أخطاء الكود بوضوح قبل أي
 * التزام من المستخدم.
 */
// عميل المصادقة: منه نستدعي نقطة التحقق من كود الجهاز
import { authClient } from "@/lib/auth-client"
// نوع React لأحداث النموذج وحقول الإدخال دون استيراد القيم
import type React from "react"

// useRouter للانتقال إلى صفحة الموافقة بعد نجاح التحقق
import { useRouter } from "next/navigation"
// useState لتتبّع الكود المُدخل، الخطأ، وحالة الإرسال
import { useState } from "react"
// أيقونة تحذير تؤكد للمستخدم أن هذه خطوة أمنية حساسة
import { ShieldAlert } from "lucide-react"

// مكوّن الصفحة: يدير حالة النموذج ويتحقق من الكود عبر authClient.device
export default function DeviceAuthorizationPage() {
    // الكود كما يكتبه المستخدم (بصيغة XXXX-XXXX)
    const [userCode, setUserCode] = useState("")
    // رسالة الخطأ المعروضة عند فشل التحقق؛ null يعني لا يوجد خطأ
    const [error, setError] = useState<string | null>(null)
    // يمنع الإرسال المزدوج ويعطّل الزر أثناء انتظار الخادم
    const [isLoading, setIsLoading] = useState(false)
    const router = useRouter()

    // معالج الإرسال: ينظّف الكود، يتحقق منه، ثم يوجّه المستخدم للموافقة
    const handleSubmit = async (e: React.FormEvent) => {
        // نمنع السلوك الافتراضي للنموذج (إعادة تحميل الصفحة) لأننا ننفّذ
        // التحقق عبر JavaScript ونريد الحفاظ على حالة التطبيق
        e.preventDefault()
        // نمسح أي خطأ سابق كي لا يبقى ظاهراً أثناء المحاولة الجديدة
        setError(null)
        setIsLoading(true)

        try {
            // نزيل الشرطات والمسافات ونحوّل الأحرف لكبيرة: الخادم يتوقّع
            // الكود بلا فواصل، لكننا نسمح للمستخدم بكتابته بالصيغة المريحة
            const formattedCode = userCode.trim().replace(/-/g, "").toUpperCase()

            // استدعاء API للتحقق من كود الجهاز؛ نجاحه يعني أن الكود موجود
            // وغير منتهٍ، وليس أنه تمت الموافقة بعد
            const response = await authClient.device({
                query: { user_code: formattedCode },
            })

            // ننتقل لصفحة الموافقة فقط عند وجود بيانات صالحة؛ نمرّر الكود
            // في الرابط لأن صفحة الموافقة تحتاجه لإتمام العملية
            if (response.data) {
                router.push(`/approve?user_code=${formattedCode}`)
            }
        } catch {
            // أي فشل (كود خاطئ، منتهٍ، أو مشكلة شبكة) يُعرض كرسالة واحدة
            // مبهمة عمداً حتى لا نكشف تفاصيل تساعد على تخمين الأكواد
            setError("Invalid or expired code")
        } finally {
            // نعيد تفعيل الزر في كل الحالات كي يستطيع المستخدم إعادة المحاولة
            setIsLoading(false)
        }
    }

    // تنسيق الإدخال أثناء الكتابة: نسمح بالأحرف والأرقام فقط، ونضيف الشرطة
    // تلقائياً بعد أول 4 أحرف ليطابق الشكل المتوقّع XXXX-XXXX
    const handleCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        let value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")
        if (value.length > 4) {
            value = value.slice(0, 4) + "-" + value.slice(4, 8)
        }
        setUserCode(value)
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-background px-4">
            <div className="w-full max-w-md">
                {/* رأس الصفحة: أيقونة التحذير والنص التوضيحي يذكّران المستخدم
                    أن إدخال الكود خطوة أمنية تمنح جهازاً آخر حق الوصول */}
                <div className="flex flex-col items-center gap-4 mb-8">
                    <div className="p-3 rounded-lg border-2 border-dashed border-zinc-700">
                        <ShieldAlert className="w-8 h-8 text-yellow-300" />
                    </div>
                    <div className="text-center">
                        <h1 className="text-3xl font-bold text-foreground mb-2">Device Authorization</h1>
                        <p className="text-muted-foreground">Enter your device code to continue</p>
                    </div>
                </div>

                {/* بطاقة النموذج: تجمع الإدخال والخطأ وزر المتابعة في حاوية
                    واحدة واضحة، فلا يضيع المستخدم بين عناصر منفصلة */}
                <form
                    onSubmit={handleSubmit}
                    className="border-2 border-dashed border-zinc-700 rounded-xl p-8 bg-zinc-950 backdrop-blur-sm"
                >
                    <div className="space-y-6">
                        {/* حقل الكود: maxLength=9 يطابق صيغة XXXX-XXXX،
                            والتنسيق التلقائي في handleCodeChange يخفّف أخطاء الإدخال */}
                        <div>
                            <label htmlFor="code" className="block text-sm font-medium text-foreground mb-2">
                                Device Code
                            </label>
                            <input
                                id="code"
                                type="text"
                                value={userCode}
                                onChange={handleCodeChange}
                                placeholder="XXXX-XXXX"
                                maxLength={9}
                                className="w-full px-4 py-3 bg-zinc-900 border-2 border-dashed border-zinc-700 rounded-lg text-foreground placeholder-muted-foreground focus:outline-none focus:border-zinc-600 font-mono text-center text-lg tracking-widest"
                            />
                            <p className="text-xs text-muted-foreground mt-2">Find this code on the device you want to authorize</p>
                        </div>

                        {/* رسالة الخطأ: لا تظهر إلا عند وجود قيمة في error،
                            ونعرضها قرب الحقل ليربط المستخدم السبب بالنتيجة */}
                        {error && (
                            <div className="p-3 rounded-lg bg-red-950 border border-red-900 text-red-200 text-sm">{error}</div>
                        )}

                        {/* زر الإرسال: معطّل حتى يكتمل طول الكود (9 مع الشرطة)
                            وأثناء التحقق، لمنع الطلبات الناقصة أو المكررة */}
                        <button
                            type="submit"
                            disabled={isLoading || userCode.length < 9}
                            className="w-full py-3 px-4 bg-zinc-100 text-zinc-950 font-semibold rounded-lg hover:bg-zinc-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                            {isLoading ? "Verifying..." : "Continue"}
                        </button>

                        {/* صندوق توعوي: يشرح طبيعة الكود وعمره القصير ويحذّر
                            من مشاركته، لأن تسريبه قد يمنح طرفاً آخر وصولاً للحساب */}
                        <div className="p-4 bg-zinc-900 border-2 border-dashed border-zinc-700 rounded-lg">
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                This code is unique to your device and will expire shortly. Keep it confidential and never share it with
                                anyone.
                            </p>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    )
}