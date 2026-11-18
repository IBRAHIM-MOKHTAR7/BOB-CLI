"use client"

/**
 * مكوّنات عرض تفاصيل المحادثة في لوحة التحكم.
 *
 * يضم هذا الملف مكوّنين صغيرين:
 * - MessageBubble: فقاعة تعرض رسالة واحدة مع زر نسخ النص.
 * - DetailToolbar: شريط علوي فيه زر الرجوع وعنوان المحادثة وزر الحذف.
 * فصلهما في ملف واحد يبسّط صفحة التفاصيل ويجعل عرض الرسائل قابلاً لإعادة الاستخدام.
 */

// hook الحالة المحلية لتتبّع نجاح النسخ مؤقتاً.
import { useState } from "react"

// أداة التوجيه للعودة إلى قائمة المحادثات.
import { useRouter } from "next/navigation"

// أيقونات الرجوع والنسخ والحذف.
import { ArrowLeft, Copy, Trash2 } from "lucide-react"

// إشعارات toast لإبلاغ المستخدم بنتيجة النسخ.
import { toast } from "sonner"

// دالة استخراج النص القابل للعرض من محتوى الرسالة (قد يكون نصاً أو JSON).
import { messageText } from "@/lib/api"

// نوع سجل الرسالة القادم من الـ API.
import type { MessageRecord } from "@/lib/api"

// دالة تنسيق التاريخ المعروض بجانب كل رسالة.
import { formatDate } from "@/lib/conversations"

// مكوّنات shadcn/ui المستخدمة في الفقاعة وشريط الأدوات.
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

/**
 * فقاعة عرض رسالة واحدة داخل المحادثة.
 * تحدد جهة العرض حسب دور المرسل (المستخدم يميناً والمساعد يساراً)،
 * وتوفّر زر نسخ يضع نص الرسالة في الحافظة مع تأكيد بصري مؤقت.
 */
export function MessageBubble({ msg }: { msg: MessageRecord }) {
  // حالة تُظهر كلمة "Copied" لمدة قصيرة بعد نجاح النسخ.
  const [copied, setCopied] = useState(false)

  // هل الرسالة صادرة من المستخدم؟ يحدد لون البطاقة وجهة محاذاتها.
  const isUser = msg.role === "user"

  // تحويل محتوى الرسالة إلى نص بسيط قابل للعرض والنسخ.
  const text = messageText(msg.content)

  /**
   * نسخ نص الرسالة إلى حافظة المتصفح.
   * قد تفشل العملية في السياقات غير الآمنة أو عند رفض الإذن، لذا نلتقط الخطأ.
   */
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      // إظهار تأكيد مؤقت ثم إعادته لحالته الأصلية بعد 1.5 ثانية.
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // فشل النسخ (مثلاً لعدم توفر صلاحية الحافظة) نعرض إشعار خطأ.
      toast.error("Copy failed")
    }
  }
  return (
    // محاذاة الفقاعة: المستخدم على اليمين والمساعد على اليسار.
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <Card className={`max-w-[85%] ${isUser ? "border-primary/30" : ""}`}>
        <CardContent className="space-y-2 pt-4">
          {/* سطر المعلومات: المرسل والتاريخ وزر النسخ */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold">{isUser ? "👤 You" : "🤖 BOB"}</span>
            <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
              {formatDate(msg.createdAt)}
              <button onClick={copy} className="inline-flex items-center gap-1 hover:text-foreground" aria-label="Copy message">
                <Copy className="size-3.5" />{copied ? "Copied" : "Copy"}
              </button>
            </span>
          </div>
          {/* نص الرسالة مع الحفاظ على فواصل الأسطر والكلمات الطويلة */}
          <p className="text-sm whitespace-pre-wrap break-words">{text}</p>
        </CardContent>
      </Card>
    </div>
  )
}

/**
 * شريط أدوات صفحة تفاصيل المحادثة.
 * props:
 * - title: عنوان المحادثة (قد يكون null).
 * - onDelete: دالة تنفيذ الحذف بعد تأكيد المستخدم.
 * - deleting: هل عملية الحذف جارية؟ لتعطيل الزر ومنع التكرار.
 */
export function DetailToolbar({ title, onDelete, deleting }: {
  title: string | null; onDelete: () => void; deleting: boolean
}) {
  // كائن التوجيه المستخدم في زر الرجوع.
  const router = useRouter()
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      {/* الجانب الأيسر: زر الرجوع وعنوان المحادثة */}
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => router.push("/dashboard")}>
          <ArrowLeft className="size-4" />Back
        </Button>
        <h1 className="truncate text-xl font-bold tracking-tight">{title || "(untitled)"}</h1>
      </div>
      {/* زر الحذف: يتعطّل أثناء تنفيذ العملية ويغيّر نصه حسب الحالة */}
      <Button variant="destructive" size="sm" onClick={onDelete} disabled={deleting}>
        <Trash2 className="size-4" />{deleting ? "Deleting…" : "Delete"}
      </Button>
    </div>
  )
}
