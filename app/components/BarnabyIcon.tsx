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
// Edge-aware bubble position (2026-12-19, real-device reports): the
// bubble's ordinary vertical-centered-on-the-icon positioning clips off
// the top of the viewport for a Barnaby sitting right under a fixed
// header, or off the bottom for one near the end of a scrolled screen.
// findClipBounds() walks up from the icon to the nearest ancestor that
// actually clips (the first `overflow-y: auto/scroll/hidden` it finds —
// .scroll itself for Main Screen's sections, whose own visible box
// excludes the fixed WypHeader/AppFooter either side of it, or html/
// body's own overflow:hidden, 2026-11-16, for every screen whose band
// sits outside any scrolling container) rather than assuming the whole
// browser window is the visible area.
//
// Originally built as a two-pass "render at 'center', measure the actual
// bubble, correct before paint" useLayoutEffect — reverted the same day:
// Jim reported the bubble visibly animating/stepping through more than
// one position rather than landing directly on its final one ("it would
// be nice... could it jump to approximately one of the three settings").
// The position is now decided proactively, from the icon's own geometry,
// in the same click/hover handler that sets isOpen — so the bubble's
// first-ever paint already reflects its final valign/maxHeight, with
// nothing to correct after the fact. ESTIMATED_BUBBLE_HEIGHT is a
// deliberately generous guess (this component never needs pixel-exact
// precision here, only a directionally correct flip decision) rather
// than the bubble's own real height, which isn't knowable before it's
// rendered at all under this proactive approach.
//
// Editable content (2026-12-22, migration 115): Jim wants to amend any
// Barnaby's speech bubble over time without a code change each time, and
// have it vary by whether the viewer is a Subscriber. A `screen` (plus,
// for Main Screen only, `section`) prop identifies which row(s) in the
// new barnaby_messages table apply — see app/src/lib/barnabyContent.ts.
// A matching DB row overrides whichever of preface/primary/clarifying it
// has text for; a screen with no `screen` prop (there shouldn't be any
// left, but a future one that forgets it) just keeps behaving exactly as
// before, with no DB lookup at all. Fetched once per session via a
// module-level cache, not per icon — see that file's own header comment.

import { useEffect, useRef, useState } from 'react'
import {
  applyBarnabyName,
  loadBarnabyMessages,
  loadBarnabyName,
  resolveBarnabyOverride,
  type BarnabyMessageRow,
  type BarnabyOverride,
} from '@/lib/barnabyContent'

const EDGE_MARGIN = 8
const ESTIMATED_BUBBLE_HEIGHT = 130
// The closed beak's own tip sits at SVG y=29.5 in a 115-unit-tall viewBox
// (true for both the neutral 105×115 and the five-state 120×115 variants —
// only the width differs). Used below to compute exactly where the
// pointer should sit, in real pixels, for whatever icon size is actually
// rendered — not a guessed constant tied to one specific `size` prop value.
const BEAK_Y_FRACTION = 29.5 / 115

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

function computeBubblePosition(iconEl: HTMLElement): {
  valign: 'center' | 'top' | 'bottom'
  maxHeight: number
  // Exact pixel offset for the pointer, in 'top'/'bottom' valign only —
  // 'center' keeps its existing CSS percentage (app/globals.css), which
  // approximates well enough there since the bubble's own real height
  // isn't known at this point. 'top'/'bottom' anchor the bubble to a
  // *known* reference (the icon's own top/bottom edge), so the pointer's
  // exact distance from the beak is computable directly from the icon's
  // own real rendered height — no guessed constant that only happens to
  // match one specific `size` prop value.
  pointerOffset: number | null
} {
  const iconRect = iconEl.getBoundingClientRect()
  const clip = findClipBounds(iconEl)
  const iconCenterY = iconRect.top + iconRect.height / 2
  let valign: 'center' | 'top' | 'bottom' = 'center'
  if (iconCenterY - ESTIMATED_BUBBLE_HEIGHT / 2 < clip.top + EDGE_MARGIN) {
    valign = 'top'
  } else if (iconCenterY + ESTIMATED_BUBBLE_HEIGHT / 2 > clip.bottom - EDGE_MARGIN) {
    valign = 'bottom'
  }
  const maxHeight = Math.max(60, clip.bottom - clip.top - EDGE_MARGIN * 2)
  // The bubble is pinned 4px outside the icon's own edge in both
  // directions (app/globals.css's .barnaby-valign-top/-bottom, `top:-4px`/
  // `bottom:-4px`) — the +4/-4 below cancels that offset back out so the
  // pointer lands on the beak's own real screen position either way.
  let pointerOffset: number | null = null
  if (valign === 'top') {
    pointerOffset = iconRect.height * BEAK_Y_FRACTION + 4
  } else if (valign === 'bottom') {
    pointerOffset = iconRect.height * (1 - BEAK_Y_FRACTION) - 4
  }
  return { valign, maxHeight, pointerOffset }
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
    message: (itemType, role) => {
      if (itemType === 'ToDo') {
        return { line1: 'ToDo is awaiting completion.', line2: 'Use the Dialog Comment to log your progress.' }
      }
      return role === 'received'
        ? { line1: 'Request is awaiting completion.', line2: 'Ask a Dialog Question if needed.' }
        : { line1: 'Request is awaiting completion.', line2: 'Send a polite reminder if you need an update.' }
    },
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
        ? { line1: 'Ready when you are.', line2: 'Add a description to start tracking.' }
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
  /** Overrides the header ("Barnaby • <label>") — same call sites as line1/line2, and the Admin preview. */
  preface?: string
  /**
   * Which row(s) in barnaby_messages this icon can be overridden by — see
   * app/src/lib/barnabyContent.ts. Omit entirely to skip the DB lookup
   * (e.g. the Admin screen's own live preview, which wants exactly the
   * typed-in preface/line1/line2 and nothing else).
   */
  screen?: string
  /** Only meaningful for screen="main" — 'request' | 'todo' | 'housekeeping' | 'search'. */
  section?: string | null
  /** Whether this screen has a real Request/ToDo for a DB row to target by item_type. Defaults false. */
  hasItem?: boolean
  /** The viewer's own tier, for a DB row that only applies to Free or Subscriber. Defaults null ('both'-only rows match). */
  tier?: 'free' | 'subscriber' | null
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
  preface: prefaceOverride,
  screen,
  section = null,
  hasItem = false,
  tier = null,
}: Props) {
  const [isOpen, setIsOpen] = useState(false)
  const [dbOverride, setDbOverride] = useState<BarnabyOverride | null>(null)
  // Raw active rows for this session (migration 115), kept so showNext()
  // below can move to the next message on every open.
  const [messageRows, setMessageRows] = useState<BarnabyMessageRow[] | null>(null)
  // "Name the pigeon" (migration 116) — the signed-in viewer's own chosen
  // name, substituted for every literal "Barnaby" below. A personal
  // preference, not per-screen, so it's fetched the same way regardless of
  // whether `screen` is set at all. 'Barnaby' (the real default) until the
  // fetch resolves, so there's nothing to flash past on first render.
  const [characterName, setCharacterName] = useState('Barnaby')
  // Messages seen since the bubble opened, and how many there are in all.
  const seenRef = useRef({ shown: 0, count: 1 })
  const containerRef = useRef<HTMLDivElement>(null)
  const isTouchRef = useRef(false)
  // Which edge the bubble is pinned to, so it never gets clipped by the top
  // or bottom of the viewport on a screen whose own band sits close to
  // either edge (e.g. right under a fixed header, or scrolled near the
  // bottom). 'center' is the ordinary vertically-centered-on-the-icon case;
  // 'top'/'bottom' pin the bubble to the icon's own top/bottom edge instead,
  // so it only ever grows away from whichever edge is actually tight on
  // room. Decided once, proactively, in openBubble() below — see this
  // file's own header comment for why that replaced an earlier
  // measure-after-render approach.
  const [valign, setValign] = useState<'center' | 'top' | 'bottom'>('center')
  // A safety net alongside the flip above: in a genuinely too-short clip box
  // (a resized browser window far shorter than any real phone — see the
  // "extreme test" report this was built for), even the best-chosen edge
  // to pin against can still be less tall than the bubble's own natural
  // content height. Capped to whatever room the clip box actually has and
  // made internally scrollable, so the rest of the text is always still
  // reachable rather than silently rendered past the clip boundary with
  // no way to read it. null (no cap) in the ordinary case, where the
  // bubble's natural height is nowhere near the available room.
  const [maxHeight, setMaxHeight] = useState<number | null>(null)
  // Exact pixel offset for the pointer in 'top'/'bottom' valign — see
  // computeBubblePosition()'s own comment. null in 'center' valign, which
  // keeps the CSS-driven approximation instead (app/globals.css).
  const [pointerOffset, setPointerOffset] = useState<number | null>(null)

  // Decides valign/maxHeight/pointerOffset from the icon's own geometry
  // before the bubble ever opens, then opens it — a single state commit,
  // so the bubble's first-ever paint already reflects its final position.
  function openBubble() {
    if (containerRef.current) {
      const position = computeBubblePosition(containerRef.current)
      setValign(position.valign)
      setMaxHeight(position.maxHeight)
      setPointerOffset(position.pointerOffset)
    }
    seenRef.current.shown = 0
    showNext()
    setIsOpen(true)
  }

  // Each open shows the next message in turn.
  function showNext() {
    seenRef.current.shown += 1
    if (!screen || !messageRows) return
    const dbItemType = hasItem ? (itemType === 'ToDo' ? 'todo' : 'request') : null
    const next = resolveBarnabyOverride(
      messageRows, screen, section, state, dbItemType, tier, hasItem ? role : null, hasItem ? todoDatesEnabled : null, true
    )
    seenRef.current.count = next?.count ?? 1
    setDbOverride(next?.override ?? null)
  }

  // A click while open goes on to any message not yet seen, then closes. On
  // a PC the bubble is already open from hovering, so a click that only
  // closed it hid the others.
  function handleClick() {
    if (!isOpen) {
      // Partly behind the footer: bring Barnaby into view, or the bubble is cut off.
      containerRef.current?.scrollIntoView({ block: 'nearest' })
      openBubble()
    } else if (seenRef.current.shown < seenRef.current.count) {
      showNext()
    } else {
      setIsOpen(false)
    }
  }

  const config = BARNABY_STATES[state] ?? BARNABY_STATES.neutral
  const computedMessage = config.message(itemType, role, todoDatesEnabled)
  const rawHeader = dbOverride?.preface ?? prefaceOverride ?? `Barnaby • ${config.label}`
  const rawPrimaryText = dbOverride?.primary ?? line1Override ?? computedMessage.line1
  const rawLine2 = dbOverride?.clarifying ?? line2Override ?? computedMessage.line2
  const header = applyBarnabyName(rawHeader, characterName)
  const primaryText = applyBarnabyName(rawPrimaryText, characterName)
  const line2 = applyBarnabyName(rawLine2, characterName)
  const isNeutral = state === 'neutral'

  // "Name the pigeon" — fetched once per mount, regardless of `screen`
  // (this is a personal viewer preference, not tied to any particular
  // screen/section the way the DB content override above is).
  useEffect(() => {
    let cancelled = false
    loadBarnabyName().then((name) => {
      if (!cancelled) setCharacterName(name)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Fetch the active rows (migration 115) once per mount — screen-less
  // callers (there shouldn't be any; a future one that forgets the prop
  // just behaves exactly as before) skip the fetch entirely. Also looks
  // up the first message here, for the aria-label before the bubble opens.
  useEffect(() => {
    if (!screen) return
    let cancelled = false
    const dbItemType = hasItem ? (itemType === 'ToDo' ? 'todo' : 'request') : null
    const dbRole = hasItem ? role : null
    const dbTodoDatesEnabled = hasItem ? todoDatesEnabled : null
    loadBarnabyMessages().then((rows) => {
      if (cancelled) return
      setMessageRows(rows)
      setDbOverride(
        resolveBarnabyOverride(rows, screen, section, state, dbItemType, tier, dbRole, dbTodoDatesEnabled, false)?.override ?? null
      )
    })
    return () => {
      cancelled = true
    }
  }, [screen, section, state, hasItem, itemType, tier, role, todoDatesEnabled])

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

  return (
    <div
      ref={containerRef}
      className="barnaby"
      style={{ '--barnaby-accent': config.color } as React.CSSProperties}
      onMouseEnter={() => {
        if (!isTouchRef.current) openBubble()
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
        onClick={handleClick}
        aria-expanded={isOpen}
        aria-label={`${characterName}, ${config.label}: ${primaryText} ${line2}`}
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
          role="tooltip"
          className={`barnaby-bubble barnaby-bubble-${placement} barnaby-valign-${valign}`}
        >
          <div
            className={`barnaby-bubble-pointer barnaby-bubble-pointer-${placement} barnaby-valign-${valign}`}
            style={
              valign === 'top' && pointerOffset != null
                ? { top: pointerOffset }
                : valign === 'bottom' && pointerOffset != null
                  ? { top: 'auto', bottom: pointerOffset }
                  : undefined
            }
          />
          <div
            className="barnaby-bubble-content"
            style={maxHeight != null ? { maxHeight, overflowY: 'auto' } : undefined}
          >
            <div className="barnaby-bubble-header">{header}</div>
            <div className="barnaby-bubble-line1">{primaryText}</div>
            <div className="barnaby-bubble-line2">{line2}</div>
          </div>
        </div>
      )}
    </div>
  )
}
