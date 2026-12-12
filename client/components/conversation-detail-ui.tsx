"use client"

import { useState } from "react"

import { useRouter } from "next/navigation"

import { ArrowLeft, Copy, Trash2 } from "lucide-react"

import { toast } from "sonner"

import { messageText } from "@/lib/api"

import type { MessageRecord } from "@/lib/api"

import { formatDate } from "@/lib/conversations"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

export function MessageBubble({ msg }: { msg: MessageRecord }) {

  const [copied, setCopied] = useState(false)

  const isUser = msg.role === "user"

  const text = messageText(msg.content, msg.role)

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)

      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {

      toast.error("Copy failed")
    }
  }
  return (

    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <Card className={`max-w-[85%] ${isUser ? "border-primary/30" : ""}`}>
        <CardContent className="space-y-2 pt-4">

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold">{isUser ? "👤 You" : "🤖 BOB"}</span>
            <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
              {formatDate(msg.createdAt)}
              <button onClick={copy} className="inline-flex items-center gap-1 hover:text-foreground" aria-label="Copy message">
                <Copy className="size-3.5" />{copied ? "Copied" : "Copy"}
              </button>
            </span>
          </div>

          <p className="text-sm whitespace-pre-wrap break-words">{text}</p>
        </CardContent>
      </Card>
    </div>
  )
}

export function DetailToolbar({ title, onDelete, deleting }: {
  title: string | null; onDelete: () => void; deleting: boolean
}) {

  const router = useRouter()
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">

      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => router.push("/dashboard")}>
          <ArrowLeft className="size-4" />Back
        </Button>
        <h1 className="truncate text-xl font-bold tracking-tight">{title || "(untitled)"}</h1>
      </div>

      <Button variant="destructive" size="sm" onClick={onDelete} disabled={deleting}>
        <Trash2 className="size-4" />{deleting ? "Deleting…" : "Delete"}
      </Button>
    </div>
  )
}
