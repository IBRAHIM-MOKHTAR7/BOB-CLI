"use client"

import Link from "next/link"

import { Bot, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"

import { SiteHeader } from "@/components/site-header"

export function DashboardShell({ title, sub, children }: {
  title: string; sub: string; children: React.ReactNode
}) {
  return (
    <>

      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">

        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
            <p className="text-sm text-muted-foreground">{sub}</p>
          </div>
          <div className="flex items-center gap-2">

            <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/profile" />}>
              <Bot className="size-4" />
              Profile
            </Button>

            <Button size="sm" nativeButton={false} render={<Link href="/device" />}>
              <Plus className="size-4" />
              New CLI login
            </Button>
          </div>
        </div>

        {children}
      </main>
    </>
  )
}
