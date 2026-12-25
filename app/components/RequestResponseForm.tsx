'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'

import WypHeader from './WypHeader'
import AppFooter from './AppFooter'
import AttachmentsPanel from './AttachmentsPanel'
import DateTimeField from './DateTimeField'
import Linkified from './Linkified'
import AddToCalendarAlarmsDialog from './AddToCalendarAlarmsDialog'
import BarnabyIcon, { type BarnabyState } from './BarnabyIcon'
import { Capacitor } from '@capacitor/core'
import { supabase } from '@/lib/supabaseClient'
import { buildCalendarEventFields, buildIcsContent, cameFromCalendarLink, todayISODate, truncate, type IcsAlarmOffset } from '@/lib/ics'
import { isReminderEligible, type RecipientAccountStatus } from '@/lib/email'
import { type RepeatRule, describeRepeat } from '@/lib/repeatRule'
import { useSpeechDictation } from '@/lib/useSpeechDictation'
import { isDoneLate } from '@/lib/lateDone'
import { isAndroidDevice, isIOSDevice, printWithExpandedWindow } from '@/lib/platform'
import NativeCalendar from '@/lib/nativeCalendar'

/**
 * Request Response (§9.3) — converted from
 * design/screens/WYP_respond_to_request_palette1.html. This is the ONE
 * screen in the app an anonymous, unauthenticated visitor reaches: the
 * recipient of a Request, following the secure link mailed/texted to them.
 * No `RequireAuth` wrapper — see app/r/[token]/page.tsx.
 *
 * All data in and out goes through the three `SECURITY DEFINER` functions
 * from migrations 008/009 — never a raw `select`/`update`/`insert` on
 * `requests`/`dialog`, since there is deliberately no `anon` policy on
 * those tables (CLAUDE.md's Database section: "a client-supplied WHERE
 * clause is not a permission check"):
 *   - get_request_by_token   — read (multi-use, logs an 'events' row every call)
 *   - set_response_done_by_token — write Done Date/Done Time
 *   - add_dialog_by_token    — write a Dialog entry, `who` resolved server-side
 *     from the Request's own Contact, never supplied by the client. Recipient
 *     name collection was explicitly rejected — "the response needs to be as
 *     frictionless as possible" — so there is nothing to ask for up front.
 *
 * Category is never fetched or rendered anywhere on this screen — PRD §2.3:
 * Category is a sender-side-only organizing label, never shown to the
 * recipient. migration 009 exists specifically because an earlier draft of
 * get_request_by_token violated this by including category_name; caught and
 * corrected before that migration was ever run.
 *
 * Done Date/Done Time are optional here (no required-field validation blocks
 * Send) even though Request Detail's own .req styling treats them as
 * required in some states — the mockup's static "req" borders describe a
 * demo snapshot, not a universal rule, and an anonymous recipient should
 * always be able to respond with Dialog alone.
 *
 * Reminders until Done banner (§6.41 PROPOSED, migration 037, 2026-08-20;
 * extended to three checkboxes with "Day of," migration 042, 2026-08-22) —
 * see RequestDetailForm.tsx's/ResponseDetailForm.tsx's identical file-header
 * paragraphs for the full reasoning. Same three-checkbox banner here: "Day
 * before" (renamed from "Morning before," reminder_enabled), "Day of"
 * (reminder_day_of_enabled), and "Day after" (renamed from "Daily
 * thereafter," migration 043, 2026-08-22 — see that migration's own header
 * comment; overdue_reminder_enabled, column unchanged, meaning simplified
 * from a recurring cron nudge to a single send the calendar day after Due
 * Date — Jim's own spam-complaint concern). "Day before" is greyed out
 * once reminder_sent_at is set, on top of the existing eligibility check.
 */

type Kind = 'question' | 'answer' | 'comment'

// See CreateRequestForm.tsx's identical constant for the full reasoning
// (globals.css's ftextarea-plain/.charcount comment; owner request
// 2026-08-16 to drop the floating label on scrollable text boxes and cap
// Dialog Text to 500, matching Description).
const DIALOG_MAX = 500

// Voice dictation for Dialog Text (2026-08-20) — same Web-Speech-API
// pattern as CreateRequestForm.tsx's own Description dictation, extended
// here per the owner's request. This screen has no editable Description
// (read-only issuer content), so Dialog Text is the only field that needs
// it. Gated on the Request's own issuer tier (data.owner_tier), never this
// anonymous visitor's own tier (which doesn't exist) — see CLAUDE.md's
// Entitlements section: rights on a Request come from its issuer, never
// from whoever is reading it. Duplicated per this codebase's established
// per-file convention.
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

type ResponsePayload = {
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
  // issuer's own request_reminders_enabled. See ResponseDetailForm.tsx's
  // identical addition for the full reasoning.
  owner_request_reminders_enabled: boolean
  // Reminder opt-out (migration 036, 2026-08-19) — the single shared
  // requests.reminder_enabled column (migration 031), now readable and
  // writable from this anonymous token path too, not just the owner's own
  // Create Request/Request Detail. See ResponseDetailForm.tsx's identical
  // comment for the full reasoning.
  reminder_enabled: boolean
  // Reminders until Done banner (migration 037, 2026-08-20) — see
  // ResponseDetailForm.tsx's identical addition for the full reasoning.
  overdue_reminder_enabled: boolean
  reminder_sent_at: string | null
  // "Day of" (migration 042, 2026-08-22) — a third, independent
  // Reminders-until-Done checkbox; see ResponseDetailForm.tsx's identical
  // reasoning.
  reminder_day_of_enabled: boolean
  reminder_day_of_sent_at: string | null
  // "Minutes before" (migration 077/078, 2026-10-09) — a fourth,
  // independent Reminders-until-Done checkbox; see ResponseDetailForm.tsx's
  // identical reasoning.
  reminder_minutes_before_enabled: boolean
  reminder_minutes_before_value: number | null
  reminder_minutes_before_sent_at: string | null
  // Repeat, read-only recipient footnote (Jim's own design, 2026-08-21,
  // migration 039). Never editable here — only Request Detail's/ToDo
  // Detail's own RepeatControl on the owner's side can set or change it.
  repeat_rule: RepeatRule | null
  // Receipt Confirmation (migration 069, 2026-09-24, owner's own PDF spec).
  // receipt_confirmed_at is set server-side by get_request_by_token itself
  // as a side effect of this very load, when wantsReceiptConfirm is true —
  // see the load effect below. receipt_confirmation_requested is read only
  // to decide whether ?confirm=1 could ever do anything (it's a no-op
  // otherwise), never rendered directly.
  receipt_confirmation_requested: boolean
  receipt_confirmed_at: string | null
  contact_name: string | null
  // Recipient account status (migration 080, 2026-10-15) — lets the
  // "Create your own Free Account" promo below hide itself for a visitor
  // who already has a WYP account, reusing get_account_status_by_email()
  // (migration 076, already proven for the equivalent email-footer
  // decision) rather than pitching a signup they don't need.
  recipient_account_status: RecipientAccountStatus
  dialog: DialogEntry[]
}

// See CreateRequestForm.tsx's identical constant/comment.
const MINUTES_BEFORE_OPTIONS = Array.from({ length: 25 }, (_, i) => i * 5)

// formatMDYFromTimestamp (2026-09-02, owner-reported: Dialog entries showing
// tomorrow's date) — for a real timestamptz like dialog.created_at. Slicing
// the ISO string's first 10 characters (correct for a date-only column with
// no time/zone to misread) reads a timestamptz's UTC calendar date, which
// has already rolled to the next day whenever local time is evening or
// later in a negative-UTC-offset zone. new Date(value)'s getFullYear/
// getMonth/getDate are local-time-based, so they read the correct calendar
// day for the viewer.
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
// 24-hour) — 2026-09-14, owner-reported: quick-Done filled Done Date but
// left Done Time blank on a Request whose owner has Due/Done Time enabled,
// which read as broken rather than deliberate. Duplicated per component,
// same short-helper convention as todayISODate/formatMDY.
function currentTimeHHMM(): string {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// todayISODate, truncate, and the full .ics builder (buildIcsContent et al.,
// including ICS_DEFAULT_DUE_TIME/ICS_DURATION_MINUTES) moved to
// app/src/lib/ics.ts, 2026-08-11 — see that file's own header comment for
// why this earned an exception to the app's usual no-shared-lib convention
// (ResponseDetailForm.tsx needed the identical logic verbatim).

export default function RequestResponseForm() {
  const params = useParams<{ token: string }>()
  const token = params.token
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [data, setData] = useState<ResponsePayload | null>(null)

  // isSignedIn (2026-11-10) — this screen's own /r/[token] link is the same
  // one sent to every recipient regardless of account status, so an
  // "account holder" and a genuinely anonymous visitor land here
  // identically — there was never a second, account-holder-specific
  // screen reached by clicking this link (ResponseDetailForm.tsx is a
  // different route, only ever reached via Main Screen's own Received
  // list). Owner-reported: "For an account holder, could an enter key take
  // the user to the main screen... Of course if the recipient was not an
  // account holder, the normal 'have to kill the screen' would apply" —
  // this is the signal that distinguishes the two cases on this one
  // screen. A plain getSession() check (not getCurrentUser() — no
  // trust-sensitive write depends on this, only whether to show a
  // navigation convenience), since this screen never requires a session
  // for anything else it does.
  const [isSignedIn, setIsSignedIn] = useState(false)

  const [doneDate, setDoneDate] = useState('')
  const [doneTime, setDoneTime] = useState('')

  // Change-notification email to the owner (2026-09-02) — see
  // RequestDetailForm.tsx's identical addition for the full reasoning. This
  // screen never had a hasChanges/Cancel-button snapshot at all (removed
  // outright 2026-08-20, having no purpose for an anonymous visitor with no
  // prior history entry to return to), so initialFormRef exists here purely
  // to feed computeChangedFieldLabels below, not any button-disabled state.
  // The three reminder booleans were added 2026-09-04 for a second, narrower
  // purpose — remindersOnlyChanged below, which only swaps the Send button's
  // label to "Save"; this screen still has no disabled-gating at all.
  const initialFormRef = useRef<{
    doneDate: string
    doneTime: string
    reminderEnabled: boolean
    reminderDayOfEnabled: boolean
    overdueReminderEnabled: boolean
    reminderMinutesBeforeEnabled: boolean
    reminderMinutesBeforeValue: number
  } | null>(null)
  const [dialogChanged, setDialogChanged] = useState(false)
  const [attachmentsChanged, setAttachmentsChanged] = useState(false)

  // Send-button dirty-gating's own snapshot — see hasUnsentChanges' comment
  // below. Null until the first successful Send this visit; re-taken every
  // time handleSend succeeds.
  const sentSnapshotRef = useRef<{
    doneDate: string
    doneTime: string
    reminderEnabled: boolean
    reminderDayOfEnabled: boolean
    overdueReminderEnabled: boolean
    reminderMinutesBeforeEnabled: boolean
    reminderMinutesBeforeValue: number
  } | null>(null)


  // Reminder checkbox (migration 036, 2026-08-19) — same shared column,
  // same plain checked=on .checkrow component as Request Detail/Response
  // Detail's own; loaded from data.reminder_enabled, written on Send via
  // set_response_done_by_token's new p_reminder_enabled argument.
  const [reminderEnabled, setReminderEnabled] = useState(true)
  // "Day of" (migration 042, 2026-08-22) — a third, independent Reminders-
  // until-Done checkbox; see ResponseDetailForm.tsx's identical reasoning.
  const [reminderDayOfEnabled, setReminderDayOfEnabled] = useState(false)
  // "Day after" opt-out (renamed from "Daily thereafter," migration 043,
  // 2026-08-22 — column unchanged, meaning simplified to a single send;
  // migration 037, 2026-08-20) — see ResponseDetailForm.tsx's identical
  // addition.
  const [overdueReminderEnabled, setOverdueReminderEnabled] = useState(true)
  const [reminderSentAt, setReminderSentAt] = useState<string | null>(null)
  const [reminderDayOfSentAt, setReminderDayOfSentAt] = useState<string | null>(null)
  // "Minutes before" (migration 077/078, 2026-10-09) — same editable,
  // recipient-facing opt-out shape as the three above.
  const [reminderMinutesBeforeEnabled, setReminderMinutesBeforeEnabled] = useState(false)
  const [reminderMinutesBeforeValue, setReminderMinutesBeforeValue] = useState(10)
  const [reminderMinutesBeforeSentAt, setReminderMinutesBeforeSentAt] = useState<string | null>(null)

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
  // sentHadRealChanges (2026-11-10) — Jim: the post-Send banner should say
  // explicitly when the Send was really just a Receipt Confirmation with
  // nothing else to it, vs. a real update. Set from the exact same
  // changedFieldLabels list handleSend already computes for the owner's own
  // change-notification email, so "real change" means the same thing in
  // both places — Done Date/Time, Dialog, Attachments; Reminder-toggle-only
  // changes don't count as a "real update" here either, matching that
  // email's own scoping.
  const [sentHadRealChanges, setSentHadRealChanges] = useState(false)

  // remindersOnlyChanged (2026-09-04, Jim's own note on the Responding to a
  // Request Help topic) — true when the visitor has touched one of the
  // three Reminder checkboxes but nothing else (Done Date/Time unchanged,
  // no new Dialog/Attachments). The band button reads "Save" instead of
  // "Send" in that case, matching ResponseDetailForm.tsx's identical
  // addition.
  const remindersOnlyChanged =
    initialFormRef.current !== null &&
    doneDate === initialFormRef.current.doneDate &&
    doneTime === initialFormRef.current.doneTime &&
    !dialogChanged &&
    !attachmentsChanged &&
    (reminderEnabled !== initialFormRef.current.reminderEnabled ||
      reminderDayOfEnabled !== initialFormRef.current.reminderDayOfEnabled ||
      overdueReminderEnabled !== initialFormRef.current.overdueReminderEnabled ||
      reminderMinutesBeforeEnabled !== initialFormRef.current.reminderMinutesBeforeEnabled ||
      reminderMinutesBeforeValue !== initialFormRef.current.reminderMinutesBeforeValue)

  // Send-button dirty-gating (2026-09-21, owner's own design) — this screen
  // never had any disabled-gating on Send before (see initialFormRef's own
  // comment history); sentSnapshotRef is null until the first successful
  // Send, so hasUnsentChanges reads true — and Send stays enabled — for
  // every visitor up through their first Send, same as today's always-
  // enabled behavior. handleSend re-takes this snapshot (and clears
  // dialogChanged/attachmentsChanged) right after a successful send, so
  // Send greys out with nothing left to report, and re-enables the moment
  // anything changes again — Done Date/Time, Dialog, Attachments, or any of
  // the three Reminder checkboxes. doneChangedSinceLastSend narrows the
  // donenote wording below: "report this Request completed" when Done
  // itself is the pending change, "report changes" for everything else.
  const doneChangedSinceLastSend =
    sentSnapshotRef.current === null ||
    doneDate !== sentSnapshotRef.current.doneDate ||
    doneTime !== sentSnapshotRef.current.doneTime
  const hasUnsentChanges =
    doneChangedSinceLastSend ||
    dialogChanged ||
    attachmentsChanged ||
    (sentSnapshotRef.current !== null &&
      (reminderEnabled !== sentSnapshotRef.current.reminderEnabled ||
        reminderDayOfEnabled !== sentSnapshotRef.current.reminderDayOfEnabled ||
        overdueReminderEnabled !== sentSnapshotRef.current.overdueReminderEnabled ||
        reminderMinutesBeforeEnabled !== sentSnapshotRef.current.reminderMinutesBeforeEnabled ||
        reminderMinutesBeforeValue !== sentSnapshotRef.current.reminderMinutesBeforeValue))

  // Receipt Confirmation (migration 069, 2026-09-24) — true once
  // receipt_confirmed_at is set, however it got that way (this visit's own
  // ?confirm=1, or an earlier visit). Drives the "Receipt confirmed."
  // banner below.
  const receiptConfirmed = !!data?.receipt_confirmed_at

  // Owner's ask, 2026-08-13 — see cameFromCalendarLink's own comment in
  // @/lib/ics: hide the Add to Calendar button when the visitor arrived by
  // clicking the event's own link from inside their calendar app, since
  // they already have it there. Read once, lazily, same
  // typeof-window-guarded pattern this app already uses for its
  // sessionStorage lazy initializers (see readStoredChip in MainScreen.tsx)
  // — window.location.search never changes after mount for this screen.
  const [cameFromCalendar] = useState(() =>
    typeof window === 'undefined' ? false : cameFromCalendarLink(window.location.search)
  )

  // Receipt Confirmation (migration 069, 2026-09-24) — the email's own
  // "Click to confirm receipt" button links here with ?confirm=1, read once
  // the same lazy way cameFromCalendar is above (this URL's query string
  // never changes after mount). Passed to get_request_by_token as
  // p_confirm_receipt; the actual confirming happens server-side, inside
  // that same read call — see the load effect below.
  const [wantsReceiptConfirm] = useState(() =>
    typeof window === 'undefined' ? false : new URLSearchParams(window.location.search).get('confirm') === '1'
  )

  useEffect(() => {
    let cancelled = false
    supabase.auth.getSession().then(({ data: sessionData }) => {
      if (!cancelled) setIsSignedIn(!!sessionData.session)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!token) return
    let cancelled = false

    async function load() {
      setLoading(true)
      setLoadError(null)

      const { data: rpcData, error: rpcError } = await supabase.rpc('get_request_by_token', {
        p_token: token,
        p_confirm_receipt: wantsReceiptConfirm,
      })

      if (cancelled) return

      if (rpcError || !rpcData) {
        // get_request_by_token returns one generic message for every failure
        // (not found / expired / revoked / deleted) so a bad guess can't be
        // distinguished from an expired link — shown to the visitor as-is.
        // Reworded 2026-09-02 (migration 049) so a recipient reads a dead
        // link as the sender's own action rather than the app being
        // unreliable — the fallback here only fires on a network-level
        // failure with no message at all, so it's kept in sync with the
        // SQL function's own wording rather than left stale.
        setLoadError(rpcError?.message ?? 'This link is no longer active. The sender has removed the Request it pointed to.')
        setLoading(false)
        return
      }

      const payload = rpcData as ResponsePayload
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
      setDialogList(payload.dialog ?? [])
      initialFormRef.current = {
        doneDate: payload.done_date ?? '',
        doneTime: payload.done_time ?? '',
        reminderEnabled: payload.reminder_enabled,
        reminderDayOfEnabled: payload.reminder_day_of_enabled,
        overdueReminderEnabled: payload.overdue_reminder_enabled,
        reminderMinutesBeforeEnabled: payload.reminder_minutes_before_enabled,
        reminderMinutesBeforeValue: payload.reminder_minutes_before_value ?? 10,
      }
      // Seeded when the Request arrives already Done, OR when receipt has
      // just been (or was already) confirmed — either way there's nothing
      // pending to Send yet. The Done case is the old alreadyDoneOnLoad
      // concept, folded into the same snapshot hasUnsentChanges compares
      // against; the receipt case is new (migration 069, 2026-09-24) — the
      // owner's own explicit requirement that clicking "Click to confirm
      // receipt" shouldn't also require a Send click. Left null otherwise,
      // so a fresh, never-yet-sent visitor still has an always-enabled Send
      // button (unchanged from before this screen had any dirty-gating at
      // all).
      if (payload.done_date || payload.receipt_confirmed_at) {
        sentSnapshotRef.current = {
          doneDate: payload.done_date ?? '',
          doneTime: payload.done_time ?? '',
          reminderEnabled: payload.reminder_enabled,
          reminderDayOfEnabled: payload.reminder_day_of_enabled,
          overdueReminderEnabled: payload.overdue_reminder_enabled,
          reminderMinutesBeforeEnabled: payload.reminder_minutes_before_enabled,
          reminderMinutesBeforeValue: payload.reminder_minutes_before_value ?? 10,
        }
      }
      setLoading(false)
    }

    load()
    return () => {
      cancelled = true
    }
  }, [token, wantsReceiptConfirm])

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

  // Owner-reported (2026-08-10): opening Add Dialog always defaulted to the
  // Question chip, even when every existing entry was itself an unanswered
  // Question — "it seems more appropriate to show the Answer chip as
  // selected if there are any questions in the dialog which have not been
  // answered yet." selectKind('answer') already knows how to pick the right
  // Question (or show the picker for more than one); this just changes
  // which chip starts selected.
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
    // Owner-reported (2026-08-10): the default chip on open gets focus in
    // Dialog Text (the textarea's own `autoFocus`), but clicking a
    // different chip afterward didn't move focus there too — `autoFocus`
    // only fires on mount, not on every re-render. This call is a no-op
    // during openDialogModal's own selectKind call (the textarea hasn't
    // mounted yet at that point, so the ref is still null and `autoFocus`
    // handles that case as before); it only does something on a later,
    // in-modal chip click, which is exactly the case that needed it.
    dialogTextRef.current?.focus()
  }

  async function handleDialogModalSave() {
    const body = dialogModalBody.trim()
    if (body === '') {
      // Owner-reported, 2026-08-10: after this error, the Dialog Text field
      // showed its full-size placeholder with no focus rather than the
      // usual floated-label/focused state — same underlying focus-
      // management gap as the chip-switch fix above, just on a different
      // trigger (Save-with-empty-body instead of a chip click).
      setDialogModalError('Enter Dialog Text or Cancel.')
      dialogTextRef.current?.focus()
      return
    }

    setDialogSaving(true)
    const { data: rpcData, error: rpcError } = await supabase.rpc('add_dialog_by_token', {
      p_token: token,
      p_kind: dialogModalKind,
      p_body: body,
      p_replies_to_id: dialogModalKind === 'answer' ? dialogSelectedQuestionId : null,
    })
    setDialogSaving(false)

    if (rpcError || !rpcData) {
      setDialogModalError(rpcError?.message ?? 'Could not save this Dialog entry.')
      return
    }

    // Append the RPC's returned {id, created_at, who} locally rather than
    // re-running get_request_by_token — a re-fetch here would log a second,
    // semantically wrong 'viewed' event for what was actually a write.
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
    setDialogChanged(true)
    setDialogModalOpen(false)
  }

  // Change-notification email to the owner (2026-09-02) — see
  // RequestDetailForm.tsx's identical addition for the full reasoning.
  // Excludes the Reminder checkboxes (this visitor's own opt-outs, not
  // meaningful to the owner) and Repeat (owner-only, not editable here).
  // effectiveDoneDate/effectiveDoneTime default to the live state so the
  // ordinary Send button's own call site needs no change; "Done, Send"
  // (handleQuickDone below) passes today's date/time explicitly instead,
  // since a setDoneDate/setDoneTime call a moment earlier in the same
  // click handler wouldn't be visible yet through the doneDate/doneTime
  // closures here.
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
  // (send-request-update-to-owner), verified by this visitor's own token,
  // never an Authorization header (there is no session on this path).
  async function sendChangeNotification(changedFieldLabels: string[]) {
    if (changedFieldLabels.length === 0) return
    try {
      await fetch('/api/email/send-request-update-to-owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, changedFields: changedFieldLabels }),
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
  // through set_response_done_by_token with the same Done Date/Time;
  // "Done, Send" just supplies today's date/time as explicit parameters
  // rather than reading doneDate/doneTime back out of state, since a
  // setDoneDate/setDoneTime call made moments earlier in the same handler
  // wouldn't be visible yet through those closures.
  async function performSend(effectiveDoneDate: string, effectiveDoneTime: string) {
    setSendError(null)
    setSendConfirmed(false)

    const changedFieldLabels = computeChangedFieldLabels(effectiveDoneDate, effectiveDoneTime)
    setSending(true)

    const { error: rpcError } = await supabase.rpc('set_response_done_by_token', {
      p_token: token,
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

    void sendChangeNotification(changedFieldLabels)

    // Re-take the dirty-gating snapshot now that this state has actually
    // been sent — see hasUnsentChanges' own comment above. Clearing
    // dialogChanged/attachmentsChanged too: those are one-way flags meant
    // to mean "changed since the last Send," not "changed since page load."
    sentSnapshotRef.current = {
      doneDate: effectiveDoneDate,
      doneTime: effectiveDoneTime,
      reminderEnabled,
      reminderDayOfEnabled,
      overdueReminderEnabled,
      reminderMinutesBeforeEnabled,
      reminderMinutesBeforeValue,
    }
    setDialogChanged(false)
    setAttachmentsChanged(false)

    setSentHadRealChanges(changedFieldLabels.length > 0)
    setSendConfirmed(true)

    // Auto-navigate away once sent, matching the ToDo screens' own Save
    // behavior (owner's own follow-up correction, 2026-11-10 — Send/
    // "Done, Send" previously just confirmed and left Close as a separate
    // click). Only for a signed-in visitor, who has a real Main Screen to
    // return to — same destination the Close button above already uses.
    // A genuinely anonymous visitor has no account and nothing to
    // navigate to; Close has never been offered to them either, so they
    // still just see the confirmation banner and stay.
    if (isSignedIn) {
      router.push('/')
    }
  }

  // Owner's ask (2026-08-10): mark a Request Done in as few keystrokes as
  // possible, without forcing Done/Add Dialog/Add Attachment into a
  // mutually-exclusive choice (a recipient may want more than one). Owner's
  // own flagged concern, 2026-08-10, resolved as he suggested: moving Add to
  // Calendar above the Date/From/Due block (below) pushes Done Date/Done
  // Time further down the screen, so scroll the just-filled Done Date field
  // into view rather than leaving it stranded below the fold.
  //
  // Also fills Done Time with the current time, 2026-09-14 (owner-reported:
  // a Request whose owner tracks Due/Done Time left Done Time blank after
  // clicking Done, which read as broken) — gated on
  // data.owner_request_time_enabled since that field doesn't even render
  // otherwise, and further narrowed to only when today (the Done Date this
  // click just set) equals the Due Date (owner's own follow-up correction):
  // "now" is only a meaningful Done Time when completion is actually
  // happening on the Due Date itself, not when marking an old or
  // early-relative-to-Due Request done later.
  //
  // Revised 2026-11-10 — "Done, Send" (owner's own relabel of the plain
  // "Done" button, matching the donenote's own long-standing "click Done
  // and Send" wording): this now actually sends, in the same click, rather
  // than only filling the local fields and leaving Send as a separate
  // second step. Passes today's date/time straight into performSend as
  // explicit parameters instead of reading doneDate/doneTime back out of
  // state — a setDoneDate/setDoneTime call a moment earlier in this same
  // handler wouldn't be visible yet through those closures.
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

  // 2026-10-16, first real-device Capacitor test — the .ics-Blob-download
  // path below has been unreliable on Android (see NativeCalendarPlugin.
  // java's own header comment); on native, go straight to a real calendar
  // event via Intent.ACTION_INSERT instead, skipping the alarm-offset
  // dialog entirely, since there's no way to pre-set those choices through
  // that Intent — the person can still add a reminder manually in their
  // own Calendar app before saving.
  function handleAddToCalendar() {
    if (!data) return
    if (Capacitor.isNativePlatform()) {
      const link = window.location.href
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

  // Owner's ask, 2026-11-20 — this screen's own visitor is a WYP
  // "non-account" recipient: an anonymous link-click with no app context,
  // so a browser download producing a file rather than a calendar entry is
  // a real surprise, not an obvious next step. Shown only here (passed as
  // AddToCalendarAlarmsDialog's own optional `guidance` prop below) — every
  // other caller of that dialog is a signed-in account holder who already
  // knows the drill. Tailored per-platform since "open your Downloads" means
  // a different place on each one; falls back to the desktop wording for
  // any UA that isn't recognized as iOS/Android. Deliberately doesn't
  // promise the app makes this "automatic" — only the installed native app
  // (Android APK sideload or the iOS TestFlight build) hands the event
  // straight to the device's own Calendar app via handleAddToCalendar's own
  // Capacitor.isNativePlatform() branch above; a Free Account used in an
  // ordinary browser tab gets this same download either way.
  function calendarSavingGuidance() {
    if (isIOSDevice()) {
      return (
        <>
          This saves a universal calendar file (.ics) — look for a download
          banner, or check the Files app&rsquo;s Downloads folder, then tap
          the file; it will offer to add the event to your Calendar app.
          Installing the Would You Please app lets this connect directly to
          your calendar instead.
        </>
      )
    }
    if (isAndroidDevice()) {
      return (
        <>
          This saves a universal calendar file (.ics) to your Downloads
          folder — tap the &ldquo;Download complete&rdquo; notification, or
          open it from your Files app, and your calendar app will offer to
          add the event. Installing the Would You Please app lets this
          connect directly to your calendar instead.
        </>
      )
    }
    return (
      <>
        This saves a universal calendar file (.ics) to your Downloads
        folder — opening it (usually a double-click) will offer to add the
        event to whatever calendar app you have set as default (Outlook,
        Apple Calendar, etc.).
      </>
    )
  }

  // Owner's ask, 2026-08-10 — see buildIcsContent above for the field
  // mapping and the boilerplate-text flag. The link is just this page's own
  // URL (the /r/[token] the recipient is already looking at), so there's
  // nothing to fetch — the whole file is built and downloaded locally.
  function performAddToCalendarDownload(alarms: IcsAlarmOffset[]) {
    if (!data) return
    const link = window.location.href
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

  // Reminder checkbox (migration 036, 2026-08-19) — same plain checked=on
  // .checkrow component as Request Detail/Response Detail's own; eligibility
  // mirrors those screens' rule (isReminderEligible on the Due Date). No
  // "select Contact/Due Date first" prerequisite here either — Due Date
  // isn't editable on this screen at all, it's whatever the owner already
  // set.
  const reminderIneligible = !isReminderEligible(data?.due_date ?? null)
  // "has been sent already" (owner, 2026-08-20) — see
  // ResponseDetailForm.tsx's identical addition; a second, independent
  // grey-out for "Day before" only.
  const reminderAlreadySent = reminderSentAt !== null
  const reminderDisabled = reminderIneligible || reminderAlreadySent
  const reminderTooltip = reminderIneligible
    ? data?.due_date
      ? 'A Reminder is not available due to the short lead time.'
      : 'A Reminder is not available without a Due Date.'
    : reminderAlreadySent
      ? 'The day-before Reminder has already been sent for this Request.'
      : undefined

  // "Day of" (migration 042, 2026-08-22) — no lead-time eligibility floor;
  // the only prereq is a Due Date, same as elsewhere on this screen.
  // dayOfAlreadySent mirrors reminderAlreadySent's own shape, keyed off the
  // independent reminder_day_of_sent_at column.
  const dayOfAlreadySent = reminderDayOfSentAt !== null
  const dayOfDisabled = !data?.due_date || dayOfAlreadySent
  const dayOfTooltip = !data?.due_date
    ? 'A Reminder is not available without a Due Date.'
    : dayOfAlreadySent
      ? 'The day-of Reminder has already been sent for this Request.'
      : undefined

  // "Day after" grey-out, 2026-08-22 — same addition as Request
  // Detail/Response Detail's identical fix: once Done Date holds a value,
  // there's nothing left to nudge about. No archived state on this
  // anonymous screen (Archive is an owner/signed-in-recipient concept), so
  // Done Date is the only gate here.
  const overdueReminderDisabled = doneDate.trim() !== ''
  const overdueReminderTooltip = overdueReminderDisabled
    ? 'This Request is already marked Done.'
    : undefined

  // "Minutes before" (migration 077/078, 2026-10-09) — needs Due Time as
  // well as Due Date (no exact moment to count back from otherwise); same
  // already-sent and Done grey-outs as the other three.
  const minutesBeforePrereqsMissing = !data?.due_date || !data?.due_time
  const minutesBeforeAlreadySent = reminderMinutesBeforeSentAt !== null
  const minutesBeforeDisabled = minutesBeforePrereqsMissing || minutesBeforeAlreadySent || doneDate.trim() !== ''
  const minutesBeforeTooltip =
    doneDate.trim() !== ''
      ? 'This Request is already marked Done.'
      : minutesBeforePrereqsMissing
        ? 'A Minutes-before Reminder needs a Due Date and Due Time.'
        : minutesBeforeAlreadySent
          ? 'The minutes-before Reminder has already been sent for this Request.'
          : undefined

  // Owner's ask, 2026-11-20 — "if the requestor had already set reminder
  // options, the calendar reminder dialog should show that, otherwise the
  // user may be surprised or unhappy about what subsequently occurs."
  // These Reminders-until-Done emails/texts are completely independent of
  // the calendar-app alarms AddToCalendarAlarmsDialog adds, and — since
  // migration 045 decoupled "Show Reminders" from whether sending actually
  // happens — they can still fire even when data.owner_request_reminders_
  // enabled is hiding reminderBanner() itself on this very screen. Reuses
  // the same *Disabled flags the banner's own checkboxes already compute
  // (reminderDisabled/dayOfDisabled/overdueReminderDisabled/
  // minutesBeforeDisabled), so an ineligible, already-sent, or Done
  // reminder is correctly left off rather than falsely promised.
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
          <div className="subempty">{loadError ?? 'This link is no longer active. The sender has removed the Request it pointed to.'}</div>
        </div>
      </div>
    )
  }

  // Barnaby mascot state (2026-12-19 rollout; precedence corrected
  // 2026-12-25, owner-reported) — same precedence as RequestDetailForm.tsx's
  // own: Repeat wins over Done (a repeating Request that's marked Done is
  // still an active series — generation runs off Due Date, never Done
  // Date). No archive check here (unlike Response Detail/Request Detail) —
  // this is the recipient's own anonymous-or-signed-in link, and archiving
  // is the owner's own Sent-view concept, never something this screen's
  // data carries.
  const barnabyIsOverdue = doneDate.trim() === '' && !!data.due_date && data.due_date < todayISODate()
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
      <div className="app">
        <WypHeader
          action={
            <button
              className="iconbtn"
              type="button"
              aria-label="Print Request"
              onClick={() => printWithExpandedWindow()}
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

        {/* Cancel removed, 2026-08-20 — owner: it had no useful purpose here
            ("all it does... is remove the banner"), and in his own
            experience he'd click it expecting it to close the browser tab,
            which it never could. Unlike every other Detail screen's Cancel
            (Request Detail/Response Detail/ToDo Detail), this screen never
            writes anything until Send, so there was never a saved value to
            revert to — the button's only real effect (dismissing
            sendConfirmed) wasn't worth keeping a control around for.

            Close added back, 2026-11-10, but only for a signed-in visitor
            with nothing left to send — owner-reported: "For an account
            holder, could an enter key take the user to the main screen -
            or maybe change the greyed 'Send' button (after being used) to
            a 'Close' button to go to the Main screen. Of course if the
            recipient was not an account holder, the normal 'have to kill
            the screen' would apply." This /r/[token] link is the one and
            only link ever sent to a recipient, account holder or not — an
            account holder reaches this exact screen too, not a different
            one, so whether a "go to Main Screen" destination makes sense
            depends on isSignedIn, not on which screen rendered. For a
            genuinely anonymous visitor (isSignedIn false), nothing changes
            — Send is still the band's only button, exactly as it was. */}
        <div className="band">
          <BarnabyIcon state={barnabyState} itemType="Request" role="received" screen="item-detail" hasItem size={56} placement="right" />
          <span className="glabel">Request Response</span>
          <span className="bandcluster">
            {isSignedIn && !hasUnsentChanges && !sending ? (
              <button className="btn" type="button" onClick={() => router.push('/')}>
                Close
              </button>
            ) : (
              <button className="btn" type="submit" form="request-response-form" disabled={sending || !hasUnsentChanges}>
                {sending ? 'Sending…' : remindersOnlyChanged ? 'Save' : 'Send'}
              </button>
            )}
          </span>
        </div>

        {/* "sent," not "saved" — same day, same report: this is the anonymous
            recipient's own confirmation after clicking Send, and "saved"
            undersold what actually happened (a write plus, when eligible,
            downstream Reminder/notification behavior keyed off it). */}
        {/* Owner-reported, 2026-09-21 — gated on !hasUnsentChanges too, not
            sendConfirmed alone: clearing Done Date (or any other further
            edit) after a successful Send left this banner claiming "sent"
            while real unsent changes sat pending. */}
        {/* Three-way wording (2026-11-10) — Jim: a generic "Response sent"
            undersold what actually happened when Receipt Confirmation was
            involved. receiptConfirmed is true regardless of whether it was
            confirmed this visit or earlier; sentHadRealChanges says whether
            the Send that just completed carried anything beyond that. */}
        {sendConfirmed && !hasUnsentChanges && (
          <div className="noticeband">
            {receiptConfirmed && !sentHadRealChanges ? (
              <b>Receipt confirmation sent.</b>
            ) : receiptConfirmed ? (
              <><b>Receipt confirmation sent</b> and your update has been recorded.</>
            ) : (
              <><b>Response sent.</b> Your update has been recorded.</>
            )}
          </div>
        )}

        {/* Receipt Confirmation (migration 069, 2026-09-24) — owner's own
            PDF spec: "the user should not need to additionally click the
            Send button." Shown whenever receipt has been confirmed and this
            visit hasn't already completed a real Send (sendConfirmed takes
            over once that happens). sentSnapshotRef was seeded above at
            load time whenever this was true, so Send already starts
            disabled — this banner just says why. */}
        {receiptConfirmed && !sendConfirmed && (
          <div className="noticeband"><b>Receipt confirmed.</b> Make other changes if desired, and then Send.</div>
        )}

        <div className="scroll">
          <form id="request-response-form" onSubmit={handleSend} noValidate>

            {/* Owner-reported, 2026-08-10, testing live on a narrow Android
                phone: pairing the Date/From/Due column with Add to Calendar
                beside it squeezed the column enough that "Monday, August 10,"
                wrapped before the year, and left unused space under the
                button and to the right of From/Due. Moved the button to its
                own row above (.panelact, the same pattern already used for
                Add Dialog/Add Attachment on this screen) so Date/From/Due get
                the full row width instead — chosen over reformatting the date
                string itself, which is the identical verbose weekday format
                used across Request Detail/ToDo Detail/Response Detail/Dialog
                Detail's own label:value date displays and would go out of
                step with those screens for a problem this layout change
                already solves. Costs one extra row of vertical space, same
                trade-off §6.26 already made. */}
            {/* Hidden entirely, not just disabled, when cameFromCalendar —
                the visitor already has this on their calendar (that's how
                they got here), so the row would just be dead space. See
                cameFromCalendarLink's comment in @/lib/ics. */}
            {!cameFromCalendar && (
              <div className="panelact panelact-top">
                {/* Was deliberately inert (Days 2-3 covered response
                    read/write only); .ics generation built 2026-08-10 — see
                    buildIcsContent/handleAddToCalendar above. */}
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
                        turned on (migration 019/020, 2026-08-13). Rights on a
                        Request come from its issuer, never the viewer — same
                        precedent as owner_tier/Attachments gating above. */}
                    {data.owner_request_time_enabled && data.due_time && (
                      <>&nbsp;&nbsp;{formatTime12h(data.due_time)}</>
                    )}
                  </span>
                  {/* Repeat footnote marker (Jim's own design, 2026-08-21) —
                      "an adjacent-top-right asterisk," pointing at the
                      read-only Repeat note near the bottom of this screen.
                      Read-only here — see the ResponsePayload comment above. */}
                  {data.repeat_rule && (
                    <sup className="repeatmark" aria-hidden="true">*</sup>
                  )}
                </span>
              </div>
            </div>

            {/* Reminders until Done banner (migration 036/037,
                2026-08-19/20) — new capability, owner's own design
                (mirrored onto Request Detail/Response Detail too): the
                recipient can now opt out of the shared day-before Reminder
                and/or the recurring Overdue notices for this Request. Own
                full-width row below .meta, not beside it — see
                RequestDetailForm.tsx's identical comment on the 2026-08-10
                .metatop/.metacol wrap precedent this avoids. Padded
                directly with --pad, matching every other block on this
                screen's flat, per-block-padded .scroll layout (see the
                comment further down on the editable Done Date row). */}
            <div style={{ padding: '0 var(--pad)', marginBottom: 12 }}>
              {data.owner_request_reminders_enabled && reminderBanner()}
            </div>

            <div className="seclabel">Request Description</div>
            <div className="respdesc">
              <Linkified text={data.description} />
            </div>

            <div className="grabber" aria-hidden="true"></div>

            {/* Editable Done Date/Done Time — not the mockup's boxed .duo/
                .fieldval static display (that's a read-only preview state;
                the mockup's own comment flags its .panel.req border rule as
                an unresolved "should be conditional... not permanent"
                question). Reuses Request Detail's exact
                .fgroup.frow + .ffloat.picker.native editable markup instead,
                already proven there. */}
            {/* Quick-Done band (§6.31, PROPOSED, 2026-08-10) — owner's ask:
                mark a Request Done in as few keystrokes as possible. Not a
                Done/Add-Dialog/Add-Attachment chip picker (rejected: those
                aren't mutually exclusive — a recipient may want more than
                one). Not an auto-filled Done Date on page load either
                (rejected: forces anyone who only wants to add Dialog to
                first clear it). Purely reactive to whether Done Date already
                holds a value, however it got there — clicking Done here, or
                typing directly into the field below both land in the same
                state, so there's no separate "did they click Done" flag to
                get out of sync.

                Relabeled "Done, Send," 2026-11-10 — owner's own correction,
                matching the donenote's own long-standing "click Done and
                Send" wording: clicking it now actually sends in the same
                click (handleQuickDone calls performSend directly), rather
                than only filling the fields below and leaving Send as a
                separate second step. */}
            <div className="donerow">
              <span className="donenote">
                {/* Revised 2026-09-21, owner's own design — reactive to
                    hasUnsentChanges/doneChangedSinceLastSend (see their own
                    comments above) instead of the old sendConfirmed/
                    alreadyDoneOnLoad pair, so the wording can't say
                    "reported" before a Send has actually happened, and
                    correctly reopens once anything changes after an earlier
                    Send. doneChangedSinceLastSend picks which of the two
                    pending-change messages applies: Done itself vs.
                    everything else (Dialog/Attachments/Reminders). */}
                {doneDate.trim() === '' ? (
                  <><b>Note:</b> For a quick response, click Done, Send.</>
                ) : !hasUnsentChanges ? (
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

            {/* This screen has no shared .form wrapper (matching the mockup's
                own flat, per-block-padded .scroll children) — pad this one
                editable row directly with --pad, same as every sibling block
                below (.meta/.seclabel/.respdesc/.panelact/.panelfull/.promo
                all carry their own var(--pad) the same way). */}
            {/* Done Date/Done Time — redesigned 2026-10-08 (real iPhone
                WebKit rendering bug: WebKit's native date/time control
                needs more width than a side-by-side pair gives it on a
                phone, confirmed working fine on Android/desktop — so Date
                and Time no longer share a row anywhere in the app;
                DateTimeField.tsx). Still collapses to Done Date alone when
                the issuer has Due/Done Time turned off (migration 019/020,
                2026-08-13; see the Due: metarow above for the same gate).
                doneTime itself stays whatever was loaded (or blank) and is
                simply never sent — set_response_done_by_token still accepts
                p_done_time null either way. */}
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
                (2026-08-27) — the segment used to disappear entirely for a
                free-tier issuer, since Attachments was subscriber-only; now
                every account gets a real, capped allowance (100 MB free,
                profiles.subscription_storage_gb for a Subscriber), so
                there's always something real to offer here. extraNote
                reads the issuer's own tier (owner_tier, migration 011),
                never the viewer's — the storage allowance is the Request
                owner's, per CLAUDE.md's Entitlements section. Real Add/list
                via AttachmentsPanel as of Week 5 Priority 3 (2026-08-14) —
                no delete UI here (see app/api/attachments/delete/route.ts's
                own header comment: an anonymous visitor has no session to
                attribute a delete to). */}
            <AttachmentsPanel
              requestId={data.id}
              mode="file"
              canAdd={true}
              extraNote={data.owner_tier !== 'subscriber' ? '100 MB total' : null}
              authToken={null}
              recipientToken={token}
              isOwner={false}
              currentUserId={null}
              ownerLabel="Recipient"
              standalone
              onContentChange={() => setAttachmentsChanged(true)}
            />

            {/* Owner-reported, 2026-08-10: dropped the "Free Account
                Features" kicker line — the button's own label already says
                "Free Account", so it was redundant, and removing it
                shortens this block by a line. Also moved the button above
                the descriptive sentence: with the sentence first, it read
                as something to read before clicking, which isn't the
                intent. Gated on recipient_account_status (migration 080,
                2026-10-15) — a visitor who already has a WYP account has
                nothing to sign up for. */}
            {data.recipient_account_status === 'none' && (
            <div className="promo">
              <div className="promo-h">Send it, Track it, Get it Done</div>
              <Link href="/login?intent=signup" className="btn" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>
                Create your own Free Account
              </Link>
              <p className="promo-p">The simple way to ask anyone for anything, and actually see it through.</p>
              <p className="promo-p" style={{ fontWeight: 700 }}>Efficient task delegation, free version available.</p>
            </div>
            )}

            {sendError && (
              <p className="ferror" role="alert" style={{ margin: '0 var(--pad) 12px' }}>
                {sendError}
              </p>
            )}

            {/* Repeat footnote (Jim's own design, 2026-08-21) — read-only
                recurrence note for the Recipient, placed "at the bottom, not
                above Dialog" (Jim's own correction, superseding an earlier
                above-Dialog placement suggestion). The very last thing on
                this screen, below Attachments and the Free Account promo. */}
            {data.repeat_rule && data.due_date && (
              <p className="subnote" style={{ margin: '0 var(--pad) 12px' }}>
                * This Request — {describeRepeat(data.repeat_rule, data.due_date)}.
              </p>
            )}
          </form>
        </div>

        {/* AppFooter's own tier prop is gated on data.owner_tier
            (2026-08-25), not a viewer tier — this anonymous screen has no
            signed-in identity of its own for an ad-free benefit to attach
            to (unlike ResponseDetailForm.tsx's identical-looking gate,
            which uses the signed-in recipient's own profiles.tier).
            Consistent with this screen's existing Attachments/voice-
            dictation gates just above, both already keyed off the
            Request's issuer per this file's own Entitlements precedent —
            extended here on the same reasoning: if the issuer is a
            subscriber, the response experience they've sent out is
            ad-free too. */}
        <AppFooter tier={data.owner_tier === 'subscriber' ? 'subscriber' : 'free'} />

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

              {/* Owner-reported (2026-08-10): after answering one of two
                  open Questions, reopening Add Dialog and picking Answer
                  showed nothing — the remaining single open Question was
                  linked silently, with no visual confirmation of which one.
                  Originally scoped (2026-08-07) to show only when more than
                  one Question was open; relaxed to any open Question (>0),
                  so composing an Answer always confirms what it's answering.
                  Follow-up (same day): with exactly one open Question, its
                  row already renders .selected — but that's the identical
                  visual treatment a multi-row picker uses for "the one
                  you've clicked," so a person could read it as needing a
                  click. The .subnote "(The only question is selected
                  below.)" only appears in the single-question case, where
                  it's true and disambiguating; it would be redundant noise
                  once there's an actual choice to make. */}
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
          guidance={calendarSavingGuidance()}
          hasDueTime={!!data?.due_time}
          reminderSummary={calendarReminderSummaryText()}
        />
      </div>
    </div>
  )
}
