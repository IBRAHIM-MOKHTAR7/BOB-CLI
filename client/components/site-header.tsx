"use client"

/**
 * شريط التنقل العلوي المشترك في الموقع (Site Header).
 *
 * يظهر في صفحة الهبوط ولوحة التحكم، ويعرض شعار BOB CLI وروابط الأقسام،
 * وزر تبديل السمة، وحالة المصادقة: أثناء التحقق يعرض هيكلاً تحميلاً،
 * وللمستخدم المسجّل قائمة منسدلة (الملف الشخصي، المحادثات، الأجهزة والجلسات،
 * تسجيل الخروج)، وللزائر زرّي لوحة التحكم وتسجيل الدخول. هو نقطة الربط
 * الرئيسية بين واجهة الويب وحساب المستخدم.
 */

// رابط التنقل الداخلي في Next.js.
import Link from "next/link"

// أداة التوجيه لإعادة تحميل الصفحة والانتقال بعد تسجيل الخروج.
import { useRouter } from "next/navigation"

// أيقونات الشعار واللوحة والخروج والأمان.
import { Bot, LayoutDashboard, LogOut, ShieldCheck } from "lucide-react"

// عميل المصادقة للحصول على الجلسة الحالية وتنفيذ تسجيل الخروج.
import { authClient } from "@/lib/auth-client"

// مكوّن الزر الموحّد.
import { Button } from "@/components/ui/button"

// زر تبديل السمة الفاتحة/الداكنة.
import { ThemeToggle } from "@/components/theme-toggle"

// مكوّنات الصورة الرمزية وبديلها النصي.
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"

// مكوّنات القائمة المنسدلة لعرض حساب المستخدم وإجراءاته.
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

/**
 * استخراج أول حرفين من الاسم أو البريد الإلكتروني لعرضهما داخل الصورة الرمزية.
 * يعيد "?" إذا لم تتوفر أي بيانات، ويحوّل الناتج إلى أحرف كبيرة.
 */
function initialsOf(name?: string | null, email?: string | null) {
  const source = (name || email || "?").trim()
  return source.slice(0, 2).toUpperCase()
}

/**
 * مكوّن شريط التنقل العلوي.
 * يقرأ جلسة better-auth ويعرض واجهة مختلفة حسب حالة الدخول.
 */
export function SiteHeader() {
  // كائن التوجيه المستخدم بعد تسجيل الخروج.
  const router = useRouter()

  // جلسة المستخدم الحالية؛ isPending يعني أن التحقق منها لم ينتهِ بعد.
  const { data: session, isPending } = authClient.useSession()

  // المستخدم المسجّل (قد يكون undefined للزائر).
  const user = session?.user

  // قيمة منطقية مختصرة لاتخاذ قرار العرض.
  const signedIn = Boolean(user)

  /**
   * تسجيل الخروج من الحساب.
   * بعد نجاح العملية نُحدّث بيانات الخادم ثم ننتقل إلى الصفحة الرئيسية.
   */
  async function handleSignOut() {
    await authClient.signOut()
    router.refresh()
    router.push("/")
  }

  return (
    // الشريط ثابت أعلى الصفحة مع خلفية شفافة وتمويه خفيف.
    <header className="sticky top-0 z-50 w-full border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        {/* الشعار: أيقونة الروبوت مع اسم المنتج، ويعمل كرابط للرئيسية */}
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Bot className="size-4" />
          </span>
          <span className="tracking-tight">BOB CLI</span>
        </Link>

        {/* روابط الأقسام في صفحة الهبوط؛ تظهر على الشاشات الكبيرة فقط
            حتى لا يزدحم الشريط بعد إضافة قسمي الأوضاع والأمان */}
        <nav className="hidden items-center gap-1 text-sm text-muted-foreground lg:flex">
          <Link
            href="/#modes"
            className="rounded-md px-3 py-2 transition-colors hover:text-foreground"
          >
            Modes
          </Link>
          <Link
            href="/#features"
            className="rounded-md px-3 py-2 transition-colors hover:text-foreground"
          >
            Features
          </Link>
          <Link
            href="/#providers"
            className="rounded-md px-3 py-2 transition-colors hover:text-foreground"
          >
            Providers
          </Link>
          <Link
            href="/#security"
            className="rounded-md px-3 py-2 transition-colors hover:text-foreground"
          >
            Security
          </Link>
          <Link
            href="/#install"
            className="rounded-md px-3 py-2 transition-colors hover:text-foreground"
          >
            Install
          </Link>
          <Link
            href="/#commands"
            className="rounded-md px-3 py-2 transition-colors hover:text-foreground"
          >
            Commands
          </Link>
        </nav>

        <div className="flex items-center gap-1.5">
          {/* زر تبديل السمة متاح دائماً */}
          <ThemeToggle />

          {isPending ? (
            // هيكل تحميل نابض يحجز مكان عنصر الحساب أثناء التحقق من الجلسة.
            <div className="h-9 w-20 animate-pulse rounded-md bg-muted" />
          ) : signedIn ? (
            // للمستخدم المسجّل: قائمة منسدلة تُفتح من الصورة الرمزية.
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="ghost" size="icon" aria-label="Account" />}
              >
                <Avatar className="size-7">
                  <AvatarImage src={user?.image ?? undefined} alt="" />
                  <AvatarFallback className="text-[11px]">
                    {initialsOf(user?.name, user?.email)}
                  </AvatarFallback>
                </Avatar>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuGroup>
                  {/* رأس القائمة: اسم المستخدم وبريده إن وُجد */}
                  <DropdownMenuLabel className="flex flex-col gap-0.5">
                    <span className="truncate text-sm font-medium">
                      {user?.name || "Signed in"}
                    </span>
                    {user?.email && (
                      <span className="truncate text-xs font-normal text-muted-foreground">
                        {user.email}
                      </span>
                    )}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {/* رابط الملف الشخصي */}
                  <DropdownMenuItem render={<Link href="/profile" />}>
                    <Avatar className="size-4">
                      <AvatarImage src={user?.image ?? undefined} alt="" />
                      <AvatarFallback className="rounded-full text-[7px]">
                        {initialsOf(user?.name, user?.email)}
                      </AvatarFallback>
                    </Avatar>
                    Profile
                  </DropdownMenuItem>
                  {/* رابط قائمة المحادثات في لوحة التحكم */}
                  <DropdownMenuItem render={<Link href="/dashboard" />}>
                    <LayoutDashboard className="size-4" />
                    Conversations
                  </DropdownMenuItem>
                  {/* رابط إدارة الأجهزة والجلسات */}
                  <DropdownMenuItem render={<Link href="/settings" />}>
                    <ShieldCheck className="size-4" />
                    Devices &amp; sessions
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                {/* إجراء تسجيل الخروج الذي ينفّذ handleSignOut ثم ينتقل للرئيسية */}
                <DropdownMenuItem onSelect={handleSignOut}>
                  <LogOut className="size-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            // للزائر: زر لوحة التحكم (يختفي على الشاشات الصغيرة) وزر تسجيل الدخول.
            <>
              <Button
                variant="ghost"
                size="sm"
                className="hidden sm:inline-flex"
                render={<Link href="/dashboard" />}
                nativeButton={false}
              >
                Dashboard
              </Button>
              <Button size="sm" nativeButton={false} render={<Link href="/sign-in" />}>
                Sign in
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
