import { messageText, truncate, type ConversationSummary } from "@/lib/api"

export const MODE_META: Record<string, { label: string; icon: string }> = {
  chat: { label: "Chat", icon: "💬" },
  plan: { label: "Plan", icon: "📋" },
  agent: { label: "Agent", icon: "🤖" },
}

export function modeOf(mode?: string | null) {
  if (mode && MODE_META[mode]) return MODE_META[mode]
  return { label: mode || "Chat", icon: "💬" }
}

export function formatDate(value: string) {
  try {
    const d = new Date(value)
    const now = new Date()

    const diffDays = Math.floor((now.getTime() - d.getTime()) / 86_400_000)
    const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    if (diffDays <= 0) return `Today ${time}`
    if (diffDays === 1) return `Yesterday ${time}`
    return `${d.toLocaleDateString()} ${time}`
  } catch {
    return value
  }
}

export function previewOf(conv: ConversationSummary, max = 120) {
  const last = conv.messages?.[0]?.content
  if (!last) return "(no messages yet)"

  return truncate(messageText(last, conv.messages?.[0]?.role), max)
}
