'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * Shows a column heading's short label only when the full one doesn't fit
 * (2026-12-03). The first version (2026-11-25) used a fixed 440px screen
 * width, but an iPhone 14 (390px) has room for "Category" and still got
 * "Ctgry". This measures instead: the full label's width, plus everything
 * else in the heading's .namecell, against the room that cell actually has.
 *
 * Returns refs for the button and a hidden span holding the full label
 * (measured even while the short one is showing), and whether to show the
 * short label. Requires .namecell to be allowed to shrink (min-width: 0,
 * globals.css) so its width is the real room available.
 */
export function useShortLabelWhenTight(enabled: boolean) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const measureRef = useRef<HTMLSpanElement>(null)
  const [useShort, setUseShort] = useState(false)

  useEffect(() => {
    if (!enabled) return
    const btn = buttonRef.current
    const measure = measureRef.current
    const cell = btn?.closest('.namecell') as HTMLElement | null
    if (!btn || !measure || !cell) return

    const check = () => {
      const style = getComputedStyle(cell)
      const room = cell.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      const gap = parseFloat(style.columnGap) || 0
      const children = Array.from(cell.children) as HTMLElement[]
      let needed = gap * Math.max(0, children.length - 1)
      for (const child of children) {
        needed += child === btn ? measure.getBoundingClientRect().width : child.getBoundingClientRect().width
      }
      setUseShort(needed > room + 0.5)
    }

    const observer = new ResizeObserver(check)
    observer.observe(cell)
    for (const child of Array.from(cell.children)) observer.observe(child)
    document.fonts?.ready.then(check).catch(() => {})
    return () => observer.disconnect()
  }, [enabled])

  return [buttonRef, measureRef, enabled && useShort] as const
}
