import type { LucideIcon } from "lucide-react"

import type { ReactNode } from "react"

import { Reveal } from "@/components/reveal"

export function SectionHeader({
  icon: Icon,
  badge,
  title,
  description,
  className = "mb-12",
}: {

  icon: LucideIcon

  badge: string

  title: string

  description?: ReactNode

  className?: string
}) {
  return (
    <Reveal className={className}>
      <div className="text-center">
        <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-medium text-muted-foreground">
          <Icon className="size-3.5" />
          {badge}
        </span>
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
        {description && (
          <p className="mx-auto mt-4 max-w-2xl text-muted-foreground">{description}</p>
        )}
      </div>
    </Reveal>
  )
}
