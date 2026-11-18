"use client"

/**
 * فاصل (Separator) — خط رفيع أفقي أو عمودي يفصل مجموعات المحتوى بصرياً.
 *
 * الأهمية في BOB: ينظّم القوائم والأقسام الطويلة دون إضافة عناصر ثقيلة،
 * ويُعلن لقارئ الشاشة كفاصل دلالي عبر Base UI.
 */

import { Separator as SeparatorPrimitive } from "@base-ui/react/separator"
import { cn } from "cn"

/** الاتجاه افتراضياً أفقي؛ vertical يستخدم لعرض الأقسام جنباً إلى جنب. */
function Separator({
  className,
  orientation = "horizontal",
  ...props
}: SeparatorPrimitive.Props) {
  return (
    <SeparatorPrimitive
      data-slot="separator"
      orientation={orientation}
      className={cn(
        "shrink-0 bg-border data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch",
        className
      )}
      {...props}
    />
  )
}

export { Separator }
