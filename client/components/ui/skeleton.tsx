/**
 * هيكل تحميل (Skeleton) — مستطيل نابض يحاكي شكل المحتوى قبل وصول البيانات.
 *
 * الأهمية في BOB: يقلّل الإحساس بالانتظار ويمنع قفزات التخطيط (layout shift)
 * عند تحميل القوائم والبطاقات ورسائل المحادثة.
 */

import { cn } from "cn"

/** استخدم className لتحديد الأبعاد والشكل المطابقين للمحتوى النهائي. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  )
}

export { Skeleton }
