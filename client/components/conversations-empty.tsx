"use client"

import { ClipboardList } from "lucide-react"

import { Button } from "@/components/ui/button"

import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"

export function ConversationsEmpty({ hasAny, onRetry, error }: {
  hasAny: boolean; onRetry?: () => void; error?: string | null
}) {

  if (error) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">⚠️</EmptyMedia>
          <EmptyTitle>Couldn&apos;t load conversations</EmptyTitle>
          <EmptyDescription>{error}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>

          <Button size="sm" onClick={onRetry}>Retry</Button>
        </EmptyContent>
      </Empty>
    )
  }
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon"><ClipboardList className="size-4" /></EmptyMedia>

        <EmptyTitle>{hasAny ? "No matches" : "No conversations yet"}</EmptyTitle>
        <EmptyDescription>
          {hasAny
            ? "Try a different search term or mode filter."
            : "Start one from your terminal with `BOB up` — it will show up here automatically."}
        </EmptyDescription>
      </EmptyHeader>

      {!hasAny && (
        <EmptyContent>
          <code className="rounded-md bg-muted px-3 py-1.5 font-mono text-xs">BOB up</code>
        </EmptyContent>
      )}
    </Empty>
  )
}
