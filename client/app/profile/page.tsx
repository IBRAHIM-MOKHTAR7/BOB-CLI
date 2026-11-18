"use client"
/**
 * صفحة الملف الشخصي.
 *
 * تعرض بيانات المستخدم المسجّل (الاسم، الصورة، البريد) وروابط سريعة إلى
 * المحادثات وإعدادات الأجهزة، مع زر تسجيل الخروج. الهدف منها أن يجد
 * المستخدم هويته الحالية وإجراءات الحساب في مكان واحد بدل البحث عنها
 * داخل القوائم.
 *
 * ملاحظة سابقة: كانت الصفحة تحتوي كتلة JSX كاملة بعد `return null`
 * (dead code) بحيث لا يُعرض الملف الشخصي إطلاقاً لأي مستخدم.
 * أُعيد ترتيب الشروط حتى يصل العرض الصحيح إلى المستخدم المسجّل.
 */
// مكوّنات واجهة: زر، رأس الموقع، ومؤشر تحميل
import { Button } from "@/components/ui/button"
import { SiteHeader } from "@/components/site-header"
import { Spinner } from "@/components/ui/spinner"
// عميل المصادقة: جلسة المستخدم وتسجيل الخروج
import { authClient } from "@/lib/auth-client"
// useRouter لإعادة التوجيه بعد الخروج أو عند غياب الجلسة
import { useRouter } from "next/navigation"
// Link للانتقال إلى صفحات المحادثات والإعدادات
import Link from "next/link"
// Image من Next.js لتحسين تحميل صورة المستخدم (تحجيم وتنسيق تلقائي)
import Image from "next/image"
// useEffect لتشغيل حماية المسار كأثر جانبي
import { useEffect } from "react"

// مكوّن الصفحة: يقرأ الجلسة ويعرض الملف الشخصي أو يحمي المسار
export default function Profile() {
  // data تحمل session وuser، وisPending تعني أن الفحص لم ينتهِ
  const { data, isPending } = authClient.useSession()
  const router = useRouter()

  // حماية المسار: ننتظر انتهاء الفحص ثم نطرد الزائر غير المسجّل.
  // نكفي بغياب user لأن الصفحة تعرض بياناته؛ الجلسة بلا user حالة غير منطقية.
  useEffect(() => {
    if (!isPending && !data?.user) {
      router.replace("/sign-in")
    }
  }, [isPending, data, router])

  // حالة التحقق: مؤشر تحميل بملء الشاشة يمنع عرض بيانات ناقصة أو وميض المحتوى
  if (isPending) {
    return (
      <div className="flex flex-col items-center justify-center h-screen">
        <Spinner />
      </div>
    )
  }

  // لا مستخدم: أثر الحماية سينقلنا إلى صفحة الدخول؛ نعيد null في الأثناء
  if (!data?.user) {
    return null
  }

  // المستخدم مسجّل: نعرض الملف الشخصي. user مضمون هنا بفحص الشرط أعلاه،
  // لذا نقرأ حقوله مباشرة بدل optional chaining المتكرر.
  const user = data.user
  return (
      <>
        <SiteHeader />
        <div className="flex min-h-screen items-center justify-center bg-background font-sans">
          <div className="w-full max-w-md px-4">
            <div className="space-y-8">
              {/* بطاقة رأس الملف: تجمع الصورة والاسم في كتلة بصرية واحدة
                  تشبه بطاقة هوية، فيتعرّف المستخدم على حسابه فوراً */}
              <div className="border-2 border-dashed border-zinc-700 rounded-2xl p-8 bg-zinc-900/50 backdrop-blur-sm">
                {/* الصورة الشخصية: نستخدم صورة GitHub إن وُجدت، وإلا صورة
                    افتراضية، مع نقطة خضراء صغيرة تدل على أن الجلسة نشطة */}
                <div className="flex justify-center mb-6">
                  <div className="relative">
                    <Image
                      src={user.image || "/vercel.svg"}
                      alt={user.name || "User"}
                      width={120}
                      height={120}
                      className="rounded-full border-2 border-dashed border-zinc-600 object-cover"
                    />
                    <div className="absolute -bottom-2 -right-2 w-6 h-6 bg-emerald-500 rounded-full border-2 border-zinc-900"></div>
                  </div>
                </div>

                {/* بيانات المستخدم: الاسم مع بديل "User" يضمن ألا تظهر
                    مساحة فارغة إذا لم يرسل المزوّد اسماً */}
                <div className="space-y-3 text-center">
                  <h1 className="text-3xl font-bold text-zinc-50 truncate">Welcome, {user.name || "User"}</h1>
                  <p className="text-sm text-zinc-400">Authenticated User</p>
                </div>
              </div>

              {/* بطاقة التفاصيل: البريد الإلكتروني هو المعرّف الأساسي
                  للحساب، وbreak-all يمنع كسر التخطيط عند العناوين الطويلة */}
              <div className="border-2 border-dashed border-zinc-700 rounded-2xl p-6 bg-zinc-900/50 backdrop-blur-sm space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Email Address</p>
                  <p className="text-lg text-zinc-100 font-medium break-all">{user.email}</p>
                </div>
              </div>

              {/* روابط سريعة: أقصر طريق من الملف الشخصي إلى المهام
                  المتكررة (مراجعة المحادثات وإدارة الأجهزة) */}
              <div className="grid grid-cols-2 gap-3">
                <Button variant="outline" nativeButton={false} render={<Link href="/dashboard" />}>
                  Conversations
                </Button>
                <Button variant="outline" nativeButton={false} render={<Link href="/settings" />}>
                  Devices &amp; sessions
                </Button>
              </div>

              {/* زر الخروج: يستدعي signOut ثم ينقل إلى صفحة الدخول عند
                  النجاح؛ عند الخطأ نكتفي بتسجيله في console كي لا نعطّل
                  المستخدم برسالة قد لا يكون لها إجراء مفيد */}
              <Button
                onClick={() =>
                  authClient.signOut({
                    fetchOptions: {
                      onError: (ctx: { error: { message: string } }) => console.log(ctx),
                      onSuccess: () => router.push("/sign-in"),
                    },
                  })
                }
                className="w-full h-11 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg transition-colors"
              >
                Sign Out
              </Button>

              {/* فاصل زخرفي مع عبارة "Session Active" يؤكد بصرياً أن
                  المستخدم داخل جلسة صالحة، ويغلق البطاقة بشكل متوازن */}
              <div className="flex items-center gap-3">
                <div className="flex-1 h-px border-t border-dashed border-zinc-700"></div>
                <span className="text-xs text-zinc-600">Session Active</span>
                <div className="flex-1 h-px border-t border-dashed border-zinc-700"></div>
              </div>
            </div>
          </div>
        </div>
      </>
    )
}