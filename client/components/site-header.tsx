"use client"

import Link from "next/link"

import { useRouter } from "next/navigation"

import { Bot, LayoutDashboard, LogOut, ShieldCheck } from "lucide-react"

import { authClient } from "@/lib/auth-client"

import { Button } from "@/components/ui/button"

import { ThemeToggle } from "@/components/theme-toggle"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

function initialsOf(name?: string | null, email?: string | null) {
  const source = (name || email || "?").trim()
  return source.slice(0, 2).toUpperCase()
}

export function SiteHeader() {

  const router = useRouter()

  const { data: session, isPending } = authClient.useSession()

  const user = session?.user

  const signedIn = Boolean(user)

  async function handleSignOut() {
    await authClient.signOut()
    router.refresh()
    router.push("/")
  }

  return (

    <header className="sticky top-0 z-50 w-full border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">

        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Bot className="size-4" />
          </span>
          <span className="tracking-tight">BOB CLI</span>
        </Link>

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

          <ThemeToggle />

          {isPending ? (

            <div className="h-9 w-20 animate-pulse rounded-md bg-muted" />
          ) : signedIn ? (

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

                  <DropdownMenuItem render={<Link href="/profile" />}>
                    <Avatar className="size-4">
                      <AvatarImage src={user?.image ?? undefined} alt="" />
                      <AvatarFallback className="rounded-full text-[7px]">
                        {initialsOf(user?.name, user?.email)}
                      </AvatarFallback>
                    </Avatar>
                    Profile
                  </DropdownMenuItem>

                  <DropdownMenuItem render={<Link href="/dashboard" />}>
                    <LayoutDashboard className="size-4" />
                    Conversations
                  </DropdownMenuItem>

                  <DropdownMenuItem render={<Link href="/settings" />}>
                    <ShieldCheck className="size-4" />
                    Devices &amp; sessions
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />

                <DropdownMenuItem onClick={handleSignOut}>
                  <LogOut className="size-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (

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
