'use client'

// Barnaby — the WYP mascot's interactive status indicator. Converted from
// Jim's own design/implementation spec (uploaded 2026-12-19,
// "Would_You_Please_Barnaby_Icon_Spec.md" — see docs/ for the original) into
// this project's own conventions: TypeScript, global CSS classes/tokens in
// app/globals.css (no inline <style> block, no inline style objects beyond
// the one dynamic per-state accent color, which is set as a CSS custom
// property rather than scattered through element-by-element style props).
//
// Trial (2026-12-19) on Request Detail confirmed good, then rolled out the
// same day to every screen showing one Request/ToDo's own status: ToDo
// Detail, Response Detail, and Request Response. Those four screens' own
// Open/Overdue/Neutral messages were further refined the same day to vary
// by item type and, where it matters, by role (Request-overdue, sent vs.
// received) or todoDatesEnabled (ToDo-neutral) — see BARNABY_STATES below.
//
// A separate, optional line1/line2 override pair lets a screen with no
// Request/ToDo of its own (Main Screen's section headers, and eventually
// the rest of docs/WYP_Barnaby_Screen_Prompts_Draft.md) show a plain
// Neutral Barnaby with its own two-line tip instead of the generic
// "Ready—no due date set yet." message.
//
// SVG geometry, the white outer badge halos, and the beak-chatter keyframe
// animation are preserved from the spec as given; only the *colors* were
// promoted from literal hex values to named CSS custom properties
// (--barnaby-*, scoped to the .barnaby class in app/globals.css, not the
// canonical :root token block — Barnaby has no mockup to keep in sync) —
// this file's own design-system rule is "never introduce a hex value that
// is not a token," and a hand-illustrated mascot is no exception.
//
// Accessibility: the spec's own <title>/role="img" on the <svg> caused a
// real bug found in the trial — Windows shows its native hover tooltip
// (triggered by the <title>) on top of, and visually fighting with, the
// custom speech bubble. Since the <button> already carries a complete
// aria-label describing the same state, the <svg> is now aria-hidden and
// carries no title of its own — one accessible name for the control
// instead of two competing ones, and no more native tooltip to collide
// with the bubble.
//
// Tap-outside-to-close uses `pointerdown` (not this codebase's more common
// `mousedown`, see DateTimeField.tsx) deliberately — it's the one listener
// that behaves identically for mouse, touch, and pen, which matters here
// since the open/close trigger itself also has to work the same way across
// a desktop hover, an iOS WKWebView tap, and an Android WebView tap.
//
// Edge-aware bubble flip (2026-12-19, real-device report): the bubble's
// ordinary vertical-centered-on-the-icon positioning clips off the top of
// the viewport for a Barnaby sitting right under a fixed header, or off the
// bottom for one near the end of a scrolled screen — worse on a phone than
// a desktop, since there's so much less vertical headroom either side of
// the icon to begin with. A `useLayoutEffect` measures the bubble's actual
// rendered position the instant it opens and, only if the default 'center'
// guess would clip, re-renders with 'top' (pinned to the icon's own top
// edge, growing downward) or 'bottom' (pinned to the icon's own bottom
// edge, growing upward) before the browser ever paints the clipped guess —
// each with its own matching pointer position and pop-in animation in
// app/globals.css.
//
// Fixed same day — the first version compared against `window.innerHeight`,
// which is the whole browser viewport, not what's actually visible: on
// Main Screen, Barnaby's own .band sits inside .scroll (`overflow-y: auto`
// — see app/globals.css), whose own visible box excludes the fixed
// WypHeader above and AppFooter below. A bubble that "fit" within the full
// window could still get clipped by .scroll's own narrower, scrolled
// viewport, which is exactly the symptom reported ("the app is considering
// the scrolled area under the header or footer to be part of the viewing
// area"). findClipBounds() now walks up from the icon to the nearest
// ancestor that actually clips (the first `overflow-y: auto/scroll/hidden`
// it finds — .scroll itself for Main Screen's sections, or html/body's own
// overflow:hidden, 2026-11-16, for every screen whose band sits outside any
// scrolling container) and measures against that ancestor's own rect
// instead of the window.
//
// Same day, a second real-device report ("extreme tests" — a desktop
// browser window resized far shorter than any real phone): even the
// best-chosen edge can still be shorter than the bubble's own natural
// height in a genuinely too-short clip box. The bubble's own max-height is
// now always capped to whatever room the clip box actually has (internal
// `overflow-y: auto` when it binds), so the rest of the text stays
// reachable by scrolling rather than silently rendered past the boundary.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

function findClipBounds(start: HTMLElement | null): { top: number; bottom: number } {
  let node = start ? start.parentElement : null
  while (node) {
    const overflowY = window.getComputedStyle(node).overflowY
    if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'hidden') {
      const rect = node.getBoundingClientRect()
      return { top: rect.top, bottom: rect.bottom }
    }
    node = node.parentElement
  }
  return { top: 0, bottom: window.innerHeight }
}

export type BarnabyState = 'open' | 'overdue' | 'completed' | 'neutral' | 'repeating'
export type BarnabyItemType = 'Request' | 'ToDo'
export type BarnabyPlacement = 'right' | 'left' | 'bottom'
// Only meaningful for state 'overdue' on itemType 'Request' — 'sent' is the
// owner's own Sent-view wording, 'received' is the recipient's (signed-in or
// the anonymous /r/[token] link). Ignored everywhere else.
export type BarnabyRole = 'sent' | 'received'

type BarnabyMessage = { line1: string; line2: string }

type BarnabyStateConfig = {
  label: string
  color: string
  message: (itemType: BarnabyItemType, role: BarnabyRole, todoDatesEnabled: boolean) => BarnabyMessage
}

// Per Jim's own 2026-12-19 state-taxonomy table: Open/Overdue/Neutral each
// have a genuinely different Line 1/Line 2 depending on itemType — and
// Overdue further splits a Request's own text by which side of the
// conversation is looking (role), while Neutral further splits a ToDo's own
// text by whether that ToDo even uses Due/Done Dates at all
// (todoDatesEnabled — the account's own "Show Due/Done Dates (ToDos)"
// toggle). Completed and Repeating are the same message for both item types,
// so they ignore all three message() arguments.
const BARNABY_STATES: Record<BarnabyState, BarnabyStateConfig> = {
  open: {
    label: 'On Duty',
    color: 'var(--barnaby-state-open)',
    message: (itemType) =>
      itemType === 'ToDo'
        ? { line1: 'ToDo is awaiting completion.', line2: 'Use the Dialog Comment to log your progress.' }
        : { line1: 'Request is awaiting completion.', line2: 'Send a polite reminder if you need an update.' },
  },
  overdue: {
    label: 'Tick-Tock',
    color: 'var(--barnaby-state-overdue)',
    message: (itemType, role) => {
      if (itemType === 'ToDo') {
        return { line1: 'ToDo—what options are available?', line2: 'Can any lower-priority items be delayed?' }
      }
      return role === 'received'
        ? { line1: 'Past due—is something else needed?', line2: 'You could ask a Dialog question.' }
        : { line1: 'Past due—can this be rescheduled?', line2: 'You can send a Reminder.' }
    },
  },
  completed: {
    label: 'Case Closed',
    color: 'var(--barnaby-state-completed)',
    message: () => ({ line1: 'Done! Signed, sealed, and delivered.', line2: 'No further action needed.' }),
  },
  neutral: {
    label: 'Available',
    color: 'var(--barnaby-state-neutral)',
    message: (itemType, _role, todoDatesEnabled) =>
      itemType === 'ToDo' && !todoDatesEnabled
        ? { line1: 'Ready—choose a Priority.', line2: 'Add a description to start tracking.' }
        : { line1: 'Ready—no due date set yet.', line2: 'Add a due date anytime to start tracking.' },
  },
  repeating: {
    label: 'Clockwork',
    color: 'var(--barnaby-state-repeating)',
    message: () => ({
      line1: 'Scheduled to repeat automatically.',
      line2: 'Repeating is not affected by a Done status for this item.',
    }),
  },
}

type Props = {
  state?: BarnabyState
  itemType?: BarnabyItemType
  size?: number
  placement?: BarnabyPlacement
  /** Request-overdue only — which side of the conversation this view is. Defaults to 'sent' (the owner's own view). */
  role?: BarnabyRole
  /** ToDo-neutral only — whether this ToDo's account has "Show Due/Done Dates (ToDos)" on. Defaults to true. */
  todoDatesEnabled?: boolean
  /**
   * Overrides the state's own built-in Line 1/Line 2 — for a screen with no
   * Request/ToDo of its own for Barnaby to react to (Main Screen's own
   * section headers, Contacts, Account Options, etc.), per Jim's own
   * screen-by-screen prompt draft (docs/WYP_Barnaby_Screen_Prompts_Draft.md).
   * Always paired with the plain Neutral state at these call sites — this
   * doesn't make a non-Neutral state's own badge/message mix-and-match.
   */
  line1?: string
  line2?: string
}

export default function BarnabyIcon({
  state = 'neutral',
  itemType = 'Request',
  size = 44,
  placement = 'right',
  role = 'sent',
  todoDatesEnabled = true,
  line1: line1Override,
  line2: line2Override,
}: Props) {
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const bubbleRef = useRef<HTMLDivElement>(null)
  const isTouchRef = useRef(false)
  // Which edge the bubble is pinned to, so it never gets clipped by the top
  // or bottom of the viewport on a screen whose own band sits close to
  // either edge (e.g. right under a fixed header, or scrolled near the
  // bottom). 'center' is the ordinary vertically-centered-on-the-icon case;
  // 'top'/'bottom' pin the bubble to the icon's own top/bottom edge instead,
  // so it only ever grows away from whichever edge is actually tight on
  // room. Re-measured fresh every time the bubble opens (useLayoutEffect, so
  // the flip — if needed — lands before the browser ever paints the
  // 'center' guess).
  const [valign, setValign] = useState<'center' | 'top' | 'bottom'>('center')
  // A safety net under the flip above: in a genuinely too-short clip box
  // (a resized browser window far shorter than any real phone — see the
  // "extreme test" report this was built for), even the best-chosen edge
  // to pin against can still be less tall than the bubble's own natural
  // content height. Capped to whatever room the clip box actually has and
  // made internally scrollable, so the rest of the text is always still
  // reachable rather than silently rendered past the clip boundary with
  // no way to read it. null (no cap) in the ordinary case, where the
  // bubble's natural height is nowhere near the available room.
  const [maxHeight, setMaxHeight] = useState<number | null>(null)

  const config = BARNABY_STATES[state] ?? BARNABY_STATES.neutral
  const computedMessage = config.message(itemType, role, todoDatesEnabled)
  const primaryText = line1Override ?? computedMessage.line1
  const line2 = line2Override ?? computedMessage.line2
  const isNeutral = state === 'neutral'

  // Close the speech bubble on a tap/click anywhere outside it — iOS,
  // Android, and desktop alike.
  useEffect(() => {
    if (!isOpen) return
    function handleOutsidePress(event: PointerEvent) {
      if (containerRef.current && event.target instanceof Node && !containerRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleOutsidePress)
    return () => document.removeEventListener('pointerdown', handleOutsidePress)
  }, [isOpen])

  // Flip the bubble off the viewport edge it would otherwise clip against.
  // Starts from 'center' (the common case) on every open, measures the
  // actual rendered bubble before paint, and switches to 'top' (pins the
  // bubble to the icon's own top edge, growing downward) or 'bottom' (pins
  // to the icon's own bottom edge, growing upward) only if that first guess
  // would have clipped.
  useLayoutEffect(() => {
    if (!isOpen) {
      // Deferred one microtask — same react-hooks/set-state-in-effect-
      // satisfying pattern already used elsewhere in this codebase (e.g.
      // CreateRequestForm.tsx's voiceSupported) — still flushes before the
      // browser's next paint, so this never shows a visible flash of the
      // wrong alignment.
      Promise.resolve().then(() => {
        setValign('center')
        setMaxHeight(null)
      })
      return
    }
    const bubble = bubbleRef.current
    if (!bubble) return
    const EDGE_MARGIN = 8
    const rect = bubble.getBoundingClientRect()
    const clip = findClipBounds(containerRef.current)
    let nextValign: 'center' | 'top' | 'bottom' = 'center'
    if (rect.top < clip.top + EDGE_MARGIN) {
      nextValign = 'top'
    } else if (rect.bottom > clip.bottom - EDGE_MARGIN) {
      nextValign = 'bottom'
    }
    // Whatever edge it's pinned to, the bubble can never physically exceed
    // the clip box's own total height — cap it there regardless, so even a
    // too-short clip box scrolls internally instead of clipping invisibly.
    const available = Math.max(60, clip.bottom - clip.top - EDGE_MARGIN * 2)
    Promise.resolve().then(() => {
      setValign(nextValign)
      setMaxHeight(available)
    })
  }, [isOpen])

  return (
    <div
      ref={containerRef}
      className="barnaby"
      style={{ '--barnaby-accent': config.color } as React.CSSProperties}
      onMouseEnter={() => {
        if (!isTouchRef.current) setIsOpen(true)
      }}
      onMouseLeave={() => {
        if (!isTouchRef.current) setIsOpen(false)
      }}
    >
      <button
        type="button"
        className={`barnaby-btn${isOpen ? ' barnaby-btn-open' : ''}`}
        onTouchStart={() => {
          isTouchRef.current = true
        }}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={`Barnaby, ${config.label}: ${primaryText} ${line2}`}
      >
        <svg
          width={size}
          height={size}
          viewBox={isNeutral ? '0 0 105 115' : '0 0 120 115'}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* Legs */}
          <path d="M42 86 L42 103 M34 103 L47 103" stroke="var(--barnaby-limb)" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M64 86 L64 103 M56 103 L69 103" stroke="var(--barnaby-limb)" strokeWidth="3.5" strokeLinecap="round" />

          {/* Tail feathers */}
          <path d="M22 69 L6 59 L11 75 L5 83 L25 83 Z" fill="var(--barnaby-shade)" />

          {/* Body & head */}
          <path
            d="M36 28 C36 10 70 10 70 32 C70 44 82 50 82 67 C82 84 67 91 49 91 C31 91 20 79 20 64 C20 48 36 41 36 28 Z"
            fill="var(--barnaby-body)"
          />

          {/* Collar strap — the one element that carries the current state's color */}
          <path d="M34 38 Q53 45 71 37 L73 46 Q53 54 32 46 Z" fill="var(--barnaby-accent)" />

          {/* Tucked wing */}
          <path d="M31 53 C42 51 53 57 52 70 C51 79 38 81 28 73 C25 66 26 55 31 53 Z" fill="var(--barnaby-shade)" />

          {/* Bow tie */}
          <polygon points="60,47 47,40 47,54" fill="#FFFFFF" />
          <polygon points="60,47 73,40 73,54" fill="#FFFFFF" />
          <circle cx="60" cy="47" r="4.5" fill="var(--barnaby-accent)" />

          {/* Eyes */}
          {state === 'completed' ? (
            <path d="M53 26 Q58 20 63 26" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" fill="none" />
          ) : (
            <>
              <circle cx="58" cy="25" r="5" fill="#FFFFFF" />
              <circle cx="60" cy="25" r="2.5" fill="var(--ink)" />
              {state === 'overdue' && (
                <line x1="52" y1="18.5" x2="63" y2="21" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
              )}
            </>
          )}

          {/* Beak: closed at rest, chattering open while the bubble is shown */}
          {isOpen ? (
            <g>
              <polygon points="69,26.5 79,29.5 69,32.5" fill="var(--barnaby-beak-shadow)" />
              <polygon className="barnaby-beak-upper-speaking" points="69,25 84,29.5 69,29.5" fill="var(--barnaby-beak)" />
              <polygon className="barnaby-beak-lower-speaking" points="69,29.5 84,29.5 69,34" fill="var(--barnaby-beak-lower)" />
            </g>
          ) : (
            <polygon points="69,25 84,29.5 69,34" fill="var(--barnaby-beak)" />
          )}

          {/* Held badges — each has a solid white outer halo (~55% of its own
              stroke width) so the badge reads clearly against the slate body
              at small header-icon sizes (36–44px). */}
          {state === 'open' && (
            <g transform="translate(73, 47)">
              <rect x="0" y="0" width="36" height="25" rx="3.5" stroke="#FFFFFF" strokeWidth="6.3" strokeLinejoin="round" />
              <rect x="0" y="0" width="36" height="25" rx="3.5" fill="#FFFFFF" stroke="var(--barnaby-accent)" strokeWidth="3" />
              <path d="M2 2 L18 14 L34 2" stroke="var(--barnaby-accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </g>
          )}

          {state === 'overdue' && (
            <g transform="translate(91, 59)">
              <circle cx="0" cy="0" r="19.75" fill="#FFFFFF" />
              <circle cx="0" cy="0" r="16" fill="#FFFFFF" stroke="var(--barnaby-accent)" strokeWidth="3.5" />
              <path d="M0 -8 L0 0 L6 3" stroke="var(--barnaby-accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          )}

          {state === 'completed' && (
            <g transform="translate(91, 59)">
              <circle cx="0" cy="0" r="18.5" fill="#FFFFFF" />
              <circle cx="0" cy="0" r="16.5" fill="var(--barnaby-accent)" />
              <path d="M-7 0 L-2 5 L7 -5" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </g>
          )}

          {state === 'repeating' && (
            <g transform="translate(91, 59)">
              <circle cx="0" cy="0" r="19.75" fill="#FFFFFF" />
              <circle cx="0" cy="0" r="16" fill="#FFFFFF" stroke="var(--barnaby-accent)" strokeWidth="3.5" />
              <path d="M-5.7 -5.7 A 8 8 0 0 1 7.9 -1.4" stroke="var(--barnaby-accent)" strokeWidth="3" strokeLinecap="round" fill="none" />
              <path d="M5.7 5.7 A 8 8 0 0 1 -7.9 1.4" stroke="var(--barnaby-accent)" strokeWidth="3" strokeLinecap="round" fill="none" />
              <polygon points="8.5,2 5.5,-2 9.9,-2.8" fill="var(--barnaby-accent)" />
              <polygon points="-8.5,-2 -5.5,2 -9.9,2.8" fill="var(--barnaby-accent)" />
            </g>
          )}
        </svg>
      </button>

      {isOpen && (
        <div
          ref={bubbleRef}
          role="tooltip"
          className={`barnaby-bubble barnaby-bubble-${placement} barnaby-valign-${valign}`}
          style={maxHeight != null ? { maxHeight, overflowY: 'auto' } : undefined}
        >
          <div className={`barnaby-bubble-pointer barnaby-bubble-pointer-${placement} barnaby-valign-${valign}`} />
          <div className="barnaby-bubble-header">Barnaby &bull; {config.label}</div>
          <div className="barnaby-bubble-line1">{primaryText}</div>
          <div className="barnaby-bubble-line2">{line2}</div>
        </div>
      )}
    </div>
  )
}
