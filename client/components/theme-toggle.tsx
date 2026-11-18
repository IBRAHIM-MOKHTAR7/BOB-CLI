"use client"

/**
 * زر تبديل السمة (فاتحة/داكنة).
 *
 * يستخدم useTheme من next-themes لقراءة السمة الفعلية المطبّقة وتغييرها.
 * يعرض أيقونة الشمس في السمة الفاتحة وأيقونة القمر في الداكنة عبر أصناف
 * Tailwind، ويعمل كزر أيقونة مع نص بديل لقارئات الشاشة.
 */

// hook قراءة السمة الحالية وتغييرها من next-themes.
import { useTheme } from "next-themes"

// أيقونتا الشمس والقمر المستخدمتان حسب السمة.
import { Moon, Sun } from "lucide-react"

// مكوّن الزر الموحّد.
import { Button } from "@/components/ui/button"

/**
 * مكوّن زر تبديل السمة.
 * resolvedTheme هي السمة الفعلية بعد حلّ قيمة "system" إلى فاتحة أو داكنة.
 */
export function ThemeToggle() {
  // السمة الفعلية المطبّقة حالياً ودالة تغييرها من سياق next-themes.
  const { resolvedTheme, setTheme } = useTheme()

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      // عكس السمة الحالية عند كل نقرة.
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      {/* تُعرض الشمس في السمة الفاتحة فقط */}
      <Sun className="size-4 dark:hidden" />
      {/* يُعرض القمر في السمة الداكنة فقط */}
      <Moon className="hidden size-4 dark:block" />
    </Button>
  )
}
