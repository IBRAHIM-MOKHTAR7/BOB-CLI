"use client"

/**
 * الغلاف العام لصفحات لوحة التحكم (Dashboard Shell).
 *
 * يوفّر الهيكل المشترك لكل صفحات لوحة التحكم: شريط التنقل العلوي (SiteHeader)،
 * عنوان الصفحة ووصفها، وأزراراً سريعة للانتقال إلى الملف الشخصي أو بدء تسجيل
 * دخول جديد من الطرفية، ثم يعرض محتوى الصفحة (children) داخل حاوية موحّدة.
 * استخدامه يضمن اتساق التخطيط وتقليل تكرار JSX بين الصفحات.
 */

// رابط التنقل الداخلي في Next.js.
import Link from "next/link"

// أيقونات الروبوت وعلامة الإضافة لأزرار الإجراءات.
import { Bot, Plus } from "lucide-react"

// مكوّن الزر الموحّد من shadcn/ui.
import { Button } from "@/components/ui/button"

// شريط التنقل العلوي المشترك بين صفحات الموقع.
import { SiteHeader } from "@/components/site-header"

/**
 * مكوّن غلاف لوحة التحكم.
 * props:
 * - title: عنوان الصفحة الرئيسي.
 * - sub: وصف قصير أسفل العنوان.
 * - children: محتوى الصفحة الذي يُعرض داخل الحاوية.
 */
export function DashboardShell({ title, sub, children }: {
  title: string; sub: string; children: React.ReactNode
}) {
  return (
    <>
      {/* شريط التنقل العلوي الثابت */}
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        {/* رأس الصفحة: العنوان والوصف على اليمين/اليسار وأزرار الإجراءات على الطرف الآخر */}
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
            <p className="text-sm text-muted-foreground">{sub}</p>
          </div>
          <div className="flex items-center gap-2">
            {/* زر الملف الشخصي */}
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/profile" />}>
              <Bot className="size-4" />
              Profile
            </Button>
            {/* زر بدء تسجيل دخول جديد للطرفية عبر صفحة تفويض الجهاز */}
            <Button size="sm" nativeButton={false} render={<Link href="/device" />}>
              <Plus className="size-4" />
              New CLI login
            </Button>
          </div>
        </div>
        {/* محتوى الصفحة الفعلي القادم من المكوّن الأب */}
        {children}
      </main>
    </>
  )
}
