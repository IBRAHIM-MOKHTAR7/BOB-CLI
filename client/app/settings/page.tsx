"use client"

import { useEffect, useState } from "react"

import { useRouter } from "next/navigation"

import { Laptop, ShieldCheck } from "lucide-react"

import { toast } from "sonner"

import { authClient } from "@/lib/auth-client"

import { listSessions, revokeSession } from "@/lib/api"

import type { SessionRecord } from "@/lib/api"

import { SiteHeader } from "@/components/site-header"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"

function fmt(v: string | null) {
  if (!v) return "—"
  try {
    return new Date(v).toLocaleString()
  } catch {
    return v
  }
}

export default function SettingsPage() {
  const router = useRouter()

  const { data: session, isPending } = authClient.useSession()

  const [items, setItems] = useState<SessionRecord[]>([])

  const [loading, setLoading] = useState(true)

  const [error, setError] = useState<string | null>(null)

  const [revoking, setRevoking] = useState<string | null>(null)

  useEffect(() => {
    if (!isPending && !session?.user) router.replace("/sign-in")
  }, [isPending, session, router])

  useEffect(() => {
    if (isPending || !session?.user) return
    let off = false
    listSessions()
      .then((r) => { if (!off) { setError(null); setItems(r.sessions ?? []) } })
      .catch((e) => { if (!off) setError(e instanceof Error ? e.message : "Failed to load sessions") })
      .finally(() => { if (!off) setLoading(false) })
    return () => { off = true }
  }, [isPending, session])

  async function onRevoke(id: string) {
    setRevoking(id)
    try {
      await revokeSession(id)
      setItems((p) => p.filter((s) => s.id !== id))
      toast.success("Session revoked")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Revoke failed")
    } finally {
      setRevoking(null)
    }
  }

  if (isPending) {
    return (
      <>
        <SiteHeader />
        <main className="mx-auto w-full max-w-3xl space-y-3 px-4 py-8">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </main>
      </>
    )
  }

  if (!session?.user) return null

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">

        <div className="mb-6">
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <ShieldCheck className="size-6" />Devices &amp; sessions
          </h1>
          <p className="text-sm text-muted-foreground">
            Every browser and CLI login appears here. Revoke anything you don&apos;t recognize.
          </p>
        </div>

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : error ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">⚠️</EmptyMedia>
              <EmptyTitle>Couldn&apos;t load sessions</EmptyTitle>
              <EmptyDescription>{error}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : items.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon"><Laptop className="size-4" /></EmptyMedia>
              <EmptyTitle>No sessions</EmptyTitle>
              <EmptyDescription>Sign in again to create a session.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="space-y-3">

            {items.map((s) => (
              <Card key={s.id}>
                <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs">session {s.id.slice(0, 8)}…</span>
                      {s.current && <Badge>Current</Badge>}
                    </div>
                    <p className="truncate text-sm text-muted-foreground">{s.userAgent || "Unknown device"}</p>
                    <p className="text-xs text-muted-foreground">
                      IP {s.ipAddress || "—"} · created {fmt(s.createdAt)} · expires {fmt(s.expiresAt)}
                    </p>
                  </div>

                  {s.current ? (
                    <span className="text-xs text-muted-foreground">Use Sign out for this session</span>
                  ) : (
                    <Button size="sm" variant="destructive" disabled={revoking === s.id} onClick={() => onRevoke(s.id)}>
                      {revoking === s.id ? (<><Spinner className="size-4" />Revoking…</>) : "Revoke"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </>
  )
}
