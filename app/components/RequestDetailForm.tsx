'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'

import WypHeader from './WypHeader'
import AppFooter from './AppFooter'
import AttachmentsPanel from './AttachmentsPanel'
import RepeatControl from './RepeatControl'
import DateTimeField from './DateTimeField'
import Linkified from './Linkified'
import ConversionBanner from './ConversionBanner'
import AddToCalendarAlarmsDialog from './AddToCalendarAlarmsDialog'
import BarnabyIcon, { type BarnabyState } from './BarnabyIcon'
import Link from 'next/link'
import { Capacitor } from '@capacitor/core'
import { supabase, getCurrentUser } from '@/lib/supabaseClient'
import { isReminderEligible, hasStatsWorthyChange } from '@/lib/email'
import { buildCalendarEventFields, buildIcsContent, type IcsAlarmOffset } from '@/lib/ics'
import NativeCalendar from '@/lib/nativeCalendar'
import { type RepeatRule, describeRepeat } from '@/lib/repeatRule'
import { useSpeechDictation } from '@/lib/useSpeechDictation'
import { isDoneLate } from '@/lib/lateDone'
import { printWithExpandedWindow } from '@/lib/platform'
import { isKeyboardDevice, scrollLookupFieldToTop, scrollActiveLookupFieldToTop } from '@/lib/lookupField'

/**
 * Request Detail (§9.3) — converted from
 * design/screens/WYP_request_detail_palette1.html. The issuer's own view of
 * a Request already sent: Recipient is non-modifiable (`.metarow`, §6.28);
 * Due Date/Time, Done Date/Time, Category, and Description stay editable and
 * pre-filled from the database. Action buttons stay Send/Cancel, unchanged
 * from the mockup — Send here means "commit this change (and notify)."
 *
 * Dialog is NOT staged like Create Request's blank thread: this Request
 * already exists, so each Add Dialog Save writes straight to the `dialog`
 * table and the panel re-fetches, rather than waiting for a top-level Send.
 * Answer unlocks dynamically (only when a Question in the thread is still
 * open) with a which-Question picker when more than one is open — same
 * open-Question logic as the mockup's demo JS, ported to React state.
 *
 * HARD DEPENDENCY: this screen's Dialog panel selects `dialog.replies_to_id`
 * (migration 006). If migration 006 hasn't been run yet, the dialog fetch
 * below will error — see CLAUDE.md Known gaps.
 *
 * Reminder checkbox (§6.37 PROPOSED, migration 031, 2026-08-15) — same
 * control and eligibility rules as CreateRequestForm.tsx's own (see that
 * file's header comment for the full reasoning), persisted/reloaded here on
 * Save. **Relocated 2026-08-19** (owner's own new design, mirrored onto
 * Request Response/Response Detail — migration 036) from its original
 * standalone row after Attachments to its own full-width row directly under
 * the Date/Recipient metarow block, replacing that older placement rather
 * than adding a second control — still not placed beside the metarow block
 * (a side-by-side Date/Recipient + control layout was tried and reverted
 * here once already, .metatop/.metacol, 2026-08-10, over Android word-wrap).
 *
 * Reminders until Done banner (§6.41 PROPOSED, migration 037, 2026-08-20;
 * extended to three checkboxes with "Day of," migration 042, 2026-08-22) —
 * the single Reminder checkbox above is superseded by a "Reminders until
 * Done" banner (.reminderbanner/.reminderitem, globals.css): "Day before"
 * (renamed from "Morning before") is the existing day-before Reminder
 * (reminder_enabled, unchanged rules), "Day of" fires the same morning as
 * Due Date (reminder_day_of_enabled), and "Day after" (renamed from "Daily
 * thereafter," migration 043, 2026-08-22 — see that migration's own header
 * comment) fires once, the calendar day following Due Date
 * (overdue_reminder_enabled, column unchanged, meaning simplified from a
 * recurring cron nudge to a single send — Jim's own spam-complaint
 * concern). "Day before" gains a second, independent grey-out condition
 * here — reminder_sent_at (fetched below) is not null, i.e. it has already
 * gone out for this Request — layered on top of the existing eligibility
 * checks; "Day of" and "Day after" have no eligibility gate of their own on
 * this screen beyond the shared archived-Request grey-out.
 */

type Kind = 'question' | 'answer' | 'comment'

type Category = {
  id: string
  name: string
  is_active: boolean
}

type DialogEntry = {
  id: number
  kind: Kind
  body: string
  who: string
  created_at: string
  replies_to_id: number | null
}

// Same shape as MainScreen.tsx's own PrintAttachmentEntry (2026-08-15).
type PrintAttachmentEntry = {
  id: string
  kind: 'file' | 'reference'
  file_name: string | null
  reference_url: string | null
  reference_note: string | null
}

type RequestFormState = {
  dueDate: string
  dueTime: string
  doneDate: string
  doneTime: string
  categoryName: string
  description: string
  reminderEnabled: boolean
  reminderDayOfEnabled: boolean
  overdueReminderEnabled: boolean
  // "Minutes before" (migration 077, 2026-10-09) — see CreateRequestForm.tsx's
  // identical field for the full reasoning.
  reminderMinutesBeforeEnabled: boolean
  reminderMinutesBeforeValue: number
}

// See CreateRequestForm.tsx's identical constant/comment.
const MINUTES_BEFORE_OPTIONS = Array.from({ length: 25 }, (_, i) => i * 5)

// The lookup-field browse-on-focus length gate was removed entirely
// 2026-11-18 — see CreateRequestForm.tsx's own identical comment for the
// full write-up. A focused Category field with an empty query now always
// shows the full list, scrollable via `.lookup-results`'s own overflow.

// See CreateRequestForm.tsx's identical constants for the full reasoning
// (globals.css's ftextarea-plain/.charcount comment; owner request
// 2026-08-16).
const DESCRIPTION_MAX = 500
const DIALOG_MAX = 500

// Voice dictation (2026-08-20) — same Web-Speech-API pattern as
// CreateRequestForm.tsx's own Description dictation, ported here per the
// owner's request to extend it to the Detail screens. Duplicated per this
// codebase's established per-file convention rather than extracted to a
// shared lib/hook.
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

// formatMDYFromTimestamp (2026-09-02, owner-reported: Dialog entries showing
// tomorrow's date) — for a real timestamptz like dialog.created_at. Slicing
// the ISO string's first 10 characters (formatMDY's approach, correct for a
// date-only column with no time/zone to misread — see formatMDYSlash/
// formatMDY-style helpers elsewhere for those) reads a timestamptz's UTC
// calendar date, which has already rolled to the next day whenever local
// time is evening or later in a negative-UTC-offset zone. new Date(value)'s
// getFullYear/getMonth/getDate are local-time-based, so they read the
// correct calendar day for the viewer. (This file has no date-only field
// that needs the slicing approach, so there is no separate formatMDY here.)
function formatMDYFromTimestamp(value: string | null): string {
  if (!value) return ''
  const d = new Date(value)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${m}-${day}-${String(y).slice(2)}`
}

function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Same helpers as MainScreen.tsx's own Print Reports (2026-08-13/2026-08-15)
// — duplicated per this codebase's established convention for small
// stateless formatters rather than extracted to a shared lib file.
function formatTime12h(value: string | null): string {
  if (!value) return ''
  const [hStr, mStr] = value.split(':')
  let h = parseInt(hStr, 10)
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12
  if (h === 0) h = 12
  return `${h}:${mStr} ${ampm}`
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

// created_at is a real timestamptz — new Date(iso) is correct here, unlike
// the date-only due_date/done_date fields above (formatMDY/formatMDYSlash),
// which build the Date from its own Y/M/D components to avoid a UTC-parsing
// day-early bug. Same helper as ResponseDetailForm.tsx/RequestResponseForm.tsx.
function formatLongDateTime(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

// "July 8, 2026" — the Features band's Confirmation note (2026-12-08).
function formatLongDate(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
}

function truncate(s: string, n = 60): string {
  return s.length > n ? s.slice(0, n - 3) + '...' : s
}

function categoryPrefix(name: string | null | undefined): string {
  return name ? `[${name}] ` : ''
}

// Same rendering as MainScreen.tsx's own PrintDialogList/PrintAttachmentList
// (2026-08-15) — duplicated per this codebase's established convention.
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

// "Repeats: ..." print line (Jim's own instruction, 2026-08-21, "preceding
// the Dialog") — same describeRepeat() builder the live Repeat band uses.
function PrintRepeatLine({ rule, dueDate }: { rule: RepeatRule | null; dueDate: string }) {
  if (!rule || !dueDate) return null
  return (
    <div className="prepeat">
      <span className="prepeathead">Repeats:</span> {describeRepeat(rule, dueDate)}
    </div>
  )
}

// iPhone keyboard-covers-field fix (2026-09-16) — see CreateRequestForm.tsx's
// identical copy for the full write-up. Duplicated per component per this
// codebase's own small-helper convention.
function handleFieldFocusScroll(e: React.FocusEvent<HTMLTextAreaElement>) {
  const el = e.currentTarget
  setTimeout(() => {
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, 300)
}

export default function RequestDetailForm() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const requestId = params.id

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [recipientName, setRecipientName] = useState('')
  // Issuance date (owner request, 2026-08-16) — matches the "Created:" metarow
  // Request Response/Response Detail already show; Request Detail never had
  // one, so created_at was never even fetched here before now.
  const [createdAt, setCreatedAt] = useState<string | null>(null)
  // Un-archive-on-clear (owner request, 2026-08-17) — the row's own
  // archived_at as loaded, carried unchanged through Save unless Done Date
  // is being cleared this Save (see handleSubmit). Not itself editable —
  // there's no Archive/Un-archive control on this screen, only the
  // side-effect of clearing Done Date.
  const [archivedAt, setArchivedAt] = useState<string | null>(null)
  // Reminders until Done banner (2026-08-20) — when "Day before" already
  // went out for this Request, per the owner's own new grey-out rule. Not
  // itself editable; loaded once and compared against, same shape as
  // archivedAt above. reminderDayOfSentAt (migration 042, 2026-08-22) is the
  // identical idempotency marker for the new "Day of" checkbox — independent
  // of reminderSentAt, since the two Reminders fire on different days.
  const [reminderSentAt, setReminderSentAt] = useState<string | null>(null)
  const [reminderDayOfSentAt, setReminderDayOfSentAt] = useState<string | null>(null)
  // "Minutes before" (migration 077, 2026-10-09) — same already-sent
  // idempotency marker shape as the two above, independent of both.
  const [reminderMinutesBeforeSentAt, setReminderMinutesBeforeSentAt] = useState<string | null>(null)

  // Receipt Confirmation (migration 069, 2026-09-24, owner's own PDF spec) —
  // read-only here (per the AskUserQuestion resolution: the mockup only
  // ever draws the checkbox on Create Request, so Request Detail gets a
  // status line, not an editing control). receiptConfirmationRequested
  // gates whether the status line renders at all.
  const [receiptConfirmationRequested, setReceiptConfirmationRequested] = useState(false)
  const [receiptConfirmedAt, setReceiptConfirmedAt] = useState<string | null>(null)
  // Features band "Confirmation" (2026-12-07, Jim: "The Confirmation could
  // be sent if that option is clicked") — checking it on a Request that
  // never asked for one sets receipt_confirmation_requested on Send, and
  // the "UPDATED:" email then carries the confirm-receipt button. Once a
  // confirmation has been requested it can't be withdrawn (the recipient
  // may already have seen the button), so the box is locked checked.
  const [confirmationOn, setConfirmationOn] = useState(false)
  // Resending an unanswered Confirmation (2026-12-08, Jim's mockup). While a
  // requested confirmation is still outstanding the box is unchecked and
  // enabled, with a note saying when the last request went out; checking it
  // sends another on Send (the "UPDATED:" email/text carries the confirm
  // link). requestedAt is migration 114's column; until that runs it is
  // unavailable (null + requestedAtSupported false) and the note falls back
  // to the Request's created date.
  const [receiptConfirmationRequestedAt, setReceiptConfirmationRequestedAt] = useState<string | null>(null)
  const [requestedAtSupported, setRequestedAtSupported] = useState(false)
  const confirmationOutstanding = receiptConfirmationRequested && !receiptConfirmedAt
  const confirmationNewlyOn = confirmationOn && !receiptConfirmationRequested
  const confirmationResend = confirmationOn && confirmationOutstanding

  // Features band — retain/clear dialog, same shape as
  // CreateRequestForm.tsx's own discardPrompt. On this screen "Retain"
  // hides the section but leaves the saved value as it is; "Clear" removes
  // the value when Send is clicked.
  const [discardPrompt, setDiscardPrompt] = useState<{
    label: string
    body?: string
    retainLabel?: string
    clearLabel?: string
    onClear: () => void
    onRetain: () => void
  } | null>(null)

  function attemptFeatureUncheck(label: string, hasData: boolean, onClear: () => void, onRetain: () => void) {
    if (!hasData) {
      onClear()
      return
    }
    setDiscardPrompt({ label, onClear, onRetain })
  }

  // Add to Calendar (2026-12-07) — same dialog/native handoff as ToDo
  // Detail's own; see handleAddToCalendar below.
  const [calendarDialogOpen, setCalendarDialogOpen] = useState(false)

  // Repeat (Jim's own recurrence-method design, 2026-08-21) — loaded from
  // the row itself, edited via RepeatControl's own modal, written back on
  // Save alongside everything else in `form`. Not itself part of the
  // RequestFormState union — RepeatControl manages its own draft state
  // internally and only calls back on Save/Remove, same shape as
  // selectedCategory below.
  const [repeatRule, setRepeatRule] = useState<RepeatRule | null>(null)
  const [repeatOccurrenceIndex, setRepeatOccurrenceIndex] = useState<number | null>(null)
  // repeat_series_id (migration 068, 2026-09-23) — see RepeatControl's own
  // onSave callback below for when this actually gets generated. Loaded
  // as-is otherwise, so editing an existing repeat's rule never mints a
  // second id for the same series.
  const [repeatSeriesId, setRepeatSeriesId] = useState<string | null>(null)

  const [form, setForm] = useState<RequestFormState>({
    dueDate: '',
    dueTime: '',
    doneDate: '',
    doneTime: '',
    categoryName: '',
    description: '',
    reminderEnabled: true,
    reminderDayOfEnabled: false,
    overdueReminderEnabled: true,
    reminderMinutesBeforeEnabled: false,
    reminderMinutesBeforeValue: 10,
  })

  // Features band disclosure (2026-12-25, Jim's own mockup) — always
  // starts collapsed, no persistence; see the CSS comment on
  // .featuresband-toggle for the full reasoning.
  const [featuresOpen, setFeaturesOpen] = useState(false)
  // Private Category is now an opt-in account preference (migration 018,
  // 2026-08-13), off by default — see AccountForm.tsx and
  // CreateRequestForm.tsx's identical gate.
  const [categoriesEnabled, setCategoriesEnabled] = useState(false)
  // Due/Done Time is now an opt-in account preference too (migration 019,
  // 2026-08-13) — see AccountForm.tsx and CreateRequestForm.tsx's identical
  // gate. On by default. When off, the two two-value rows below (Due
  // Date/Due Time, Done Date/Done Time) collapse into one combined row
  // (Due Date, Done Date), matching ToDo Detail's own combined-row pattern
  // exactly — owner's own stated goal for this feature.
  const [requestTimeEnabled, setRequestTimeEnabled] = useState(true)
  // Show Add Repeat option (migration 086, 2026-11-02) — whether
  // RepeatControl renders at all; see AccountForm.tsx's identical gate.
  // Off by default, same reasoning as requestCategoriesEnabled above.
  const [requestRepeatEnabled, setRequestRepeatEnabled] = useState(false)
  // Show Reminders (migration 044, 2026-08-23) — standalone master toggle
  // for the Reminders-until-Done banner; see AccountForm.tsx and
  // CreateRequestForm.tsx's identical gate. Default flipped true -> false,
  // migration 045, 2026-08-25 — see AccountForm.tsx's header comment.
  const [requestRemindersEnabled, setRequestRemindersEnabled] = useState(false)
  const [categories, setCategories] = useState<Category[]>([])
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null)
  const [showCategoryResults, setShowCategoryResults] = useState(false)
  const [categoryBrowsing, setCategoryBrowsing] = useState(false)

  const [addCategoryOpen, setAddCategoryOpen] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [categorySaving, setCategorySaving] = useState(false)
  const [categoryError, setCategoryError] = useState<string | null>(null)

  const [dialogList, setDialogList] = useState<DialogEntry[]>([])
  const [ownerName, setOwnerName] = useState<string | null>(null)

  const [dialogModalOpen, setDialogModalOpen] = useState(false)
  const [dialogModalKind, setDialogModalKind] = useState<Kind>('question')
  const [dialogModalBody, setDialogModalBody] = useState('')
  const [dialogModalError, setDialogModalError] = useState<string | null>(null)
  const [dialogSelectedQuestionId, setDialogSelectedQuestionId] = useState<number | null>(null)
  const [dialogSaving, setDialogSaving] = useState(false)
  const dialogTextRef = useRef<HTMLTextAreaElement>(null)

  const [descInvalid, setDescInvalid] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [archiving, setArchiving] = useState(false)

  // Manual "Send Reminder" (owner, 2026-08-22): "The reminder would go out
  // either immediately or in the next cron cycle. This would accommodate a
  // Requestor who does not want automated notifications sent out." —
  // independent of the three automated Reminder checkboxes above; mints its
  // own response-link token and posts to /api/email/send-reminder, which
  // deliberately does not touch overdue_notified_at (see that route's own
  // header comment). sendingReminder guards the button against a double
  // click; reminderResult surfaces the outcome inline (.donenote on
  // success, .ferror on failure) rather than a toast, matching this
  // screen's existing inline-message conventions.
  const [sendingReminder, setSendingReminder] = useState(false)
  const [reminderResult, setReminderResult] = useState<{ ok: boolean; text: string } | null>(null)

  // Auto-growing Description (2026-08-19, owner request) — this screen
  // loads an existing, possibly long Description the moment the record
  // fetches, unlike Create Request's own fresh-typed-and-scrolls case
  // (owner's own framing: "not an issue" there). Resizing on every render
  // where form.description changed — rather than only in the textarea's
  // own onChange — covers both the async load and manual editing with one
  // effect. .ftextarea-autosize (globals.css) turns off the fixed height/
  // scrollbar/resize-handle this would otherwise fight.
  const descRef = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = descRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [form.description])

  // Voice dictation (2026-08-20) — extended from Create Request/Create ToDo
  // to this screen's own Description field, per the owner's request. Gated
  // on this screen's existing `tier` state below (signed-in owner's own
  // profiles.tier — this screen has no anonymous visitor). Dialog Text gets
  // its own independent dictating/recognitionRef pair further down, since
  // the two fields could theoretically both want to dictate.
  const descriptionDictation = useSpeechDictation(form.description, (value) => set('description', value))
  const dialogDictation = useSpeechDictation(dialogModalBody, setDialogModalBody)

  // Attachments (Week 5 Priority 3, 2026-08-14) — AttachmentsPanel does its
  // own fetching once these are known.
  const [tier, setTier] = useState<'free' | 'subscriber'>('free')
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [authToken, setAuthToken] = useState<string | null>(null)

  // Print (2026-08-15) — reuses the exact per-record layout MainScreen.tsx's
  // own Print Reports use (.print-report/.prow/.pdlg/.patt), for one Request
  // instead of a whole section — "the same format can be used for the single
  // item" (owner). No sort-arrow header row here (owner, same day: "Obviously
  // the up/down arrow for a selected sort would not be shown for a detail
  // print of a single item") — nothing to sort when there's only one record.
  // dialogList above already has everything Dialog needs; Attachments needs
  // its own small fetch since AttachmentsPanel keeps its own list private.
  const [printAttachments, setPrintAttachments] = useState<PrintAttachmentEntry[]>([])
  const [showPrint, setShowPrint] = useState(false)
  const [printTick, setPrintTick] = useState(0)
  // liveAttachmentCount (2026-10-02, owner-reported) — see
  // TodoDetailForm.tsx's own identical comment: ConversionBanner's
  // attachmentCount prop used to read printAttachments.length, a one-time
  // Print-feature fetch that never updated when an attachment was added or
  // removed during the same visit.
  const [liveAttachmentCount, setLiveAttachmentCount] = useState(0)

  function set<K extends keyof RequestFormState>(key: K, value: RequestFormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  // Close/Cancel label (2026-08-20, owner request) — "the Cancel button
  // would be enhanced by initially showing the label to be 'Close' and only
  // changing the label to 'Cancel' after any changes have been made to
  // form data" — a snapshot of every field Save actually writes, taken once
  // when the record loads (set alongside setForm/setSelectedCategory in
  // load() below), compared against the live form on every render. A ref,
  // not state — it's read during render, never needs to trigger one of its
  // own. Deliberately excludes Dialog and Attachments: the owner's own
  // words — "additional Dialog or Attachments currently are kept even if
  // the Cancel button is clicked... so making either of those changes
  // would not result in the button being renamed 'Cancel'" — both already
  // write immediately and independently of Save/Cancel on this screen, so
  // clicking Cancel was never going to discard them anyway; the label
  // should only warn about what Cancel actually can discard.
  const initialFormRef = useRef<{
    dueDate: string
    dueTime: string
    doneDate: string
    doneTime: string
    categoryId: string | null
    description: string
    reminderEnabled: boolean
    reminderDayOfEnabled: boolean
    overdueReminderEnabled: boolean
    reminderMinutesBeforeEnabled: boolean
    reminderMinutesBeforeValue: number
    repeatRule: RepeatRule | null
  } | null>(null)
  const hasChanges =
    initialFormRef.current !== null &&
    (form.dueDate !== initialFormRef.current.dueDate ||
      form.dueTime !== initialFormRef.current.dueTime ||
      form.doneDate !== initialFormRef.current.doneDate ||
      form.doneTime !== initialFormRef.current.doneTime ||
      form.description !== initialFormRef.current.description ||
      form.reminderEnabled !== initialFormRef.current.reminderEnabled ||
      form.reminderDayOfEnabled !== initialFormRef.current.reminderDayOfEnabled ||
      form.overdueReminderEnabled !== initialFormRef.current.overdueReminderEnabled ||
      form.reminderMinutesBeforeEnabled !== initialFormRef.current.reminderMinutesBeforeEnabled ||
      form.reminderMinutesBeforeValue !== initialFormRef.current.reminderMinutesBeforeValue ||
      (selectedCategory?.id ?? null) !== initialFormRef.current.categoryId ||
      JSON.stringify(repeatRule) !== JSON.stringify(initialFormRef.current.repeatRule) ||
      confirmationNewlyOn ||
      confirmationResend)
  // contentChanged (2026-09-02, owner-reported) — a second, separate flag
  // for the Send button's own disabled state, distinct from hasChanges
  // above. hasChanges deliberately excludes Dialog/Attachments (they save
  // immediately and independently, so Cancel was never going to discard
  // them — see the comment above), which is correct for the Close/Cancel
  // *label*, but wrong for gating Send itself: adding a Dialog entry or
  // Attachment with no other field touched left Send stuck disabled, with
  // nothing on screen to unstick it. Set true by handleDialogModalSave on
  // success and by AttachmentsPanel's onContentChange callback (fires on
  // add or delete, not on a Repeat-carry toggle); never reset back to
  // false — once true for this visit, Send stays enabled.
  const [contentChanged, setContentChanged] = useState(false)
  // dialogChanged/attachmentsChanged (2026-09-02) — split out of
  // contentChanged above, purely to describe *which* fields changed for the
  // "UPDATED:" change-notification email (see computeChangedFieldLabels/
  // sendChangeNotification below and the decisions log's 2026-09-02 entry).
  // Set at the exact same two call sites as setContentChanged(true) — never
  // reset back to false, same lifecycle.
  const [dialogChanged, setDialogChanged] = useState(false)
  const [attachmentsChanged, setAttachmentsChanged] = useState(false)

  async function loadDialog() {
    const { data } = await supabase
      .from('dialog')
      .select('id, kind, body, who, created_at, replies_to_id')
      .eq('request_id', requestId)
      .order('id')
    setDialogList((data as unknown as DialogEntry[]) ?? [])
  }

  function startPrint() {
    setShowPrint(true)
    // Always bump printTick so the effect below re-fires even if showPrint
    // was already true (owner-reported 2026-08-15: clicking the same Print
    // icon a second time in a row did nothing, but it worked again after
    // printing from a different screen and coming back — that navigation
    // remounted this component, resetting showPrint to false; without it,
    // a second click here set showPrint(true) again while it was still
    // true from the first click, which is a no-op for React — same value,
    // no re-render, effect never re-runs. Root cause: 'afterprint' doesn't
    // fire reliably in every browser/print-flow, so showPrint can get stuck
    // true. printTick strictly increases on every click, guaranteeing a
    // real dependency change regardless of whether 'afterprint' ever fired.
    setPrintTick((t) => t + 1)
  }

  useEffect(() => {
    if (printTick === 0) return
    // Same afterprint-driven pattern as MainScreen.tsx's own Print Reports —
    // fires after the .print-report JSX below has committed to the DOM.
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

      const [reqRes, catRes, ownerRes, attRes] = await Promise.all([
        supabase
          .from('requests')
          .select('id, description, created_at, due_date, due_time, done_date, done_time, category_id, reminder_enabled, overdue_reminder_enabled, reminder_sent_at, reminder_day_of_enabled, reminder_day_of_sent_at, reminder_minutes_before_enabled, reminder_minutes_before_value, reminder_minutes_before_sent_at, archived_at, repeat_rule, repeat_occurrence_index, repeat_series_id, receipt_confirmation_requested, receipt_confirmed_at, contacts(display_name), categories(name, is_active)')
          .eq('id', requestId)
          .single(),
        supabase.from('categories').select('id, name, is_active').order('name'),
        supabase
          .from('profiles')
          .select(
            'display_name, request_category_enabled, request_time_enabled, request_repeat_enabled, request_reminders_enabled, tier'
          )
          .single(),
        // Print (2026-08-15) — same owner-scoped RLS access MainScreen.tsx's
        // own loadOwnedPrintDetail() uses; fetched unconditionally on load
        // rather than only-on-print-click, since a single Detail screen's
        // own attachment list is small (unlike Main Screen's whole-section
        // fetch, which is deliberately deferred to the Print click itself).
        supabase
          .from('attachments')
          .select('id, kind, file_name, reference_url, reference_note')
          .eq('request_id', requestId)
          .is('deleted_at', null)
          .order('created_at'),
      ])
      if (!cancelled) {
        const attList = (attRes.data as unknown as PrintAttachmentEntry[]) ?? []
        setPrintAttachments(attList)
        setLiveAttachmentCount(attList.filter((a) => a.kind === 'file').length)
      }

      const { data: sessionData } = await supabase.auth.getSession()
      if (!cancelled) {
        setCurrentUserId(sessionData.session?.user.id ?? null)
        setAuthToken(sessionData.session?.access_token ?? null)
      }

      if (cancelled) return

      if (reqRes.error || !reqRes.data) {
        setLoadError(reqRes.error?.message ?? 'Could not load this Request.')
        setLoading(false)
        return
      }

      type Row = {
        description: string
        created_at: string
        due_date: string | null
        due_time: string | null
        done_date: string | null
        done_time: string | null
        category_id: string | null
        reminder_enabled: boolean
        overdue_reminder_enabled: boolean
        reminder_sent_at: string | null
        reminder_day_of_enabled: boolean
        reminder_day_of_sent_at: string | null
        reminder_minutes_before_enabled: boolean
        reminder_minutes_before_value: number | null
        reminder_minutes_before_sent_at: string | null
        archived_at: string | null
        repeat_rule: RepeatRule | null
        repeat_occurrence_index: number | null
        repeat_series_id: string | null
        receipt_confirmation_requested: boolean
        receipt_confirmed_at: string | null
        contacts: { display_name: string } | null
        categories: { name: string; is_active: boolean } | null
      }
      const row = reqRes.data as unknown as Row

      setRecipientName(row.contacts?.display_name ?? '—')
      setCreatedAt(row.created_at)
      setArchivedAt(row.archived_at)
      setReminderSentAt(row.reminder_sent_at)
      setReminderDayOfSentAt(row.reminder_day_of_sent_at)
      setReminderMinutesBeforeSentAt(row.reminder_minutes_before_sent_at)
      setReceiptConfirmationRequested(row.receipt_confirmation_requested)
      // Locked checked only once confirmed; an outstanding request starts
      // unchecked so it can be sent again (2026-12-08).
      setConfirmationOn(row.receipt_confirmation_requested && row.receipt_confirmed_at !== null)
      setReceiptConfirmedAt(row.receipt_confirmed_at)
      // Separate, error-tolerant read: migration 114's column may not exist yet.
      void supabase
        .from('requests')
        .select('receipt_confirmation_requested_at')
        .eq('id', requestId)
        .single()
        .then(({ data, error }) => {
          if (cancelled || error) return
          setRequestedAtSupported(true)
          setReceiptConfirmationRequestedAt(
            (data as { receipt_confirmation_requested_at: string | null } | null)
              ?.receipt_confirmation_requested_at ?? null
          )
        })
      setRepeatRule(row.repeat_rule)
      setRepeatOccurrenceIndex(row.repeat_occurrence_index)
      setRepeatSeriesId(row.repeat_series_id)
      setForm({
        dueDate: row.due_date ?? '',
        dueTime: row.due_time ?? '',
        doneDate: row.done_date ?? '',
        doneTime: row.done_time ?? '',
        categoryName: row.categories?.name ?? '',
        description: row.description ?? '',
        reminderEnabled: row.reminder_enabled,
        reminderDayOfEnabled: row.reminder_day_of_enabled,
        overdueReminderEnabled: row.overdue_reminder_enabled,
        reminderMinutesBeforeEnabled: row.reminder_minutes_before_enabled,
        reminderMinutesBeforeValue: row.reminder_minutes_before_value ?? 10,
      })
      initialFormRef.current = {
        dueDate: row.due_date ?? '',
        dueTime: row.due_time ?? '',
        doneDate: row.done_date ?? '',
        doneTime: row.done_time ?? '',
        categoryId: row.category_id ?? null,
        description: row.description ?? '',
        reminderEnabled: row.reminder_enabled,
        reminderDayOfEnabled: row.reminder_day_of_enabled,
        overdueReminderEnabled: row.overdue_reminder_enabled,
        reminderMinutesBeforeEnabled: row.reminder_minutes_before_enabled,
        reminderMinutesBeforeValue: row.reminder_minutes_before_value ?? 10,
        repeatRule: row.repeat_rule,
      }
      if (row.category_id && row.categories) {
        setSelectedCategory({
          id: row.category_id,
          name: row.categories.name,
          is_active: row.categories.is_active,
        })
      }
      setCategories(catRes.data ?? [])
      setOwnerName(ownerRes.data?.display_name ?? null)
      // Features band (2026-12-07) — each box opens checked if the account
      // default is on OR this Request already uses that feature, so nothing
      // already set on the Request ever opens hidden.
      setCategoriesEnabled((ownerRes.data?.request_category_enabled ?? false) || !!row.category_id)
      setRequestTimeEnabled((ownerRes.data?.request_time_enabled ?? true) || !!row.due_time || !!row.done_time)
      setRequestRepeatEnabled((ownerRes.data?.request_repeat_enabled ?? false) || row.repeat_rule !== null)
      setRequestRemindersEnabled(
        (ownerRes.data?.request_reminders_enabled ?? false) ||
          row.reminder_enabled ||
          row.reminder_day_of_enabled ||
          row.overdue_reminder_enabled ||
          row.reminder_minutes_before_enabled
      )
      setTier(ownerRes.data?.tier === 'subscriber' ? 'subscriber' : 'free')

      await loadDialog()
      if (!cancelled) setLoading(false)
    }

    load()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // Owner-reported (2026-08-10, found testing Request Response, same logic
  // applies here): opening Add Dialog always defaulted to the Question
  // chip, even when every existing entry was itself an unanswered Question
  // — "it seems more appropriate to show the Answer chip as selected if
  // there are any questions in the dialog which have not been answered
  // yet." selectKind('answer') already knows how to pick the right Question
  // (or show the picker for more than one); this just changes which chip
  // starts selected.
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
      // Owner-reported, 2026-08-10: same focus-management gap as the
      // chip-switch fix, on this different trigger (Save with an empty
      // body rather than a chip click).
      setDialogModalError('Enter Dialog Text or Cancel.')
      dialogTextRef.current?.focus()
      return
    }

    setDialogSaving(true)
    const { data: userData, error: userError } = await getCurrentUser()
    if (userError || !userData.user) {
      setDialogModalError('Your session has expired. Sign in again and retry.')
      setDialogSaving(false)
      return
    }

    const { error: insertError } = await supabase.from('dialog').insert({
      request_id: requestId,
      author_user_id: userData.user.id,
      who: ownerName ?? userData.user.email ?? 'Unknown',
      kind: dialogModalKind,
      body,
      replies_to_id: dialogModalKind === 'answer' ? dialogSelectedQuestionId : null,
    })

    setDialogSaving(false)

    if (insertError) {
      setDialogModalError(insertError.message)
      return
    }

    // Feature-usage tracking (2026-11-23, migration 103) — see
    // featureUsage.ts's own header comment.
    void supabase
      .rpc('log_feature_usage', { p_feature: 'dialog_entry' })
      .then(({ error }) => {
        if (error) console.error('log_feature_usage (dialog_entry) failed:', error.message)
      })

    await loadDialog()
    setContentChanged(true)
    setDialogChanged(true)
    setDialogModalOpen(false)
  }

  const categoryQueryEmpty = form.categoryName.trim() === ''
  // Owner-reported, 2026-08-10, on Create Request's identical lookup —
  // ported here: clicking a field with an exact match re-filtered to that
  // one match instead of showing the whole list. categoryBrowsing (same
  // pattern as Time Zone's browse-on-focus fix) shows the full list from
  // focus until the first keystroke. An empty query also shows the full
  // list now (2026-11-18, no length gate), but only its active entries
  // (categories.is_active, migration 101) — an Inactive category only
  // surfaces through a typed search, matching the Edit Category dialog's
  // own wording.
  const filteredCategories =
    categoryBrowsing || categoryQueryEmpty
      ? categories.filter((c) => c.is_active)
      : categories.filter((c) => c.name.toLowerCase().includes(form.categoryName.trim().toLowerCase()))

  // See CreateRequestForm.tsx's identical footerHidden/effect pair for the
  // full write-up (2026-11-17, owner-reported scroll-position clamp).
  const footerHidden = isKeyboardDevice() && showCategoryResults

  useEffect(() => {
    if (footerHidden) scrollActiveLookupFieldToTop()
  }, [footerHidden])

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
    const hasDesc = form.description.trim() !== ''
    setDescInvalid(!hasDesc)
    return hasDesc
  }

  // Reminder checkbox availability — same rule as CreateRequestForm.tsx's
  // own (see this file's header comment for why placement differs). The
  // Contact prerequisite from that screen doesn't apply here — Recipient is
  // already fixed and always present on an existing Request — so only the
  // Due Date itself gates state 1.
  //
  // Archived state added 2026-08-19 (owner: greyed out when viewed via
  // Archive) — takes priority over the other two states in the tooltip,
  // since an archived Request's Reminder is moot regardless of Due Date.
  // Reuses `archivedAt` (already fetched/round-tripped for the
  // un-archive-on-clear feature above) rather than a new "came from
  // Archive" navigation flag — ArchiveForm.tsx's own openDetail() passes no
  // query param, and gating on the real persisted archived_at is both
  // simpler and correct for every path that reaches an archived Request
  // (Archive's own list, or a Main Screen search result showing the
  // .archtag badge), not just a literal click from Archive.
  const reminderArchived = archivedAt !== null
  const reminderPrereqsMissing = form.dueDate.trim() === ''
  const reminderIneligible = !reminderPrereqsMissing && !isReminderEligible(form.dueDate)
  // "has been sent already for today" (owner, 2026-08-20) — a second,
  // independent grey-out for "Day before" only: once reminder_sent_at is
  // set, re-checking the box wouldn't undo an email that already went out.
  const reminderAlreadySent = reminderSentAt !== null
  const reminderDisabled = reminderArchived || reminderPrereqsMissing || reminderIneligible || reminderAlreadySent
  const reminderTooltip = reminderArchived
    ? 'Reminders are not available for archived Requests.'
    : reminderPrereqsMissing
      ? 'Please select Contact and Due Date before modifying the Reminder.'
      : reminderIneligible
        ? 'A Reminder is not available due to the short lead time.'
        : reminderAlreadySent
          ? 'The day-before Reminder has already been sent for this Request.'
          : undefined

  // "Day of" (migration 042, 2026-08-22) — no lead-time eligibility floor;
  // Recipient/Contact is already fixed on this screen, so the only prereqs
  // are Due Date and not-yet-archived. dayOfAlreadySent mirrors
  // reminderAlreadySent's own shape, keyed off the independent
  // reminder_day_of_sent_at column.
  const dayOfPrereqsMissing = form.dueDate.trim() === ''
  const dayOfAlreadySent = reminderDayOfSentAt !== null
  const dayOfDisabled = reminderArchived || dayOfPrereqsMissing || dayOfAlreadySent
  const dayOfTooltip = reminderArchived
    ? 'Reminders are not available for archived Requests.'
    : dayOfPrereqsMissing
      ? 'Please select Contact and Due Date before modifying the Reminder.'
      : dayOfAlreadySent
        ? 'The day-of Reminder has already been sent for this Request.'
        : undefined

  // "Day after" grey-out, 2026-08-22 (owner) — once a Request is marked
  // Done, there's nothing left to notify the Recipient about, so the
  // checkbox itself should stop being editable rather than just going inert
  // server-side. reminderArchived still layers on top, same as "Day
  // before" — an archived Request's Reminders are moot regardless of Done.
  const overdueReminderDone = form.doneDate.trim() !== ''
  const overdueReminderDisabled = reminderArchived || overdueReminderDone
  const overdueReminderTooltip = reminderArchived
    ? 'Reminders are not available for archived Requests.'
    : overdueReminderDone
      ? 'This Request is already marked Done.'
      : undefined

  // "Minutes before" (migration 077, 2026-10-09) — needs Due Time as well
  // as Due Date (no exact moment to count back from otherwise); greyed out
  // once Done, same reasoning as "Day after" above, plus its own
  // already-sent marker, same shape as "Day before"/"Day of".
  const minutesBeforePrereqsMissing = form.dueDate.trim() === '' || form.dueTime.trim() === ''
  const minutesBeforeAlreadySent = reminderMinutesBeforeSentAt !== null
  const minutesBeforeDone = form.doneDate.trim() !== ''
  const minutesBeforeDisabled = reminderArchived || minutesBeforePrereqsMissing || minutesBeforeAlreadySent || minutesBeforeDone
  const minutesBeforeTooltip = reminderArchived
    ? 'Reminders are not available for archived Requests.'
    : minutesBeforeDone
      ? 'This Request is already marked Done.'
      : minutesBeforePrereqsMissing
        ? 'A Minutes-before Reminder needs a Due Date and Due Time.'
        : minutesBeforeAlreadySent
          ? 'The minutes-before Reminder has already been sent for this Request.'
          : undefined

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
              checked={form.reminderEnabled}
              disabled={reminderDisabled}
              onChange={(e) => set('reminderEnabled', e.target.checked)}
            />
            <span>Day before</span>
          </label>
          <label
            className={`reminderitem${dayOfDisabled ? ' reminderitem-disabled' : ''}`}
            title={dayOfTooltip}
          >
            <input
              type="checkbox"
              checked={form.reminderDayOfEnabled}
              disabled={dayOfDisabled}
              onChange={(e) => set('reminderDayOfEnabled', e.target.checked)}
            />
            <span>Day of</span>
          </label>
          <label
            className={`reminderitem${overdueReminderDisabled ? ' reminderitem-disabled' : ''}`}
            title={overdueReminderTooltip}
          >
            <input
              type="checkbox"
              checked={form.overdueReminderEnabled}
              disabled={overdueReminderDisabled}
              onChange={(e) => set('overdueReminderEnabled', e.target.checked)}
            />
            <span>Day after</span>
          </label>
          <label
            className={`reminderitem${minutesBeforeDisabled ? ' reminderitem-disabled' : ''}`}
            title={minutesBeforeTooltip}
          >
            <input
              type="checkbox"
              checked={form.reminderMinutesBeforeEnabled}
              disabled={minutesBeforeDisabled}
              onChange={(e) => set('reminderMinutesBeforeEnabled', e.target.checked)}
            />
            <span>
              <select
                value={form.reminderMinutesBeforeValue}
                disabled={minutesBeforeDisabled}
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
        </div>
      </div>
    )
  }

  // Overdue Due Date (owner, 2026-08-22: "The overdue Due Date in red would
  // be a nice touch.") — same calendar-date-only comparison as every other
  // overdue treatment in this app (Main Screen rows, print reports' `status`
  // at line ~1668), not the cron route's own timezone-aware precision. A
  // Done Request or an archived one is never "overdue" regardless of Due
  // Date, matching the Reminder checkboxes' own grey-out reasoning above.
  const isOverdue =
    archivedAt === null && form.doneDate.trim() === '' && form.dueDate.trim() !== '' && form.dueDate < todayIso()

  // Barnaby mascot state (2026-12-19 trial; precedence corrected
  // 2026-12-25, owner-reported) — Repeat now wins over Done. The original
  // Dec 19 order checked Done first ("completed" is the most specific fact
  // about the Request") — reversed because a repeating Request that's
  // marked Done is still an active series (generation runs off Due Date,
  // never Done Date, per CLAUDE.md's own Repeat history), matching the
  // Repeating state's own established Barnaby copy, "Repeating is not
  // affected by a Done status for this item" — which that copy can never
  // actually be seen to confirm if Done silently hides the Repeating state
  // outright. Overdue, then "no Due Date yet" reads as Neutral, else Open.
  const barnabyState: BarnabyState =
    repeatRule !== null
      ? 'repeating'
      : form.doneDate.trim() !== ''
        ? 'completed'
        : isOverdue
          ? 'overdue'
          : form.dueDate.trim() === ''
            ? 'neutral'
            : 'open'

  // Manual "Send Reminder" (owner, 2026-08-22) — mints a fresh response-link
  // token (issue_request_link, migration 008, same owner-only RPC
  // CreateRequestForm.tsx's own automatic Initial-email flow already calls)
  // and posts it to /api/email/send-reminder, which reuses the automatic
  // "Day after" notice's own template. Deliberately does not touch any of
  // the three Reminder checkboxes or their _sent_at columns above — this is
  // an independent, in-the-moment override, not a substitute for or a
  // trigger of the automated system.
  async function handleSendReminder() {
    setReminderResult(null)
    setSendingReminder(true)

    const { data: linkToken, error: linkError } = await supabase.rpc('issue_request_link', {
      p_request_id: requestId,
    })

    if (linkError || !linkToken) {
      setSendingReminder(false)
      setReminderResult({ ok: false, text: 'Could not create a response link. Please try again.' })
      return
    }

    const { data: sessionData } = await supabase.auth.getSession()
    const accessToken = sessionData.session?.access_token

    if (!accessToken) {
      setSendingReminder(false)
      setReminderResult({ ok: false, text: 'Your session has expired. Please sign in again.' })
      return
    }

    try {
      const res = await fetch('/api/email/send-reminder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          requestId,
          link: `${window.location.origin}/r/${linkToken}`,
        }),
      })
      const json: { sent?: boolean; reason?: string } = await res.json()

      setSendingReminder(false)
      if (json.sent) {
        setReminderResult({ ok: true, text: 'Reminder sent.' })
      } else if (json.reason === 'not_configured') {
        setReminderResult({ ok: false, text: 'Email sending is not configured yet.' })
      } else if (json.reason === 'not_overdue') {
        // Wording fixed 2026-09-25 — the route's own 'not_overdue' reason
        // actually fires on Done/archived (a stale button click), not on
        // the Request no longer being overdue; the old text stopped making
        // sense once Send Reminder could be shown on a not-yet-overdue
        // Request at all (the Features band's own Reminders checkbox,
        // originally migration 044's now-retired always_show_send_reminder).
        setReminderResult({ ok: false, text: 'This Request has already been marked Done or archived.' })
      } else {
        setReminderResult({ ok: false, text: 'The Reminder could not be sent. Please try again.' })
      }
    } catch {
      setSendingReminder(false)
      setReminderResult({ ok: false, text: 'The Reminder could not be sent. Please try again.' })
    }
  }

  // "Archive this Request" (owner, 2026-09-16) — a standalone one-click
  // archive from the Detail screen itself, shown only once the Request is
  // Done (rendered inside ConversionBanner.tsx, to the left of its own
  // "Create a ToDo from this Request" button). Uses set_archived() (migration
  // 055), the same RPC Archive's own Archive action already calls for
  // owned Sent Requests — not a plain client .update(), since that RPC also
  // logs the Admin Statistics 'archived' event in the same transaction.
  // Navigates back on success, same as Close/Cancel — an archived Request no
  // longer belongs in the live list this screen was opened from.
  async function handleArchiveThis() {
    setArchiving(true)
    const { error: archiveRpcError } = await supabase.rpc('set_archived', {
      p_request_ids: [requestId],
      p_archived: true,
    })
    setArchiving(false)
    if (archiveRpcError) {
      setError(archiveRpcError.message)
      return
    }
    router.back()
  }

  // §6.44 PROPOSED — reuses .donerow/.donenote (the same "Strip-tint box,
  // text left, button right" component already used for quick-Done bands
  // and the Repeat band) rather than a new shape. Note text was Jim's own
  // exact wording, 2026-08-23 ("This action is unrelated to the Reminder
  // schedule above.") — revised 2026-09-01, same batch as the Archive
  // Delete chip: "above" assumed the Reminders-until-Done banner is always
  // visible on this screen, which isn't true once the owner's own "Show
  // Reminders" toggle (request_reminders_enabled) is off — the panel can
  // render with nothing "above" it to refer to. Now reads "This action is
  // unrelated to scheduled Reminders." unconditionally, regardless of
  // whether the banner is currently shown.
  // 2026-12-07 (Jim): "If the user were to click the Reminders option, in
  // addition to the normal Reminder options on the Detail Screens - the Send
  // Reminder button should also be shown" — so a checked Reminders box in
  // the Features band shows it too, while the Request is still open.
  // 2026-12-25 (owner-reported, two rounds): "Being overdue" used to show
  // this panel on its own, independent of the Reminders checkbox, and a
  // separate Account Options toggle ("Always show Send Reminder button,"
  // migration 044) could force it to show regardless of anything else —
  // both predate the Features band ever existing, back when hiding
  // Reminders never actually disabled anything. Now that unchecking
  // Reminders and clearing really does turn off this Request's own
  // reminders, "if Reminders is unchecked [it] should be cleared" — full
  // stop, no override. requestRemindersEnabled's own initial checked state
  // already is "the Default" (pre-filled from the account's own Reminders
  // default, or from the Request's own existing reminder data — see
  // load() above), so that half of the owner's own rule ("If the Default
  // is to show it, it should be shown") falls out for free from the
  // existing checkbox, with nothing further needed here. The standalone
  // "Always show Send Reminder button" toggle (still live in Account
  // Options/AccountForm.tsx, still a real `profiles` column) has no effect
  // on this screen as of this change — flagged to the owner rather than
  // silently left half-working.
  function sendReminderPanel() {
    const remindersShown = requestRemindersEnabled && archivedAt === null && form.doneDate.trim() === ''
    if (!remindersShown) return null
    return (
      <div className="donerow">
        <span className="donenote" style={reminderResult && !reminderResult.ok ? { color: 'var(--alert-red)' } : undefined}>
          {reminderResult ? reminderResult.text : 'This action is unrelated to scheduled Reminders.'}
        </span>
        <button
          className="btn-secondary"
          type="button"
          onClick={handleSendReminder}
          disabled={sendingReminder}
        >
          {sendingReminder ? 'Sending…' : 'Send Reminder'}
        </button>
      </div>
    )
  }

  // Change-notification email (2026-09-02, owner request — "I think all
  // changes warrant an email to the other party... We don't currently need
  // an option not to send an email."). computeChangedFieldLabels() diffs
  // the live form against initialFormRef's own load-time snapshot (already
  // maintained for hasChanges above), plus the dialogChanged/
  // attachmentsChanged flags neither snapshot can see. Deliberately
  // excludes the Reminder checkboxes and Repeat — see CHANGED_FIELD_LABELS'
  // own comment in email.ts. Gated on categoriesEnabled/requestTimeEnabled
  // so a hidden field's own value never appears in the list purely because
  // its stored value happens to differ (it was never shown or editable this
  // visit either way).
  function computeChangedFieldLabels(): string[] {
    if (!initialFormRef.current) return []
    const snap = initialFormRef.current
    // No longer gated on categoriesEnabled/requestTimeEnabled (2026-12-07):
    // with the Features band, a hidden-but-retained value never changes,
    // and a Cleared one (Time/Category removed via the band) is a real
    // change the recipient should hear about.
    const labels: string[] = []
    if (form.dueDate !== snap.dueDate) labels.push('Due Date')
    if (form.dueTime !== snap.dueTime) labels.push('Due Time')
    if (form.description !== snap.description) labels.push('Description')
    // Category deliberately omitted (2026-12-07, Jim: "a Category change
    // should not generate an email") — Category is the sender's private
    // label, never shown to the recipient (PRD §2.3).
    if (form.doneDate !== snap.doneDate) labels.push('Done Date')
    if (form.doneTime !== snap.doneTime) labels.push('Done Time')
    if (dialogChanged) labels.push('Dialog')
    if (attachmentsChanged) labels.push('Attachments')
    if (confirmationNewlyOn) labels.push('Receipt Confirmation')
    if (confirmationResend) labels.push('Receipt Confirmation Again')
    return labels
  }

  // Add to Calendar (2026-12-07, Jim: "it is more important to just make
  // the feature available") — the owner's own calendar entry for a Request
  // they sent. Same native/.ics split as TodoDetailForm.tsx's own
  // handleAddToCalendar; kind 'sent' gives owner-facing wording (no
  // "click to respond" text or signup pitch) and links back to this screen.
  const calendarDueTime = requestTimeEnabled && form.dueTime.trim() !== '' ? form.dueTime : null
  function calendarPayload() {
    return {
      id: requestId,
      description: form.description,
      due_date: form.dueDate.trim() === '' ? null : form.dueDate,
      due_time: calendarDueTime,
      owner_name: null,
    }
  }

  function handleAddToCalendar() {
    if (Capacitor.isNativePlatform()) {
      const fields = buildCalendarEventFields(calendarPayload(), window.location.href, { kind: 'sent' })
      NativeCalendar.addEvent({
        title: fields.title,
        description: fields.description,
        startMillis: fields.start.getTime(),
        endMillis: fields.end.getTime(),
        allDay: fields.allDay,
      }).catch((err) => {
        console.warn('[add-to-calendar] native addEvent failed:', err)
      })
      return
    }
    setCalendarDialogOpen(true)
  }

  function performAddToCalendarDownload(alarms: IcsAlarmOffset[]) {
    const content = buildIcsContent(calendarPayload(), window.location.href, {
      kind: 'sent',
      omitMethod: true,
      alarms,
    })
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

  // Fire-and-forget, mirrors handleSendReminder's own token-minting shape
  // above — never blocks or can undo the Save that already succeeded, same
  // posture CreateRequestForm.tsx's own Initial Request email call takes.
  async function sendChangeNotification(changedFieldLabels: string[]) {
    if (changedFieldLabels.length === 0) return
    try {
      const { data: linkToken, error: linkError } = await supabase.rpc('issue_request_link', {
        p_request_id: requestId,
      })
      if (linkError || !linkToken) return
      const { data: sessionData } = await supabase.auth.getSession()
      const accessToken = sessionData.session?.access_token
      if (!accessToken) return
      await fetch('/api/email/send-request-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          requestId,
          link: `${window.location.origin}/r/${linkToken}`,
          changedFields: changedFieldLabels,
        }),
      })
    } catch {
      // Best-effort — the Request itself already saved successfully.
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!validate()) return

    const changedFieldLabels = computeChangedFieldLabels()
    // Category isn't in changedFieldLabels (it never emails the recipient),
    // so track it separately for Admin Statistics — see below.
    const categoryChanged =
      initialFormRef.current !== null &&
      (selectedCategory?.id ?? null) !== initialFormRef.current.categoryId
    setSaving(true)

    const { error: updateError } = await supabase
      .from('requests')
      .update({
        due_date: form.dueDate.trim() === '' ? null : form.dueDate,
        due_time: form.dueTime.trim() === '' ? null : form.dueTime,
        done_date: form.doneDate.trim() === '' ? null : form.doneDate,
        done_time: form.doneTime.trim() === '' ? null : form.doneTime,
        category_id: selectedCategory?.id ?? null,
        description: form.description.trim(),
        reminder_enabled: form.reminderEnabled,
        reminder_day_of_enabled: form.reminderDayOfEnabled,
        overdue_reminder_enabled: form.overdueReminderEnabled,
        // Re-gated on Due Time actually being set, same reasoning as
        // CreateRequestForm.tsx's own insert payload.
        reminder_minutes_before_enabled: form.dueTime.trim() !== '' && form.reminderMinutesBeforeEnabled,
        reminder_minutes_before_value: form.reminderMinutesBeforeValue,
        repeat_rule: repeatRule,
        repeat_occurrence_index: repeatRule ? (repeatOccurrenceIndex ?? 1) : null,
        repeat_series_id: repeatSeriesId,
        // Features band Confirmation (2026-12-07) — only ever turns it on;
        // migration 074's trigger still refuses it for a non-Subscriber.
        ...(confirmationNewlyOn ? { receipt_confirmation_requested: true } : {}),
        ...((confirmationNewlyOn || confirmationResend) && requestedAtSupported
          ? { receipt_confirmation_requested_at: new Date().toISOString() }
          : {}),
        // Un-archive-on-clear (owner request, 2026-08-17): clearing Done
        // Date on a Request that was archived returns it to active status
        // — preserved unchanged in every other case (including a non-
        // archived Request's Done Date being cleared, where archivedAt is
        // already null and this is a harmless no-op).
        archived_at: form.doneDate.trim() === '' ? null : archivedAt,
      })
      .eq('id', requestId)

    setSaving(false)

    if (updateError) {
      setError(updateError.message)
      return
    }

    // Feature-usage tracking (2026-11-23, migration 104) — gated on the
    // exact same values the update above just wrote, so they can't drift
    // from what was actually saved. See CreateRequestForm.tsx's identical
    // comment on its own insert path.
    if (
      form.reminderEnabled ||
      form.reminderDayOfEnabled ||
      form.overdueReminderEnabled ||
      (form.dueTime.trim() !== '' && form.reminderMinutesBeforeEnabled)
    ) {
      void supabase
        .rpc('log_feature_usage', { p_feature: 'reminder_set' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (reminder_set) failed:', error.message)
        })
    }
    if (repeatRule !== null) {
      void supabase
        .rpc('log_feature_usage', { p_feature: 'repeat_set' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (repeat_set) failed:', error.message)
        })
    }

    // Admin Statistics (2026-12-07, Jim: "count Request Category changes in
    // Admin Statistics too"). send-request-update logs the 'changed' event
    // whenever another stats-worthy field changed; a Category change on its
    // own sends no email, so log it here instead — once, never twice.
    if (categoryChanged && !hasStatsWorthyChange(changedFieldLabels)) {
      void supabase
        .rpc('log_event', {
          p_subject_type: 'request',
          p_subject_id: requestId,
          p_action: 'changed',
          p_detail: { fields: ['Category'] },
        })
        .then(({ error }) => {
          if (error) console.error('log_event (request changed) failed:', error.message)
        })
    }

    void sendChangeNotification(changedFieldLabels)

    // router.back(), not push('/') — this screen is only ever reached by
    // clicking a Sent row on the Main Screen, so back() returns to that
    // exact history entry. Next restores its scroll position automatically
    // on back navigation; push('/') would instead mount a fresh Main Screen
    // at the top. The Main Screen still remounts and refetches either way
    // (no Cache Components/Activity in this app yet — see CLAUDE.md), so the
    // edited due date/done date/etc. show correctly, not stale.
    router.back()
  }

  function handleCancel() {
    router.back()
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

  if (loadError) {
    return (
      <div className="frame-none">
        <div className="app">
          <WypHeader />
          <div className="subempty">{loadError}</div>
        </div>
      </div>
    )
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
          <BarnabyIcon state={barnabyState} itemType="Request" role="sent" screen="item-detail" hasItem size={56} placement="right" />
          <span className="glabel">Request Detail</span>
          <span className="bandcluster">
            <button className="btn" type="submit" form="request-detail-form" disabled={saving || (!hasChanges && !contentChanged)}>
              {saving ? 'Sending…' : 'Send'}
            </button>
            <button className="btn-secondary" type="button" onClick={handleCancel} disabled={saving}>
              {hasChanges ? 'Cancel' : 'Close'}
            </button>
          </span>
        </div>

        <div className="noticeband"><b>Note:</b> The Request Recipient is notified of changes.</div>

        <div className="scroll">
          <form className="form" id="request-detail-form" onSubmit={handleSubmit} noValidate>

            {/* Add to Calendar + Features band (2026-12-07, Jim's own
                mockup) — the same per-item feature choices Create Request
                offers, so a feature can be added after the Request exists.
                Checked state comes from the account default OR this
                Request's own data (see load()). */}
            <div className="fieldact">
              <button className="btn" type="button" onClick={handleAddToCalendar}>
                Add to Calendar
              </button>
            </div>

            <div className="featuresband">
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
                          form.dueTime.trim() !== '' || form.doneTime.trim() !== '',
                          () => {
                            setRequestTimeEnabled(false)
                            setForm((f) => ({ ...f, dueTime: '', doneTime: '', reminderMinutesBeforeEnabled: false }))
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
                {/* Confirmation — Subscriber-only to add (migration 074);
                    shown regardless of tier once already requested, since
                    gates govern adding, never viewing. Locked checked once
                    requested: a confirmation can't be withdrawn. */}
                {/* Hidden for Free accounts (2026-12-08, Jim: "they cannot
                    use the feature") — the status line below the Recipient
                    still shows any confirmation already requested. */}
                {tier === 'subscriber' && (
                  <label
                    className="featurecheck"
                    title={
                      receiptConfirmedAt
                        ? 'The Recipient has confirmed receipt.'
                        : archivedAt !== null
                          ? 'Not available for archived Requests.'
                          : undefined
                    }
                  >
                    <input
                      type="checkbox"
                      checked={confirmationOn}
                      disabled={receiptConfirmedAt !== null || archivedAt !== null}
                      onChange={(e) => setConfirmationOn(e.target.checked)}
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
                        return
                      }
                      const anyReminderActive =
                        form.reminderEnabled ||
                        form.reminderDayOfEnabled ||
                        form.overdueReminderEnabled ||
                        form.reminderMinutesBeforeEnabled
                      if (!anyReminderActive) {
                        setRequestRemindersEnabled(false)
                        return
                      }
                      // Hiding the banner never stops reminders from
                      // sending, so the dialog offers turning them off.
                      setDiscardPrompt({
                        label: 'Reminders',
                        body: 'Reminders are set for this Request. Hiding them does not stop them from being sent. Keep them, or turn them all off?',
                        retainLabel: 'Keep Reminders',
                        clearLabel: 'Turn Off',
                        onRetain: () => setRequestRemindersEnabled(false),
                        onClear: () => {
                          setRequestRemindersEnabled(false)
                          setForm((f) => ({
                            ...f,
                            reminderEnabled: false,
                            reminderDayOfEnabled: false,
                            overdueReminderEnabled: false,
                            reminderMinutesBeforeEnabled: false,
                          }))
                        },
                      })
                    }}
                  />
                  <span>Reminders</span>
                </label>
              </div>
              {tier === 'subscriber' && confirmationOutstanding && (
                <p className="featuresband-note">
                  {confirmationOn
                    ? 'Another Confirmation request will be sent when you click Send.'
                    : `An unresponded-to Confirmation request was sent on ${formatLongDate(
                        receiptConfirmationRequestedAt ?? createdAt
                      )}.`}
                </p>
              )}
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
                    {discardPrompt.body ??
                      `This Request has a value set for ${discardPrompt.label}. Keep it as saved, or clear it when you Send?`}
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
                      {discardPrompt.retainLabel ?? 'Keep'}
                    </button>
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

            <div className="fgroup">
              <div className="metarow"><span className="mlabel">Created:</span><span className="mval">{formatLongDateTime(createdAt)}</span></div>
              <div className="metarow"><span className="mlabel">Recipient:</span><span className="mval">{recipientName}</span></div>
              {/* Receipt Confirmation status (migration 069, 2026-09-24) —
                  read-only here; only Create Request has the checkbox that
                  sets receiptConfirmationRequested. Hidden entirely when
                  the option wasn't requested for this Request. */}
              {receiptConfirmationRequested && (
                <div className="metarow">
                  <span className="mlabel">Receipt Confirmation:</span>
                  <span className="mval">
                    {receiptConfirmedAt ? `Confirmed on ${formatMDYFromTimestamp(receiptConfirmedAt)}` : 'Awaiting confirmation'}
                  </span>
                </div>
              )}
            </div>

            {/* Reminders until Done banner — moved here from its old
                standalone bottom-of-form row (2026-08-19, owner's own new
                design: Date/Recipient plus a quick-access Reminder control
                near the top, mirrored onto Request Response/Response Detail
                too), then expanded from a single checkbox into the two-item
                banner (2026-08-20, §6.41). Own full-width row below the
                metarow block, not beside it — a side-by-side Date/Recipient
                + control layout was tried and reverted here once already
                (.metatop/.metacol, 2026-08-10, word-wrapped "Wednesday,
                August 10," on a narrow Android phone); staying full-width
                avoids repeating that. */}
            {requestRemindersEnabled && reminderBanner()}

            {/* Manual "Send Reminder" (§6.44 PROPOSED, 2026-08-22) — placed
                directly after the automated Reminders-until-Done banner:
                automated options first, then the manual override, both in
                the same "Reminders" area of the screen rather than scattered
                (owner: "It could go after or before the Reminders in its own
                section/panel."). Renders while overdue, or unconditionally
                once the owner's own "Always show Send Reminder button"
                Account preference is on (migration 044, 2026-08-23). */}
            {sendReminderPanel()}

            {/* Due/Done Date+Time, redesigned 2026-10-08 (owner-reported,
                real iPhone WebKit rendering bug) — DateTimeField.tsx
                replaces the old requestTimeEnabled-branched markup (paired
                side-by-side rows when on, a collapsed combined Due Date +
                Done Date row when off): Date always renders full width,
                with Time an opt-in "+ Add Time" link rather than a
                side-by-side pair, so there's no longer a separate
                collapsed-row case to maintain — timeEnabled alone now
                covers both of the old branches. */}
            <DateTimeField
              idPrefix="dd"
              dateLabel="Due Date"
              timeLabel="Due Time"
              dateValue={form.dueDate}
              onDateChange={(v) => set('dueDate', v)}
              timeValue={form.dueTime}
              onTimeChange={(v) => set('dueTime', v)}
              timeEnabled={requestTimeEnabled}
              // 2026-12-07 (Jim) — with the Features band here too, a
              // checked Time box shows Due Time directly, as on Create.
              timeAlwaysExpanded
              required
              dateClassExtra={isOverdue ? 'overdue-date' : ''}
            />
            <DateTimeField
              idPrefix="dnd"
              dateLabel="Done Date"
              timeLabel="Done Time"
              dateValue={form.doneDate}
              onDateChange={(v) => set('doneDate', v)}
              timeValue={form.doneTime}
              onTimeChange={(v) => set('doneTime', v)}
              timeEnabled={requestTimeEnabled}
              dateClassExtra={isDoneLate(form.dueDate, form.doneDate) ? 'overdue-date' : ''}
            />

            {/* Un-archive-on-clear advisory (owner request, 2026-08-17) —
                only shows when this Request was loaded already archived AND
                Done Date is currently empty (about to be cleared on Save).
                Save itself does the actual work — see handleSubmit's
                archived_at expression. */}
            {archivedAt !== null && form.doneDate.trim() === '' && (
              <p className="subnote">
                This Request will be returned to active status and will appear in your lists again once saved.
              </p>
            )}

            {/* Repeat (§6.42 PROPOSED) — available to every tier; Free's own
                limit is now a cap on concurrently-active Repeats, enforced
                and explained by RepeatControl itself (redesigned
                2026-11-02, see repeatRule.ts's own header comment). Gated
                on requestRepeatEnabled (migration 086) — whether Repeat is
                offered at all on this account, same precedent as
                categoriesEnabled just above. Greyed until a Due Date is
                entered, or when this Request is archived — Jim's own
                spec.

                `|| repeatRule !== null` added 2026-11-08 — owner-reported:
                "If opening a repeating item and the show repeat is not
                selected in Account options, the repeat is not shown - if
                an item is set to repeat, the repeat information should be
                shown - regardless of the options setting." The account
                option governs whether Repeat is *offered* (CLAUDE.md's own
                Entitlements rule: gates govern adding, never viewing) —
                turning it off after a Request was already set to repeat
                shouldn't hide that fact. A Request with no repeat_rule at
                all still correctly stays hidden when the option is off. */}
            {/* 2026-12-07 — plain requestRepeatEnabled now: the Features
                band's Repeat box opens checked whenever repeatRule is set
                (see load()), so the old `|| repeatRule !== null` view
                guarantee still holds, and "Keep" on unchecking can hide it. */}
            {requestRepeatEnabled && (
              <RepeatControl
                rule={repeatRule}
                dueDate={form.dueDate}
                onSave={(rule) => {
                  setRepeatRule(rule)
                  setRepeatOccurrenceIndex((current) => current ?? 1)
                  // repeat_series_id (migration 068) — only ever generated
                  // once, the first time Repeat is added to a row that never
                  // had a series id; editing an already-repeating row's rule
                  // keeps whatever id it loaded with.
                  setRepeatSeriesId((current) => current ?? crypto.randomUUID())
                }}
                onRemove={() => setRepeatRule(null)}
                disabled={form.dueDate.trim() === '' || archivedAt !== null}
                disabledReason={
                  archivedAt !== null
                    ? 'Repeats are not available for archived Requests.'
                    : 'Please select a Due Date before adding a Repeat.'
                }
                tier={tier}
              />
            )}

            {/* Category row — only when the account has turned Private
                Category on (migration 018, 2026-08-13). See
                CreateRequestForm.tsx's identical gate for the full
                reasoning. Note: if this particular Request already has a
                category_id from before the account turned it off, that
                value stays in the database untouched — it just isn't
                shown or editable here until Category is turned back on. */}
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
                  <button className="btn" type="button" onClick={openAddCategory}>
                    Add Category
                  </button>

                  {showCategoryResults && (
                    <div className="lookup-results" role="listbox">
                      {filteredCategories.length === 0 ? (
                        <div className="lookup-empty">
                          {categoryQueryEmpty ? 'No categories yet — use Add Category.' : 'No matching category — use Add Category.'}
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

            <div className={`fgroup${descInvalid ? ' is-invalid' : ''}`}>
              <div className="descwrap">
                <textarea
                  ref={descRef}
                  className="ftextarea ftextarea-plain ftextarea-autosize req"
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

            {/* Dialog — existing thread, read live from the database. Add
                Dialog writes immediately (not staged for Send) since this
                Request already exists. Simplified empty-state row (§6.32,
                2026-08-11): with no entries, a single .frow — .actlabel +
                Add Dialog — replaces the old always-shown .panel with its
                "No Dialog entries yet." placeholder text. */}
            <div className="fgroup">
              {sortedDialog.length === 0 ? (
                <div className="frow">
                  <span className="actlabel">
                    Questions, Answers, Comments <span className="subnote">(optional)</span>
                  </span>
                  <button className="btn" type="button" onClick={openDialogModal}>
                    Add Dialog
                  </button>
                </div>
              ) : (
                <>
                  <div className="fieldact">
                    <button className="btn" type="button" onClick={openDialogModal}>
                      Add Dialog
                    </button>
                  </div>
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
                </>
              )}
            </div>

            {/* Attachments (Week 5 Priority 3, 2026-08-14) — real upload/
                list/delete via AttachmentsPanel. Free-with-a-storage-cap
                as of 2026-08-27 (was subscriber-only) — canAdd is now
                always true; extraNote surfaces the Free-tier 100 MB
                allowance before the owner hits it (re-checked server-side
                regardless). */}
            <AttachmentsPanel
              requestId={requestId}
              mode="file"
              canAdd={true}
              extraNote={tier !== 'subscriber' ? '100 MB total' : null}
              authToken={authToken}
              recipientToken={null}
              isOwner={true}
              currentUserId={currentUserId}
              ownerLabel={ownerName ?? 'You'}
              showCarryToggle={repeatRule !== null}
              onContentChange={(count) => {
                setContentChanged(true)
                setAttachmentsChanged(true)
                setLiveAttachmentCount(count)
              }}
            />

            {/* Request<->ToDo conversion (2026-08-26) — see
                ConversionBanner.tsx's own header comment. */}
            <ConversionBanner
              direction="request-to-todo"
              sourceType="owned"
              sourceId={requestId}
              isDone={form.doneDate.trim() !== ''}
              description={form.description}
              categoryName={selectedCategory?.name ?? null}
              categoriesEnabled={categoriesEnabled}
              dueDate={form.dueDate.trim() === '' ? null : form.dueDate}
              dialogEntries={dialogList.map((e) => ({
                id: e.id,
                kind: e.kind,
                body: e.body,
                who: e.who,
                repliesToId: e.replies_to_id,
              }))}
              attachmentCount={liveAttachmentCount}
              canCopyAttachments={tier === 'subscriber'}
              archiveAction={
                archivedAt === null
                  ? { label: 'Archive', busy: archiving, onArchive: handleArchiveThis }
                  : undefined
              }
            />

            {error && (
              <p className="ferror" role="alert" style={{ marginTop: 4 }}>
                {error}
              </p>
            )}
          </form>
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

              {/* Owner-reported (2026-08-10, found testing Request Response,
                  same logic applies here): after answering one of two open
                  Questions, reopening Add Dialog and picking Answer showed
                  nothing — the remaining single open Question was linked
                  silently, with no visual confirmation of which one.
                  Originally scoped (2026-08-07) to show only when more than
                  one Question was open; relaxed to any open Question (>0),
                  so composing an Answer always confirms what it's answering.
                  Follow-up (same day, same source): a single open Question's
                  row already renders .selected, the identical treatment a
                  multi-row picker uses for "the one you've clicked" — so the
                  .subnote below only appears in the single-question case,
                  where it's true and disambiguating. */}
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

        <AddToCalendarAlarmsDialog
          open={calendarDialogOpen}
          onCancel={() => setCalendarDialogOpen(false)}
          onConfirm={(alarms) => {
            setCalendarDialogOpen(false)
            performAddToCalendarDownload(alarms)
          }}
          hasDueTime={calendarDueTime !== null}
        />
      </div>

      {/* Single-item print (2026-08-15) — same .print-report/.prow shape
          MainScreen.tsx's own Print Reports use for a whole section, "the
          same format... used for the single item" (owner). Column-header
          row added same day (owner-reported missing entirely) — plain
          static labels, no sort arrow, since there's nothing to sort with
          only one record. Uses .detail3 (To/Due/Done, no separate Date
          column) rather than .pcolbar.psr's 4-column template — see that
          class's own comment in globals.css for the layout bug this also
          fixed. .no-print/@media print above make this the only thing
          visible when printing, same mechanism as Main Screen. */}
      {showPrint && (
        <div className="print-report">
          <div className="ptitle">Request Detail</div>
          <div className="pcolbar detail3">
            <span className="namecell">
              <span className="c-nm">To</span>
              <span className="c-desc">Description</span>
            </span>
            <span className="c-due">Due</span>
            <span className="c-dn">Done</span>
          </div>
          <div className="prows">
            {(() => {
              const status = form.doneDate ? 'done' : form.dueDate && form.dueDate < todayIso() ? 'overdue' : 'open'
              return (
                <div className={`prow${status === 'overdue' ? ' overdue' : ''}${status === 'done' ? ' done' : ''}`}>
                  <div className="pr1 detail3">
                    <span className="pnm">{recipientName || '—'}</span>
                    <span className="pdue">
                      {formatMDYSlash(form.dueDate || null)}
                      {requestTimeEnabled && form.dueTime && <span className="ptime">{'  '}{formatTime12h(form.dueTime)}</span>}
                    </span>
                    <span className={`pdn${isDoneLate(form.dueDate, form.doneDate) ? ' late' : ''}`}>
                      {formatMDYSlash(form.doneDate || null)}
                      {requestTimeEnabled && form.doneTime && <span className="ptime">{'  '}{formatTime12h(form.doneTime)}</span>}
                    </span>
                  </div>
                  <div className="pr2">
                    <span className="pdesc">
                      {categoriesEnabled && categoryPrefix(form.categoryName)}
                      {form.description}
                    </span>
                  </div>
                  <PrintRepeatLine rule={repeatRule} dueDate={form.dueDate} />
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
