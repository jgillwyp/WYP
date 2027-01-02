// Barnaby content resolver (2026-12-22, migration 115) — lets Jim amend any
// Barnaby speech-bubble's text over time from Admin > Barnaby Content,
// instead of a code change each time. See that migration's own header
// comment in docs/Week7+ - SQL history.txt for the full design reasoning.
//
// Cached for the whole session (not per-screen, not time-limited) — content
// changes rarely and every screen with a Barnaby would otherwise repeat the
// same query. A screen already open when Jim edits content won't pick up
// the change until it's reloaded; that's an accepted tradeoff, not a bug.
//
// "Name the pigeon" (2026-12-22, migration 116) — a Subscriber may rename
// Barnaby (profiles.barnaby_name); loadBarnabyName()/applyBarnabyName()
// below are the counterpart to loadBarnabyMessages() above, same session
// cache, same bust-on-save convenience for whichever screen writes it
// (ProfileForm.tsx). A personal viewer preference, not per-screen, so it's
// cached once for the whole session rather than threaded through every
// <BarnabyIcon> call site the way screen/section are.
import { getCurrentUser, supabase } from './supabaseClient'

export type BarnabyMessageRow = {
  id: number
  screen: string
  section: string | null
  state: string
  item_type: 'request' | 'todo' | 'both'
  subscribed: 'both' | 'yes' | 'no'
  role: 'both' | 'sent' | 'received'
  todo_dates: 'both' | 'on' | 'off'
  preface: string | null
  primary_text: string | null
  clarifying_text: string | null
  is_active: boolean
}

export type BarnabyOverride = {
  preface?: string
  primary?: string
  clarifying?: string
}

let cache: BarnabyMessageRow[] | null = null
let inflight: Promise<BarnabyMessageRow[]> | null = null

async function fetchActiveMessages(): Promise<BarnabyMessageRow[]> {
  const { data, error } = await supabase
    .from('barnaby_messages')
    .select('id, screen, section, state, item_type, subscribed, role, todo_dates, preface, primary_text, clarifying_text, is_active')
    .eq('is_active', true)
  if (error || !data) return []
  return data as BarnabyMessageRow[]
}

export function loadBarnabyMessages(): Promise<BarnabyMessageRow[]> {
  if (cache) return Promise.resolve(cache)
  if (!inflight) {
    inflight = fetchActiveMessages().then((rows) => {
      cache = rows
      inflight = null
      return rows
    })
  }
  return inflight
}

/** Admin screen only — forces the next loadBarnabyMessages() to re-fetch after a save/delete. */
export function clearBarnabyMessagesCache() {
  cache = null
  inflight = null
}

// When several rows match, they take turns. They used to be picked at
// random, so one could come up several times running and look like the only
// one (Jim, 2027-01-02). The last one shown is remembered on the device.
const TURNS_KEY = 'wyp.barnaby.turns'

function readTurns(): Record<string, number> {
  try {
    return (JSON.parse(window.localStorage.getItem(TURNS_KEY) ?? '{}') ?? {}) as Record<string, number>
  } catch {
    return {}
  }
}

/**
 * The matching row whose turn is next, plus how many rows match. Returns
 * null when nothing matches, so the caller falls back to its own built-in
 * default for every field. `take` uses up the turn (the bubble is opening);
 * without it this only looks.
 *
 * itemType/tier/role/todoDatesEnabled of null means "this screen has no
 * such dimension" — a row that cares about one of those can then never
 * match (a row meant for Requests only has no business on a screen with
 * no item at all; a row meant for a specific role/todoDatesEnabled value
 * has no business on a screen that never knew either in the first place).
 */
export function resolveBarnabyOverride(
  rows: BarnabyMessageRow[],
  screen: string,
  section: string | null,
  state: string,
  itemType: 'request' | 'todo' | null,
  tier: 'free' | 'subscriber' | null,
  role: 'sent' | 'received' | null,
  todoDatesEnabled: boolean | null,
  take: boolean
): { override: BarnabyOverride; count: number } | null {
  const matching = rows.filter((r) => {
    if (r.screen !== screen) return false
    // "Search" typed in Admin means the same section as "search".
    if ((r.section ?? '').trim().toLowerCase() !== (section ?? '').toLowerCase()) return false
    if (r.state !== state) return false
    if (r.item_type !== 'both') {
      if (itemType === null || r.item_type !== itemType) return false
    }
    if (r.subscribed !== 'both') {
      if (tier === null) return false
      if (r.subscribed === 'yes' && tier !== 'subscriber') return false
      if (r.subscribed === 'no' && tier !== 'free') return false
    }
    if (r.role !== 'both') {
      if (role === null || r.role !== role) return false
    }
    if (r.todo_dates !== 'both') {
      if (todoDatesEnabled === null) return false
      if ((r.todo_dates === 'on') !== todoDatesEnabled) return false
    }
    return true
  })
  if (matching.length === 0) return null
  // Two rows with the same words would look like one that got stuck.
  const words = (r: BarnabyMessageRow) =>
    [r.preface, r.primary_text, r.clarifying_text].map((t) => (t ?? '').trim().replace(/\s+/g, ' ')).join('|')
  const matches = matching.filter((r, i) => matching.findIndex((o) => words(o) === words(r)) === i)

  matches.sort((a, b) => a.id - b.id)
  const key = matches.map((m) => m.id).join('-')
  const turns = readTurns()
  const pick = matches[(matches.findIndex((m) => m.id === turns[key]) + 1) % matches.length]
  if (take && matches.length > 1) {
    try {
      window.localStorage.setItem(TURNS_KEY, JSON.stringify({ ...turns, [key]: pick.id }))
    } catch {
      // Storage blocked: the first message simply comes up each time.
    }
  }
  const override: BarnabyOverride = {}
  if (pick.preface && pick.preface.trim() !== '') override.preface = pick.preface
  if (pick.primary_text && pick.primary_text.trim() !== '') override.primary = pick.primary_text
  if (pick.clarifying_text && pick.clarifying_text.trim() !== '') override.clarifying = pick.clarifying_text
  return { override, count: matches.length }
}

// --- "Name the pigeon" (migration 116) --------------------------------

let nameCache: string | null = null
let nameInflight: Promise<string> | null = null

async function fetchCharacterName(): Promise<string> {
  const { data: userData } = await getCurrentUser()
  if (!userData.user) return 'Barnaby'
  const { data, error } = await supabase
    .from('profiles')
    .select('barnaby_name')
    .eq('id', userData.user.id)
    .single()
  if (error || !data?.barnaby_name) return 'Barnaby'
  return data.barnaby_name as string
}

export function loadBarnabyName(): Promise<string> {
  if (nameCache) return Promise.resolve(nameCache)
  if (!nameInflight) {
    nameInflight = fetchCharacterName().then((name) => {
      nameCache = name
      nameInflight = null
      return name
    })
  }
  return nameInflight
}

/** Profile screen only — forces the next loadBarnabyName() to re-fetch after a save. */
export function clearBarnabyNameCache() {
  nameCache = null
  nameInflight = null
}

// Substitutes the chosen name for every literal "Barnaby" in `text` —
// including the matrix's own "Barnaby's"/"Barnabys'" possessive forms, both
// normalized to "<name>'s". A no-op when the name is still the default, so
// every caller can run every string through this unconditionally.
export function applyBarnabyName(text: string, name: string): string {
  if (!text || name === 'Barnaby') return text
  return text.replace(/Barnabys'|Barnaby's|Barnaby/g, (match) =>
    match === "Barnabys'" || match === "Barnaby's" ? `${name}'s` : name
  )
}
