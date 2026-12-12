"use client"

import { useState } from "react"

import { Check, Copy } from "lucide-react"

export function InstallCommand({ command = "npm install -g bob-ai-cli" }: { command?: string }) {

  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(command)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {

    }
  }

  return (

    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? "Copied to clipboard" : "Copy install command"}
      className="group flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-zinc-900/70 px-5 py-4 text-left shadow-sm backdrop-blur transition-colors hover:border-primary/40"
    >

      <code className="overflow-x-auto font-mono text-sm text-zinc-100 sm:text-base">
        <span className="mr-2 select-none text-primary">$</span>
        {command}
      </code>

      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-700 text-zinc-400 transition-colors group-hover:border-primary/40 group-hover:text-primary">
        {copied ? <Check className="size-4 text-green-400" /> : <Copy className="size-4" />}
      </span>
    </button>
  )
}
