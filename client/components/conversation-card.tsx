"use client"

import Link from "next/link"

import { Trash2 } from "lucide-react"

import type { ConversationSummary } from "@/lib/api"

import { modeOf, formatDate, previewOf } from "@/lib/conversations"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export function ConversationCard({ conv, onDelete }: {
  conv: ConversationSummary; onDelete: (c: ConversationSummary) => void
}) {

  const meta = modeOf(conv.mode)
  return (
    <Card className="transition-colors hover:border-foreground/20">

      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">

            <CardTitle className="truncate">{meta.icon} {conv.title || "(untitled)"}</CardTitle>
            <CardDescription>{formatDate(conv.updatedAt)}</CardDescription>
          </div>
          <Badge variant="secondary">{meta.label}</Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <p className="line-clamp-2 min-h-10 text-sm text-muted-foreground">{previewOf(conv)}</p>
        <div className="flex items-center gap-2">

          <Button size="sm" nativeButton={false} render={<Link href={`/dashboard/${encodeURIComponent(conv.id)}`} />} className="flex-1">
            View messages
          </Button>

          <Button size="sm" variant="destructive" onClick={() => onDelete(conv)} aria-label="Delete">
            <Trash2 className="size-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
