"use client"

/**
 * مكوّن الحالة الفارغة لقائمة المحادثات.
 *
 * يُعرض عندما لا توجد محادثات، أو عندما لا تُرجع نتيجة البحث/التصفية أي تطابق،
 * أو عند فشل تحميل القائمة. يوفّر رسالة واضحة وإجراءً مناسباً (إعادة المحاولة
 * أو توجيه المستخدم لتشغيل `BOB up` من الطرفية). وجود هذه الحالة ضروري
 * لتجربة استخدام مفهومة بدلاً من شاشة فارغة بلا تفسير.
 */

// أيقونة قائمة المحادثات المستخدمة في الحالة الفارغة العادية.
import { ClipboardList } from "lucide-react"

// زر إعادة المحاولة عند حدوث خطأ في التحميل.
import { Button } from "@/components/ui/button"

// مكوّنات shadcn/ui الجاهزة لبناء حالات الفراغ بشكل موحّد.
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"

/**
 * مكوّن الحالة الفارغة.
 * props:
 * - hasAny: هل توجد محادثات أصلاً؟ يفرّق بين "لا نتائج بحث" و"لا محادثات بعد".
 * - onRetry: دالة اختيارية لإعادة محاولة التحميل عند وجود خطأ.
 * - error: رسالة الخطأ المعروضة إن وُجدت.
 */
export function ConversationsEmpty({ hasAny, onRetry, error }: {
  hasAny: boolean; onRetry?: () => void; error?: string | null
}) {
  // أولوية العرض للخطأ: إن فشل التحميل نعرض رسالة الخطأ وزر إعادة المحاولة.
  if (error) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">⚠️</EmptyMedia>
          <EmptyTitle>Couldn&apos;t load conversations</EmptyTitle>
          <EmptyDescription>{error}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          {/* إعادة تنفيذ طلب جلب المحادثات عبر الدالة القادمة من الأب */}
          <Button size="sm" onClick={onRetry}>Retry</Button>
        </EmptyContent>
      </Empty>
    )
  }
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon"><ClipboardList className="size-4" /></EmptyMedia>
        {/* العنوان والوصف يتغيّران حسب سبب الفراغ: بحث بلا نتائج أم قائمة فارغة */}
        <EmptyTitle>{hasAny ? "No matches" : "No conversations yet"}</EmptyTitle>
        <EmptyDescription>
          {hasAny
            ? "Try a different search term or mode filter."
            : "Start one from your terminal with `BOB up` — it will show up here automatically."}
        </EmptyDescription>
      </EmptyHeader>
      {/* عرض الأمر عملياً فقط عندما لا توجد أي محادثات، لا عند مجرد غياب نتائج البحث */}
      {!hasAny && (
        <EmptyContent>
          <code className="rounded-md bg-muted px-3 py-1.5 font-mono text-xs">BOB up</code>
        </EmptyContent>
      )}
    </Empty>
  )
}
