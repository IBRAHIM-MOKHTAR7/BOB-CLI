"use client"

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react"

import { cn } from "cn"

export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode

  delay?: number
  className?: string
}) {

  const ref = useRef<HTMLDivElement>(null)

  const [visible, setVisible] = useState(false)

  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  )

  const revealed = mounted && (visible || typeof IntersectionObserver === "undefined")

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === "undefined") return

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true)
            observer.disconnect()
          }
        }
      },

      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
    )
    observer.observe(el)

    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}

      className={cn(mounted && "reveal", revealed && "reveal-visible", className)}

      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >

      {children}
    </div>
  )
}
