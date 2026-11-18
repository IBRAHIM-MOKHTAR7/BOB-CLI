"use client"
/**
 * صفحة تفاصيل محادثة واحدة.
 *
 * تستقبل معرّف المحادثة من المسار الديناميكي /dashboard/[id]، تجلبه من
 * الـ API، وتعرض الرسائل مرتبة مع شريط أدوات يسمح بالحذف. وجود صفحة
 * تفاصيل منفصلة يجعل مشاركة رابط محادثة معيّنة ممكناً، ويفصل القراءة
 * الطويلة عن شبكة البطاقات المزدحمة في لوحة المحادثات.
 *
 * الحماية: مثل لوحة المحادثات، لا يُعرض المحتوى إلا بعد التأكد من الجلسة،
 * لأن الرسائل قد تحتوي كوداً أو بيانات خاصة بالمستخدم.
 */
// use لقراءة Promise الخاص بـ params في مكوّنات العميل، وuseEffect/useState لإدارة الجلب
import { use, useEffect, useState } from "react"
// useRouter للرجوع إلى اللوحة بعد الحذف أو إلى الدخول عند غياب الجلسة
import { useRouter } from "next/navigation"
// toast لإشعار المستخدم بنتيجة الحذف (نجاح/فشل) دون مقاطعة السياق
import { toast } from "sonner"
// عميل المصادقة للتحقق من الجلسة
import { authClient } from "@/lib/auth-client"
// دوال الـ API: جلب محادثة كاملة وحذفها
import { deleteConversation, getConversation } from "@/lib/api"
// أنواع البيانات القادمة من الخادم (تفاصيل المحادثة وسجل الرسالة)
import type { ConversationDetail, MessageRecord } from "@/lib/api"
// modeOf تحوّل وضع المحادثة إلى أيقونة واسم للعرض
import { modeOf } from "@/lib/conversations"
// رأس الموقع المشترك
import { SiteHeader } from "@/components/site-header"
// مكوّنات العرض الخاصة بالتفاصيل: شريط الأدوات وفقاعة الرسالة
import { DetailToolbar, MessageBubble } from "@/components/conversation-detail-ui"
// مكوّنات واجهة: شارة الوضع، بطاقة الخطأ، وهيكل التحميل
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

// مكوّن الصفحة: params تأتي كـ Promise في Next.js الحديثة وتُفكّ باستخدام use
export default function ConversationDetailPage({ params }: {
  params: Promise<{ id: string }>
}) {
  // use تفكّ Promise المعاملات؛ لا يمكن استخدام await في مكوّن عميل
  const { id } = use(params)
  const router = useRouter()
  // حالة الجلسة: isPending تمنع الحكم قبل انتهاء الفحص
  const { data: session, isPending } = authClient.useSession()
  // المحادثة الكاملة بعد الجلب؛ null يعني لم تُجلب بعد أو غير موجودة
  const [conv, setConv] = useState<ConversationDetail | null>(null)
  // تحميل مستقل عن الجلسة لأن الجلب يبدأ بعد التحقق من المستخدم
  const [loading, setLoading] = useState(true)
  // رسالة الخطأ عند فشل الجلب؛ null يعني لا خطأ
  const [error, setError] = useState<string | null>(null)
  // يمنع الضغط المتكرر على زر الحذف أثناء تنفيذ الطلب
  const [deleting, setDeleting] = useState(false)

  // حماية المسار: بعد انتهاء فحص الجلسة، نعيد غير المسجّل إلى صفحة الدخول
  useEffect(() => {
    if (!isPending && !session?.user) router.replace("/sign-in")
  }, [isPending, session, router])

  // جلب المحادثة: ننتظر الجلسة والمعرّف، ونتجاهل النتائج القديمة عبر off
  // حتى لا تكتب استجابة طلب سابق فوق استجابة الطلب الحالي.
  // عند تغيّر المعرّف (تنقّل بين محادثتين) نعيد الضبط خلال الرسم نفسه —
  // وهو النمط الذي توصي به React بدل setState داخل جسم الأثر.
  const [lastId, setLastId] = useState(id)
  if (lastId !== id) {
    setLastId(id)
    setConv(null)
    setLoading(true)
    setError(null)
  }
  useEffect(() => {
    if (isPending || !session?.user || !id) return
    let off = false
    // params تصل مفكوكة الترميز من Next.js، فتمرر مباشرة دون decodeURIComponent
    // ثانية كانت سترمي URIError على المعرّفات التي تحوي '%' حرفياً.
    getConversation(id)
      .then((r) => { if (!off) { setError(null); setConv(r.conversation) } })
      .catch((e) => { if (!off) setError(e instanceof Error ? e.message : "Failed to load") })
      .finally(() => { if (!off) setLoading(false) })
    return () => { off = true }
  }, [isPending, session, id])

  // حذف المحادثة: ننتظر نجاح الخادم قبل تحديث الواجهة، ثم نعود للوحة.
  // عند الفشل نُبقي المستخدم في الصفحة ونعيد تفعيل الزر كي يحاول مجدداً
  async function onDelete() {
    if (!conv) return
    setDeleting(true)
    try {
      await deleteConversation(conv.id)
      toast.success("Conversation deleted")
      router.push("/dashboard")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed")
      setDeleting(false)
    }
  }

  // حالة انتظار الجلسة: هياكل تحميل تحافظ على شكل الصفحة النهائي
  if (isPending) {
    return (
      <>
        <SiteHeader />
        <main className="mx-auto w-full max-w-3xl space-y-3 px-4 py-8">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </main>
      </>
    )
  }
  // لا مستخدم: أثر الحماية سيتولى التوجيه؛ نمنع عرض أي محتوى في الأثناء
  if (!session?.user) return null

  // بيانات العرض للوضع (أيقونة + اسم) مع قيمة افتراضية إن كان الوضع غائباً
  const meta = modeOf(conv?.mode)

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        {/* ثلاث حالات: تحميل، فشل/غير موجود، أو محادثة جاهزة للعرض.
            نجمع الخطأ وحالة "غير موجود" في فرع واحد لأن كليهما يعني تعذّر
            عرض المحادثة، ونُظهر نص الخطأ عند توفره وإلا "Not found" */}
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : error || !conv ? (
          <Card>
            <CardContent className="space-y-2 pt-4">
              <p className="font-semibold">Couldn&apos;t load this conversation</p>
              <p className="text-sm text-muted-foreground">{error ?? "Not found"}</p>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* شريط الأدوات: العنوان وزر الحذف؛ الحذف يمرّ بتأكيد داخل
                المكوّن نفسه، ثم يعيدنا إلى اللوحة عند النجاح */}
            <DetailToolbar title={conv.title} onDelete={onDelete} deleting={deleting} />
            {/* بيانات وصفية سريعة: وضع المحادثة وعدد الرسائل، تساعد المستخدم
                على تمييز السياق قبل قراءة المحتوى الطويل */}
            <div className="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="secondary">{meta.icon} {meta.label}</Badge>
              <span>{conv.messages?.length ?? 0} messages</span>
            </div>
            {/* حالة محادثة بلا رسائل: نعرض بطاقة توضيحية بدل مساحة فارغة
                قد تبدو وكأنها خطأ في التحميل */}
            {(conv.messages ?? []).length === 0 ? (
              <Card>
                <CardContent className="pt-4 text-sm text-muted-foreground">
                  (empty conversation)
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {/* قائمة الرسائل: كل رسالة في فقاعة مستقلة، والمفتاح id يضمن
                    أن React يحافظ على هوية العناصر عند إعادة الترتيب */}
                {(conv.messages ?? []).map((m: MessageRecord) => (<MessageBubble key={m.id} msg={m} />))}
              </div>
            )}
          </>
        )}
      </main>
    </>
  )
}
