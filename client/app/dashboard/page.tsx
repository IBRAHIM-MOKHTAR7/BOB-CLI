"use client"
/**
 * صفحة لوحة المحادثات (Conversations Dashboard).
 *
 * تعرض كل المحادثات التي حفظها المستخدم من أداة CLI، مع بحث بالعنوان
 * وفلترة حسب الوضع (chat/plan/agent) وإمكانية الحذف. هذه الصفحة هي
 * الواجهة الوحيدة لاستعراض السجل من المتصفح، بينما يبقى `BOB history`
 * هو المسار المكافئ في الطرفية.
 *
 * الحماية: الصفحة لا تعرض شيئاً قبل التأكد من وجود جلسة صالحة، وتعيد
 * التوجيه إلى /sign-in عند غيابها؛ هذا يمنع ظهور بيانات مستخدم آخر حتى
 * لو وصل أحدهم إلى الرابط مباشرة.
 */
// hooks أساسية: useEffect لجلب البيانات، useMemo لاشتقاق الفلاتر، useState للحالة
import { useEffect, useMemo, useState } from "react"
// useRouter لإعادة التوجيه إلى صفحة الدخول عند انتهاء/غياب الجلسة
import { useRouter } from "next/navigation"
// أيقونات البحث والفلترة المستخدمة في شريط الأدوات
import { Filter, Search } from "lucide-react"
// عميل المصادقة: مصدر الحقيقة لحالة المستخدم الحالية
import { authClient } from "@/lib/auth-client"
// دوال الـ API الخاصة بالمحادثات (جلب القائمة)
import { listConversations } from "@/lib/api"
// نوع ملخّص المحادثة المستخدم في حالة المكوّن
import type { ConversationSummary } from "@/lib/api"
// الهيكل العام للوحة (رأس الصفحة + الحاوية)
import { DashboardShell } from "@/components/dashboard-shell"
// بطاقة محادثة واحدة في الشبكة
import { ConversationCard } from "@/components/conversation-card"
// حالة "لا توجد نتائج" مع تمييز بين قائمة فارغة وخطأ في التحميل
import { ConversationsEmpty } from "@/components/conversations-empty"
// hook يغلّف منطق الحذف ونافذة التأكيد ويُبلّغ الصفحة عند نجاح الحذف
import { useDeleteConversation } from "@/components/use-delete-conversation"
// مكوّنات واجهة أساسية: زر، بطاقة، حقل إدخال، وهيكل تحميل
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
// بيانات وصفية للأوضاع (أيقونة + اسم) تُستخدم في أزرار الفلترة
import { MODE_META } from "@/lib/conversations"

// مكوّن الصفحة: ينسّق الجلسة والجلب والفلترة والعرض
export default function DashboardPage() {
  const router = useRouter()
  // isPending تعني أن فحص الجلسة لم ينتهِ؛ لا نتخذ قرار الحماية قبلها
  const { data: session, isPending } = authClient.useSession()
  // المحادثات القادمة من الخادم (المصدر الأصلي، قبل الفلترة)
  const [items, setItems] = useState<ConversationSummary[]>([])
  // حالة تحميل مستقلة عن الجلسة، لأن الجلب يبدأ بعد التأكد من المستخدم
  const [loading, setLoading] = useState(true)
  // نص الخطأ إن فشل الجلب؛ null يعني لا خطأ
  const [error, setError] = useState<string | null>(null)
  // نص البحث المحلي (لا يذهب للخادم؛ الفلترة تجري في المتصفح)
  const [query, setQuery] = useState("")
  // الوضع المختار في الفلترة، "all" يعني بلا فلترة
  const [modeFilter, setModeFilter] = useState("all")
  // مفتاح لإعادة تشغيل أثر الجلب عند الضغط على "إعادة المحاولة"
  const [reloadKey, setReloadKey] = useState(0)
  // نمرّر دالة تُزيل المحادثة من القائمة فور نجاح الحذف، بدل إعادة جلب
  // القائمة كاملة؛ هذا يجعل الواجهة تستجيب فوراً وتقلّل طلبات الشبكة
  const del = useDeleteConversation((id) => setItems((p) => p.filter((c) => c.id !== id)))

  // حماية المسار: ننتظر انتهاء الفحص، ثم نطرد غير المسجّلين.
  // replace بدل push كي لا تعود الصفحة المحمية إلى سجل التنقل
  useEffect(() => {
    if (!isPending && !session?.user) router.replace("/sign-in")
  }, [isPending, session, router])

  // جلب المحادثات: لا يبدأ إلا بعد التأكد من وجود مستخدم، لأن الطلب
  // يحتاج جلسة صالحة. المتغيّر off يمنع تحديث الحالة بعد مغادرة الصفحة
  // أو بعد بدء طلب أحدث (سباق الطلبات) لتفادي تحذيرات React.
  // ضبط loading/error يتم في معالج "إعادة المحاولة" (حدث مستخدم) وفي
  // سلاسل الوعد غير المتزامنة، حتى لا نستدعي setState داخل جسم الأثر.
  useEffect(() => {
    if (isPending || !session?.user) return
    let off = false
    listConversations()
      .then((r) => { if (!off) { setError(null); setItems(r.conversations ?? []) } })
      .catch((e) => { if (!off) setError(e instanceof Error ? e.message : "Failed to load") })
      .finally(() => { if (!off) setLoading(false) })
    return () => { off = true }
  }, [isPending, session, reloadKey])

  // نستخرج الأوضاع الموجودة فعلاً في البيانات بدل عرض أزرار ثابتة،
  // حتى لا يظهر فلتر لا يطابق أي محادثة. Set تمنع التكرار.
  const modes = useMemo(() => ["all", ...Array.from(new Set(items.map((c) => c.mode || "chat")))], [items])
  // الفلترة تُشتق من الحالة الحالية؛ useMemo يمنع إعادة الحساب في كل
  // إعادة رسم لا علاقة لها بالبحث أو الفلترة أو البيانات
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((c) => {
      if (modeFilter !== "all" && (c.mode || "chat") !== modeFilter) return false
      if (!q) return true
      return `${c.title ?? ""}`.toLowerCase().includes(q)
    })
  }, [items, query, modeFilter])

  // حالة انتظار الجلسة: نعرض هياكل تحميل بدل شاشة فارغة، فلا يرى المستخدم
  // وميضاً أبيض ثم قفزة في التخطيط بعد معرفة النتيجة
  if (isPending) {
    return (
      <DashboardShell title="Conversations" sub="Loading…">
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (<Skeleton key={i} className="h-44 w-full" />))}
        </div>
      </DashboardShell>
    )
  }
  // لا مستخدم: أثر الحماية أعلاه سينقلنا إلى /sign-in؛ نعيد null مؤقتاً
  // لتفادي عرض أي محتوى محمي في اللحظة الفاصلة
  if (!session?.user) return null

  // واجهة المستخدم المسجّل: شريط بحث/فلترة ثم شبكة البطاقات أو حالة فارغة
  return (
    <DashboardShell
      title="Conversations"
      sub={items.length === 0 ? "Your CLI chats will appear here" : `${items.length} saved from the CLI`}
    >
      {/* شريط الأدوات: البحث يعمل محلياً على العناوين، والفلترة تعتمد على
          الأوضاع المستخرجة من البيانات نفسها، فيبقى العرض متسقاً مع المحتوى */}
      <Card className="mb-6">
        <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by title…" className="pl-9" />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="size-4 text-muted-foreground" />
            <div className="flex flex-wrap gap-1.5">
              {modes.map((m) => (
                <Button key={m} size="xs" variant={modeFilter === m ? "default" : "outline"} onClick={() => setModeFilter(m)}>
                  {m === "all" ? "All" : `${MODE_META[m]?.icon ?? "💬"} ${MODE_META[m]?.label ?? m}`}
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
      {/* ثلاث حالات متبادلة: تحميل (هياكل)، خطأ/لا نتائج (رسالة موحّدة
          مع زر إعادة محاولة)، أو قائمة البطاقات الفعلية */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (<Skeleton key={i} className="h-44 w-full" />))}
        </div>
      ) : error || filtered.length === 0 ? (
        <ConversationsEmpty
          hasAny={items.length > 0}
          error={error}
          onRetry={() => {
            setLoading(true)
            setError(null)
            setReloadKey((k) => k + 1)
          }}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((c) => (<ConversationCard key={c.id} conv={c} onDelete={del.setPending} />))}
        </div>
      )}
      {/* نافذة تأكيد الحذف تُركّب ديناميكياً من الـ hook، وتبقى خارج شروط
          العرض كي لا تُفقد حالتها عند تغيّر القائمة */}
      {del.dialog()}
    </DashboardShell>
  )
}
