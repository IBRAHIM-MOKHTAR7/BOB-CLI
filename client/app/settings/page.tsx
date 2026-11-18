"use client"
/**
 * صفحة الأجهزة والجلسات (Settings).
 *
 * تعرض كل جلسات الدخول المرتبطة بالحساب، سواء جاءت من المتصفح أو من أداة
 * CLI، وتسمح بإبطال أي جلسة لا يتعرّف عليها المستخدم. هذه الصفحة هي أداة
 * الأمان الرئيسية في الواجهة: إذا سُرّب رمز جلسة، يمكن إنهاؤه من هنا فوراً
 * دون انتظار انتهاء صلاحيته.
 *
 * الحماية: لا تُعرض القائمة قبل التحقق من الجلسة، وتُعاد التوجيه إلى
 * /sign-in عند غيابها، لأن بيانات الجلسات (IP، الجهاز) حسّاسة.
 */
// hooks: useEffect لجلب القائمة عند تغيّر الجلسة، useState لحالة العرض والعمليات
import { useEffect, useState } from "react"
// useRouter للتوجيه إلى صفحة الدخول عند غياب الجلسة
import { useRouter } from "next/navigation"
// أيقونات: Laptop للجهاز، ShieldCheck لرأس قسم الأمان
import { Laptop, ShieldCheck } from "lucide-react"
// toast لإشعار المستخدم بنتيجة إبطال الجلسة
import { toast } from "sonner"
// عميل المصادقة: حالة الجلسة الحالية
import { authClient } from "@/lib/auth-client"
// دوال الـ API: جلب الجلسات وإبطال جلسة محددة
import { listSessions, revokeSession } from "@/lib/api"
// نوع سجل الجلسة القادم من الخادم
import type { SessionRecord } from "@/lib/api"
// رأس الموقع المشترك
import { SiteHeader } from "@/components/site-header"
// مكوّنات واجهة: زر، بطاقة، شارة، هياكل تحميل، مؤشر، وحالة فارغة
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"

// تنسيق التاريخ للعرض المحلي؛ نعيد القيمة الأصلية عند فشل التحويل
// بدل رمي استثناء يكسر الصفحة بسبب قيمة تاريخ غير متوقعة
function fmt(v: string | null) {
  if (!v) return "—"
  try {
    return new Date(v).toLocaleString()
  } catch {
    return v
  }
}

// مكوّن الصفحة: يجلب الجلسات، يعرضها، ويسمح بإبطال ما عدا الجلسة الحالية
export default function SettingsPage() {
  const router = useRouter()
  // isPending تمنع الحكم على الجلسة قبل انتهاء الفحص
  const { data: session, isPending } = authClient.useSession()
  // قائمة الجلسات القادمة من الخادم
  const [items, setItems] = useState<SessionRecord[]>([])
  // حالة تحميل القائمة (مستقلة عن تحميل الجلسة)
  const [loading, setLoading] = useState(true)
  // خطأ الجلب؛ null يعني لا خطأ
  const [error, setError] = useState<string | null>(null)
  // معرّف الجلسة التي يجري إبطالها حالياً، لتعطيل زرها وحده وإظهار Spinner
  const [revoking, setRevoking] = useState<string | null>(null)

  // حماية المسار: ننتظر فحص الجلسة ثم نطرد غير المسجّلين
  useEffect(() => {
    if (!isPending && !session?.user) router.replace("/sign-in")
  }, [isPending, session, router])

  // الجلب يبدأ فقط بعد التأكد من وجود مستخدم. كل تحديثات الحالة تحدث
  // داخل سلاسل الوعد غير المتزامنة، لذا لا حاجة لتعطيل فحوصات eslint؛
  // نكتفي بتغيّر الجلسة كسبب لإعادة الجلب.
  useEffect(() => {
    if (isPending || !session?.user) return
    let off = false
    listSessions()
      .then((r) => { if (!off) { setError(null); setItems(r.sessions ?? []) } })
      .catch((e) => { if (!off) setError(e instanceof Error ? e.message : "Failed to load sessions") })
      .finally(() => { if (!off) setLoading(false) })
    return () => { off = true }
  }, [isPending, session])

  // إبطال جلسة: نحدّث الواجهة فقط بعد نجاح الخادم، ونزيل العنصر محلياً
  // بدل إعادة جلب القائمة كاملة. عند الفشل نُظهر toast ونبقي العنصر
  // كي لا يوحي للمستخدم زوراً بأن الجلسة أُنهيت
  async function onRevoke(id: string) {
    setRevoking(id)
    try {
      await revokeSession(id)
      setItems((p) => p.filter((s) => s.id !== id))
      toast.success("Session revoked")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Revoke failed")
    } finally {
      setRevoking(null)
    }
  }

  // حالة انتظار الجلسة: هياكل تحميل تحفظ التخطيط وتفادي الوميض
  if (isPending) {
    return (
      <>
        <SiteHeader />
        <main className="mx-auto w-full max-w-3xl space-y-3 px-4 py-8">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </main>
      </>
    )
  }
  // لا مستخدم: أثر الحماية سيتولى التوجيه؛ نمنع عرض البيانات في الأثناء
  if (!session?.user) return null

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        {/* رأس الصفحة: يشرح فكرة القائمة ويحثّ المستخدم على مراجعة أي
            جهاز لا يعرفه، لأن إبطال الجلسة إجراء وقائي لا تجميلي */}
        <div className="mb-6">
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <ShieldCheck className="size-6" />Devices &amp; sessions
          </h1>
          <p className="text-sm text-muted-foreground">
            Every browser and CLI login appears here. Revoke anything you don&apos;t recognize.
          </p>
        </div>
        {/* أربع حالات: تحميل، خطأ، قائمة فارغة، أو جلسات فعلية.
            كل حالة لها واجهة مستقلة حتى لا يخلط المستخدم بين "لا يوجد
            شيء" و"تعذّر الجلب" */}
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : error ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">⚠️</EmptyMedia>
              <EmptyTitle>Couldn&apos;t load sessions</EmptyTitle>
              <EmptyDescription>{error}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : items.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon"><Laptop className="size-4" /></EmptyMedia>
              <EmptyTitle>No sessions</EmptyTitle>
              <EmptyDescription>Sign in again to create a session.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="space-y-3">
            {/* بطاقة لكل جلسة: نعرض جزءاً من المعرّف فقط (8 محارف) لأنه
                كافٍ للتمييز ولا يكشف الرمز الكامل، ونُظهر الجهاز وIP
                والتواريخ لمساعدة المستخدم على الحكم على مصدر الجلسة */}
            {items.map((s) => (
              <Card key={s.id}>
                <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs">session {s.id.slice(0, 8)}…</span>
                      {s.current && <Badge>Current</Badge>}
                    </div>
                    <p className="truncate text-sm text-muted-foreground">{s.userAgent || "Unknown device"}</p>
                    <p className="text-xs text-muted-foreground">
                      IP {s.ipAddress || "—"} · created {fmt(s.createdAt)} · expires {fmt(s.expiresAt)}
                    </p>
                  </div>
                  {/* الجلسة الحالية لا تُبطَل من هنا: إبطالها يعني الخروج
                      الفوري، ولذلك نوجّه المستخدم لاستخدام زر Sign out
                      بدل إجراء قد يقطع عمله دون قصد */}
                  {s.current ? (
                    <span className="text-xs text-muted-foreground">Use Sign out for this session</span>
                  ) : (
                    <Button size="sm" variant="destructive" disabled={revoking === s.id} onClick={() => onRevoke(s.id)}>
                      {revoking === s.id ? (<><Spinner className="size-4" />Revoking…</>) : "Revoke"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </>
  )
}
