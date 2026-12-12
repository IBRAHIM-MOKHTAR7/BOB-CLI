"use client"

import { Button } from "@/components/ui/button"
import Link from "next/link"

import { ArrowRight, Bot, Sparkles } from "lucide-react"

import { Reveal } from "@/components/reveal"

import { FOOTER_LINKS } from "./landing-data"

import { authClient } from "@/lib/auth-client"

export function CtaSection() {
  const { data: session } = authClient.useSession()
  const user = session?.user

  return (
    <section className="relative overflow-hidden border-b border-border/60">
      <div aria-hidden className="dot-grid absolute inset-0 opacity-50" />
      <div
        aria-hidden
        className="absolute top-1/2 left-1/2 size-[42rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-r from-indigo-500/20 via-cyan-400/10 to-pink-500/20 blur-3xl"
      />
      <div className="relative mx-auto flex w-full max-w-6xl flex-col items-center px-4 py-24 text-center sm:px-6">
        <Reveal>
          {user ? (
            <>
              <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-background/60 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur">
                <Sparkles className="size-3.5 text-indigo-500 dark:text-indigo-300" />
                Welcome back{user.name ? `, ${user.name}` : ""}
              </span>
              <h2 className="max-w-3xl text-balance text-4xl font-bold tracking-tight sm:text-5xl">
                Ready to jump back in?
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
                Manage your saved conversations, check active terminal sessions, or launch BOB from your shell.
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Button
                  size="lg"
                  className="group h-11 bg-gradient-to-r from-indigo-600 to-violet-600 px-6 text-sm text-white shadow-lg shadow-indigo-600/20 transition-all hover:-translate-y-0.5 hover:from-indigo-500 hover:to-violet-500"
                  nativeButton={false}
                  render={<Link href="/dashboard" />}
                >
                  Open Dashboard
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="h-11 border-border/80 bg-background/50 px-6 text-sm backdrop-blur transition-transform hover:-translate-y-0.5"
                  nativeButton={false}
                  render={<Link href="#commands" />}
                >
                  Explore commands
                </Button>
              </div>
            </>
          ) : (
            <>
              <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-background/60 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur">
                <Sparkles className="size-3.5 text-indigo-500 dark:text-indigo-300" />
                Start in under a minute
              </span>
              <h2 className="max-w-3xl text-balance text-4xl font-bold tracking-tight sm:text-5xl">
                Put AI in your terminal.
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
                Sign in with GitHub, run one command, and start building with the models you
                already trust.
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Button
                  size="lg"
                  className="group h-11 bg-gradient-to-r from-indigo-600 to-violet-600 px-6 text-sm text-white shadow-lg shadow-indigo-600/20 transition-all hover:-translate-y-0.5 hover:from-indigo-500 hover:to-violet-500"
                  nativeButton={false}
                  render={<Link href="/sign-in" />}
                >
                  Get started free
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="h-11 border-border/80 bg-background/50 px-6 text-sm backdrop-blur transition-transform hover:-translate-y-0.5"
                  nativeButton={false}
                  render={<Link href="#commands" />}
                >
                  Explore commands
                </Button>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">
                No credit card · Works with your own API keys or a local Ollama model.
              </p>
            </>
          )}
        </Reveal>
      </div>
    </section>
  )
}

export function LandingFooter() {
  return (
    <footer className="border-t border-border/60">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-muted-foreground sm:px-6">
        <div className="flex flex-col items-center gap-2 sm:flex-row sm:gap-3">
          <span className="inline-flex items-center gap-2 font-medium text-foreground">
            <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Bot className="size-4" />
            </span>
            BOB CLI
          </span>
          <span className="hidden text-border sm:inline">|</span>
          <span className="text-xs">
            © {new Date().getFullYear()} BOB CLI · Built with Next.js, Tailwind CSS & Three.js
          </span>
        </div>
        <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          {FOOTER_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="transition-colors hover:text-foreground"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  )
}
