'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

import WypHeader from './WypHeader'
import AppFooter from './AppFooter'
import BarnabyIcon from './BarnabyIcon'
import RepeatControl from './RepeatControl'
import DateTimeField from './DateTimeField'
import Linkified from './Linkified'
import { supabase, getCurrentUser } from '@/lib/supabaseClient'
import { isReminderEligible, hasAmpleReminderLeadTime } from '@/lib/email'
import { type RepeatRule, describeRepeat } from '@/lib/repeatRule'
import { useSpeechDictation } from '@/lib/useSpeechDictation'
import { printWithExpandedWindow } from '@/lib/platform'
import { isKeyboardDevice, scrollLookupFieldToTop, scrollActiveLookupFieldToTop } from '@/lib/lookupField'
import {
  takeConversionCarry,
  applyConversionSideEffect,
  applyConversionContentCopy,
  type ConversionCarryPayload,
} from '@/lib/conversionCarry'
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_ITEM,
  dedupeFileName,
  fileExtension,
  formatBytes,
  isBlockedFileType,
} from '@/lib/attachments'
import IconButton from './IconButton'

/**
 * Create Request (§9.2) — converted by hand from
 * design/screens/WYP_create_request_palette1.html.
 *
 * Two mechanics here are new relative to AddContactForm.tsx:
 *
 * 1. Recipient and Category are §6.16 lookup fields. The mockup only shows
 *    their resting state ("selecting from either field's pull-down fills
 *    both fields" is a comment, not a drawn state), so there is no designed
 *    dropdown to convert. .lookup-results below is a minimal PROPOSED §6.24
 *    component built to match the app's existing Row Tint / Rule visual
 *    language rather than invent a new one — see globals.css and
 *    design/README.md's proposed-components table.
 * 2. Both lookups are filtered CLIENT-SIDE against the owner's full
 *    contacts/categories list, fetched once on mount. Both lists are small
 *    (contacts is personal-scale; categories is capped at 20 by §2.3), so a
 *    query per keystroke isn't worth the complexity yet — worth revisiting
 *    if either list grows large.
 *
 * Dialog entries are a third new mechanic (2026-08-06): composed here as
 * client-side draft state and only written to the `dialog` table (migration
 * 004) once Send succeeds and the new Request has a real id to attach them
 * to. `who` is a display-name snapshot, not a live join — see migration 004.
 *
 * Add Dialog modal (2026-08-07): composing an entry now opens a modal —
 * Kind chips (Question/Comment; Answer is always .chip.is-locked here, since
 * a Request or ToDo starts with an empty thread and there is nothing yet to
 * answer) plus a Dialog Text box — matching the existing Add Category modal
 * pattern rather than the old always-visible inline textarea. Answer, and
 * the "which Question" picker that comes with it (migration 006,
 * replies_to_id), exist only on Respond to Request / Request Detail, where a
 * thread can already be open — see that mockup's own comment.
 *
 * Initial Request email (PRD §7.3, Week 5 Priority 1, 2026-08-12): once the
 * Request (and any Dialog entries) save successfully, handleSubmit mints a
 * response-link token via issue_request_link and POSTs to
 * /api/email/send-request — best-effort, never awaited-to-block or allowed
 * to surface an error, since the Request itself is already saved by that
 * point. The route no-ops safely with RESEND_API_KEY unset, which is the
 * case until Jim's wouldyouplease.com domain DNS and Resend account are
 * ready — see docs/WYP_Week5_Plan.md.
 *
 * Reminder checkbox (§6.37 PROPOSED, migration 031, 2026-08-15) — owner's
 * own design, reviewed and refined in chat: "Reminder - send on the morning
 * before unless it is marked Done." Persists reminder_enabled on the new
 * Request; supersedes the old passive Tight-window advisory paragraph
 * (isTightWindow, removed) with an actual sender-controllable preference.
 * Placed beside Due Date when requestTimeEnabled is off (there's width to
 * spare in that .frow) or as its own standalone row after Attachments when
 * it's on. Disabled — plain greyed .checkrow-disabled, not .is-locked, this
 * isn't a subscription gate — until a Contact and Due Date are both
 * entered, then again if the Due Date is too soon for a day-before Reminder
 * to have a real day to send on (isReminderEligible, @/lib/email); a native
 * title tooltip on the row explains which. The actual day-before send is
 * still unbuilt (CLAUDE.md's Known gaps) — this only records the sender's
 * preference for whenever that job exists, and gates the Initial email's
 * own "a reminder will arrive" sentence (send-request/route.ts) in the
 * meantime, same as the two never being able to disagree that the old
 * tightWindow note relied on.
 *
 * Reminders until Done banner (§6.41 PROPOSED, migration 037, 2026-08-20;
 * extended with "Day of" migration 042, then simplified again the same day
 * migration 042 shipped) — three checkboxes in one .reminderbanner box: Day
 * before, Day of, and Day after (overdueReminderEnabled). "Day after" was
 * originally "Daily thereafter," an open-ended recurring nudge; Jim's own
 * spam-complaint concern ("I don't have any way to know, but the Daily
 * thereafter is most likely to cause spam complaints") replaced it with a
 * single one-time send, the calendar day following Due Date — the direct,
 * simpler successor to the old moment-of-lapse Overdue transition email
 * this same checkbox already gated. Column name unchanged (migration 043's
 * own header comment) — a UI relabel, not a schema rename, same precedent
 * "Morning before" -> "Day before" already set. Always enabled here (no
 * eligibility rule of its own — this is a brand-new Request, nothing can be
 * overdue yet); Request Detail's own copy of this banner adds the
 * archived-Request grey-out that already existed for the single checkbox.
 *
 * All three checkboxes default from the signed-in owner's own
 * profiles.reminder_default_day_before/day_of/day_after (migration 043) —
 * read once on mount and applied on top of initialState's own hardcoded
 * fallback values, same "async profile read overrides a synchronous
 * default" pattern this file already uses for requestTimeEnabled/
 * categoriesEnabled/tier below. These are defaults only, applied once at
 * Create time — not a live gate; Request Detail/Response Detail/Request
 * Response read each item's own already-saved values instead.
 */

type Contact = {
  id: string
  display_name: string
  send_by: 'email' | 'text'
}

type Category = {
  id: string
  name: string
  is_active: boolean
}

// Add Contact round trip (2026-10-20, owner-reported data loss) — restores
// everything this screen used to silently drop when the owner clicked Add
// Contact mid-draft (Due Date, Due Time, Description, Reminders, staged
// Dialog entries, Repeat) — Recipient and Category were already handled
// separately (2026-08-11's ?newContactId mechanism, and the categories-list
// match below). Same single-consumption sessionStorage pattern
// ArchiveForm.tsx's ARCHIVE_ROUNDTRIP_KEY and MainScreen.tsx's
// wyp.mainSearchRoundTrip already use. Staged Attachments (real File
// objects) can't survive a sessionStorage round trip and are deliberately
// NOT included — still a known, flagged limitation; the real §9.9.5
// in-place interception dialog remains the full fix for that piece.
const CREATE_REQUEST_ROUNDTRIP_KEY = 'wyp.createRequestRoundTrip'

type CreateRequestRoundTrip = {
  dueDate: string
  dueTime: string
  categoryName: string
  description: string
  reminderEnabled: boolean
  reminderDayOfEnabled: boolean
  overdueReminderEnabled: boolean
  reminderMinutesBeforeEnabled: boolean
  reminderMinutesBeforeValue: number
  dialogEntries: { kind: 'question' | 'comment'; body: string }[]
  repeatRule: RepeatRule | null
}

type RequestFormState = {
  recipientName: string
  dueDate: string
  dueTime: string
  categoryName: string
  description: string
  reminderEnabled: boolean
  // "Day of" (migration 042, 2026-08-22) — a third, independent Reminders-
  // until-Done checkbox; see the reminderBanner comment below.
  reminderDayOfEnabled: boolean
  // "Day after" (§6.41, migration 037, 2026-08-20; simplified from "Daily
  // thereafter" to a single one-time send, migration 043) — see the
  // Reminders-until-Done banner comment below for the full reasoning.
  overdueReminderEnabled: boolean
  // "Minutes before" (migration 077, 2026-10-09) — a fourth, independent
  // Reminders-until-Done checkbox, a precise lead time ahead of the exact
  // Due Date+Time rather than a calendar-day-based notice. Requires Due
  // Time (see reminderBanner's own comment) — reminderMinutesBeforeValue
  // is only meaningful while this is true.
  reminderMinutesBeforeEnabled: boolean
  reminderMinutesBeforeValue: number
}

// 5-minute increments starting at 0, per Jim's own instruction — covers a
// quick-call lead time (10, the default) up through a medical appointment's
// travel time (30+).
const MINUTES_BEFORE_OPTIONS = Array.from({ length: 25 }, (_, i) => i * 5)
const MINUTES_BEFORE_DEFAULT = 10

// Hardcoded fallback values, matching this app's own spam-conscious
// defaults ("Day before" only) — overwritten on mount, once the owner's
// own profiles.reminder_default_day_before/day_of/day_after (migration 043)
// load, by the profiles-fetch effect below. Kept here rather than left
// blank/false so the banner renders something sensible for the brief
// window before that fetch resolves.
const initialState: RequestFormState = {
  recipientName: '',
  dueDate: '',
  dueTime: '',
  categoryName: '',
  description: '',
  reminderEnabled: true,
  reminderDayOfEnabled: false,
  overdueReminderEnabled: false,
  reminderMinutesBeforeEnabled: false,
  reminderMinutesBeforeValue: MINUTES_BEFORE_DEFAULT,
}


// Character caps for the two free-text boxes on this screen — kept as named
// constants (2026-08-16) so the maxLength attribute and the .charcount
// display always agree; see globals.css's ftextarea-plain/.charcount
// comment for why these fields dropped the floating-label pattern.
// DIALOG_MAX lowered from 1000 to match DESCRIPTION_MAX, owner request
// 2026-08-16 ("I think it was supposed to be limited to 150 - but having it
// be 500 would be alright").
const DESCRIPTION_MAX = 500
const DIALOG_MAX = 500

// §6.24 lookup fields (2026-08-07): with a short list, making the user type
// before seeing anything is friction for no reason — show the whole list on
// focus instead. Was gated on a length threshold (raised 12→18 on
// 2026-11-17 for a 14-Private-Category account), dropped entirely
// 2026-11-18 — owner, after hitting the 20-category cap and still needing a
// keystroke: "the simpler solution is to always show the first x entries of
// the pulldown list (whatever the pulldown displays)... Even for contacts,
// if someone were to have 100+ ... they could scroll it if desired -
// without needing to enter a keystroke." `.lookup-results`'s own
// `max-height`/`overflow-y:auto` already does the showing-the-first-part-
// and-letting-them-scroll job on its own, so there's no list length this
// app needs to reason about anymore.

// Desktop browsers only open a date/time input's native picker when the
// calendar/clock icon itself is clicked — unlike mobile, where tapping
// anywhere in the field does. Hand-typing a value isn't a supported way to
// fill these fields (§6.16's label-affordance glyph signals "focus opens a
// picker," not "type here"), so a click anywhere in the field should open
// the picker on desktop too, not just the icon. Owner-reported 2026-08-11.
// iPhone keyboard-covers-field fix (2026-09-16, owner-reported from a
// tester's video) — on Android, the on-screen keyboard shrinks the visual
// viewport and the browser auto-scrolls the focused field above it; on
// iOS Safari the keyboard instead overlays the bottom of the page without
// triggering that same auto-scroll until the person starts typing, so
// they briefly lose track of where the Description field actually is. The
// delay lets the keyboard's own show animation finish before scrolling —
// calling scrollIntoView immediately on focus fights that animation and
// tends to undershoot. Harmless on Android/desktop, where the browser
// already handles this on its own. Duplicated per component (short
// helper, same convention as openPicker/formatMDY) rather than extracted
// to a shared lib file.
function handleFieldFocusScroll(e: React.FocusEvent<HTMLTextAreaElement>) {
  const el = e.currentTarget
  setTimeout(() => {
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, 300)
}

// Print-only Due date format (2026-08-18) — see RequestDetailForm.tsx's own
// copy of this helper for the full write-up. "7/15/26", the owner's own
// xlsx example, vs. the plain "YYYY-MM-DD" form.dueDate value used
// everywhere else on this screen.
function formatMDYSlash(value: string | null): string {
  if (!value) return ''
  const [y, m, d] = value.slice(0, 10).split('-')
  return `${parseInt(m, 10)}/${parseInt(d, 10)}/${y.slice(2)}`
}

function formatTime12h(value: string | null): string {
  if (!value) return ''
  const [hStr, mStr] = value.split(':')
  let h = parseInt(hStr, 10)
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12
  if (h === 0) h = 12
  return `${h}:${mStr} ${ampm}`
}

function categoryPrefix(name: string): string {
  return name ? `[${name}] ` : ''
}

// Print (2026-08-18) — same .pdlg/.pdlghead/.pdlgitem rendering as every
// other screen's PrintDialogList (RequestDetailForm.tsx etc.), adapted to
// this screen's own staged, not-yet-saved DialogEntry shape (kind/body
// only — no id/who/created_at, since nothing has been written to the
// `dialog` table yet). Keyed by array index for the same reason the staged
// list below already is.
function PrintDialogList({ entries }: { entries: { kind: 'question' | 'comment'; body: string }[] }) {
  if (entries.length === 0) return null
  return (
    <div className="pdlg">
      <div className="pdlghead">Dialog</div>
      {entries.map((e, i) => (
        <div className="pdlgitem" key={i}>
          <span className="pdlgkind">{e.kind === 'question' ? 'Question' : 'Comment'}</span> {e.body}
        </div>
      ))}
    </div>
  )
}

// Same idea, for staged File objects — nothing has been uploaded yet
// (upload only happens in handleSubmit, once Send succeeds and a real
// request id exists), so this just lists the pending file names.
function PrintAttachmentList({ files }: { files: File[] }) {
  if (files.length === 0) return null
  return (
    <div className="patt">
      <div className="patthead">Attachments</div>
      {files.map((f, i) => (
        <div className="pattitem" key={i}>
          {f.name}
        </div>
      ))}
    </div>
  )
}

// "Repeats: ..." print line (Jim's own instruction, 2026-08-21, "preceding
// the Dialog") — reuses the same describeRepeat() builder the live Repeat
// band uses, so print can never say something different from the screen.
function PrintRepeatLine({ rule, dueDate }: { rule: RepeatRule | null; dueDate: string }) {
  if (!rule || !dueDate) return null
  return (
    <div className="prepeat">
      <span className="prepeathead">Repeats:</span> {describeRepeat(rule, dueDate)}
    </div>
  )
}

// Voice dictation for Description (2026-08-19) — owner: "I see it as a good
// option for entry of the Description during a Create... it could be a
// subscription option." Browser-native (Web Speech API — Chrome/Edge/Safari
// ship SpeechRecognition or webkitSpeechRecognition; no vendor, no per-use
// cost, unlike a hosted transcription service), gated the same way
// Attachments already is, off the signed-in owner's own live `tier`, not
// anything baked into the Request itself. A minimal local type stands in
// for the real (non-standard, not part of TS's default DOM lib)
// SpeechRecognition API rather than reaching for `any`. Browser-support
// testing/fallback polish is deliberately deferred to post-Private-Testing
// (owner's own call) — for now the mic icon simply doesn't render when the
// API isn't present (voiceSupported below), computed in an effect rather
// than during render so server and first client render agree (no
// hydration mismatch) and the feature can honestly be described as
// "available if your browser supports it (and most do)" rather than
// assumed present. Duplicated per component (CreateTodoForm.tsx has its
// own copy) — same convention as openPicker/formatMDYSlash above.
function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="9" y="2" width="6" height="12" rx="3" stroke="currentColor" strokeWidth="2" />
      <path d="M5 11a7 7 0 0 0 14 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
      <line x1="12" y1="18" x2="12" y2="22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <line x1="8" y1="22" x2="16" y2="22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

export default function CreateRequestForm() {
  const router = useRouter()

  const [form, setForm] = useState<RequestFormState>(initialState)

  const [contacts, setContacts] = useState<Contact[]>([])
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null)
  const [showContactResults, setShowContactResults] = useState(false)
  const [contactBrowsing, setContactBrowsing] = useState(false)

  // categoriesEnabled/requestTimeEnabled/requestRepeatEnabled/
  // requestRemindersEnabled/offerReceiptConfirmation (below) are now the
  // Features band's own live checked state (Stage 2, 2026-11-02) — NOT
  // read-only account defaults the way they were through Stage 1. Each
  // still starts from the matching profiles column once the profile load
  // below resolves (so the band opens pre-checked/unchecked exactly as
  // this account currently has it configured, matching Jim's own Note
  // text: "Default settings for these and other Features are set in
  // Housekeeping, Account Options"), but from that point on the Features
  // band's own checkboxes are the only thing that changes these variables
  // — they are this one Request's live per-item override, never written
  // back to the account. Every existing gate reading them below (the
  // Category section, DateTimeField's timeEnabled, RepeatControl, the
  // Reminders banner, the Confirmation checkbox, both Print blocks) is
  // therefore unchanged from Stage 1 — "is the account's feature on" and
  // "is this Request's Features checkbox checked" collapse into the exact
  // same question once the band exists, so no rendering logic needed to
  // move. The one real consequence: the Send payload (doSubmit) now has to
  // gate each field explicitly on these same variables too, since a
  // "Retain" discard (see attemptUncheck below) can leave real data sitting
  // in form state behind an unchecked, hidden checkbox — unchecked has to
  // mean "not part of this Request" at Send time, not just "not shown."
  const [categoriesEnabled, setCategoriesEnabled] = useState(false)
  // Features band disclosure (2026-12-25, Jim's own mockup) — always
  // starts collapsed, no persistence; see the CSS comment on
  // .featuresband-toggle for the full reasoning.
  const [featuresOpen, setFeaturesOpen] = useState(false)
  const [requestTimeEnabled, setRequestTimeEnabled] = useState(true)
  const [requestRepeatEnabled, setRequestRepeatEnabled] = useState(false)
  const [requestRemindersEnabled, setRequestRemindersEnabled] = useState(false)

  // Request<->ToDo conversion (2026-08-26) — a pending payload from ToDo
  // Detail's own "Create a Request from this ToDo" banner, if that's how
  // this screen was reached. Read once, lazily, via takeConversionCarry()
  // (which clears sessionStorage immediately on read — see that function's
  // own comment) so a leftover payload from an abandoned conversion never
  // pre-fills or acts on some later, unrelated visit to this screen.
  // Recipient/Category still have to be picked by hand below — a ToDo has
  // neither.
  const [pendingConversion] = useState<ConversionCarryPayload | null>(() => takeConversionCarry())
  const [categories, setCategories] = useState<Category[]>([])
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null)
  const [showCategoryResults, setShowCategoryResults] = useState(false)
  const [categoryBrowsing, setCategoryBrowsing] = useState(false)

  const [addCategoryOpen, setAddCategoryOpen] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [categorySaving, setCategorySaving] = useState(false)
  const [categoryError, setCategoryError] = useState<string | null>(null)

  // Answer is deliberately absent from this union — see the file-level
  // comment. Only Question/Comment are ever legal here.
  type DialogEntry = { kind: 'question' | 'comment'; body: string }
  const [dialogEntries, setDialogEntries] = useState<DialogEntry[]>([])
  const [dialogModalOpen, setDialogModalOpen] = useState(false)
  const [dialogModalKind, setDialogModalKind] = useState<'question' | 'comment'>('question')
  const [dialogModalBody, setDialogModalBody] = useState('')
  const [dialogModalError, setDialogModalError] = useState<string | null>(null)
  const dialogTextRef = useRef<HTMLTextAreaElement>(null)
  const [ownerName, setOwnerName] = useState<string | null>(null)

  // Attachments (Week 5 Priority 3, 2026-08-14) — staged as real File
  // objects, same "hold as client-side draft state, write once Send
  // succeeds and there's a real request id" pattern dialogEntries already
  // uses above; uploaded via /api/attachments/upload in handleSubmit, not
  // written directly (that route is the only place a kind = 'file' row can
  // be created at all — see migration 025). tier gates whether this panel
  // or the locked one renders; re-checked server-side regardless.
  //
  // Defaults to null, not 'free' (2026-11-10) — this screen has no full-page
  // loading gate, so AppFooter below renders immediately with whatever this
  // default is; 'free' flashed the ad for a real Subscriber for the brief
  // window before this fetch resolves. See AppFooter.tsx's own comment on
  // its tier prop and MainScreen.tsx's identical fix. RepeatControl's own
  // tier prop is optional and treats undefined as "skip the cap check," so
  // its call site below passes `tier ?? undefined` rather than null.
  const [tier, setTier] = useState<'free' | 'subscriber' | null>(null)
  const [stagedFiles, setStagedFiles] = useState<File[]>([])
  const [attachError, setAttachError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Features band (2026-11-02) — the Reminders section's own "has this
  // actually been changed from its defaults" snapshot. A ref, not state:
  // written once when the profile load resolves, read only inside an
  // event handler (the Reminders checkbox's own uncheck), never something
  // a render needs to react to.
  const reminderDefaultsSnapshotRef = useRef<{
    reminderEnabled: boolean
    reminderDayOfEnabled: boolean
    overdueReminderEnabled: boolean
    reminderMinutesBeforeEnabled: boolean
    reminderMinutesBeforeValue: number
  } | null>(null)

  // Repeat (Jim's own recurrence-method design, 2026-08-21) — staged as a
  // plain RepeatRule | null, same "hold as client-side draft state until
  // Send produces a real id" pattern as dialogEntries/stagedFiles above.
  // Hidden entirely for free tier (not shown .is-locked) — same posture as
  // Attachments' own owner_tier === 'subscriber' gate, confirmed with Jim:
  // "the 'Add Repeat' is hidden at this point." The carry-forward prompt
  // (carryPromptOpen/carryFileIndexes) only appears at Send, and only when
  // a repeat rule is set AND there are staged Attachments to ask about —
  // Jim's own instruction: "prompt the user as to whether or not the
  // attachment(s) should be used for Repeated Requests," told plainly that
  // Dialog is never carried forward. Defaults every staged file to checked.
  const [repeatRule, setRepeatRule] = useState<RepeatRule | null>(null)
  const [carryPromptOpen, setCarryPromptOpen] = useState(false)
  const [carryFileIndexes, setCarryFileIndexes] = useState<Set<number>>(new Set())

  // Receipt Confirmation (migration 069, 2026-09-24, owner's own PDF spec) —
  // offerReceiptConfirmation is now the Features band's own "Confirmation"
  // checked state (see the file-level comment above the other four), not a
  // fixed account default — controls whether the checkbox below renders.
  // Checking "Confirmation" in the band also pre-checks
  // receiptConfirmationRequested directly (Jim: "I would set Confirmation
  // as checked"); receiptConfirmationRequested is the per-item value
  // itself, written once at Send and never editable afterward (no mockup
  // shows it on Request Detail).
  const [offerReceiptConfirmation, setOfferReceiptConfirmation] = useState(false)
  const [receiptConfirmationRequested, setReceiptConfirmationRequested] = useState(false)

  // Voice dictation for Description (2026-08-19) — see the module-level
  // comment above getSpeechRecognition() for the full reasoning. dictating
  // drives the mic button's visual/aria state; recognitionRef holds the
  // live instance so toggleDictation can stop() it without re-creating one;
  // voiceSupported is set once, client-side only, in a mount effect below —
  // never read directly during render, to keep server/first-client render
  // in agreement (no hydration mismatch).
  const descriptionDictation = useSpeechDictation(form.description, (value) => set('description', value))

  // Dialog Text gets its own independent dictating/recognitionRef pair
  // (2026-08-20) — extended from Description-only per the owner's request.
  // Shares voiceSupported above (one browser-capability check covers both
  // fields) but needs a separate live-recognition instance since the two
  // textareas are never the same input.
  const dialogDictation = useSpeechDictation(dialogModalBody, setDialogModalBody)

  const [contactInvalid, setContactInvalid] = useState(false)
  const [dueDateInvalid, setDueDateInvalid] = useState(false)
  const [descInvalid, setDescInvalid] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Print (2026-08-18) — brings this screen up to the detailed
  // .print-report/.prow shape every other print report in the app now uses,
  // replacing the old raw window.print() of the live screen. Everything it
  // needs (form, dialogEntries, stagedFiles) is already local React state —
  // nothing has been saved to Supabase yet, so unlike every other screen's
  // print conversion, there is no fetch to do here; startPrint is
  // synchronous. Uses .detail2 (To/Due only, no Date/Done columns) rather
  // than Request Detail's .detail3 — an unsaved Request has no created_at
  // and no Done state yet for either column to show.
  const [showPrint, setShowPrint] = useState(false)
  const [printTick, setPrintTick] = useState(0)

  function startPrint() {
    setShowPrint(true)
    // See RequestDetailForm.tsx's identical comment for the full reasoning
    // (afterprint doesn't fire reliably in every browser/print-flow, so
    // showPrint alone can get stuck true; printTick strictly increases on
    // every click, guaranteeing a real dependency change regardless).
    setPrintTick((t) => t + 1)
  }

  useEffect(() => {
    if (printTick === 0) return
    printWithExpandedWindow()
    function handleAfterPrint() {
      setShowPrint(false)
    }
    window.addEventListener('afterprint', handleAfterPrint)
    return () => window.removeEventListener('afterprint', handleAfterPrint)
  }, [printTick])

  // Request<->ToDo conversion pre-fill (2026-08-26) — Description and Due
  // Date carry straight over; Category is matched by name once the
  // categories list loads, below. Runs once on mount; pendingConversion
  // itself never changes after its own lazy useState initializer.
  useEffect(() => {
    if (!pendingConversion) return
    // Deferred a tick — same react-hooks/set-state-in-effect fix as the
    // voiceSupported effect above; there's no external event to key this
    // off, so a microtask stands in for one.
    queueMicrotask(() => {
      setForm((f) => ({
        ...f,
        description: pendingConversion.description,
        dueDate: pendingConversion.dueDate ?? f.dueDate,
      }))
    })
  }, [pendingConversion])

  // Load the owner's own contacts and categories once. RLS already scopes
  // both to owner_id = auth.uid() (migration 002 / 003) — no client-side
  // "is this mine" filter is added on top of that.
  useEffect(() => {
    // Returning from Add Contact (2026-08-11) — owner-reported: saving a
    // contact from here used to always land back on the Contacts list, not
    // this screen, and never selected the contact just added. AddContactForm.tsx
    // now redirects here with ?newContactId=<id> when it was opened from this
    // screen's own Add Contact button (?from=create-request, see below); once
    // the contacts list has loaded, find that id and select it, then strip
    // the query string via router.replace so a refresh or back-navigation
    // doesn't re-select it. Read via window.location.search inside this
    // effect (not the useSearchParams() hook) specifically to avoid the
    // Suspense-boundary requirement that hook imposes on the page — this
    // effect only ever runs client-side after mount, so window is safe here.
    const newContactId = new URLSearchParams(window.location.search).get('newContactId')

    // Restore the round-trip snapshot (see CREATE_REQUEST_ROUNDTRIP_KEY's
    // own comment above) — read and cleared once here, regardless of
    // whether Add Contact ended in Save (?newContactId present) or Cancel
    // (absent); either way the owner is back on this screen and whatever
    // they'd already typed should come back.
    let roundTrip: CreateRequestRoundTrip | null = null
    try {
      const raw = sessionStorage.getItem(CREATE_REQUEST_ROUNDTRIP_KEY)
      if (raw) {
        roundTrip = JSON.parse(raw) as CreateRequestRoundTrip
        sessionStorage.removeItem(CREATE_REQUEST_ROUNDTRIP_KEY)
      }
    } catch {
      roundTrip = null
    }
    if (roundTrip) {
      const snap = roundTrip
      // Deferred a tick — same react-hooks/set-state-in-effect fix as the
      // pendingConversion effect above; there's no external event to key
      // this off, so a microtask stands in for one.
      queueMicrotask(() => {
        setForm((f) => ({
          ...f,
          dueDate: snap.dueDate,
          dueTime: snap.dueTime,
          description: snap.description,
          reminderEnabled: snap.reminderEnabled,
          reminderDayOfEnabled: snap.reminderDayOfEnabled,
          overdueReminderEnabled: snap.overdueReminderEnabled,
          reminderMinutesBeforeEnabled: snap.reminderMinutesBeforeEnabled,
          reminderMinutesBeforeValue: snap.reminderMinutesBeforeValue,
        }))
        setDialogEntries(snap.dialogEntries)
        setRepeatRule(snap.repeatRule)
        // Features band (Stage 2, 2026-11-02) — a round trip restores real
        // data into fields that are now hidden behind a Features checkbox;
        // without this, restored Due Time/Reminders/Repeat would sit in
        // form state but stay invisible (checkbox unchecked). Only ever
        // turns a checkbox ON here, never off — an empty/false restored
        // value just leaves whatever the profile-load default already set.
        if (snap.dueTime.trim() !== '') setRequestTimeEnabled(true)
        if (
          snap.reminderEnabled ||
          snap.reminderDayOfEnabled ||
          snap.overdueReminderEnabled ||
          snap.reminderMinutesBeforeEnabled
        ) {
          setRequestRemindersEnabled(true)
        }
        if (snap.repeatRule) setRequestRepeatEnabled(true)
      })
    }

    // Alphabetical, not creation order (owner's rule, 2026-08-07) — applies
    // to every pull-down/lookup list in the app except the Housekeeping task
    // list's Log Out entry.
    supabase
      .from('contacts')
      .select('id, display_name, send_by')
      .order('display_name')
      .then(({ data }) => {
        const list = data ?? []
        setContacts(list)
        if (newContactId) {
          const created = list.find((c) => c.id === newContactId)
          if (created) selectContact(created)
          router.replace('/requests/new')
        }
      })

    supabase
      .from('categories')
      .select('id, name, is_active')
      .order('name')
      .then(({ data }) => {
        const list = data ?? []
        setCategories(list)
        if (pendingConversion?.categoryName) {
          const match = list.find(
            (c) => c.name.toLowerCase() === pendingConversion.categoryName!.toLowerCase()
          )
          // Features band (Stage 2, 2026-11-02) — same reasoning as the
          // round-trip restore above: a restored category selection needs
          // its checkbox checked too, or it'd be invisible.
          if (match) {
            setSelectedCategory(match)
            setCategoriesEnabled(true)
          }
        }
        if (roundTrip?.categoryName) {
          const match = list.find((c) => c.name.toLowerCase() === roundTrip!.categoryName.toLowerCase())
          if (match) {
            setSelectedCategory(match)
            setCategoriesEnabled(true)
          }
        }
      })

    // For dialog.who — see migration 004's note on why this is a snapshot,
    // not a live join, taken once here rather than re-read at Send time.
    // request_category_enabled (migration 073, 2026-09-30 — supersedes the
    // old shared private_category_enabled, migration 018) rides along on
    // the same read rather than a separate round trip — RLS's own
    // "profiles: read own" policy already scopes .single() to the caller's
    // row with no .eq('id', ...) needed, same as this call already relied
    // on for display_name.
    supabase
      .from('profiles')
      .select(
        'display_name, request_category_enabled, request_time_enabled, request_repeat_enabled, request_reminders_enabled, offer_receipt_confirmation, tier, request_reminder_default_day_before, request_reminder_default_day_of, request_reminder_default_day_after, request_reminder_default_minutes_before_enabled, request_reminder_default_minutes_before_value'
      )
      .single()
      .then(({ data }) => {
        setOwnerName(data?.display_name ?? null)
        setCategoriesEnabled(data?.request_category_enabled ?? false)
        setRequestTimeEnabled(data?.request_time_enabled ?? true)
        setRequestRepeatEnabled(data?.request_repeat_enabled ?? false)
        setRequestRemindersEnabled(data?.request_reminders_enabled ?? false)
        setOfferReceiptConfirmation(data?.offer_receipt_confirmation ?? false)
        setTier(data?.tier === 'subscriber' ? 'subscriber' : 'free')
        // Reminders-until-Done defaults (migration 044, split from the
        // shared reminder_default_day_before/day_of/day_after trio,
        // migration 043) — applied on top of initialState's own hardcoded
        // fallback, functional update so any Description/Recipient/etc.
        // the owner already typed in the brief window before this resolves
        // is preserved. "Minutes before" (migration 077, 2026-10-09) joins
        // the same defaults read, same functional-update pattern.
        setForm((f) => ({
          ...f,
          reminderEnabled: data?.request_reminder_default_day_before ?? f.reminderEnabled,
          reminderDayOfEnabled: data?.request_reminder_default_day_of ?? f.reminderDayOfEnabled,
          overdueReminderEnabled: data?.request_reminder_default_day_after ?? f.overdueReminderEnabled,
          reminderMinutesBeforeEnabled: data?.request_reminder_default_minutes_before_enabled ?? f.reminderMinutesBeforeEnabled,
          reminderMinutesBeforeValue: data?.request_reminder_default_minutes_before_value ?? f.reminderMinutesBeforeValue,
        }))
        // Features band (2026-11-02, owner-reported) — the four reminder
        // fields above are pre-filled from the account's own defaults
        // unconditionally, regardless of whether Reminders is checked, so
        // "Day before" alone (the spam-conscious default) already reads as
        // "staged data" the moment someone checks the Reminders chip, even
        // though they haven't touched anything. Snapshotting the effective
        // defaults here lets the Reminders uncheck handler compare against
        // what was actually pre-filled, not just against "anything true at
        // all" — the discard dialog should only appear once something was
        // genuinely changed from that starting point.
        reminderDefaultsSnapshotRef.current = {
          reminderEnabled: data?.request_reminder_default_day_before ?? initialState.reminderEnabled,
          reminderDayOfEnabled: data?.request_reminder_default_day_of ?? initialState.reminderDayOfEnabled,
          overdueReminderEnabled: data?.request_reminder_default_day_after ?? initialState.overdueReminderEnabled,
          reminderMinutesBeforeEnabled:
            data?.request_reminder_default_minutes_before_enabled ?? initialState.reminderMinutesBeforeEnabled,
          reminderMinutesBeforeValue:
            data?.request_reminder_default_minutes_before_value ?? initialState.reminderMinutesBeforeValue,
        }
      })
    // router is stable across renders (Next's useRouter()) and this effect
    // must run once on mount only, same as every other "load once" effect
    // in this file — same pattern TodoDetailForm.tsx already uses for its
    // own mount-only effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function openDialogModal() {
    setDialogModalKind('question')
    setDialogModalBody('')
    setDialogModalError(null)
    setDialogModalOpen(true)
  }

  // Owner-reported (2026-08-10, on Request Response's Add Dialog, same
  // pattern here): the default chip on open gets focus in Dialog Text (the
  // textarea's own `autoFocus`), but clicking a different chip afterward
  // didn't move focus there too — `autoFocus` only fires on mount, not on
  // every re-render. This call is a no-op while the modal is still opening
  // (the textarea hasn't mounted yet, so the ref is null and `autoFocus`
  // handles that case as before); it only does something on a later,
  // in-modal chip click, which is exactly the case that needed it.
  function selectDialogKind(kind: 'question' | 'comment') {
    setDialogModalKind(kind)
    dialogTextRef.current?.focus()
  }

  function handleDialogModalSave() {
    const body = dialogModalBody.trim()
    if (body === '') {
      // Owner-reported, 2026-08-10: same focus-management gap as the
      // chip-switch fix, on this different trigger (Save with an empty
      // body rather than a chip click).
      setDialogModalError('Enter Dialog Text or Cancel.')
      dialogTextRef.current?.focus()
      return
    }
    setDialogEntries((entries) => [...entries, { kind: dialogModalKind, body }])
    setDialogModalOpen(false)
  }

  function removeDialogEntry(index: number) {
    setDialogEntries((entries) => entries.filter((_, i) => i !== index))
  }

  // Attachments — client-side checks are a courtesy; app/api/attachments/
  // upload/route.ts re-verifies size, type, and the 10-item cap regardless
  // (see that route's own header comment).
  function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? [])
    e.target.value = '' // lets the same filename be picked again later
    if (picked.length === 0) return

    setAttachError(null)
    setStagedFiles((current) => {
      const next = [...current]
      for (const f of picked) {
        if (next.length >= MAX_ATTACHMENTS_PER_ITEM) {
          setAttachError(`You can attach up to ${MAX_ATTACHMENTS_PER_ITEM} files.`)
          break
        }
        if (isBlockedFileType(f.name)) {
          setAttachError(`${fileExtension(f.name) || 'That file type'} isn't supported.`)
          continue
        }
        if (f.size > MAX_ATTACHMENT_BYTES) {
          setAttachError(`${f.name} is larger than ${formatBytes(MAX_ATTACHMENT_BYTES)}.`)
          continue
        }
        const finalName = dedupeFileName(f.name, next.map((x) => x.name))
        next.push(finalName === f.name ? f : new File([f], finalName, { type: f.type }))
      }
      return next
    })
  }

  function removeStagedFile(index: number) {
    setStagedFiles((files) => files.filter((_, i) => i !== index))
  }

  async function uploadStagedFiles(requestId: string, carryIndexes: Set<number>) {
    const { data: sessionData } = await supabase.auth.getSession()
    const accessToken = sessionData.session?.access_token
    if (!accessToken) throw new Error('Your session has expired.')

    const { uploadAttachmentWithRetry } = await import('@/lib/attachmentsClient')

    for (let i = 0; i < stagedFiles.length; i++) {
      const file = stagedFiles[i]
      // Retry-with-backoff (2026-09-15) — see uploadAttachmentWithRetry's
      // own doc comment for the full reasoning (owner-reported: a staged
      // attachment failed on a weak cellular connection).
      const result = await uploadAttachmentWithRetry(file, requestId, {
        authToken: accessToken,
        carryIntoRepeats: carryIndexes.has(i),
      })
      if (!result.ok) throw new Error(result.message)
    }

    // Feature-usage tracking (2026-11-23, migration 104) — one call per
    // Send that staged at least one file, not one per file; mirrors
    // AttachmentsPanel.tsx's own equivalent call for the existing-item
    // upload path.
    if (stagedFiles.length > 0) {
      void supabase
        .rpc('log_feature_usage', { p_feature: 'attachment_added' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (attachment_added) failed:', error.message)
        })
    }
  }

  function set<K extends keyof RequestFormState>(key: K, value: RequestFormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  // Features band (Stage 2, 2026-11-02) — "Retain" on the discard dialog
  // deliberately leaves real data sitting in component state behind an
  // unchecked, hidden checkbox (so re-checking the box within this same
  // visit brings it back). An unchecked Repeat checkbox therefore has to
  // be re-enforced wherever repeatRule is actually used for something —
  // Send's own insert payload, the carry-forward-Attachments prompt gate,
  // and the Request Preview print line all read this instead of the raw
  // repeatRule state directly.
  const effectiveRepeatRule = requestRepeatEnabled ? repeatRule : null

  // Features band — retain/discard confirm dialog (Stage 2, 2026-11-02,
  // Jim's own design). Shared by all five checkboxes: unchecking one that
  // has real data staged underneath it opens this dialog instead of
  // hiding the section immediately — "a dialog asking them whether to
  // retain or clear/erase the value they set – with a default of
  // Clear/Erase." Reuses the app's existing .scrim/.modal pattern (§6.12)
  // rather than a one-off. label is shown in the dialog's own title (and,
  // for the four simple checkboxes, the default body text too); onClear/
  // onRetain are each feature's own pair of callbacks (set the checkbox
  // false, and either reset or leave its underlying value alone).
  //
  // body/retainLabel/clearLabel/extra (2026-11-03, Reminders-specific
  // owner request) — Reminders needed a genuinely different dialog from
  // the other four, not just different wording. Owner's own realization:
  // Reminders fields are pre-filled from the account's own defaults
  // regardless of whether the Reminders checkbox is shown, and hiding the
  // checkbox never changes what actually gets sent (CLAUDE.md's own
  // "Show Reminders... pure UI-visibility toggle" rule) — so a user who
  // unchecks Reminders believing that stops the recipient's reminders is
  // simply wrong unless the four underlying fields are actually forced
  // off. The generic dialog's old body ("There is a value set for X...")
  // and single Clear action don't convey or offer that. These four fields
  // are optional, undefined for the four simple checkboxes, which render
  // with their original body/"Retain"/"Clear" exactly as before.
  const [discardPrompt, setDiscardPrompt] = useState<{
    label: string
    body?: string
    retainLabel?: string
    clearLabel?: string
    onClear: () => void
    onRetain: () => void
    extra?: { label: string; onClick: () => void }
  } | null>(null)

  function attemptFeatureUncheck(label: string, hasStagedData: boolean, onClear: () => void, onRetain: () => void) {
    if (!hasStagedData) {
      // Nothing to lose — Clear and Retain are equivalent here, so just
      // hide the section without asking.
      onClear()
      return
    }
    setDiscardPrompt({ label, onClear, onRetain })
  }

  // Voice dictation toggle (2026-08-19) — starts/stops a single
  // SpeechRecognition instance. continuous + interimResults so it keeps
  // listening across pauses rather than stopping after one phrase; only
  // the newest final result (event.resultIndex onward) is appended, so a
  // browser that re-sends earlier results as they firm up doesn't
  // duplicate text already appended. onerror/onend both reset dictating —
  // a real error and a natural stop (e.g. silence timeout) look the same
  // from this button's point of view.
  // Reminder checkbox availability (PRD §7.3, revised 2026-08-15; relaxed
  // 2026-08-22) — three states: (1) no Due Date yet (or a Due Date close
  // enough that knowing the Contact's time zone actually matters), so
  // there's nothing to evaluate eligibility against; (2) a Due Date present
  // but too soon (isReminderEligible, @/lib/email — more than two calendar
  // days out required); (3) available. Only state 3 lets the checkbox be
  // toggled; states 1 and 2 grey it out with a different native title
  // tooltip each, per the owner's own exact wording.
  //
  // Contact no longer strictly required, 2026-08-22 — owner: if the Due
  // Date is already 4+ days out, the checkbox doesn't need to wait on
  // knowing the Contact (and, through them, their time zone) first — a
  // margin that wide swallows any real-world zone shift either way.
  // hasAmpleReminderLeadTime (@/lib/email) is the same day-diff arithmetic
  // as isReminderEligible, one day more generous. Below that margin, Contact
  // is still required, since a zone shift really could flip eligibility
  // there.
  const reminderPrereqsMissing =
    form.dueDate.trim() === '' || (!selectedContact && !hasAmpleReminderLeadTime(form.dueDate))
  const reminderIneligible = !reminderPrereqsMissing && !isReminderEligible(form.dueDate)
  const reminderDisabled = reminderPrereqsMissing || reminderIneligible
  const reminderTooltip = reminderPrereqsMissing
    ? 'Please select Contact and Due Date before modifying the Reminder.'
    : reminderIneligible
      ? 'A Reminder is not available due to the short lead time.'
      : undefined

  // "Day of" (migration 042, 2026-08-22) — no MIN_DAYS_FOR_REMINDER-style
  // eligibility floor, unlike Day before: the whole point is same-day, so a
  // Due Date of today or tomorrow is exactly the case this exists for.
  // Contact is NOT required here (corrected 2026-11-20, owner-reported) —
  // same reasoning as Day before/Day after: Contact is a real Send
  // prerequisite (validate(), above) and gets verified there regardless;
  // gating the checkbox on it too only blocked setting the Reminder before
  // the Contact happened to be picked, with no real benefit.
  const dayOfPrereqsMissing = form.dueDate.trim() === ''
  const dayOfTooltip = dayOfPrereqsMissing
    ? 'Please select Due Date before modifying the Reminder.'
    : undefined

  // "Minutes before" (migration 077, 2026-10-09) — needs Due Time as well
  // as Due Date, since there's no exact moment to count back from with
  // only a date. Contact is NOT required here either (corrected
  // 2026-11-20, same reasoning as "Day of" just above).
  //
  // Owner, 2026-11-30: enabled as soon as a Due Time is entered, whether or
  // not a Due Date is yet — a missing Due Date is caught on Send
  // (validate(), Due Date is required for every Request anyway). Same rule
  // as Create ToDo.
  const minutesBeforePrereqsMissing = form.dueTime.trim() === ''
  const minutesBeforeTooltip = minutesBeforePrereqsMissing
    ? 'A Minutes-before Reminder needs a Due Time.'
    : undefined

  // "Day after" greys out until a Due Date is entered (owner, 2026-11-30) —
  // it was always enabled, even with no Due Date at all.
  const dayAfterPrereqsMissing = form.dueDate.trim() === ''

  // Reminders until Done banner (§6.41 PROPOSED, 2026-08-20; extended with a
  // third "Day of" checkbox 2026-08-22, then relabeled "Day after"
  // 2026-08-22) — three independent .reminderitem toggles in one
  // .reminderbanner box. "Day after" has no eligibility rule of its own on
  // this screen (a brand-new Request, nothing can be overdue yet) — always
  // enabled. Always renders standalone below Due Date now (2026-10-08) —
  // the old inline variant, shown beside Due Date when Due Time was off,
  // is gone now that Due Date/Due Time never share a row (DateTimeField.tsx).
  function reminderBanner() {
    return (
      <div className="reminderbanner">
        <p className="reminderbanner-title">
          Reminders until Done
          {form.dueDate.trim() === '' && (
            <span className="reminderbanner-hint">(Due Date must be selected.)</span>
          )}
        </p>
        <div className="reminderbanner-items">
          <label
            className={`reminderitem${reminderDisabled ? ' reminderitem-disabled' : ''}`}
            title={reminderTooltip}
          >
            <input
              type="checkbox"
              checked={form.reminderEnabled}
              disabled={reminderDisabled}
              onChange={(e) => set('reminderEnabled', e.target.checked)}
            />
            <span>Day before</span>
          </label>
          <label
            className={`reminderitem${dayOfPrereqsMissing ? ' reminderitem-disabled' : ''}`}
            title={dayOfTooltip}
          >
            <input
              type="checkbox"
              checked={form.reminderDayOfEnabled}
              disabled={dayOfPrereqsMissing}
              onChange={(e) => set('reminderDayOfEnabled', e.target.checked)}
            />
            <span>Day of</span>
          </label>
          <label
            className={`reminderitem${dayAfterPrereqsMissing ? ' reminderitem-disabled' : ''}`}
            title={dayAfterPrereqsMissing ? 'Please select Due Date before modifying the Reminder.' : undefined}
          >
            <input
              type="checkbox"
              checked={form.overdueReminderEnabled}
              disabled={dayAfterPrereqsMissing}
              onChange={(e) => set('overdueReminderEnabled', e.target.checked)}
            />
            <span>Day after</span>
          </label>
          <label
            className={`reminderitem${minutesBeforePrereqsMissing ? ' reminderitem-disabled' : ''}`}
            title={minutesBeforeTooltip}
          >
            <input
              type="checkbox"
              checked={form.reminderMinutesBeforeEnabled}
              disabled={minutesBeforePrereqsMissing}
              onChange={(e) => set('reminderMinutesBeforeEnabled', e.target.checked)}
            />
            <span>
              <select
                value={form.reminderMinutesBeforeValue}
                disabled={minutesBeforePrereqsMissing}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => set('reminderMinutesBeforeValue', Number(e.target.value))}
              >
                {MINUTES_BEFORE_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>{' '}
              minutes before
            </span>
          </label>
          {minutesBeforePrereqsMissing && (
            <span className="reminderbanner-hint">(Due Time must be selected.)</span>
          )}
        </div>
      </div>
    )
  }

  const contactQueryEmpty = form.recipientName.trim() === ''

  // Owner-reported, 2026-08-10: clicking a field that already holds an exact
  // match (e.g. after selecting a Recipient) re-filtered the dropdown down
  // to that one match instead of showing the whole list to pick from again
  // or choose something else — "technically correct... but if they're
  // clicking on the value, they want to be able to select a different
  // value." `contactBrowsing` (same pattern as Time Zone's own
  // browse-on-focus fix, 2026-08-09) shows the full list, unfiltered, from
  // focus until the first keystroke — at which point normal substring
  // filtering takes back over. An empty query always shows the full list
  // too now (2026-11-18, no length gate — see the constant comment above).
  const filteredContacts =
    contactBrowsing || contactQueryEmpty
      ? contacts
      : contacts.filter((c) =>
          c.display_name.toLowerCase().includes(form.recipientName.trim().toLowerCase())
        )

  const categoryQueryEmpty = form.categoryName.trim() === ''

  // Same fix as Recipient above, plus Inactive filtering (categories.
  // is_active, migration 101, 2026-11-18): browsing the empty-query list
  // only ever shows active categories, matching the Edit Category dialog's
  // own wording ("will not display for selection... unless it matches
  // what is typed for a search") — a typed query still searches every
  // category, active or not.
  const filteredCategories =
    categoryBrowsing || categoryQueryEmpty
      ? categories.filter((c) => c.is_active)
      : categories.filter((c) => c.name.toLowerCase().includes(form.categoryName.trim().toLowerCase()))

  // Whether AppFooter should currently unmount itself to free room for a
  // dropdown (2026-11-17) — lifted to a variable, not computed inline at
  // the <AppFooter> call site, so the effect right below can also depend
  // on it: AppFooter unmounting grows `.scroll`'s own clientHeight, which
  // can clamp scrollTop back down if the document was already scrolled
  // near its end — visually shifting the just-focused field *down* the
  // screen the instant a dropdown first appears (owner-reported, typing
  // the first character of a Category). Re-running the same scroll
  // correction right as this flips true undoes that clamp in the same
  // frame instead of leaving the field to visibly settle somewhere lower.
  const footerHidden = isKeyboardDevice() && (showContactResults || showCategoryResults)

  useEffect(() => {
    if (footerHidden) scrollActiveLookupFieldToTop()
  }, [footerHidden])

  function selectContact(c: Contact) {
    setSelectedContact(c)
    setForm((f) => ({ ...f, recipientName: c.display_name }))
    setShowContactResults(false)
    setContactInvalid(false)
  }

  function selectCategory(c: Category) {
    setSelectedCategory(c)
    set('categoryName', c.name)
    setShowCategoryResults(false)
  }

  function openAddCategory() {
    setNewCategoryName(form.categoryName.trim())
    setCategoryError(null)
    setAddCategoryOpen(true)
  }

  async function handleAddCategorySave() {
    const name = newCategoryName.trim()
    if (name === '') {
      setCategoryError('Enter a category name.')
      return
    }

    setCategorySaving(true)
    const { data: userData, error: userError } = await getCurrentUser()
    if (userError || !userData.user) {
      setCategoryError('Your session has expired. Sign in again and retry.')
      setCategorySaving(false)
      return
    }

    const { data, error: insertError } = await supabase
      .from('categories')
      .insert({ owner_id: userData.user.id, name })
      .select('id, name, is_active')
      .single()

    setCategorySaving(false)

    if (insertError || !data) {
      setCategoryError(insertError?.message ?? 'Could not save category.')
      return
    }

    setCategories((cats) => [...cats, data].sort((a, b) => a.name.localeCompare(b.name)))
    setSelectedCategory(data)
    set('categoryName', data.name)
    setAddCategoryOpen(false)
  }

  function validate(): boolean {
    const hasContact = selectedContact !== null
    const hasDueDate = form.dueDate.trim() !== ''
    const hasDesc = form.description.trim() !== ''

    setContactInvalid(!hasContact)
    setDueDateInvalid(!hasDueDate)
    setDescInvalid(!hasDesc)

    return hasContact && hasDueDate && hasDesc
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (!validate()) return

    // Repeat carry-forward gate — only interrupts Send once, and only when
    // there's something for it to ask about (Jim's own spec is silent on
    // what happens with no staged Attachments, so this simply skips
    // straight to doSubmit in that case rather than showing an empty
    // picker). carryPromptOpen itself guards against re-showing the prompt
    // after the user has already confirmed a selection and re-clicked Send.
    if (effectiveRepeatRule && stagedFiles.length > 0 && !carryPromptOpen) {
      setCarryFileIndexes(new Set(stagedFiles.map((_, i) => i)))
      setCarryPromptOpen(true)
      return
    }

    await doSubmit()
  }

  async function doSubmit() {
    setSaving(true)

    // Same pattern as AddContactForm: owner_id is set here to populate the
    // row correctly, not as the security check. "requests: owners insert
    // own" (migration 003) enforces owner_id = auth.uid() regardless.
    const { data: userData, error: userError } = await getCurrentUser()
    if (userError || !userData.user) {
      setError('Your session has expired. Sign in again and retry.')
      setSaving(false)
      return
    }

    const { data: newRequest, error: insertError } = await supabase
      .from('requests')
      .insert({
        owner_id: userData.user.id,
        contact_id: selectedContact!.id,
        category_id: categoriesEnabled ? (selectedCategory?.id ?? null) : null,
        description: form.description.trim(),
        due_date: form.dueDate,
        due_time: requestTimeEnabled && form.dueTime.trim() !== '' ? form.dueTime : null,
        reminder_enabled: requestRemindersEnabled && form.reminderEnabled,
        reminder_day_of_enabled: requestRemindersEnabled && form.reminderDayOfEnabled,
        overdue_reminder_enabled: requestRemindersEnabled && form.overdueReminderEnabled,
        // Re-gated on Reminders being checked AND Due Time being actually
        // set, not just the checkbox's own (disabled-when-ineligible)
        // stored value — a value left checked from before Due Time was
        // cleared shouldn't persist as active. The minutes value itself is
        // always stored, harmless while the checkbox is off.
        reminder_minutes_before_enabled:
          requestRemindersEnabled && form.dueTime.trim() !== '' && form.reminderMinutesBeforeEnabled,
        reminder_minutes_before_value: form.reminderMinutesBeforeValue,
        repeat_rule: effectiveRepeatRule,
        repeat_occurrence_index: effectiveRepeatRule ? 1 : null,
        // repeat_series_id (migration 068, 2026-09-23) — a brand-new item
        // can never have an existing series to preserve, so this is always
        // a fresh id when Repeat is set. Shared by every occurrence cron
        // Phase E later generates from this one; lets the "Repeating" chip
        // find the current head of the series instead of requiring this
        // exact row (occurrence 1) to still carry the rule forever.
        repeat_series_id: effectiveRepeatRule ? crypto.randomUUID() : null,
        receipt_confirmation_requested: offerReceiptConfirmation && receiptConfirmationRequested,
      })
      .select('id')
      .single()

    if (insertError || !newRequest) {
      setSaving(false)
      setError(insertError?.message ?? 'Could not save the Request.')
      return
    }

    // Admin Statistics instrumentation (migration 054, 2026-09-07) —
    // fire-and-forget, mirrors AddContactForm.tsx/CreateTodoForm.tsx's own
    // notification calls. A gap in the original "cheap sites" pass
    // (2026-09-07): Request creation was the one create path that hadn't
    // been wired up yet, spotted while building the Requests Activity
    // screen's own 'Created' metric. See
    // docs/WYP_Admin_Statistics_Plan.md.
    // .then() error logging added 2026-09-18 (owner-reported: "Created"
    // stayed at 0 for real activity) — this was a completely silent
    // fire-and-forget call with no visibility into a failure; if log_event
    // is erroring, this makes that show up in the browser console instead
    // of vanishing without a trace.
    void supabase
      .rpc('log_event', { p_subject_type: 'request', p_subject_id: newRequest.id, p_action: 'created' })
      .then(({ error }) => {
        if (error) console.error('log_event (request created) failed:', error.message)
      })

    // Feature-usage tracking (2026-11-23, migration 104) — 'request_created'
    // feeds the Tester Checklist's own "Create a Request" row; 'reminder_set'/
    // 'repeat_set'/'receipt_confirmation' are gated on the exact same
    // computed values the insert above just wrote, so they can't drift from
    // what was actually saved.
    void supabase
      .rpc('log_feature_usage', { p_feature: 'request_created' })
      .then(({ error }) => {
        if (error) console.error('log_feature_usage (request_created) failed:', error.message)
      })
    if (
      requestRemindersEnabled &&
      (form.reminderEnabled ||
        form.reminderDayOfEnabled ||
        form.overdueReminderEnabled ||
        (form.dueTime.trim() !== '' && form.reminderMinutesBeforeEnabled))
    ) {
      void supabase
        .rpc('log_feature_usage', { p_feature: 'reminder_set' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (reminder_set) failed:', error.message)
        })
    }
    if (effectiveRepeatRule !== null) {
      void supabase
        .rpc('log_feature_usage', { p_feature: 'repeat_set' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (repeat_set) failed:', error.message)
        })
    }
    if (offerReceiptConfirmation && receiptConfirmationRequested) {
      void supabase
        .rpc('log_feature_usage', { p_feature: 'receipt_confirmation' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (receipt_confirmation) failed:', error.message)
        })
    }

    // Dialog entries write second, against the id the insert above just
    // returned — see migration 004 and the file-level comment on why these
    // were held as draft state until now instead of written as they were
    // typed.
    if (dialogEntries.length > 0) {
      const who = ownerName ?? userData.user.email ?? 'Unknown'
      const { error: dialogError } = await supabase.from('dialog').insert(
        dialogEntries.map((entry) => ({
          request_id: newRequest.id,
          author_user_id: userData.user.id,
          who,
          kind: entry.kind,
          body: entry.body,
        }))
      )

      if (dialogError) {
        setSaving(false)
        // The Request itself is already saved at this point — this is a
        // partial-failure case, not "nothing happened." Surface it plainly
        // rather than silently dropping the Dialog entries or pretending the
        // whole Send failed.
        setError(
          `Request saved, but Dialog entries could not be saved: ${dialogError.message}`
        )
        return
      }

      // Feature-usage tracking (2026-11-23, migration 103) — one call per
      // Send that staged at least one Dialog entry, not one per entry. See
      // featureUsage.ts's own header comment.
      void supabase
        .rpc('log_feature_usage', { p_feature: 'dialog_entry' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (dialog_entry) failed:', error.message)
        })
    }

    // Attachments write third, same "hold as draft state until there's a
    // real request id" reasoning as Dialog above — /api/attachments/upload
    // is the only path that can create a kind = 'file' row (migration 025).
    if (stagedFiles.length > 0) {
      try {
        await uploadStagedFiles(newRequest.id, carryFileIndexes)
      } catch (err) {
        setSaving(false)
        setError(
          `Request saved, but attachments could not be uploaded: ${
            err instanceof Error ? err.message : 'unknown error'
          }`
        )
        return
      }
    }

    // Initial Request email (PRD §7.3, Week 5 Priority 1, 2026-08-12) —
    // best-effort, fire-and-forget: a failure anywhere in this block must
    // never undo or block the Request that's already saved above, so
    // everything here is wrapped and swallowed rather than surfaced via
    // setError. issue_request_link (migration 008) is owner-only and
    // multi-use — minting a token here is the same call RequestDetailForm's
    // own "Get Response Link" band already makes, just triggered
    // automatically at Send instead of by a manual click.
    try {
      const { data: linkToken } = await supabase.rpc('issue_request_link', {
        p_request_id: newRequest.id,
      })
      if (linkToken) {
        const { data: sessionData } = await supabase.auth.getSession()
        const accessToken = sessionData.session?.access_token
        if (accessToken) {
          fetch('/api/email/send-request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
            body: JSON.stringify({
              requestId: newRequest.id,
              link: `${window.location.origin}/r/${linkToken}`,
            }),
          }).catch(() => {
            // Best-effort — see comment above. app/api/email/send-request's
            // own route already no-ops safely (RESEND_API_KEY isn't set
            // yet, 2026-08-12) rather than erroring in the common case;
            // this catch only guards the network call itself.
          })
        }
      }
    } catch {
      // Best-effort — see comment above.
    }

    // Request<->ToDo conversion side effect (2026-08-26) — applied only
    // now, with this new Request already fully saved, per Jim's own
    // instruction that the source item's Done/Archive change happens only
    // once the new item is actually saved, never at the moment Continue
    // was clicked on the source screen. Content copy (2026-08-27,
    // "Include Attachments and Dialog") runs the same way and for the same
    // reason — see conversionCarry.ts's own header comment.
    if (pendingConversion) {
      await applyConversionSideEffect(pendingConversion)
      await applyConversionContentCopy(pendingConversion, newRequest.id)
    }

    setSaving(false)
    router.push('/')
  }

  function handleCancel() {
    router.push('/')
  }

  return (
    <div className="frame-none">
      <div className="app no-print">
        <WypHeader
          action={
            <button
              className="iconbtn"
              type="button"
              aria-label="Print Request"
              onClick={startPrint}
              style={{ marginLeft: 'auto' }}
            >
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                <path d="M7 8V3h10v5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <rect x="4" y="8" width="16" height="9" rx="2" stroke="currentColor" strokeWidth="2" />
                <path d="M7 14h10v7H7v-7Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                <circle cx="17" cy="11" r="1" fill="currentColor" />
              </svg>
            </button>
          }
        />

        <div className="band">
          <BarnabyIcon
            state="neutral"
            line1="Let's get this Request moving."
            line2="Recipient, Due Date, and Description are the essentials — everything else is optional."
            screen="create-request"
            size={56}
            placement="right"
          />
          <span className="glabel">Create Request</span>
          <span className="bandcluster">
            <IconButton
              icon="send"
              word={saving ? 'Sending…' : 'Send'}
              type="submit"
              form="create-request-form"
              disabled={saving}
            />
            <IconButton icon="close" word="Cancel" onClick={handleCancel} disabled={saving} />
          </span>
        </div>

        <div className="scroll">
          <form className="form" id="create-request-form" onSubmit={handleSubmit} noValidate>

            {/* Features band (§6.4x PROPOSED, Stage 2, 2026-11-02) — Jim's
                own "Features Exposure" design: a per-Request discovery
                surface for Time/Categories/Confirmation/Repeat/Reminders,
                so someone who's never visited Account Options still sees
                these exist and can turn one on for just this Request.
                Always shows all four non-Confirmation chips regardless of
                the account's own default (Confirmation is the one
                exception, tier-gated — Receipt Confirmation isn't offered
                to Free accounts at all, so there's nothing to discover).
                Each checkbox's checked state doubles as the existing
                account-default variable (categoriesEnabled,
                requestTimeEnabled, offerReceiptConfirmation,
                requestRepeatEnabled, requestRemindersEnabled) — see the
                file-level comment above those state declarations for why
                no separate state was needed. Two explicit rows, never
                organic wrap across all five, so a phone-width reflow can't
                split mid-row. */}
            <div className="featuresband">
              {/* Collapsed-by-default disclosure (2026-12-25, Jim's own
                  mockup) — see the CSS comment on .featuresband-toggle for
                  the full reasoning. Always starts collapsed, no
                  persistence. */}
              <button
                type="button"
                className="featuresband-toggle"
                aria-expanded={featuresOpen}
                onClick={() => setFeaturesOpen((o) => !o)}
              >
                <span>Features: Add, Edit or set defaults</span>
                <span className="featuresband-chevron" aria-hidden="true">
                  {featuresOpen ? '▲' : '▼'}
                </span>
              </button>
              {featuresOpen && (
              <div className="featuresband-body">
              <div className="featuresband-row">
                <label className="featurecheck">
                  <input
                    type="checkbox"
                    checked={requestTimeEnabled}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setRequestTimeEnabled(true)
                      } else {
                        attemptFeatureUncheck(
                          'Time',
                          form.dueTime.trim() !== '',
                          () => {
                            setRequestTimeEnabled(false)
                            set('dueTime', '')
                          },
                          () => setRequestTimeEnabled(false)
                        )
                      }
                    }}
                  />
                  <span>Time</span>
                </label>
                <label className="featurecheck">
                  <input
                    type="checkbox"
                    checked={categoriesEnabled}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setCategoriesEnabled(true)
                      } else {
                        attemptFeatureUncheck(
                          'Categories',
                          selectedCategory !== null,
                          () => {
                            setCategoriesEnabled(false)
                            setSelectedCategory(null)
                            set('categoryName', '')
                          },
                          () => setCategoriesEnabled(false)
                        )
                      }
                    }}
                  />
                  <span>Categories</span>
                </label>
                <Link href="/account?open=request" className="featuresband-link">Set Defaults</Link>
              </div>
              <div className="featuresband-row">
                {/* Tier-gated, not account-default-gated — Receipt
                    Confirmation is Subscriber-only (migration 074), so a
                    Free account never sees this chip at all, same as the
                    revealed checkbox below has always worked. */}
                {tier === 'subscriber' && (
                  <label className="featurecheck">
                    <input
                      type="checkbox"
                      checked={offerReceiptConfirmation}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setOfferReceiptConfirmation(true)
                          // Jim: "I would set Confirmation as checked" —
                          // pre-checks the revealed "Request a Receipt
                          // Confirmation" box too, not just reveal it empty.
                          setReceiptConfirmationRequested(true)
                        } else {
                          attemptFeatureUncheck(
                            'Confirmation',
                            receiptConfirmationRequested,
                            () => {
                              setOfferReceiptConfirmation(false)
                              setReceiptConfirmationRequested(false)
                            },
                            () => setOfferReceiptConfirmation(false)
                          )
                        }
                      }}
                    />
                    <span>Confirmation</span>
                  </label>
                )}
                <label className="featurecheck">
                  <input
                    type="checkbox"
                    checked={requestRepeatEnabled}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setRequestRepeatEnabled(true)
                      } else {
                        attemptFeatureUncheck(
                          'Repeat',
                          repeatRule !== null,
                          () => {
                            setRequestRepeatEnabled(false)
                            setRepeatRule(null)
                          },
                          () => setRequestRepeatEnabled(false)
                        )
                      }
                    }}
                  />
                  <span>Repeat</span>
                </label>
                <label className="featurecheck">
                  <input
                    type="checkbox"
                    checked={requestRemindersEnabled}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setRequestRemindersEnabled(true)
                      } else {
                        // Reminders gets its own dialog, not the generic
                        // attemptFeatureUncheck one (2026-11-03, owner's own
                        // realization): hiding this checkbox has never
                        // actually stopped reminders from sending — the four
                        // underlying fields keep whatever value they hold
                        // regardless of whether this section is shown
                        // (CLAUDE.md's own "Show Reminders... pure UI-
                        // visibility toggle" rule) — so a user who unchecks
                        // Reminders believing that silences the recipient is
                        // simply wrong unless those four fields are actually
                        // forced off. The trigger condition is therefore
                        // "is anything currently on," not "did the user
                        // change anything" — pristine, untouched account
                        // defaults can still have Day Before etc. on, and
                        // that's exactly the case that needs a dialog most.
                        const anyReminderActive =
                          form.reminderEnabled ||
                          form.reminderDayOfEnabled ||
                          form.overdueReminderEnabled ||
                          form.reminderMinutesBeforeEnabled

                        if (!anyReminderActive) {
                          // Every field is already off — hiding the section
                          // changes nothing real, so there's nothing to ask
                          // about.
                          setRequestRemindersEnabled(false)
                          return
                        }

                        const clearAllReminders = () =>
                          setForm((f) => ({
                            ...f,
                            reminderEnabled: false,
                            reminderDayOfEnabled: false,
                            overdueReminderEnabled: false,
                            reminderMinutesBeforeEnabled: false,
                          }))

                        const snap = reminderDefaultsSnapshotRef.current
                        const remindersChanged = snap
                          ? form.reminderEnabled !== snap.reminderEnabled ||
                            form.reminderDayOfEnabled !== snap.reminderDayOfEnabled ||
                            form.overdueReminderEnabled !== snap.overdueReminderEnabled ||
                            form.reminderMinutesBeforeEnabled !== snap.reminderMinutesBeforeEnabled ||
                            form.reminderMinutesBeforeValue !== snap.reminderMinutesBeforeValue
                          : true

                        if (!remindersChanged) {
                          // Untouched account defaults — two buttons:
                          // Retain Defaults (leave them exactly as they are)
                          // or Clear Defaults (force all four off for real).
                          setDiscardPrompt({
                            label: 'Reminders',
                            body: 'There are default values set for Reminders.',
                            retainLabel: 'Retain Defaults',
                            clearLabel: 'Clear Defaults',
                            onRetain: () => setRequestRemindersEnabled(false),
                            onClear: () => {
                              setRequestRemindersEnabled(false)
                              clearAllReminders()
                            },
                          })
                        } else {
                          // User has edited at least one field away from the
                          // account defaults — three buttons: Retain (keep
                          // the edits), Clear Changes (revert to the
                          // pristine defaults, same as the old single Clear
                          // action), or Clear All (force all four off,
                          // regardless of what the defaults were).
                          setDiscardPrompt({
                            label: 'Reminders',
                            body: 'There are default values set for Reminders.',
                            retainLabel: 'Retain',
                            clearLabel: 'Clear Changes',
                            onRetain: () => setRequestRemindersEnabled(false),
                            onClear: () => {
                              setRequestRemindersEnabled(false)
                              setForm((f) => ({
                                ...f,
                                reminderEnabled: snap?.reminderEnabled ?? false,
                                reminderDayOfEnabled: snap?.reminderDayOfEnabled ?? false,
                                overdueReminderEnabled: snap?.overdueReminderEnabled ?? false,
                                reminderMinutesBeforeEnabled: snap?.reminderMinutesBeforeEnabled ?? false,
                                reminderMinutesBeforeValue: snap?.reminderMinutesBeforeValue ?? f.reminderMinutesBeforeValue,
                              }))
                            },
                            extra: {
                              label: 'Clear All',
                              onClick: () => {
                                setRequestRemindersEnabled(false)
                                clearAllReminders()
                              },
                            },
                          })
                        }
                      }
                    }}
                  />
                  <span>Reminders</span>
                </label>
              </div>
              </div>
              )}
            </div>

            {discardPrompt && (
              <>
                <div className="scrim" onClick={() => setDiscardPrompt(null)} />
                <div className="modal" role="dialog" aria-modal="true" aria-labelledby="discard-feature-title">
                  <div className="modalhead">
                    <p className="modal-title" id="discard-feature-title">
                      Hide {discardPrompt.label}?
                    </p>
                  </div>
                  <p className="checknote">
                    {discardPrompt.body ?? (
                      <>
                        There is a value set for {discardPrompt.label}. Keep it in case you turn{' '}
                        {discardPrompt.label} back on, or clear it now?
                      </>
                    )}
                  </p>
                  <div className="modalacts" style={{ marginTop: 14 }}>
                    <button
                      className="btn-secondary"
                      type="button"
                      onClick={() => {
                        discardPrompt.onRetain()
                        setDiscardPrompt(null)
                      }}
                    >
                      {discardPrompt.retainLabel ?? 'Retain'}
                    </button>
                    {discardPrompt.extra && (
                      <button
                        className="btn-secondary"
                        type="button"
                        onClick={() => {
                          discardPrompt.extra!.onClick()
                          setDiscardPrompt(null)
                        }}
                      >
                        {discardPrompt.extra.label}
                      </button>
                    )}
                    <button
                      className="btn"
                      type="button"
                      onClick={() => {
                        discardPrompt.onClear()
                        setDiscardPrompt(null)
                      }}
                    >
                      {discardPrompt.clearLabel ?? 'Clear'}
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* Recipient row (§9.2.2) — single Name lookup (2026-08-07,
                merged from First/Last Name; matches Add Contact and reads
                contacts.display_name, see migration 005). */}
            <div className="fgroup">
              <div className="frow" style={{ position: 'relative' }}>
                <span className="ffloat">
                  <input
                    className="finput req"
                    id="rn"
                    type="text"
                    autoComplete="off"
                    placeholder=" "
                    value={form.recipientName}
                    onChange={(e) => {
                      set('recipientName', e.target.value)
                      setSelectedContact(null)
                      setContactBrowsing(false)
                      setShowContactResults(true)
                      if (contactInvalid) setContactInvalid(false)
                    }}
                    onFocus={(e) => {
                      e.target.select()
                      setContactBrowsing(true)
                      setShowContactResults(true)
                      scrollLookupFieldToTop(e.currentTarget)
                    }}
                    onBlur={() => setTimeout(() => setShowContactResults(false), 120)}
                  />
                  <label className="flabel" htmlFor="rn">
                    <span className="lglyph" aria-hidden="true">
                      <svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                        <circle cx="16" cy="21" r="12" fill="none" stroke="#7E8A9A" strokeWidth="3.5" />
                        <line x1="24.5" y1="29.5" x2="36" y2="41" stroke="#7E8A9A" strokeWidth="3.5" strokeLinecap="round" />
                        <polygon points="17.5,14 42.5,14 28.5,25" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="5" strokeLinejoin="round" />
                        <polygon points="17.5,14 42.5,14 28.5,25" fill="#1F2933" />
                      </svg>
                    </span>
                    Recipient
                  </label>
                </span>
                {/* No in-place "no contact found" interception (§9.9.5) yet —
                    that dialog is designed but not converted (design/README.md).
                    Add Contact still navigates away, but 2026-08-11 fixed the
                    round trip itself (?from=create-request tells
                    AddContactForm.tsx to send the owner back here, with the
                    new contact selected, on Save, or back here empty-handed
                    on Cancel) and 2026-10-20 closed the remaining data-loss
                    gap: every other field is now stashed into sessionStorage
                    before navigating away and restored on return (see
                    CREATE_REQUEST_ROUNDTRIP_KEY's own comment) — except
                    staged Attachments, which can't survive that round trip
                    as real File objects and are still lost, a known
                    remaining limitation. */}
                <IconButton
                  icon="add"
                  word="Contact"
                  label="Add Contact"
                  onClick={() => {
                    try {
                      const snapshot: CreateRequestRoundTrip = {
                        dueDate: form.dueDate,
                        dueTime: form.dueTime,
                        categoryName: form.categoryName,
                        description: form.description,
                        reminderEnabled: form.reminderEnabled,
                        reminderDayOfEnabled: form.reminderDayOfEnabled,
                        overdueReminderEnabled: form.overdueReminderEnabled,
                        reminderMinutesBeforeEnabled: form.reminderMinutesBeforeEnabled,
                        reminderMinutesBeforeValue: form.reminderMinutesBeforeValue,
                        dialogEntries,
                        repeatRule,
                      }
                      sessionStorage.setItem(CREATE_REQUEST_ROUNDTRIP_KEY, JSON.stringify(snapshot))
                    } catch {
                      // Best-effort — worst case the round trip loses these
                      // fields again, same as before this fix.
                    }
                    router.push('/contacts/new?from=create-request')
                  }}
                />

                {showContactResults && (
                  <div className="lookup-results" role="listbox">
                    {filteredContacts.length === 0 ? (
                      <div className="lookup-empty">
                        {contactQueryEmpty ? 'No contacts yet — use Contact +.' : 'No matching contact — use Contact +.'}
                      </div>
                    ) : (
                      filteredContacts.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`lookup-item${selectedContact?.id === c.id ? ' selected' : ''}`}
                          role="option"
                          aria-selected={selectedContact?.id === c.id}
                          onMouseDown={() => selectContact(c)}
                        >
                          {c.display_name}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
              <div className={`chancap${selectedContact ? ' is-visible' : ''}`}>
                {selectedContact && `Will be sent by ${selectedContact.send_by === 'text' ? 'Text' : 'Email'}`}
              </div>
              {contactInvalid && (
                <p className="ferror">Select a recipient from the list, or use Contact +.</p>
              )}
            </div>

            {/* Due row (§9.2.2 / §6.16) — Date+Time redesigned 2026-10-08
                (owner-reported, real iPhone WebKit rendering bug): Due Date
                always renders full width, with Due Time an opt-in "+ Add
                Due Time" link (DateTimeField.tsx) rather than a side-by-
                side pair, which doesn't fit WebKit's own native control on
                a phone. Reminder now always sits directly below this field
                regardless of whether Due Time is on — owner: "use the full
                width on Create Request and place the Reminder below it,"
                for consistency with Date/Time no longer sharing a row. */}
            <DateTimeField
              idPrefix="dd"
              dateLabel="Due Date"
              timeLabel="Due Time"
              dateValue={form.dueDate}
              onDateChange={(v) => {
                set('dueDate', v)
                if (dueDateInvalid) setDueDateInvalid(false)
              }}
              timeValue={form.dueTime}
              onTimeChange={(v) => set('dueTime', v)}
              timeEnabled={requestTimeEnabled}
              timeAlwaysExpanded
              required
              invalid={dueDateInvalid}
              errorMessage="Enter a Due Date."
            />
            {requestRemindersEnabled && reminderBanner()}

            {/* Repeat (§6.42 PROPOSED) — available to every tier; Free's own
                limit is now a cap on concurrently-active Repeats, enforced
                and explained by RepeatControl itself (redesigned
                2026-11-02, see repeatRule.ts's own header comment). Gated
                on requestRepeatEnabled (migration 086) — whether Repeat is
                offered at all on this account, same precedent as
                categoriesEnabled above. Greyed until a Due Date is
                entered — Jim's own spec. */}
            {requestRepeatEnabled && (
              <RepeatControl
                rule={repeatRule}
                dueDate={form.dueDate}
                onSave={setRepeatRule}
                onRemove={() => setRepeatRule(null)}
                disabled={form.dueDate.trim() === ''}
                disabledReason="Due Date must be selected."
                tier={tier ?? undefined}
              />
            )}

            {/* Category row — only when the account has turned Private
                Category on (migration 018, 2026-08-13). Off by default:
                owner — "I think the Private Category should be an account
                option, not a standard presented data element... A single
                option could control its availability for both Requests and
                ToDos." Not rendered at all when off, not just disabled —
                genuinely simpler, matching the owner's own stated goal,
                rather than a locked/upsell-style control. */}
            {categoriesEnabled && (
              <div className="fgroup">
                <div className="frow" style={{ position: 'relative' }}>
                  <span className="ffloat">
                    <input
                      className={`finput${form.categoryName.trim() === '' ? ' opt' : ''}`}
                      id="cat"
                      type="text"
                      autoComplete="off"
                      placeholder=" "
                      value={form.categoryName}
                      onChange={(e) => {
                        set('categoryName', e.target.value)
                        if (selectedCategory && e.target.value !== selectedCategory.name) {
                          setSelectedCategory(null)
                        }
                        setCategoryBrowsing(false)
                        setShowCategoryResults(true)
                      }}
                      onFocus={(e) => {
                        e.target.select()
                        setCategoryBrowsing(true)
                        setShowCategoryResults(true)
                        scrollLookupFieldToTop(e.currentTarget)
                      }}
                      onBlur={() => setTimeout(() => setShowCategoryResults(false), 120)}
                    />
                    <label className="flabel" htmlFor="cat">
                      <span className="lglyph" aria-hidden="true">
                        <svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                          <circle cx="16" cy="21" r="12" fill="none" stroke="#7E8A9A" strokeWidth="3.5" />
                          <line x1="24.5" y1="29.5" x2="36" y2="41" stroke="#7E8A9A" strokeWidth="3.5" strokeLinecap="round" />
                          <polygon points="17.5,14 42.5,14 28.5,25" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="5" strokeLinejoin="round" />
                          <polygon points="17.5,14 42.5,14 28.5,25" fill="#1F2933" />
                        </svg>
                      </span>
                      Private Category <span className="subnote">(optional)</span>
                    </label>
                  </span>
                  <IconButton icon="add" word="Category" label="Add Category" onClick={openAddCategory} />

                  {showCategoryResults && (
                    <div className="lookup-results" role="listbox">
                      {filteredCategories.length === 0 ? (
                        <div className="lookup-empty">
                          {categoryQueryEmpty ? 'No categories yet — use Category +.' : 'No matching category — use Category +.'}
                        </div>
                      ) : (
                        filteredCategories.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className={`lookup-item${selectedCategory?.id === c.id ? ' selected' : ''}`}
                            role="option"
                            aria-selected={selectedCategory?.id === c.id}
                            onMouseDown={() => selectCategory(c)}
                          >
                            {c.name}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Receipt Confirmation (migration 069, 2026-09-24, owner's own
                PDF spec) — only rendered when the Account Options toggle
                (offerReceiptConfirmation) is on. Written once at Send,
                never editable afterward — no mockup shows this control
                anywhere but Create Request. Uses the standard .checkrow
                component rather than the mockup's own inline text+checkbox
                row, matching every other per-item optional checkbox in this
                app (the Reminders-until-Done trio) rather than a one-off
                bespoke layout. Additionally requires tier === 'subscriber'
                (migration 074, 2026-09-30) — Receipt Confirmation became a
                Subscriber feature; the Account Options toggle that sets
                offerReceiptConfirmation is itself hidden for Free accounts,
                but this is checked again here too, since a Free account
                could in principle still have the flag left on from before
                this change (a real trigger in migration 074 also refuses
                the write server-side regardless of what this control
                shows). */}
            {offerReceiptConfirmation && tier === 'subscriber' && (
              <label className="checkrow">
                <input
                  type="checkbox"
                  checked={receiptConfirmationRequested}
                  onChange={(e) => setReceiptConfirmationRequested(e.target.checked)}
                />
                <span className="checktext">
                  Request a Receipt Confirmation
                  <span className="checknote">
                    Adds a second button to the notification email so the recipient can
                    confirm they received this Request, separately from responding to it.
                  </span>
                </span>
              </label>
            )}

            {/* Request Description (§6.10): 500-char limit. Plain
                placeholder, not a floating label — see globals.css's
                ftextarea-plain comment. */}
            <div className={`fgroup${descInvalid ? ' is-invalid' : ''}`}>
              {/* descwrap positions the mic button in the textarea's own
                  bottom-right corner (2026-08-19) — subscriber-only voice
                  dictation of the Description field, owner: "I see it as a
                  good option for entry of the Description during a
                  Create... it could be a subscription option." Only
                  rendered when the API is actually present
                  (voiceSupported) — see the module-level comment on
                  getSpeechRecognition() for why this can honestly be
                  described as "available if your browser supports it (and
                  most do)" rather than assumed universal. */}
              <div className="descwrap">
                <textarea
                  className="ftextarea ftextarea-desc ftextarea-plain req"
                  id="desc"
                  maxLength={DESCRIPTION_MAX}
                  placeholder="Request Description"
                  aria-label="Request Description"
                  value={form.description}
                  onChange={(e) => {
                    set('description', e.target.value)
                    if (descInvalid) setDescInvalid(false)
                  }}
                  onFocus={handleFieldFocusScroll}
                />
                {tier === 'subscriber' && descriptionDictation.supported && (
                  <button
                    type="button"
                    className={`micbtn${descriptionDictation.dictating ? ' listening' : ''}`}
                    aria-label={descriptionDictation.dictating ? 'Stop voice dictation' : 'Start voice dictation'}
                    onClick={descriptionDictation.toggle}
                  >
                    <MicIcon />
                  </button>
                )}
                {descriptionDictation.dictationNote && (
                  <span className="micnote">{descriptionDictation.dictationNote}</span>
                )}
              </div>
              {descInvalid && <p className="ferror">Enter a Description.</p>}
              <p className={`charcount${form.description.length >= DESCRIPTION_MAX ? ' limit' : ''}`}>
                {form.description.length} / {DESCRIPTION_MAX}
              </p>
            </div>

            {/* Dialog — Add Dialog opens a modal (2026-08-07, see file-level
                comment) instead of the old always-visible inline textarea.
                Entries are held as client-side draft state and written to
                the `dialog` table together with the Request on Send (see
                migration 004). Simplified empty-state row (§6.32,
                2026-08-11): with nothing staged yet, a single .frow —
                .actlabel + Add Dialog — replaces the old bare-button
                .fieldact. Once an entry is staged, reverts to the stacked
                action row (§6.26): button alone above the list. */}
            <div className="fgroup">
              {dialogEntries.length === 0 ? (
                <div className="frow">
                  <span className="actlabel">
                    Questions, Answers, Comments <span className="subnote">(optional)</span>
                  </span>
                  <IconButton icon="add" word="Dialog" label="Add Dialog" onClick={openDialogModal} />
                </div>
              ) : (
                <>
                  <div className="fieldact">
                    <IconButton icon="add" word="Dialog" label="Add Dialog" onClick={openDialogModal} />
                  </div>
                  <div className="dlgstaged">
                    {dialogEntries.map((entry, i) => (
                      <div className="attitem" key={i}>
                        <span className="attname">
                          <b>{entry.kind === 'question' ? 'Question' : 'Comment'}:</b> <Linkified text={entry.body} />
                        </span>
                        <button
                          className="attremove"
                          type="button"
                          aria-label="Remove this Dialog entry"
                          onClick={() => removeDialogEntry(i)}
                        >
                          &times;
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Attachments (Week 5 Priority 3, 2026-08-14) — free-with-a-
                storage-cap as of 2026-08-27 (was subscriber-only); every
                check here is re-verified server-side regardless of what
                this renders (see /api/attachments/upload/route.ts's own
                storage-quota gate). Staged as real File objects, same
                pattern as Dialog above, uploaded via
                /api/attachments/upload once Send has a real request id. */}
            <div className="fgroup">
              {stagedFiles.length === 0 ? (
                <div className="frow">
                  <span className="actlabel">
                    Attachments{' '}
                    <span className="subnote">
                      (optional{tier !== 'subscriber' ? ', 100 MB total' : ''})
                    </span>
                  </span>
                  <IconButton
                    icon="add"
                    word="Attachment"
                    label="Add Attachment"
                    onClick={() => fileInputRef.current?.click()}
                  />
                </div>
              ) : (
                <>
                  <div className="fieldact">
                    <IconButton
                      icon="add"
                      word="Attachment"
                      label="Add Attachment"
                      onClick={() => fileInputRef.current?.click()}
                    />
                  </div>
                  <div className="dlgstaged">
                    {stagedFiles.map((f, i) => (
                      <div className="attitem" key={i}>
                        <span className="attname">
                          {f.name} <span className="subnote">({formatBytes(f.size)})</span>
                        </span>
                        <button
                          className="attremove"
                          type="button"
                          aria-label={`Remove ${f.name}`}
                          onClick={() => removeStagedFile(i)}
                        >
                          &times;
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                style={{ display: 'none' }}
                onChange={handleFilesSelected}
              />
              {attachError && <p className="ferror">{attachError}</p>}
            </div>

            {error && (
              <p className="ferror" role="alert" style={{ marginTop: 4 }}>
                {error}
              </p>
            )}
          </form>

          <div className="minreq">
            <b>Minimum required</b>&nbsp; A recipient selected from the lookup, a Due Date, and a Description.
          </div>
        </div>

        <AppFooter tier={tier} hidden={footerHidden} />

        {addCategoryOpen && (
          <>
            <div className="scrim" onClick={() => setAddCategoryOpen(false)} />
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="addcat-title">
              <p className="modal-title" id="addcat-title">
                Add Category
              </p>
              <div className={`fgroup ffloat${categoryError ? ' is-invalid' : ''}`}>
                <input
                  className="finput"
                  id="newcat"
                  type="text"
                  autoComplete="off"
                  placeholder=" "
                  value={newCategoryName}
                  onChange={(e) => {
                    setNewCategoryName(e.target.value)
                    if (categoryError) setCategoryError(null)
                  }}
                  autoFocus
                />
                <label className="flabel" htmlFor="newcat">
                  Category Name
                </label>
              </div>
              {categoryError && <p className="ferror" style={{ marginTop: -8 }}>{categoryError}</p>}
              <div className="modalacts">
                <button
                  className="btn-secondary"
                  type="button"
                  onClick={() => setAddCategoryOpen(false)}
                  disabled={categorySaving}
                >
                  Cancel
                </button>
                <button
                  className="btn"
                  type="button"
                  onClick={handleAddCategorySave}
                  disabled={categorySaving}
                >
                  {categorySaving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          </>
        )}

        {/* Add Dialog modal (2026-08-07) — title + Cancel/Save on the same
            top row (.modalhead), a different §6.12 variant than Add
            Category's title-then-bottom-buttons layout, matching the owner's
            mockup for this modal specifically. Answer is always
            .chip.is-locked here — see the file-level comment on why this
            screen never offers it. */}
        {dialogModalOpen && (
          <>
            <div className="scrim" onClick={() => setDialogModalOpen(false)} />
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="adddlg-title">
              <div className="modalhead">
                <p className="modal-title" id="adddlg-title">
                  Add Dialog
                </p>
                <div className="modalacts">
                  <button className="btn-secondary" type="button" onClick={() => setDialogModalOpen(false)}>
                    Cancel
                  </button>
                  <button className="btn" type="button" onClick={handleDialogModalSave}>
                    Save
                  </button>
                </div>
              </div>

              <div className="fgroup">
                <span className="flabel" id="dlgkind-label">
                  Dialog Entry Type
                </span>
                <div className="chiprow" role="radiogroup" aria-labelledby="dlgkind-label">
                  <button
                    className={`chip${dialogModalKind === 'question' ? ' selected' : ''}`}
                    type="button"
                    aria-pressed={dialogModalKind === 'question'}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectDialogKind('question')}
                  >
                    Question
                  </button>
                  {/* Locked, not just unselected — a Request/ToDo's thread is
                      always empty at this point, so there is nothing yet to
                      answer. See Respond to Request for the dynamic version.
                      No lockglyph icon here (2026-08-19 fix) — matches the
                      dynamically-locked Answer chip on Request Detail/Request
                      Response/Response Detail/ToDo Detail, none of which show
                      one; the icon's extra width was pushing Comment onto a
                      second line on a phone, a wrap none of those other four
                      screens ever had. aria-disabled carries the same meaning
                      without it. */}
                  <button className="chip is-locked" type="button" aria-disabled="true" aria-pressed={false} onMouseDown={(e) => e.preventDefault()}>
                    Answer
                  </button>
                  <button
                    className={`chip${dialogModalKind === 'comment' ? ' selected' : ''}`}
                    type="button"
                    aria-pressed={dialogModalKind === 'comment'}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectDialogKind('comment')}
                  >
                    Comment
                  </button>
                </div>
              </div>

              <div className={`fgroup${dialogModalError ? ' is-invalid' : ''}`}>
                <div className="descwrap">
                  <textarea
                    ref={dialogTextRef}
                    className="ftextarea ftextarea-plain"
                    id="dlgtext"
                    maxLength={DIALOG_MAX}
                    placeholder="Dialog Text"
                    aria-label="Dialog Text"
                    value={dialogModalBody}
                    onChange={(e) => {
                      setDialogModalBody(e.target.value)
                      if (dialogModalError) setDialogModalError(null)
                    }}
                    autoFocus
                  />
                  {tier === 'subscriber' && dialogDictation.supported && (
                    <button
                      type="button"
                      className={`micbtn${dialogDictation.dictating ? ' listening' : ''}`}
                      aria-label={dialogDictation.dictating ? 'Stop voice dictation' : 'Start voice dictation'}
                      onClick={dialogDictation.toggle}
                    >
                      <MicIcon />
                    </button>
                  )}
                  {dialogDictation.dictationNote && (
                    <span className="micnote">{dialogDictation.dictationNote}</span>
                  )}
                </div>
                <p className={`charcount${dialogModalBody.length >= DIALOG_MAX ? ' limit' : ''}`}>
                  {dialogModalBody.length} / {DIALOG_MAX}
                </p>
              </div>
              {dialogModalError && <p className="ferror" style={{ marginTop: -8 }}>{dialogModalError}</p>}
            </div>
          </>
        )}

        {/* Repeat carry-forward prompt — Jim's own design, 2026-08-21:
            shown once, at Send, only when a Repeat is set and there are
            staged Attachments to ask about. Continue re-submits the same
            form; Cancel backs out of Send entirely (does not clear the
            Repeat rule or the staged files) so the user can reconsider. */}
        {carryPromptOpen && (
          <>
            <div className="scrim" onClick={() => setCarryPromptOpen(false)} />
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="carry-title">
              <div className="modalhead">
                <p className="modal-title" id="carry-title">
                  Carry Attachments into Repeats
                </p>
                <div className="modalacts">
                  <button className="btn-secondary" type="button" onClick={() => setCarryPromptOpen(false)}>
                    Cancel
                  </button>
                  <button
                    className="btn"
                    type="button"
                    onClick={() => {
                      setCarryPromptOpen(false)
                      doSubmit()
                    }}
                  >
                    Continue
                  </button>
                </div>
              </div>
              <p className="checknote" style={{ marginBottom: 10 }}>
                Dialog is not carried into repeated Requests. Select any Attachments that should be
                included with each repeat.
              </p>
              <div className="dlgstaged">
                {stagedFiles.map((f, i) => (
                  <label
                    className="checkrow"
                    key={i}
                    style={{ marginBottom: i === stagedFiles.length - 1 ? 0 : 8 }}
                  >
                    <input
                      type="checkbox"
                      checked={carryFileIndexes.has(i)}
                      onChange={(e) =>
                        setCarryFileIndexes((current) => {
                          const next = new Set(current)
                          if (e.target.checked) next.add(i)
                          else next.delete(i)
                          return next
                        })
                      }
                    />
                    <span className="checktext">{f.name}</span>
                  </label>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Single-item print (2026-08-18) — brings this screen up to the same
          .print-report/.prow shape RequestDetailForm.tsx uses (the
          confirmed reference — "Request Detail uses the new format,"
          owner). "Request Preview" rather than "Request Detail" — nothing
          has actually been saved/sent yet, so this is a preview of what's
          been filled in so far, not a record of something that exists.
          .detail2 (To/Due only — see that class's own comment in
          globals.css) rather than .detail3, since there is no Date/Done to
          show for an unsaved Request. No sort-arrow header row — nothing to
          sort with only one record, same as every other single-item print
          in this app. */}
      {showPrint && (
        <div className="print-report">
          <div className="ptitle">Request Preview</div>
          <div className="pcolbar detail2">
            <span className="namecell">
              <span className="c-nm">To</span>
              <span className="c-desc">Description</span>
            </span>
            <span className="c-due">Due</span>
          </div>
          <div className="prows">
            <div className="prow">
              <div className="pr1 detail2">
                <span className="pnm">{form.recipientName || '—'}</span>
                <span className="pdue">
                  {formatMDYSlash(form.dueDate || null)}
                  {requestTimeEnabled && form.dueTime && <span className="ptime">{'  '}{formatTime12h(form.dueTime)}</span>}
                </span>
              </div>
              <div className="pr2">
                <span className="pdesc">
                  {categoriesEnabled && categoryPrefix(form.categoryName)}
                  {form.description}
                </span>
              </div>
              <PrintRepeatLine rule={effectiveRepeatRule} dueDate={form.dueDate} />
              <PrintDialogList entries={dialogEntries} />
              <PrintAttachmentList files={stagedFiles} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
