"use client"

/**
 * hook إدارة حذف المحادثات في لوحة التحكم.
 *
 * يغلّف الحالة الكاملة لعملية الحذف: المحادثة المختارة، حالة التنفيذ،
 * استدعاء الـ API، معالجة الأخطاء، ونافذة تأكيد جاهزة للعرض. استخدام hook
 * مشترك يمنع تكرار منطق الحذف الخطير (غير القابل للتراجع) بين الصفحات
 * ويضمن تجربة تأكيد موحّدة.
 */

// hook الحالة المحلية لتتبّع المحادثة المعلّقة وعملية الحذف.
import { useState } from "react"

// إشعارات toast لنتيجة الحذف.
import { toast } from "sonner"

// دالة الـ API التي تنفذ الحذف فعلياً على الخادم.
import { deleteConversation } from "@/lib/api"

// نوع ملخّص المحادثة المستخدم في حالة الانتظار.
import type { ConversationSummary } from "@/lib/api"

// مؤشر تحميل يظهر داخل زر التأكيد أثناء الحذف.
import { Spinner } from "@/components/ui/spinner"

// مكوّنات نافذة التأكيد من shadcn/ui.
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"

/**
 * hook إدارة حذف المحادثة.
 * @param onDeleted دالة تُستدعى بعد نجاح الحذف ليتحدّث المكوّن الأب عن المعرّف المحذوف.
 * @returns المحادثة المعلّقة، ودالة اختيارها، ودالة إنتاج نافذة التأكيد.
 */
export function useDeleteConversation(onDeleted: (id: string) => void) {
  // المحادثة التي يطلب المستخدم حذفها؛ وجودها يفتح نافذة التأكيد.
  const [pending, setPending] = useState<ConversationSummary | null>(null)

  // هل طلب الحذف قيد التنفيذ؟ يعطّل أزرار النافذة ويمنع الإغلاق أثناءه.
  const [deleting, setDeleting] = useState(false)

  /**
   * تنفيذ الحذف بعد تأكيد المستخدم.
   * يستدعي الـ API، يبلّغ الأب بالمعرّف المحذوف، ويعرض إشعار نجاح أو خطأ.
   */
  async function confirmDelete() {
    // حماية من الاستدعاء دون محادثة محددة.
    if (!pending) return
    setDeleting(true)
    try {
      // استدعاء API الحذف باستخدام معرّف المحادثة المعلّقة.
      await deleteConversation(pending.id)
      // إبلاغ المكوّن الأب كي يزيل المحادثة من القائمة المحلية.
      onDeleted(pending.id)
      toast.success("Conversation deleted")
    } catch (err) {
      // عرض رسالة الخطأ القادمة من الخادم إن كانت متاحة، وإلا رسالة عامة.
      toast.error(err instanceof Error ? err.message : "Failed to delete")
    } finally {
      // في جميع الحالات: إنهاء حالة الحذف وإغلاق نافذة التأكيد.
      setDeleting(false)
      setPending(null)
    }
  }

  /**
   * إنتاج نافذة تأكيد الحذف.
   * تُعرض فقط عندما تكون هناك محادثة معلّقة، ولا يمكن إغلاقها أثناء التنفيذ.
   */
  function dialog() {
    return (
      <AlertDialog open={pending !== null} onOpenChange={(o) => { if (!o && !deleting) setPending(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              {/* نص التحذير يظهر فقط عند وجود محادثة محددة */}
              {pending ? `“${pending.title ?? "(untitled)"}” and all its messages will be removed. Cannot be undone.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {/* زر الإلغاء معطّل أثناء الحذف لمنع حالة غير متسقة */}
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            {/* زر التأكيد ينفّذ الحذف ويعرض مؤشراً أثناء الانتظار */}
            <AlertDialogAction onClick={confirmDelete} disabled={deleting}>
              {deleting ? (<><Spinner className="size-4" /> Deleting…</>) : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    )
  }
  return { pending, setPending, dialog }
}
