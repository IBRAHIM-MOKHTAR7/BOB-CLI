/**
 * مؤشر تحميل (Spinner) — أيقونة دوّارة تُظهر أن عملية ما قيد التنفيذ.
 *
 * الأهمية في BOB: تغذية راجعة فورية أثناء انتظار الرد أو جلب البيانات،
 * مع role="status" و aria-label ليعلن قارئ الشاشة حالة التحميل.
 */

import { cn } from "cn"
import { Loader2Icon } from "lucide-react"

/** أيقونة Loader2 مع دوران مستمر؛ الحجم الافتراضي 4 ويمكن تغييره عبر className. */
function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <Loader2Icon data-slot="spinner" role="status" aria-label="Loading" className={cn("size-4 animate-spin", className)} {...props} />
  )
}

export { Spinner }
