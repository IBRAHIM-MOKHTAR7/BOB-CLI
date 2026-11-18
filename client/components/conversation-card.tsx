"use client"

/**
 * بطاقة عرض مختصرة لمحادثة واحدة في لوحة التحكم.
 *
 * تُستخدم هذه البطاقة داخل قائمة المحادثات لعرض عنوان المحادثة ووضعها
 * (Plan/Agent) وتاريخ آخر تحديث ومعاينة لأول رسالة، مع زرين: فتح تفاصيل
 * المحادثة وحذفها. هي الوحدة البصرية الأساسية التي يرى بها المستخدم
 * محادثاته المسجّلة من طرفية BOB CLI.
 */

// رابط التنقل بين صفحات Next.js (يُمرَّر إلى مكوّن Button كعنصر عرض).
import Link from "next/link"

// أيقونة سلة المهملات المستخدمة في زر الحذف.
import { Trash2 } from "lucide-react"

// نوع بيانات ملخّص المحادثة القادم من طبقة الـ API.
import type { ConversationSummary } from "@/lib/api"

// دوال مساعدة لاستخراج وصف الوضع وتنسيق التاريخ وبناء معاينة المحادثة.
import { modeOf, formatDate, previewOf } from "@/lib/conversations"

// مكوّنات shadcn/ui الأساسية المستخدمة لبناء البطاقة.
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

/**
 * مكوّن بطاقة محادثة واحدة.
 * props:
 * - conv: ملخّص المحادثة المعروضة.
 * - onDelete: دالة يستدعيها المكوّن عند طلب الحذف، ويتولى الأب فتح نافذة التأكيد.
 */
export function ConversationCard({ conv, onDelete }: {
  conv: ConversationSummary; onDelete: (c: ConversationSummary) => void
}) {
  // استخراج التسمية والأيقونة المناسبتين لوضع المحادثة (مع قيمة افتراضية).
  const meta = modeOf(conv.mode)
  return (
    <Card className="transition-colors hover:border-foreground/20">
      {/* رأس البطاقة: العنوان وتاريخ التحديث وشارة الوضع */}
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {/* العنوان قد يكون فارغاً، لذا نعرض نصاً بديلاً بدلاً من فراغ */}
            <CardTitle className="truncate">{meta.icon} {conv.title || "(untitled)"}</CardTitle>
            <CardDescription>{formatDate(conv.updatedAt)}</CardDescription>
          </div>
          <Badge variant="secondary">{meta.label}</Badge>
        </div>
      </CardHeader>
      {/* جسم البطاقة: معاينة أول رسالة ثم أزرار العرض والحذف */}
      <CardContent className="space-y-4">
        <p className="line-clamp-2 min-h-10 text-sm text-muted-foreground">{previewOf(conv)}</p>
        <div className="flex items-center gap-2">
          {/* زر يفتح صفحة التفاصيل عبر Link، مع ترميز المعرّف داخل المسار لتفادي مشاكل الأحرف الخاصة */}
          <Button size="sm" nativeButton={false} render={<Link href={`/dashboard/${encodeURIComponent(conv.id)}`} />} className="flex-1">
            View messages
          </Button>
          {/* زر الحذف يمرّر المحادثة إلى المكوّن الأب الذي يفتح نافذة التأكيد */}
          <Button size="sm" variant="destructive" onClick={() => onDelete(conv)} aria-label="Delete">
            <Trash2 className="size-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
