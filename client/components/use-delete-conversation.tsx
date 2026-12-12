"use client"

import { useState } from "react"

import { toast } from "sonner"

import { deleteConversation } from "@/lib/api"

import type { ConversationSummary } from "@/lib/api"

import { Spinner } from "@/components/ui/spinner"

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"

export function useDeleteConversation(onDeleted: (id: string) => void) {

  const [pending, setPending] = useState<ConversationSummary | null>(null)

  const [deleting, setDeleting] = useState(false)

  async function confirmDelete() {

    if (!pending) return
    setDeleting(true)
    try {

      await deleteConversation(pending.id)

      onDeleted(pending.id)
      toast.success("Conversation deleted")
    } catch (err) {

      toast.error(err instanceof Error ? err.message : "Failed to delete")
    } finally {

      setDeleting(false)
      setPending(null)
    }
  }

  function dialog() {
    return (
      <AlertDialog open={pending !== null} onOpenChange={(o) => { if (!o && !deleting) setPending(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete conversation?</AlertDialogTitle>
            <AlertDialogDescription>

              {pending ? `“${pending.title ?? "(untitled)"}” and all its messages will be removed. Cannot be undone.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>

            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>

            <AlertDialogAction onClick={confirmDelete} disabled={deleting}>
              {deleting ? (<><Spinner className="size-4" /> Deleting…</>) : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    )
  }
  return { pending, setPending, dialog }
}
