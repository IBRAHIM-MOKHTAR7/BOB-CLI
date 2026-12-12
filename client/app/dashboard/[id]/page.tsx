"use client"

import { use, useEffect, useState } from "react"

import { useRouter } from "next/navigation"

import { toast } from "sonner"

import { authClient } from "@/lib/auth-client"

import { deleteConversation, getConversation } from "@/lib/api"

import type { ConversationDetail, MessageRecord } from "@/lib/api"

import { modeOf } from "@/lib/conversations"

import { SiteHeader } from "@/components/site-header"

import { DetailToolbar, MessageBubble } from "@/components/conversation-detail-ui"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function ConversationDetailPage({ params }: {
  params: Promise<{ id: string }>
}) {

  const { id } = use(params)
  const router = useRouter()

  const { data: session, isPending } = authClient.useSession()

  const [conv, setConv] = useState<ConversationDetail | null>(null)

  const [loading, setLoading] = useState(true)

  const [error, setError] = useState<string | null>(null)

  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!isPending && !session?.user) router.replace("/sign-in")
  }, [isPending, session, router])

  const [lastId, setLastId] = useState(id)
  if (lastId !== id) {
    setLastId(id)
    setConv(null)
    setLoading(true)
    setError(null)
  }
  useEffect(() => {
    if (isPending || !session?.user || !id) return
    let off = false

    getConversation(id)
      .then((r) => { if (!off) { setError(null); setConv(r.conversation) } })
      .catch((e) => { if (!off) setError(e instanceof Error ? e.message : "Failed to load") })
      .finally(() => { if (!off) setLoading(false) })
    return () => { off = true }
  }, [isPending, session, id])

  async function onDelete() {
    if (!conv) return
    setDeleting(true)
    try {
      await deleteConversation(conv.id)
      toast.success("Conversation deleted")
      router.push("/dashboard")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed")
      setDeleting(false)
    }
  }

  if (isPending) {
    return (
      <>
        <SiteHeader />
        <main className="mx-auto w-full max-w-3xl space-y-3 px-4 py-8">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </main>
      </>
    )
  }

  if (!session?.user) return null

  const meta = modeOf(conv?.mode)

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : error || !conv ? (
          <Card>
            <CardContent className="space-y-2 pt-4">
              <p className="font-semibold">Couldn&apos;t load this conversation</p>
              <p className="text-sm text-muted-foreground">{error ?? "Not found"}</p>
            </CardContent>
          </Card>
        ) : (
          <>

            <DetailToolbar title={conv.title} onDelete={onDelete} deleting={deleting} />

            <div className="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="secondary">{meta.icon} {meta.label}</Badge>
              <span>{conv.messages?.length ?? 0} messages</span>
            </div>

            {(conv.messages ?? []).length === 0 ? (
              <Card>
                <CardContent className="pt-4 text-sm text-muted-foreground">
                  (empty conversation)
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">

                {(conv.messages ?? []).map((m: MessageRecord) => (<MessageBubble key={m.id} msg={m} />))}
              </div>
            )}
          </>
        )}
      </main>
    </>
  )
}
