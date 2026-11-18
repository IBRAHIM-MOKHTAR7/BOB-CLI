"use client"

/**
 * إشعارات منبثقة (Toaster) — حاوية إشعارات sonner التي تظهر أعلى أو أسفل الشاشة.
 *
 * الأهمية في BOB: تؤكد نجاح العمليات أو تبلغ عن الأخطاء دون مقاطعة سير العمل،
 * وتتبع ثيم التطبيق تلقائياً عبر next-themes لتنسجم مع الوضع الفاتح والداكن.
 */

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"

/** يقرأ الثيم الحالي ويضبط classNames لكل جزء من الإشعار ليطابق نظام تصميم BOB. */
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton:
            "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
