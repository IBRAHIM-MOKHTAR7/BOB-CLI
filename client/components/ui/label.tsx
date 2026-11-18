"use client"

/**
 * تسمية (Label) — نص مرتبط بحقل إدخال لتحسين الوصولية وتجربة النقر.
 *
 * الأهمية في BOB: النقر على التسمية ينقل التركيز إلى الحقل، وتتفاعل تلقائياً
 * مع حالة التعطيل عبر peer/group، وهي ضرورية لقارئات الشاشة.
 */

import * as React from "react"
import { cn } from "cn"

/** عنصر label أصلي يرث سلوك المتصفح في ربط التسمية بالحقل عبر htmlFor. */
function Label({ className, ...props }: React.ComponentProps<"label">) {
  return (
    <label
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { Label }
