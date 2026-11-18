/**
 * حقل نص متعدد الأسطر (Textarea) — لإدخال الرسائل أو الأوامر الطويلة.
 *
 * الأهمية في BOB: صندوق المحادثة الرئيسي؛ يتمدد تلقائياً مع المحتوى بفضل
 * field-sizing-content، ويشترك في حالات التركيز والخطأ مع بقية الحقول.
 */

import * as React from "react"
import { cn } from "cn"

/** يعيد توجيه props إلى textarea الأصلي مع ستايل موحّد وارتفاع أدنى محدد. */
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
