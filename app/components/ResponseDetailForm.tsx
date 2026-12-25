'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'

import WypHeader from './WypHeader'
import AppFooter from './AppFooter'
import AttachmentsPanel from './AttachmentsPanel'
import DateTimeField from './DateTimeField'
import Linkified from './Linkified'
import ConversionBanner from './ConversionBanner'
import AddToCalendarAlarmsDialog from './AddToCalendarAlarmsDialog'
import BarnabyIcon, { type BarnabyState } from './BarnabyIcon'
import { Capacitor } from '@capacitor/core'
import { supabase } from '@/lib/supabaseClient'
import { buildCalendarEventFields, buildIcsContent, cameFromCalendarLink, todayISODate, truncate, type IcsAlarmOffset } from '@/lib/ics'
import { isReminderEligible } from '@/lib/email'
import { type RepeatRule, describeRepeat } from '@/lib/repeatRule'
import { useSpeechDictation } from '@/lib/useSpeechDictation'
import { isDoneLate } from '@/lib/lateDone'
import { printWithExpandedWindow } from '@/lib/platform'
import NativeCalendar from '@/lib/nativeCalendar'

/**
 * Response Detail (§6.28) — converted from
 * design/screens/WYP_response_detail_palette1.html, 2026-08-11. The
 * signed-in equivalent of Request Response (RequestResponseForm.tsx): a
 * recipient who already has a Would You Please account, viewing/continuing
 * a Request someone else sent them from inside the app, at
 * /requests/[id]/respond — reached by clicking a row in Main Screen's now-
 * live Received section (migration 012).
 *
 * All data in and out goes through the four `SECURITY DEFINER` functions
 * from migration 012 — never a raw select/update/insert on requests/dialog,
 * mirroring the reasoning CLAUDE.md's Database section already gives for
 * the anonymous /r/[token] path (migrations 008/009/010), extended here to
 * the signed-in case for the same reason: a plain owner-scoped or
 * RLS-policy-based approach can't hide Category from an otherwise-visible
 * row (RLS is row-level, not column-level), so a function allow-lists
 * exactly what a recipient may read or write instead:
 *   - get_received_request        — read, verifies the caller's own session
 *     email against the linked Contact's email before returning anything;
 *     logs an 'events' row every call (multi-use, mirrors the token path)
 *   - set_response_done_as_recipient — write Done Date/Done Time
 *   - add_dialog_as_recipient     — write a Dialog entry. Unlike the token
 *     path, `who` is the caller's OWN profile display_name (falling back to
 *     their session email) — this is a real signed-in person, not an
 *     anonymous visitor with no account to draw a name from.
 *
 * Category is never fetched or rendered here — same PRD §2.3 rule as
 * Request Response, enforced inside get_received_request itself.
 *
 * Diverges from RequestResponseForm.tsx in three deliberate ways:
 *   1. No "Create your own Free Account" promo block — this visitor already
 *      has an account. (Matches the mockup's own header comment: "the
 *      .promo block from Respond to Request is dropped... whoever's
 *      looking at this screen already has an account.")
 *   2. Cancel/Close navigate to Main Screen directly (router.push('/')), not
 *      a local-state reset — unlike an anonymous /r/[token] visitor (who has
 *      no prior in-app history entry to return to at all, and so has no
 *      Cancel button whatsoever), this screen's own visitor does have an
 *      account, but reaching it isn't reliably an in-app click the way
 *      Request Detail/ToDo Detail/Contact Detail's own router.back() assumes
 *      — it's commonly opened fresh from an "Open Request..." link in an
 *      email or text message instead, with no real browser history to go
 *      back to. Owner-reported 2026-11-10: router.back() silently did
 *      nothing in that case, stranding the visitor on this same screen with
 *      only the footer buttons left. Switched to an unconditional
 *      router.push('/'), trading away Main Screen's exact restored scroll
 *      position for the (less common) in-app-click arrival, in exchange for
 *      this always actually working.
 *   3. The quick-Done band (§6.31) and owner_tier-gated Attachments segment
 *      — both built for Request Response on 2026-08-10 — are included here
 *      too, even though the static mockup file predates both and hasn't
 *      been updated to show them (same situation Create ToDo's mockup was
 *      in before it caught up). Flagged in design/README.md, not silently
 *      diverged from without a trace.
 *
 * Reminders until Done banner (§6.41 PROPOSED, migration 037, 2026-08-20;
 * extended to three checkboxes with "Day of," migration 042, 2026-08-22) —
 * see RequestDetailForm.tsx's identical file-header paragraph for the full
 * reasoning. Same three-checkbox banner here, recipient-facing: "Day
 * before" (renamed from "Morning before," reminder_enabled, unchanged
 * rules), "Day of" (reminder_day_of_enabled), and "Day after" (renamed
 * from "Daily thereafter," migration 043, 2026-08-22 — see that
 * migration's own header comment; overdue_reminder_enabled, column
 * unchanged, meaning simplified from a recurring cron nudge to a single
 * send the calendar day after Due Date — Jim's own spam-complaint
 * concern). "Day before" is greyed out once reminder_sent_at is set, on
 * top of the existing eligibility checks; "Day of" and "Day after" have no
 * eligibility gate of their own beyond the shared archived-Request
 * grey-out.
 */

type Kind = 'question' | 'answer' | 'comment'

// See CreateRequestForm.tsx's identical constant for the full reasoning
// (globals.css's ftextarea-plain/.charcount comment; owner request
// 2026-08-16).
const DIALOG_MAX = 500

// Voice dictation for Dialog Text (2026-08-20) — same Web-Speech-API
// pattern as CreateRequestForm.tsx's own Description dictation, extended
// here per the owner's request. This screen has no editable Description
// (read-only issuer content), so Dialog Text is the only field that needs
// it. Gated on the Request's own issuer tier (data.owner_tier), never this
// signed-in recipient's own tier — see CLAUDE.md's Entitlements section:
// rights on a Request come from its issuer, never from whoever is reading
// it. Duplicated per this codebase's established per-file convention.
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

type DialogEntry = {
  id: number
  kind: Kind
  body: string
  who: string
  created_at: string
  replies_to_id: number | null
}

type ReceivedDetailPayload = {
  id: string
  description: string
  created_at: string
  due_date: string | null
  due_time: string | null
  done_date: string | null
  done_time: string | null
  owner_name: string | null
  owner_tier: 'free' | 'subscriber' | null
  owner_request_time_enabled: boolean
  // Show Reminders (migration 044, 2026-08-23) — gates whether the
  // Reminders-until-Done banner below appears at all, read from the
  // issuer's own request_reminders_enabled, never this viewer's own
  // account — same "rights come from the issuer" precedent as
  // owner_request_time_enabled/owner_tier above.
  owner_request_reminders_enabled: boolean
  // Reminder opt-out (migration 036, 2026-08-19) — the single shared
  // requests.reminder_enabled column (migration 031), now readable and
  // writable from here too, not just the owner's own Create Request/
  // Request Detail. See the file-header comment for the full reasoning.
  reminder_enabled: boolean
  // Reminders until Done banner (migration 037, 2026-08-20) — see
  // RequestDetailForm.tsx's identical file-header paragraph for the full
  // reasoning. overdue_reminder_enabled is the "Day after" checkbox
  // (renamed from "Daily thereafter," migration 043, 2026-08-22 — column
  // unchanged, meaning simplified to a single send); reminder_sent_at
  // drives "Day before"'s second grey-out condition.
  overdue_reminder_enabled: boolean
  reminder_sent_at: string | null
  // "Day of" (migration 042, 2026-08-22) — a third, independent
  // Reminders-until-Done checkbox; see RequestDetailForm.tsx's identical
  // reasoning in its own reminderBanner comment.
  reminder_day_of_enabled: boolean
  reminder_day_of_sent_at: string | null
  // "Minutes before" (migration 077/078, 2026-10-09) — a fourth,
  // independent Reminders-until-Done checkbox; see RequestDetailForm.tsx's
  // identical reasoning in its own reminderBanner comment.
  reminder_minutes_before_enabled: boolean
  reminder_minutes_before_value: number | null
  reminder_minutes_before_sent_at: string | null
  // Un-archive-on-clear (owner request, 2026-08-17, migration 032) — the
  // recipient's own archive state for this Request, as loaded. See the
  // matching state var below.
  received_archived_at: string | null
  // Repeat, read-only recipient footnote (Jim's own design, 2026-08-21,
  // migration 039). See RequestResponseForm.tsx's identical field comment.
  repeat_rule: RepeatRule | null
  // Receipt Confirmation (migration 069, 2026-09-24) — read-only status
  // here (per the AskUserQuestion resolution: this screen shows status
  // only, the confirming action stays exclusive to the emailed
  // /r/[token]?confirm=1 link).
  receipt_confirmation_requested: boolean
  receipt_confirmed_at: string | null
  dialog: DialogEntry[]
}

// See CreateRequestForm.tsx's identical constant/comment.
const MINUTES_BEFORE_OPTIONS = Array.from({ length: 25 }, (_, i) => i * 5)

// formatMDYFromTimestamp (2026-09-02, owner-reported: Dialog entries showing
// tomorrow's date) — for a real timestamptz like dialog.created_at, unlike
// formatMDYSlash below (that one slices the ISO string's first 10
// characters, correct for a date-only column with no time/zone to misread).
// Slicing a timestamptz's ISO text reads its UTC calendar date, which has
// already rolled to the next day whenever local time is evening or later in
// a negative-UTC-offset zone. new Date(value)'s getFullYear/getMonth/
// getDate are local-time-based, so they read the correct calendar day for
// the viewer.
function formatMDYFromTimestamp(value: string | null): string {
  if (!value) return ''
  const d = new Date(value)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${m}-${day}-${String(y).slice(2)}`
}

// due_date/done_date come back as plain "YYYY-MM-DD" — build the Date from
// its own Y/M/D components rather than passing the string straight to
// `new Date(...)`, which parses date-only strings as UTC midnight and can
// display a day early in negative-UTC-offset time zones.
function formatLongDate(value: string | null): string {
  if (!value) return ''
  const [y, m, d] = value.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

// created_at is a real timestamptz — `new Date(iso)` is correct here,
// unlike the date-only fields above.
function formatLongDateTime(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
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

// The current wall-clock time as a type="time" input value (HH:MM,
// 24-hour) — 2026-09-14, see handleQuickDone's own comment below. Same
// helper as RequestResponseForm.tsx's copy, per this file's own established
// per-component duplication convention.
function currentTimeHHMM(): string {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// Print-only Due/Done date format (2026-08-15) — see MainScreen.tsx's own
// copy of this helper for the full write-up. "7/15/26  8:30 AM", the
// owner's own xlsx example, vs. formatMDY's dash convention used everywhere
// else on this screen.
function formatMDYSlash(value: string | null): string {
  if (!value) return ''
  const [y, m, d] = value.slice(0, 10).split('-')
  return `${parseInt(m, 10)}/${parseInt(d, 10)}/${y.slice(2)}`
}

// Same shape as RequestDetailForm.tsx's/MainScreen.tsx's own
// PrintAttachmentEntry (2026-08-15).
type PrintAttachmentEntry = {
  id: string
  kind: 'file' | 'reference'
  file_name: string | null
  reference_url: string | null
  reference_note: string | null
}

// Same rendering as RequestDetailForm.tsx's own PrintDialogList/
// PrintAttachmentList (2026-08-15) — duplicated per this codebase's
// established convention for small stateless print helpers.
function PrintDialogList({ entries }: { entries: DialogEntry[] }) {
  if (entries.length === 0) return null
  return (
    <div className="pdlg">
      <div className="pdlghead">Dialog</div>
      {entries.map((e) => {
        const kindLabel = e.kind === 'question' ? 'Question' : e.kind === 'answer' ? 'Answer' : 'Comment'
        return (
          <div className="pdlgitem" key={e.id}>
            <span className="pdlgkind">{kindLabel}</span> {e.body}
          </div>
        )
      })}
    </div>
  )
}

function PrintAttachmentList({ entries }: { entries: PrintAttachmentEntry[] }) {
  if (entries.length === 0) return null
  return (
    <div className="patt">
      <div className="patthead">Attachments</div>
      {entries.map((a) => (
        <div className="pattitem" key={a.id}>
          {a.kind === 'file'
            ? a.file_name
            : a.reference_note
              ? `${a.reference_note} — ${a.reference_url ?? ''}`
              : a.reference_url}
        </div>
      ))}
    </div>
  )
}

export default function ResponseDetailForm() {
  const params = useParams<{ id: string }>()
  const requestId = params.id
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [data, setData] = useState<ReceivedDetailPayload | null>(null)

  // No savedDoneDate/savedDoneTime pair here, unlike RequestResponseForm.tsx
  // — that screen's Cancel resets in-place to the last-saved values because
  // an anonymous visitor has nothing to navigate back to; this screen's
  // Cancel navigates to Main Screen instead (file header comment, point 2),
  // so there's nothing that needs remembering.
  const [doneDate, setDoneDate] = useState('')
  const [doneTime, setDoneTime] = useState('')

  // Reminder checkbox (migration 036, 2026-08-19) — same shared column,
  // same plain checked=on .checkrow component as Request Detail's own;
  // loaded from data.reminder_enabled, written on Send via
  // set_response_done_as_recipient's new p_reminder_enabled argument.
  const [reminderEnabled, setReminderEnabled] = useState(true)
  // "Day of" (migration 042, 2026-08-22) — a third, independent Reminders-
  // until-Done checkbox; see RequestDetailForm.tsx's identical reasoning.
  const [reminderDayOfEnabled, setReminderDayOfEnabled] = useState(false)
  // "Day after" opt-out (renamed from "Daily thereafter," migration 043,
  // 2026-08-22 — column unchanged, meaning simplified to a single send;
  // migration 037, 2026-08-20) — see RequestDetailForm.tsx's identical
  // addition.
  const [overdueReminderEnabled, setOverdueReminderEnabled] = useState(true)
  const [reminderSentAt, setReminderSentAt] = useState<string | null>(null)
  const [reminderDayOfSentAt, setReminderDayOfSentAt] = useState<string | null>(null)
  // "Minutes before" (migration 077/078, 2026-10-09) — same editable,
  // recipient-facing opt-out shape as the three above.
  const [reminderMinutesBeforeEnabled, setReminderMinutesBeforeEnabled] = useState(false)
  const [reminderMinutesBeforeValue, setReminderMinutesBeforeValue] = useState(10)
  const [reminderMinutesBeforeSentAt, setReminderMinutesBeforeSentAt] = useState<string | null>(null)

  // Receipt Confirmation (migration 069/072, 2026-09-25) — read-only here;
  // confirming is now a side effect of get_received_request itself (every
  // load of this screen), not a client action. See the .noticeband render
  // below for the full reasoning.
  const receiptConfirmed = !!data?.receipt_confirmed_at

  // Close/Cancel label (2026-08-20) — same reasoning/pattern as
  // RequestDetailForm.tsx's identical addition: a snapshot of the fields
  // this screen can actually write (Done Date, Done Time, all three
  // Reminder checkboxes), taken once on load, compared live against the
  // editable state below. Dialog/Attachments deliberately excluded — both
  // write immediately and independently of Send/Cancel here, so Cancel was
  // never going to discard them regardless of the label.
  const initialFormRef = useRef<{
    doneDate: string
    doneTime: string
    reminderEnabled: boolean
    reminderDayOfEnabled: boolean
    overdueReminderEnabled: boolean
    reminderMinutesBeforeEnabled: boolean
    reminderMinutesBeforeValue: number
  } | null>(null)
  const hasChanges =
    initialFormRef.current !== null &&
    (doneDate !== initialFormRef.current.doneDate ||
      doneTime !== initialFormRef.current.doneTime ||
      reminderEnabled !== initialFormRef.current.reminderEnabled ||
      reminderDayOfEnabled !== initialFormRef.current.reminderDayOfEnabled ||
      overdueReminderEnabled !== initialFormRef.current.overdueReminderEnabled ||
      reminderMinutesBeforeEnabled !== initialFormRef.current.reminderMinutesBeforeEnabled ||
      reminderMinutesBeforeValue !== initialFormRef.current.reminderMinutesBeforeValue)
  // contentChanged (2026-09-02, owner-reported) — see
  // RequestDetailForm.tsx's identical addition: a second flag, separate
  // from hasChanges, gating Send's own disabled state so adding a Dialog
  // entry or Attachment (which save immediately, independently of
  // hasChanges by design) isn't left with a stuck-disabled Send button.
  const [contentChanged, setContentChanged] = useState(false)
  // remindersOnlyChanged (2026-09-04, Jim's own note on the Responding to a
  // Request Help topic) — true when hasChanges is true but Done Date/Time
  // haven't moved, meaning the only edit was one of the three Reminder
  // checkboxes. The band button reads "Save" instead of "Send" in that
  // case — toggling a personal reminder preference isn't really "sending"
  // anything to the sender, unlike an actual Done-Date response. Note:
  // there is no "Save" button on this screen — the band's one submit
  // button just relabels itself between "Send" and "Save" depending on
  // what changed; Jim flagged this after the Receipt Confirmation checkbox
  // (migration 070, since removed — see the .noticeband above) used
  // matching "Check and Save" wording that read as if a separate Save
  // button existed.
  const remindersOnlyChanged =
    hasChanges &&
    !contentChanged &&
    initialFormRef.current !== null &&
    doneDate === initialFormRef.current.doneDate &&
    doneTime === initialFormRef.current.doneTime
  // doneChangedSinceLastSend (2026-09-21) — picks which of the two pending-
  // change donenote messages applies below: Done itself vs. everything
  // else (Dialog/Attachments/Reminders). initialFormRef.current now doubles
  // as "the last-sent (or, if never sent, last-loaded) state," re-taken in
  // handleSend's own success path.
  const doneChangedSinceLastSend =
    initialFormRef.current === null ||
    doneDate !== initialFormRef.current.doneDate ||
    doneTime !== initialFormRef.current.doneTime
  // dialogChanged/attachmentsChanged (2026-09-02) — split out of
  // contentChanged, purely to describe *which* fields changed for the
  // "UPDATED:" change-notification email sent to the owner (see
  // computeChangedFieldLabels/sendChangeNotification below and the
  // decisions log's 2026-09-02 entry). Set at the same two call sites as
  // setContentChanged(true).
  const [dialogChanged, setDialogChanged] = useState(false)
  const [attachmentsChanged, setAttachmentsChanged] = useState(false)

  // Un-archive-on-clear (owner request, 2026-08-17) — the row's own
  // received_archived_at as loaded. Not itself editable, and no
  // client-side write is needed for it: migration 032's
  // set_response_done_as_recipient already clears received_archived_at
  // server-side whenever p_done_date is null, so this state exists only
  // to drive the advisory note below, not to build the Save payload.
  const [receivedArchivedAt, setReceivedArchivedAt] = useState<string | null>(null)
  const [archiving, setArchiving] = useState(false)
  const [archiveError, setArchiveError] = useState<string | null>(null)


  const [dialogList, setDialogList] = useState<DialogEntry[]>([])

  const [dialogModalOpen, setDialogModalOpen] = useState(false)
  const [dialogModalKind, setDialogModalKind] = useState<Kind>('question')
  const [dialogModalBody, setDialogModalBody] = useState('')
  const [dialogModalError, setDialogModalError] = useState<string | null>(null)
  const [dialogSelectedQuestionId, setDialogSelectedQuestionId] = useState<number | null>(null)
  const [dialogSaving, setDialogSaving] = useState(false)
  const dialogTextRef = useRef<HTMLTextAreaElement>(null)
  const doneDateRef = useRef<HTMLInputElement>(null)

  // Voice dictation for Dialog Text (2026-08-20) — see the module-level
  // comment above getSpeechRecognition() for the full reasoning.
  const dialogDictation = useSpeechDictation(dialogModalBody, setDialogModalBody)

  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [sendConfirmed, setSendConfirmed] = useState(false)
  // sentHadRealChanges (2026-11-10) — see RequestResponseForm.tsx's own
  // identical comment; same signal (changedFieldLabels from
  // computeChangedFieldLabels), same wording decision, mirrored here.
  const [sentHadRealChanges, setSentHadRealChanges] = useState(false)

  // Attachments (Week 5 Priority 3, 2026-08-14) — this signed-in recipient
  // can delete their own uploads, unlike the anonymous Request Response
  // screen, so both are needed (AttachmentsPanel's canDelete check).
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [authToken, setAuthToken] = useState<string | null>(null)

  // viewerTier — 2026-08-25, gates .adslot below. Deliberately the signed-in
  // recipient's *own* tier, not data.owner_tier (the Request's issuer,
  // already used above for Attachments/Reminders/voice-dictation gating on
  // this screen) — an ad-free benefit is personal to the account viewing
  // the screen, unlike a Request's own features, which follow the issuer
  // per this file's own Entitlements precedent (CLAUDE.md). Fetched
  // alongside the existing session lookup below, once currentUserId is
  // known.
  const [viewerTier, setViewerTier] = useState<'free' | 'subscriber'>('free')

  // Owner's ask, 2026-08-13 — see cameFromCalendarLink's own comment in
  // @/lib/ics and RequestResponseForm.tsx's identical use of it.
  const [cameFromCalendar] = useState(() =>
    typeof window === 'undefined' ? false : cameFromCalendarLink(window.location.search)
  )

  // Print (2026-08-18) — brings this screen up to the detailed
  // .print-report/.prow/.pdlg/.patt format RequestDetailForm.tsx already
  // uses, replacing the old raw window.print() of the live screen. dialogList
  // above already has everything Dialog needs; Attachments needs its own
  // fetch — but unlike RequestDetailForm.tsx (the owner, plain owner-scoped
  // RLS SELECT on attachments), this is a signed-in RECIPIENT, and
  // `attachments` RLS is owner-only (migration 025), so a raw select would
  // return nothing here. Uses get_received_print_detail (migration 029,
  // granted to `authenticated`) instead — the same recipient-safe RPC
  // ArchiveForm.tsx's own loadReceivedPrintDetail() already calls, here for
  // a single id.
  const [printAttachments, setPrintAttachments] = useState<PrintAttachmentEntry[]>([])
  const [showPrint, setShowPrint] = useState(false)
  const [printTick, setPrintTick] = useState(0)
  // liveAttachmentCount (2026-10-02, owner-reported) — see
  // TodoDetailForm.tsx's own identical comment: ConversionBanner's
  // attachmentCount prop used to read printAttachments.length, a one-time
  // Print-feature fetch that never updated when an attachment was added or
  // removed during the same visit.
  const [liveAttachmentCount, setLiveAttachmentCount] = useState(0)

  function startPrint() {
    setShowPrint(true)
    // Always bump printTick so the effect below re-fires even if showPrint
    // was already true — see RequestDetailForm.tsx's identical comment for
    // the full reasoning (afterprint doesn't fire reliably in every
    // browser/print-flow, so showPrint alone can get stuck true).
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

  useEffect(() => {
    if (!requestId) return
    let cancelled = false

    async function load() {
      setLoading(true)
      setLoadError(null)

      const { data: rpcData, error: rpcError } = await supabase.rpc('get_received_request', {
        p_request_id: requestId,
      })

      if (cancelled) return

      if (rpcError || !rpcData) {
        // Same generic failure message whether the id is wrong or just not
        // this signed-in user's to see — matches get_request_by_token's own
        // "don't distinguish not-found from not-yours" shape.
        setLoadError(rpcError?.message ?? 'Request not found.')
        setLoading(false)
        return
      }

      const payload = rpcData as ReceivedDetailPayload
      setData(payload)
      setDoneDate(payload.done_date ?? '')
      setDoneTime(payload.done_time ?? '')
      setReminderEnabled(payload.reminder_enabled)
      setReminderDayOfEnabled(payload.reminder_day_of_enabled)
      setOverdueReminderEnabled(payload.overdue_reminder_enabled)
      setReminderSentAt(payload.reminder_sent_at)
      setReminderDayOfSentAt(payload.reminder_day_of_sent_at)
      setReminderMinutesBeforeEnabled(payload.reminder_minutes_before_enabled)
      setReminderMinutesBeforeValue(payload.reminder_minutes_before_value ?? 10)
      setReminderMinutesBeforeSentAt(payload.reminder_minutes_before_sent_at)
      initialFormRef.current = {
        doneDate: payload.done_date ?? '',
        doneTime: payload.done_time ?? '',
        reminderEnabled: payload.reminder_enabled,
        reminderDayOfEnabled: payload.reminder_day_of_enabled,
        overdueReminderEnabled: payload.overdue_reminder_enabled,
        reminderMinutesBeforeEnabled: payload.reminder_minutes_before_enabled,
        reminderMinutesBeforeValue: payload.reminder_minutes_before_value ?? 10,
      }
      setDialogList(payload.dialog ?? [])
      setReceivedArchivedAt(payload.received_archived_at)

      // Print (2026-08-18) — fetched alongside the main RPC, same
      // eager-on-load convention RequestDetailForm.tsx uses for its own
      // owner-scoped attachments fetch.
      const { data: printDetailData } = await supabase.rpc('get_received_print_detail', {
        p_ids: [requestId],
      })
      if (!cancelled) {
        type PrintDetailRow = { request_id: string; attachments: PrintAttachmentEntry[] }
        const rows = (printDetailData as unknown as PrintDetailRow[]) ?? []
        const attList = rows[0]?.attachments ?? []
        setPrintAttachments(attList)
        setLiveAttachmentCount(attList.filter((a) => a.kind === 'file').length)
      }

      const { data: sessionData } = await supabase.auth.getSession()
      if (!cancelled) {
        setCurrentUserId(sessionData.session?.user.id ?? null)
        setAuthToken(sessionData.session?.access_token ?? null)
      }

      const viewerId = sessionData.session?.user.id
      if (viewerId) {
        const { data: viewerProfile } = await supabase
          .from('profiles')
          .select('tier')
          .eq('id', viewerId)
          .single()
        if (!cancelled) {
          setViewerTier(viewerProfile?.tier === 'subscriber' ? 'subscriber' : 'free')
        }
      }

      setLoading(false)
    }

    load()
    return () => {
      cancelled = true
    }
  }, [requestId])

  const openQuestions = useMemo(() => {
    const answered = new Set<number>()
    for (const e of dialogList) {
      if (e.kind === 'answer' && e.replies_to_id != null) answered.add(e.replies_to_id)
    }
    return dialogList.filter((e) => e.kind === 'question' && !answered.has(e.id))
  }, [dialogList])

  const sortedDialog = useMemo(
    () => dialogList.slice().sort((a, b) => b.id - a.id),
    [dialogList]
  )

  function questionById(id: number): DialogEntry | undefined {
    return dialogList.find((e) => e.id === id)
  }

  // Same defaulting/focus rules as Request Response's identical function —
  // see that file's own comment.
  function openDialogModal() {
    setDialogModalBody('')
    setDialogModalError(null)
    selectKind(openQuestions.length > 0 ? 'answer' : 'question')
    setDialogModalOpen(true)
  }

  function selectKind(kind: Kind) {
    if (kind === 'answer' && openQuestions.length === 0) return
    setDialogModalKind(kind)
    if (kind === 'answer' && openQuestions.length > 1) {
      setDialogSelectedQuestionId(openQuestions[openQuestions.length - 1].id)
    } else if (kind === 'answer' && openQuestions.length === 1) {
      setDialogSelectedQuestionId(openQuestions[0].id)
    } else {
      setDialogSelectedQuestionId(null)
    }
    dialogTextRef.current?.focus()
  }

  async function handleDialogModalSave() {
    const body = dialogModalBody.trim()
    if (body === '') {
      setDialogModalError('Enter Dialog Text or Cancel.')
      dialogTextRef.current?.focus()
      return
    }

    setDialogSaving(true)
    const { data: rpcData, error: rpcError } = await supabase.rpc('add_dialog_as_recipient', {
      p_request_id: requestId,
      p_kind: dialogModalKind,
      p_body: body,
      p_replies_to_id: dialogModalKind === 'answer' ? dialogSelectedQuestionId : null,
    })
    setDialogSaving(false)

    if (rpcError || !rpcData) {
      setDialogModalError(rpcError?.message ?? 'Could not save this Dialog entry.')
      return
    }

    // Feature-usage tracking (2026-11-23, migration 103) — a signed-in
    // recipient adding a Dialog entry counts the same as the owner's own
    // side; the anonymous /r/[token] path (RequestResponseForm.tsx) has no
    // session for log_feature_usage()'s auth.uid() to attribute to, so it's
    // deliberately not wired here. See featureUsage.ts's own header comment.
    void supabase
      .rpc('log_feature_usage', { p_feature: 'dialog_entry' })
      .then(({ error }) => {
        if (error) console.error('log_feature_usage (dialog_entry) failed:', error.message)
      })

    // Append the RPC's returned {id, created_at, who} locally rather than
    // re-running get_received_request — a re-fetch here would log a second,
    // semantically wrong 'viewed_by_recipient' event for what was actually
    // a write.
    const returned = rpcData as { id: number; created_at: string; who: string }
    setDialogList((list) => [
      ...list,
      {
        id: returned.id,
        kind: dialogModalKind,
        body,
        who: returned.who,
        created_at: returned.created_at,
        replies_to_id: dialogModalKind === 'answer' ? dialogSelectedQuestionId : null,
      },
    ])
    setContentChanged(true)
    setDialogChanged(true)
    setDialogModalOpen(false)
  }

  // Reminder checkbox (migration 036, 2026-08-19) — same plain checked=on
  // .checkrow component as RequestDetailForm.tsx's own; eligibility mirrors
  // that screen's rule (isReminderEligible on the Due Date) but there's no
  // "select Contact/Due Date first" prerequisite here — Due Date isn't
  // editable on this screen at all, it's whatever the owner already set.
  //
  // Archived state added same day (owner: greyed out when viewed via
  // Archive) — reuses `receivedArchivedAt` (already fetched for the
  // un-archive-on-clear feature above), same reasoning as
  // RequestDetailForm.tsx's identical addition: this is the recipient's own
  // archived flag, independent of the owner's `archived_at`, and gating on
  // the real persisted column covers every path that reaches an archived
  // Received Request, not just a literal click from Archive.
  const reminderArchived = receivedArchivedAt !== null
  const reminderIneligible = !reminderArchived && !isReminderEligible(data?.due_date ?? null)
  // "has been sent already" (owner, 2026-08-20) — see
  // RequestDetailForm.tsx's identical addition; a second, independent
  // grey-out for "Day before" only.
  const reminderAlreadySent = reminderSentAt !== null
  const reminderDisabled = reminderArchived || reminderIneligible || reminderAlreadySent
  const reminderTooltip = reminderArchived
    ? 'Reminders are not available for archived Requests.'
    : reminderIneligible
      ? data?.due_date
        ? 'A Reminder is not available due to the short lead time.'
        : 'A Reminder is not available without a Due Date.'
      : reminderAlreadySent
        ? 'The day-before Reminder has already been sent for this Request.'
        : undefined

  // "Day of" (migration 042, 2026-08-22) — no lead-time eligibility floor;
  // the only prereqs are a Due Date and not-yet-archived. dayOfAlreadySent
  // mirrors reminderAlreadySent's own shape, keyed off the independent
  // reminder_day_of_sent_at column.
  const dayOfAlreadySent = reminderDayOfSentAt !== null
  const dayOfDisabled = reminderArchived || !data?.due_date || dayOfAlreadySent
  const dayOfTooltip = reminderArchived
    ? 'Reminders are not available for archived Requests.'
    : !data?.due_date
      ? 'A Reminder is not available without a Due Date.'
      : dayOfAlreadySent
        ? 'The day-of Reminder has already been sent for this Request.'
        : undefined

  // "Day after" grey-out, 2026-08-22 — same addition as
  // RequestDetailForm.tsx's identical fix: once Done Date holds a value,
  // there's nothing left to notify about.
  const overdueReminderDone = doneDate.trim() !== ''
  const overdueReminderDisabled = reminderArchived || overdueReminderDone
  const overdueReminderTooltip = reminderArchived
    ? 'Reminders are not available for archived Requests.'
    : overdueReminderDone
      ? 'This Request is already marked Done.'
      : undefined

  // "Minutes before" (migration 077/078, 2026-10-09) — needs Due Time as
  // well as Due Date (no exact moment to count back from otherwise); same
  // already-sent and Done grey-outs as the other three.
  const minutesBeforePrereqsMissing = !data?.due_date || !data?.due_time
  const minutesBeforeAlreadySent = reminderMinutesBeforeSentAt !== null
  const minutesBeforeDisabled = reminderArchived || minutesBeforePrereqsMissing || minutesBeforeAlreadySent || overdueReminderDone
  const minutesBeforeTooltip = reminderArchived
    ? 'Reminders are not available for archived Requests.'
    : overdueReminderDone
      ? 'This Request is already marked Done.'
      : minutesBeforePrereqsMissing
        ? 'A Minutes-before Reminder needs a Due Date and Due Time.'
        : minutesBeforeAlreadySent
          ? 'The minutes-before Reminder has already been sent for this Request.'
          : undefined

  // Owner's ask, 2026-11-20 — see RequestResponseForm.tsx's own identical
  // comment: "if the requestor had already set reminder options, the
  // calendar reminder dialog should show that, otherwise the user may be
  // surprised or unhappy about what subsequently occurs." Same reuse of
  // the banner's own *Disabled flags (which already fold in Archive here,
  // unlike the anonymous screen) so an ineligible/already-sent/Done/
  // archived reminder is correctly left off.
  function calendarReminderSummaryText(): string | undefined {
    const active: string[] = []
    if (reminderEnabled && !reminderDisabled) active.push('Day before')
    if (reminderDayOfEnabled && !dayOfDisabled) active.push('Day of')
    if (overdueReminderEnabled && !overdueReminderDisabled) active.push('Day after')
    if (reminderMinutesBeforeEnabled && !minutesBeforeDisabled) {
      active.push(`${reminderMinutesBeforeValue} minutes before`)
    }
    if (active.length === 0) return undefined
    const noun = active.length === 1 ? 'reminder' : 'reminders'
    const article = active.length === 1 ? 'a' : 'these'
    const pronoun = active.length === 1 ? "It's" : "They're"
    return `This Request already has ${article} ${noun} scheduled: ${active.join(', ')}. ${pronoun} separate from any calendar alarm you add below.`
  }

  function reminderBanner() {
    return (
      <div className="reminderbanner">
        <p className="reminderbanner-title">Reminders until Done</p>
        <div className="reminderbanner-items">
          <label
            className={`reminderitem${reminderDisabled ? ' reminderitem-disabled' : ''}`}
            title={reminderTooltip}
          >
            <input
              type="checkbox"
              checked={reminderEnabled}
              disabled={reminderDisabled}
              onChange={(e) => setReminderEnabled(e.target.checked)}
            />
            <span>Day before</span>
          </label>
          <label
            className={`reminderitem${dayOfDisabled ? ' reminderitem-disabled' : ''}`}
            title={dayOfTooltip}
          >
            <input
              type="checkbox"
              checked={reminderDayOfEnabled}
              disabled={dayOfDisabled}
              onChange={(e) => setReminderDayOfEnabled(e.target.checked)}
            />
            <span>Day of</span>
          </label>
          <label
            className={`reminderitem${overdueReminderDisabled ? ' reminderitem-disabled' : ''}`}
            title={overdueReminderTooltip}
          >
            <input
              type="checkbox"
              checked={overdueReminderEnabled}
              disabled={overdueReminderDisabled}
              onChange={(e) => setOverdueReminderEnabled(e.target.checked)}
            />
            <span>Day after</span>
          </label>
          <label
            className={`reminderitem${minutesBeforeDisabled ? ' reminderitem-disabled' : ''}`}
            title={minutesBeforeTooltip}
          >
            <input
              type="checkbox"
              checked={reminderMinutesBeforeEnabled}
              disabled={minutesBeforeDisabled}
              onChange={(e) => setReminderMinutesBeforeEnabled(e.target.checked)}
            />
            <span>
              <select
                value={reminderMinutesBeforeValue}
                disabled={minutesBeforeDisabled}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setReminderMinutesBeforeValue(Number(e.target.value))}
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
        </div>
      </div>
    )
  }

  // Change-notification email to the owner (2026-09-02) — see
  // RequestDetailForm.tsx's identical addition for the full reasoning.
  // Excludes the Reminder checkboxes (this viewer's own opt-outs, not
  // meaningful to the owner) and Repeat (owner-only, not editable here).
  // effectiveDoneDate/effectiveDoneTime default to the live state so the
  // ordinary Send button's own call site needs no change; "Done, Send"
  // (handleQuickDone below) passes today's date/time explicitly instead,
  // since a setDoneDate/setDoneTime call a moment earlier in the same click
  // handler wouldn't be visible yet through the doneDate/doneTime closures.
  function computeChangedFieldLabels(effectiveDoneDate: string = doneDate, effectiveDoneTime: string = doneTime): string[] {
    if (!initialFormRef.current) return []
    const snap = initialFormRef.current
    const labels: string[] = []
    if (effectiveDoneDate !== snap.doneDate) labels.push('Done Date')
    if (effectiveDoneTime !== snap.doneTime) labels.push('Done Time')
    if (dialogChanged) labels.push('Dialog')
    if (attachmentsChanged) labels.push('Attachments')
    return labels
  }

  // Fire-and-forget, mirrors RequestDetailForm.tsx's own
  // sendChangeNotification — uses the owner-facing route
  // (send-request-update-to-owner), authenticated via this signed-in
  // recipient's own forwarded access token, never a minted /r/[token] link.
  async function sendChangeNotification(changedFieldLabels: string[]) {
    if (changedFieldLabels.length === 0) return
    if (!authToken) return
    try {
      await fetch('/api/email/send-request-update-to-owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ requestId, changedFields: changedFieldLabels }),
      })
    } catch {
      // Best-effort — the response itself already saved successfully.
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault()
    await performSend(doneDate, doneTime)
  }

  // Shared by the Send button (handleSend, above) and the "Done, Send"
  // quick-action button (handleQuickDone, below) — both ultimately write
  // through set_response_done_as_recipient with the same Done Date/Time;
  // "Done, Send" just supplies today's date/time as explicit parameters
  // rather than reading doneDate/doneTime back out of state, since a
  // setDoneDate/setDoneTime call made moments earlier in the same handler
  // wouldn't be visible yet through those closures.
  async function performSend(effectiveDoneDate: string, effectiveDoneTime: string) {
    setSendError(null)
    setSendConfirmed(false)

    const changedFieldLabels = computeChangedFieldLabels(effectiveDoneDate, effectiveDoneTime)
    setSending(true)

    const { error: rpcError } = await supabase.rpc('set_response_done_as_recipient', {
      p_request_id: requestId,
      p_done_date: effectiveDoneDate.trim() === '' ? null : effectiveDoneDate,
      p_done_time: effectiveDoneTime.trim() === '' ? null : effectiveDoneTime,
      p_reminder_enabled: reminderEnabled,
      p_overdue_reminder_enabled: overdueReminderEnabled,
      p_reminder_day_of_enabled: reminderDayOfEnabled,
      // Re-gated on Due Time actually being set, same reasoning as
      // RequestDetailForm.tsx's own update payload.
      p_reminder_minutes_before_enabled: !!data?.due_time && reminderMinutesBeforeEnabled,
      p_reminder_minutes_before_value: reminderMinutesBeforeValue,
    })

    setSending(false)

    if (rpcError) {
      setSendError(rpcError.message)
      return
    }

    // Feature-usage tracking (2026-11-23, migration 104) — only when this
    // Send actually marked the Request Done, matching the Checklist's own
    // "Respond to a Request... mark it Done" wording, not every edit/Save.
    if (effectiveDoneDate.trim() !== '') {
      void supabase
        .rpc('log_feature_usage', { p_feature: 'request_responded' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (request_responded) failed:', error.message)
        })
    }

    void sendChangeNotification(changedFieldLabels)

    // Re-take the dirty-gating snapshot now that this state has actually
    // been sent (2026-09-21, owner's own design — see RequestResponseForm.
    // tsx's identical fix). Without this, hasChanges/contentChanged stayed
    // true forever after the first edit, even once it had already been
    // sent, leaving Send enabled and the donenote wording stale.
    initialFormRef.current = {
      doneDate: effectiveDoneDate,
      doneTime: effectiveDoneTime,
      reminderEnabled,
      reminderDayOfEnabled,
      overdueReminderEnabled,
      reminderMinutesBeforeEnabled,
      reminderMinutesBeforeValue,
    }
    setContentChanged(false)
    setDialogChanged(false)
    setAttachmentsChanged(false)

    setSentHadRealChanges(changedFieldLabels.length > 0)
    setSendConfirmed(true)

    // Auto-navigate away once sent, matching the ToDo screens' own Save
    // behavior (owner's own follow-up correction, 2026-11-10 — Send/
    // "Done, Send" previously just confirmed and left Close as a separate
    // click). router.push('/'), not router.back() — same destination the
    // Close/Cancel button above already uses (2026-11-10's own "nowhere
    // to go" fix), since this screen is also reachable with no prior
    // in-app history via an emailed/texted link.
    router.push('/')
  }

  // Same quick-Done band as Request Response (§6.31, built 2026-08-10).
  // Also fills Done Time with the current time, 2026-09-14 (see
  // RequestResponseForm.tsx's own handleQuickDone comment for the full
  // report/reasoning) — gated on owner_request_time_enabled and further
  // narrowed to only when today (the Done Date this click just set) equals
  // the Due Date.
  //
  // Relabeled "Done, Send," 2026-11-10 — see RequestResponseForm.tsx's own
  // identical fix: this now actually sends in the same click (calls
  // performSend directly) rather than only filling the fields below and
  // leaving Send as a separate second step.
  async function handleQuickDone() {
    const today = todayISODate()
    const effectiveDoneTime =
      data?.owner_request_time_enabled && today === data.due_date ? currentTimeHHMM() : doneTime
    setDoneDate(today)
    if (effectiveDoneTime !== doneTime) setDoneTime(effectiveDoneTime)
    doneDateRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    await performSend(today, effectiveDoneTime)
  }

  // Calendar-reminder dialog (2026-09-17) — Add to Calendar now opens
  // AddToCalendarAlarmsDialog first, rather than downloading immediately;
  // the actual .ics build/download moved into performAddToCalendarDownload
  // below, called from the dialog's own onConfirm.
  const [calendarDialogOpen, setCalendarDialogOpen] = useState(false)

  // Holds the link the current Add to Calendar click resolved to, set by
  // handleAddToCalendar before either branch (native/dialog) runs, so
  // performAddToCalendarDownload doesn't need to re-derive or re-mint it.
  const calendarLinkRef = useRef<string>(window.location.href)

  // 2026-10-31, owner-reported ("Request not found" opening the saved
  // event's link from a browser not already signed into the matching
  // account) — this screen's link used to be window.location.href, the
  // authenticated /requests/[id]/respond page, which only resolves for a
  // browser already signed in as the matching Recipient. Now mints a real
  // /r/[token] link instead, via issue_request_link_as_recipient (migration
  // 085) — the same kind of durable, no-sign-in-required token the mailed
  // link already uses, just gated by Contact-email match (the signed-in
  // recipient's own) instead of owner match. Falls back to the old
  // page-URL behavior if the mint fails (e.g. offline) rather than
  // blocking Add to Calendar entirely.
  async function resolveCalendarLink(): Promise<string> {
    const fallback = window.location.href
    const { data: token, error } = await supabase.rpc('issue_request_link_as_recipient', {
      p_request_id: requestId,
    })
    if (error || !token) {
      console.warn('[add-to-calendar] issue_request_link_as_recipient failed, falling back to page URL:', error)
      return fallback
    }
    return `${window.location.origin}/r/${token}`
  }

  // 2026-10-16, first real-device Capacitor test — same native branch as
  // RequestResponseForm.tsx's identical handler; see
  // NativeCalendarPlugin.java's own header comment for why the alarm-offset
  // dialog is skipped entirely on native.
  async function handleAddToCalendar() {
    if (!data) return
    const link = await resolveCalendarLink()
    calendarLinkRef.current = link
    if (Capacitor.isNativePlatform()) {
      const fields = buildCalendarEventFields(data, link)
      NativeCalendar.addEvent({
        title: fields.title,
        description: fields.description,
        startMillis: fields.start.getTime(),
        endMillis: fields.end.getTime(),
        allDay: fields.allDay,
      }).catch((err) => {
        // Temporary diagnostic (2026-10-29) — see NativeCalendarPlugin.swift's
        // own first real-device iOS test. Remove once confirmed reliable.

        console.warn('[add-to-calendar] native addEvent failed:', err)
      })
      return
    }
    setCalendarDialogOpen(true)
  }

  // Link was already resolved to a real /r/[token] response link (or, on
  // mint failure, the old page-URL fallback) by handleAddToCalendar above,
  // before this dialog was ever opened.
  function performAddToCalendarDownload(alarms: IcsAlarmOffset[]) {
    if (!data) return
    const link = calendarLinkRef.current
    // omitMethod (2026-09-16, owner-reported) — see buildIcsContent's own
    // header comment in ics.ts: METHOD:PUBLISH (needed for the *emailed*
    // .ics) silently fails to add on Android when opened from a local
    // download instead.
    const content = buildIcsContent(data, link, { omitMethod: true, alarms })
    const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'would-you-please-request.ics'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  // Goes to Main Screen directly, not router.back() — changed 2026-11-10.
  // Owner-reported: "after the response is sent, the screen has nowhere to
  // go... the only screens available are the two footer buttons and a
  // return to this screen." Unlike Request Detail/ToDo Detail/Contact
  // Detail, which are reliably reached by clicking a row inside the app
  // (so router.back() has real history to return to), this screen is at
  // least as often reached by a signed-in account holder clicking a
  // "Open Request..." link straight out of an email or text message —
  // opening fresh, with no in-app history at all, so router.back() had
  // nowhere to go and silently did nothing, stranding them on this same
  // screen. Always navigating to '/' trades away restoring Main Screen's
  // exact scroll position for the in-app-click case, in exchange for this
  // button always actually working regardless of how the screen was
  // reached — judged the better trade for a screen this reachable from
  // outside the app. The anonymous /r/[token] path (RequestResponseForm.tsx)
  // has no Cancel button at all for the identical reason (removed
  // 2026-08-20) — this is the signed-in account holder's own equivalent
  // fix.
  function handleCancel() {
    router.push('/')
  }

  // "Archive this Request" (owner, 2026-09-16) — a standalone one-click
  // archive from the Detail screen itself, shown only once the Request is
  // Done (rendered inside ConversionBanner.tsx, to the left of its own
  // "Create a ToDo from this Request" button). Uses archive_received_request
  // (migration 028), the same RPC Archive's own Archive action already calls
  // for a signed-in recipient's own copy — RLS is owner-only on requests, so
  // this can never be a plain client .update() from this side. Navigates
  // to Main Screen on success, same as Close/Cancel (2026-11-10 — see
  // handleCancel's own comment for why this no longer uses router.back()).
  async function handleArchiveThis() {
    setArchiving(true)
    setArchiveError(null)
    const { error: archiveRpcError } = await supabase.rpc('archive_received_request', {
      p_request_id: requestId,
    })
    setArchiving(false)
    if (archiveRpcError) {
      setArchiveError(archiveRpcError.message)
      return
    }
    router.push('/')
  }

  if (loading) {
    return (
      <div className="frame-none">
        <div className="app">
          <WypHeader />
          <div className="subempty">Loading…</div>
        </div>
      </div>
    )
  }

  if (loadError || !data) {
    return (
      <div className="frame-none">
        <div className="app">
          <WypHeader />
          <div className="subempty">{loadError ?? 'Request not found.'}</div>
        </div>
      </div>
    )
  }

  // Barnaby mascot state (2026-12-19 rollout; precedence corrected
  // 2026-12-25, owner-reported) — same precedence as RequestDetailForm.tsx's
  // own: Repeat wins over Done (a repeating Request that's marked Done is
  // still an active series — generation runs off Due Date, never Done
  // Date), then Overdue, then "no Due Date yet" reads as Neutral, else
  // Open. Reuses the identical overdue check the Due: metarow already uses
  // (line ~1248).
  const barnabyIsOverdue = receivedArchivedAt === null && doneDate.trim() === '' && !!data.due_date && data.due_date < todayISODate()
  const barnabyState: BarnabyState =
    data.repeat_rule
      ? 'repeating'
      : doneDate.trim() !== ''
        ? 'completed'
        : barnabyIsOverdue
          ? 'overdue'
          : !data.due_date
            ? 'neutral'
            : 'open'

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
          <BarnabyIcon state={barnabyState} itemType="Request" role="received" screen="item-detail" hasItem size={56} placement="right" />
          <span className="glabel">Response Detail</span>
          <span className="bandcluster">
            <button className="btn" type="submit" form="response-detail-form" disabled={sending || (!hasChanges && !contentChanged)}>
              {sending ? 'Sending…' : remindersOnlyChanged ? 'Save' : 'Send'}
            </button>
            <button className="btn-secondary" type="button" onClick={handleCancel} disabled={sending}>
              {/* Close once Send has succeeded (2026-08-23, owner-reported)
                  — hasChanges alone doesn't reset after a successful Send
                  (the dirty-check snapshot is taken once on load, not
                  re-taken post-Send), so a Response that had, say, its Done
                  Date changed before Send kept reading "Cancel" even once
                  that change was already saved. There's nothing left to
                  cancel at that point. */}
              {sendConfirmed || !hasChanges ? 'Close' : 'Cancel'}
            </button>
          </span>
        </div>

        {/* Owner-reported, 2026-09-21 — gated on !hasChanges && !contentChanged
            too, not sendConfirmed alone: clearing Done Date (or any other
            further edit) after a successful Send left this banner claiming
            "saved" while real unsent changes sat pending. */}
        {sendConfirmed && !hasChanges && !contentChanged && (
          <div className="noticeband">
            {receiptConfirmed && !sentHadRealChanges ? (
              <b>Receipt confirmation sent.</b>
            ) : receiptConfirmed ? (
              <><b>Receipt confirmation sent</b> and your update has been recorded.</>
            ) : (
              <><b>Response saved.</b> Your update has been recorded.</>
            )}
          </div>
        )}

        {/* Receipt Confirmation (migration 072, 2026-09-25) — supersedes the
            2026-09-25 checkbox: Jim, after using the feature, concluded
            simply opening this screen should confirm receipt automatically,
            same as viewing the emailed /r/[token] link already does — "in
            both cases, 'looking' at the Request is a receipt confirmation."
            get_received_request now sets receipt_confirmed_at as a side
            effect of every read (no query-param trigger needed here, unlike
            the mailed-link path — there's no equivalent "did they click a
            specific link" signal, so every visit counts). Same
            `.noticeband` wording/placement as RequestResponseForm.tsx's
            identical banner. */}
        {receiptConfirmed && !sendConfirmed && (
          <div className="noticeband"><b>Receipt confirmed.</b> Make other changes if desired, and then Send.</div>
        )}

        <div className="scroll">
          <form id="response-detail-form" onSubmit={handleSend} noValidate>

            {/* Hidden when cameFromCalendar — see RequestResponseForm.tsx's
                identical block and @/lib/ics's cameFromCalendarLink comment. */}
            {!cameFromCalendar && (
              <div className="panelact panelact-top">
                <button className="btn" type="button" onClick={handleAddToCalendar}>
                  Add to Calendar
                </button>
              </div>
            )}
            <div className="meta">
              <div className="metarow"><span className="mlabel">Created:</span><span className="mval">{formatLongDateTime(data.created_at)}</span></div>
              <div className="metarow"><span className="mlabel">From:</span><span className="mval">{data.owner_name ?? '—'}</span></div>
              <div className="metarow">
                <span className="mlabel">Due:</span>
                <span className="mval">
                  {/* Overdue (not Done, Due Date passed) shows red/bold, same
                      treatment as Request Detail's Due Date (2026-11-25). */}
                  <span className={!data.done_date && data.due_date && data.due_date < todayISODate() ? 'overdue-date' : undefined}>
                    {data.due_date ? formatLongDate(data.due_date) : '—'}
                    {/* Due Time suffix — only when the issuer has Due/Done Time
                        turned on (migration 019/020, 2026-08-13). See
                        RequestResponseForm.tsx's identical gate. */}
                    {data.owner_request_time_enabled && data.due_time && (
                      <>&nbsp;&nbsp;{formatTime12h(data.due_time)}</>
                    )}
                  </span>
                  {/* Repeat footnote marker — see RequestResponseForm.tsx's
                      identical addition for the full reasoning. */}
                  {data.repeat_rule && (
                    <sup className="repeatmark" aria-hidden="true">*</sup>
                  )}
                </span>
              </div>
            </div>

            {/* Reminders until Done banner (migration 036/037,
                2026-08-19/20) — new capability, owner's own design
                (mirrored onto Request Detail/Request Response too): the
                recipient can now opt out of the shared day-before Reminder
                and/or the recurring Overdue notices for this Request. Own
                full-width row below .meta, not beside it — see
                RequestDetailForm.tsx's identical comment on the
                2026-08-10 .metatop/.metacol wrap precedent this avoids. */}
            {data.owner_request_reminders_enabled && reminderBanner()}

            <div className="seclabel">Request Description</div>
            <div className="respdesc">
              <Linkified text={data.description} />
            </div>

            <div className="grabber" aria-hidden="true"></div>

            {/* Relabeled "Done, Send," 2026-11-10 — see RequestResponseForm.
                tsx's identical fix: clicking it now actually sends in the
                same click, rather than only filling the fields below and
                leaving Send as a separate second step. */}
            <div className="donerow">
              <span className="donenote">
                {/* Revised 2026-09-21 — see RequestResponseForm.tsx's
                    identical comment; this screen mirrors that one's
                    donerow verbatim, reusing hasChanges/contentChanged
                    (already gating Send's own disabled state above) instead
                    of a separate flag. */}
                {doneDate.trim() === '' ? (
                  <><b>Note:</b> For a quick response, click Done, Send.</>
                ) : !hasChanges && !contentChanged ? (
                  'This Request is reported as completed.'
                ) : doneChangedSinceLastSend ? (
                  'Click Send to report this Request completed.'
                ) : (
                  'Click Send to report changes.'
                )}
              </span>
              <button
                className="btn"
                type="button"
                onClick={handleQuickDone}
                disabled={doneDate.trim() !== '' || sending}
              >
                {sending ? 'Sending…' : 'Done, Send'}
              </button>
            </div>

            {/* Done Date/Done Time — redesigned 2026-10-08 (real iPhone
                WebKit rendering bug, see RequestResponseForm.tsx's own
                identical comment). DateTimeField.tsx collapses to Done Date
                alone when the issuer has Due/Done Time turned off
                (timeEnabled), and renders Time as an opt-in "+ Add Time"
                link otherwise rather than a side-by-side pair. */}
            <div style={{ padding: '0 var(--pad)' }}>
              <DateTimeField
                idPrefix="dnd"
                dateLabel="Done Date"
                timeLabel="Done Time"
                dateValue={doneDate}
                onDateChange={setDoneDate}
                timeValue={doneTime}
                onTimeChange={setDoneTime}
                timeEnabled={data.owner_request_time_enabled}
                dateInputRef={doneDateRef}
                dateClassExtra={isDoneLate(data.due_date, doneDate) ? 'overdue-date' : ''}
              />
            </div>

            {/* Un-archive-on-clear advisory (owner request, 2026-08-17) —
                only shows when this Request was loaded already archived
                (in the recipient's own Archive, independent of the
                owner's) AND Done Date is currently empty (about to be
                cleared on Save/Send). migration 032's
                set_response_done_as_recipient does the actual clearing
                server-side. */}
            {receivedArchivedAt !== null && doneDate.trim() === '' && (
              <p className="subnote" style={{ padding: '0 var(--pad)' }}>
                This Request will be returned to active status and will appear in your lists again once saved.
              </p>
            )}

            {/* Simplified empty-state row (§6.32, 2026-08-11): with no
                entries, a single .frow — .actlabel + Add Dialog — replaces
                the old always-shown .panelfull/.panel with its "No Dialog
                entries yet." placeholder text. No .form/.fgroup wrapper on
                this screen, so the empty row needs its own var(--pad),
                matching .panelact's own convention. */}
            {sortedDialog.length === 0 ? (
              <div className="frow" style={{ padding: '0 var(--pad)', marginBottom: 12 }}>
                <span className="actlabel">
                  Questions, Answers, Comments <span className="subnote">(optional)</span>
                </span>
                <button className="btn" type="button" onClick={openDialogModal}>
                  Add Dialog
                </button>
              </div>
            ) : (
              <>
                <div className="panelact">
                  <button className="btn" type="button" onClick={openDialogModal}>
                    Add Dialog
                  </button>
                </div>
                <div className="panelfull">
                  <div className="panel">
                    <div className="panelhead">Dialog (Questions, Answers, Comments)</div>
                    {sortedDialog.map((e) => {
                      const kindLabel = e.kind === 'question' ? 'Question' : e.kind === 'answer' ? 'Answer' : 'Comment'
                      const q = e.kind === 'answer' && e.replies_to_id != null ? questionById(e.replies_to_id) : null
                      return (
                        <div className="dlg" key={e.id}>
                          <span className="dlgdate">{formatMDYFromTimestamp(e.created_at)}</span>{' '}
                          <span className="dlgkind">{kindLabel}</span> <span className="dlgwho">({e.who})</span>
                          {e.kind === 'answer' ? (
                            <>
                              {q && <span className="dlgre">Re: {truncate(q.body)}</span>}
                              <span className="dlgbody">
                                <Linkified text={e.body} />
                              </span>
                            </>
                          ) : (
                            <>
                              {' '}
                              <Linkified text={e.body} />
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </>
            )}

            {/* Attachments now shown regardless of the issuer's tier
                (2026-08-27) — see RequestResponseForm.tsx's identical
                change for the full reasoning. extraNote reads owner_tier
                (the Request's issuer, never this viewer's own tier). Real
                Add/list/delete via AttachmentsPanel as of Week 5 Priority 3
                (2026-08-14) — this signed-in recipient can delete their own
                uploads (unlike the anonymous Request Response screen),
                never the owner's. */}
            <AttachmentsPanel
              requestId={requestId}
              mode="file"
              canAdd={true}
              extraNote={data.owner_tier !== 'subscriber' ? '100 MB total' : null}
              authToken={authToken}
              recipientToken={null}
              isOwner={false}
              currentUserId={currentUserId}
              ownerLabel="You"
              standalone
              onContentChange={(count) => {
                setContentChanged(true)
                setAttachmentsChanged(true)
                setLiveAttachmentCount(count)
              }}
            />

            {sendError && (
              <p className="ferror" role="alert" style={{ margin: '0 var(--pad) 12px' }}>
                {sendError}
              </p>
            )}

            {/* Repeat footnote — see RequestResponseForm.tsx's identical
                addition, including Jim's own "at the bottom, not above
                Dialog" placement correction. */}
            {data.repeat_rule && data.due_date && (
              <p className="subnote" style={{ margin: '0 var(--pad) 12px' }}>
                * This Request — {describeRepeat(data.repeat_rule, data.due_date)}.
              </p>
            )}

            {/* Request-to-ToDo conversion (2026-08-26) — this direction
                only; a signed-in recipient has no ToDo of their own to
                convert back the other way from this screen. See
                ConversionBanner.tsx's own header comment. sourceType is
                'recipient': Continue's Done/Archive side effect (if any)
                goes through set_response_done_as_recipient/
                archive_received_request, the same RPCs this screen's own
                quick-Done band and Archive already use — never a plain
                table update, which RLS would refuse from this side
                anyway. */}
            {/* Wrapped in the same per-element style={{ padding: '0
                var(--pad)' }} convention every other control on this
                screen already uses (this screen's own <form> has no
                shared .form wrapper class, unlike Request Detail's) —
                owner-reported, 2026-09-25: without it, ConversionBanner's
                own .fieldact right-aligned button sat flush against the
                screen's outer edge instead of matching every other
                button's inset. */}
            <div style={{ padding: '0 var(--pad)' }}>
            <ConversionBanner
              direction="request-to-todo"
              sourceType="recipient"
              sourceId={requestId}
              isDone={doneDate.trim() !== ''}
              description={data.description}
              categoryName={null}
              categoriesEnabled={false}
              dueDate={data.due_date}
              dialogEntries={dialogList.map((e) => ({
                id: e.id,
                kind: e.kind,
                body: e.body,
                who: e.who,
                repliesToId: e.replies_to_id,
              }))}
              attachmentCount={liveAttachmentCount}
              canCopyAttachments={viewerTier === 'subscriber'}
              archiveAction={
                receivedArchivedAt === null
                  ? { label: 'Archive', busy: archiving, onArchive: handleArchiveThis, error: archiveError }
                  : undefined
              }
            />
            </div>
          </form>
        </div>

        <AppFooter tier={viewerTier} />

        {dialogModalOpen && (
          <>
            <div className="scrim" onClick={() => setDialogModalOpen(false)} />
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="adddlg-title">
              <div className="modalhead">
                <p className="modal-title" id="adddlg-title">
                  Add Dialog
                </p>
                <div className="modalacts">
                  <button className="btn-secondary" type="button" onClick={() => setDialogModalOpen(false)} disabled={dialogSaving}>
                    Cancel
                  </button>
                  <button className="btn" type="button" onClick={handleDialogModalSave} disabled={dialogSaving}>
                    {dialogSaving ? 'Saving…' : 'Save'}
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
                    onClick={() => selectKind('question')}
                  >
                    Question
                  </button>
                  <button
                    className={`chip${dialogModalKind === 'answer' ? ' selected' : ''}${openQuestions.length === 0 ? ' is-locked' : ''}`}
                    type="button"
                    aria-pressed={dialogModalKind === 'answer'}
                    aria-disabled={openQuestions.length === 0}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectKind('answer')}
                  >
                    Answer
                  </button>
                  <button
                    className={`chip${dialogModalKind === 'comment' ? ' selected' : ''}`}
                    type="button"
                    aria-pressed={dialogModalKind === 'comment'}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectKind('comment')}
                  >
                    Comment
                  </button>
                </div>
              </div>

              {dialogModalKind === 'answer' && openQuestions.length > 0 && (
                <div>
                  <span className="flabel">
                    Which Question?
                    {openQuestions.length === 1 && (
                      <span className="subnote"> (The only question is selected below.)</span>
                    )}
                  </span>
                  <div className="qpicker" role="radiogroup" aria-label="Which Question this Answer responds to">
                    {openQuestions.map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        className={`lookup-item${dialogSelectedQuestionId === q.id ? ' selected' : ''}`}
                        role="radio"
                        aria-checked={dialogSelectedQuestionId === q.id}
                        onClick={() => setDialogSelectedQuestionId(q.id)}
                      >
                        <span className="dlgwho">({q.who})</span> {truncate(q.body)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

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
                  {data.owner_tier === 'subscriber' && dialogDictation.supported && (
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

        <AddToCalendarAlarmsDialog
          open={calendarDialogOpen}
          onCancel={() => setCalendarDialogOpen(false)}
          onConfirm={(alarms) => {
            setCalendarDialogOpen(false)
            performAddToCalendarDownload(alarms)
          }}
          hasDueTime={!!data?.due_time}
          reminderSummary={calendarReminderSummaryText()}
        />
      </div>

      {/* Single-item print (2026-08-18) — brings this screen up to the same
          .print-report/.prow shape RequestDetailForm.tsx already uses (that
          screen is the confirmed reference — "Request Detail uses the new
          format," owner). "From" replaces "To" (this is the recipient's own
          view of who sent it); Due/Done Time gated by the issuer's own
          owner_request_time_enabled, never this viewer's own account
          setting — same Entitlements rule CLAUDE.md's Database section
          already states (rights on a Request come from its issuer). No
          sort-arrow header row — nothing to sort with only one record, same
          as every other single-item print in this app. */}
      {showPrint && (
        <div className="print-report">
          <div className="ptitle">Response Detail</div>
          <div className="pcolbar detail3">
            <span className="namecell">
              <span className="c-nm">From</span>
              <span className="c-desc">Description</span>
            </span>
            <span className="c-due">Due</span>
            <span className="c-dn">Done</span>
          </div>
          <div className="prows">
            {(() => {
              const status = doneDate
                ? 'done'
                : data.due_date && data.due_date < todayISODate()
                  ? 'overdue'
                  : 'open'
              return (
                <div className={`prow${status === 'overdue' ? ' overdue' : ''}${status === 'done' ? ' done' : ''}`}>
                  <div className="pr1 detail3">
                    <span className="pnm">{data.owner_name || '—'}</span>
                    <span className="pdue">
                      {formatMDYSlash(data.due_date)}
                      {data.owner_request_time_enabled && data.due_time && (
                        <span className="ptime">{'  '}{formatTime12h(data.due_time)}</span>
                      )}
                    </span>
                    <span className={`pdn${isDoneLate(data.due_date, doneDate) ? ' late' : ''}`}>
                      {formatMDYSlash(doneDate || null)}
                      {data.owner_request_time_enabled && doneTime && (
                        <span className="ptime">{'  '}{formatTime12h(doneTime)}</span>
                      )}
                    </span>
                  </div>
                  <div className="pr2">
                    <span className="pdesc">{data.description}</span>
                  </div>
                  <PrintDialogList entries={dialogList} />
                  <PrintAttachmentList entries={printAttachments} />
                </div>
              )
            })()}
          </div>
        </div>
      )}
    </div>
  )
}
