import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'

/**
 * Icon button (§6.52, 2026-12-30) — one word, then a white icon in a blue
 * rounded square. The word and the square are a single button, so tapping
 * either works. Approved from design/drafts/WYP_icon_buttons_palette1.html.
 *
 * Only for Save, Send, Done, Add and Close/Cancel in a screen's band or
 * beside a field. Longer actions ("Copy to Create ToDo") and buttons inside
 * popups that say Continue or Delete keep .btn/.btn-secondary.
 *
 * `label` is the full name for screen readers when the word alone is too
 * short to stand by itself ("Dialog" → "Add Dialog"). It must contain the word.
 */
const ICONS: Record<'save' | 'send' | 'done' | 'add' | 'close' | 'search', ReactNode> = {
  // A disk, not a down-arrow: the arrow reads as Download.
  save: (
    <g strokeWidth="2.2">
      <path d="M5.5 3.5H16l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5H5.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z" />
      <path d="M8 3.5v5h6.5v-5M7.5 20.5v-7h9v7" />
    </g>
  ),
  send: (
    <g strokeWidth="2.4">
      <path d="M20.5 3.5l-10 10M20.5 3.5l-6.3 17-3.7-7-7-3.7z" />
    </g>
  ),
  done: <path d="M4.5 12.8l5 5L19.5 6.5" />,
  add: <path d="M12 4.5v15M4.5 12h15" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  search: <path d="M15.6 15.6l5 5M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0z" />,
}

type IconName = keyof typeof ICONS
type Own = { icon: IconName; word: string; label?: string }

function Face({ icon, word }: Own) {
  return (
    <>
      {word && <span className="ib-w">{word}</span>}
      <span className="ib-i">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {ICONS[icon]}
        </svg>
      </span>
    </>
  )
}

export default function IconButton({
  icon,
  word,
  label,
  ...rest
}: Own & Omit<ComponentProps<'button'>, 'className' | 'children' | 'aria-label'>) {
  // Cancel is drawn white so Save/Send beside it stands out; Close is solid.
  return (
    <button type="button" {...rest} className={`ib${word === 'Cancel' ? ' ib-second' : ''}`} aria-label={label}>
      <Face icon={icon} word={word} />
    </button>
  )
}

export function IconLink({
  icon,
  word,
  label,
  ...rest
}: Own & Omit<ComponentProps<typeof Link>, 'className' | 'children' | 'aria-label'>) {
  return (
    <Link {...rest} className="ib" aria-label={label}>
      <Face icon={icon} word={word} />
    </Link>
  )
}
