"use client"

import { useEffect, useMemo, useState } from "react"

import { useRouter } from "next/navigation"

import { Filter, Search } from "lucide-react"

import { authClient } from "@/lib/auth-client"

import { listConversations } from "@/lib/api"

import type { ConversationSummary } from "@/lib/api"

import { DashboardShell } from "@/components/dashboard-shell"

import { ConversationCard } from "@/components/conversation-card"

import { ConversationsEmpty } from "@/components/conversations-empty"

import { useDeleteConversation } from "@/components/use-delete-conversation"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"

import { MODE_META } from "@/lib/conversations"

export default function DashboardPage() {
  const router = useRouter()

  const { data: session, isPending } = authClient.useSession()

  const [items, setItems] = useState<ConversationSummary[]>([])

  const [loading, setLoading] = useState(true)

  const [error, setError] = useState<string | null>(null)

  const [query, setQuery] = useState("")

  const [modeFilter, setModeFilter] = useState("all")

  const [reloadKey, setReloadKey] = useState(0)

  const del = useDeleteConversation((id) => setItems((p) => p.filter((c) => c.id !== id)))

  useEffect(() => {
    if (!isPending && !session?.user) router.replace("/sign-in")
  }, [isPending, session, router])

  useEffect(() => {
    if (isPending || !session?.user) return
    let off = false
    listConversations()
      .then((r) => { if (!off) { setError(null); setItems(r.conversations ?? []) } })
      .catch((e) => { if (!off) setError(e instanceof Error ? e.message : "Failed to load") })
      .finally(() => { if (!off) setLoading(false) })
    return () => { off = true }
  }, [isPending, session, reloadKey])

  const modes = useMemo(() => ["all", ...Array.from(new Set(items.map((c) => c.mode || "chat")))], [items])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((c) => {
      if (modeFilter !== "all" && (c.mode || "chat") !== modeFilter) return false
      if (!q) return true
      return `${c.title ?? ""}`.toLowerCase().includes(q)
    })
  }, [items, query, modeFilter])

  if (isPending) {
    return (
      <DashboardShell title="Conversations" sub="Loading…">
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (<Skeleton key={i} className="h-44 w-full" />))}
        </div>
      </DashboardShell>
    )
  }

  if (!session?.user) return null

  return (
    <DashboardShell
      title="Conversations"
      sub={items.length === 0 ? "Your CLI chats will appear here" : `${items.length} saved from the CLI`}
    >

      <Card className="mb-6">
        <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by title…" className="pl-9" />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="size-4 text-muted-foreground" />
            <div className="flex flex-wrap gap-1.5">
              {modes.map((m) => (
                <Button key={m} size="xs" variant={modeFilter === m ? "default" : "outline"} onClick={() => setModeFilter(m)}>
                  {m === "all" ? "All" : `${MODE_META[m]?.icon ?? "💬"} ${MODE_META[m]?.label ?? m}`}
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (<Skeleton key={i} className="h-44 w-full" />))}
        </div>
      ) : error || filtered.length === 0 ? (
        <ConversationsEmpty
          hasAny={items.length > 0}
          error={error}
          onRetry={() => {
            setLoading(true)
            setError(null)
            setReloadKey((k) => k + 1)
          }}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((c) => (<ConversationCard key={c.id} conv={c} onDelete={del.setPending} />))}
        </div>
      )}

      {del.dialog()}
    </DashboardShell>
  )
}
