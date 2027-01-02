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
import { type RepeatRule, describeRepeat } from '@/lib/repeatRule'
import { useSpeechDictation } from '@/lib/useSpeechDictation'
import { isDoneLate } from '@/lib/lateDone'
import { printWithExpandedWindow } from '@/lib/platform'
import { isKeyboardDevice, scrollLookupFieldToTop, scrollActiveLookupFieldToTop } from '@/lib/lookupField'
import NativeCalendar from '@/lib/nativeCalendar'
import IconButton from './IconButton'

/**
 * ToDo Detail (§9.4) — converted from
 * design/screens/WYP_todo_detail_palette1.html. Started as a byte-for-byte
 * duplicate of Create ToDo (owner's original instruction); two deviations
 * were added going live (2026-08-09), both because this screen views an
 * EXISTING ToDo rather than drafting a new one — see that mockup's file
 * header comment for the fuller reasoning:
 *
 * 1. Done Date/Time — owner-confirmed via AskUserQuestion, since otherwise
 *    there'd be no way to mark a ToDo Done through the UI at all.
 * 2. Dialog panel shows the EXISTING thread (dynamic Answer unlocking, which-
 *    Question picker) instead of Create ToDo's blank staged list — same
 *    reasoning as Request Detail, applied without a separate ask since it
 *    follows directly from the same "Detail screens show real data" logic.
 *
 * HARD DEPENDENCY: selects `dialog.replies_to_id` (migration 006) — see
 * RequestDetailForm.tsx's identical note.
 *
 * profiles.todo_dates_enabled (migration 022, 2026-08-14) — off by default;
 * see CreateTodoForm.tsx's identical gate for the full reasoning. Off
 * collapses the quick-Done band and Due/Done Date row into a single §6.35
 * Status chip row (Open/Done). Unlike Create ToDo, this screen can load an
 * EXISTING done_date — the initial Status shown is derived from it once, on
 * load (Open if empty, Done if not); leaving Status on "Done" for an
 * already-done ToDo and saving preserves that original done_date rather
 * than overwriting it to today, matching the "hidden, not clobbered"
 * convention this app already uses for Category/Due Time elsewhere.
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

type TodoFormState = {
  priority: 1 | 2 | 3
  dueDate: string
  dueTime: string
  doneDate: string
  doneTime: string
  categoryName: string
  description: string
  reminderEnabled: boolean
  reminderDayOfEnabled: boolean
  overdueReminderEnabled: boolean
  // "Minutes before" (migration 077/078, 2026-10-09) — see
  // CreateRequestForm.tsx's identical field for the full reasoning.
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

function formatMDY(value: string | null): string {
  if (!value) return ''
  const [y, m, d] = value.slice(0, 10).split('-')
  return `${m}-${d}-${y.slice(2)}`
}

// Due/Done Time (migration 067, 2026-09-16) — same helper as
// RequestDetailForm.tsx's identical one, duplicated per this codebase's
// established per-file convention. This file's own print date format
// stays formatMDY (dash, above) rather than adopting RequestDetailForm's
// slash format — only the time suffix is new here.
function formatTime12h(value: string | null): string {
  if (!value) return ''
  const [hStr, mStr] = value.split(':')
  let h = parseInt(hStr, 10)
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12
  if (h === 0) h = 12
  return `${h}:${mStr} ${ampm}`
}

// formatMDYFromTimestamp (2026-09-02, owner-reported: Dialog entries showing
// tomorrow's date) — for a real timestamptz like dialog.created_at, unlike
// formatMDY above. formatMDY slices the ISO string's first 10 characters,
// correct for a date-only column but wrong here: it reads the UTC calendar
// date, which has already rolled to the next day whenever local time is
// evening or later in a negative-UTC-offset zone. new Date(value)'s
// getFullYear/getMonth/getDate are local-time-based, so they read the
// correct calendar day for the viewer.
function formatMDYFromTimestamp(value: string | null): string {
  if (!value) return ''
  const d = new Date(value)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${m}-${day}-${String(y).slice(2)}`
}

// 2026-08-17 — single-item print's new Priority column needs the same
// label the chip UI already renders as literal text ("ASAP"/"SOON"/
// "LATER"); no shared constant existed for it in this file until now.
const PRIORITY_LABEL: Record<number, string> = { 1: 'ASAP', 2: 'SOON', 3: 'LATER' }

function truncate(s: string, n = 60): string {
  return s.length > n ? s.slice(0, n - 3) + '...' : s
}

function categoryPrefix(name: string | null | undefined): string {
  return name ? `[${name}] ` : ''
}

// Same shape as MainScreen.tsx's own PrintAttachmentEntry — ToDos now use
// kind='file' real Attachments (2026-08-26), same as Requests, so this type
// is a byte-for-byte copy of RequestDetailForm.tsx's own rather than
// narrowed to the old reference-only shape.
type PrintAttachmentEntry = {
  id: string
  kind: 'file' | 'reference'
  file_name: string | null
  reference_url: string | null
  reference_note: string | null
}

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

// "Repeats: ..." print line — same shared builder and placement rule
// (preceding Dialog) as CreateRequestForm.tsx/RequestDetailForm.tsx's
// identical copies.
function PrintRepeatLine({ rule, dueDate }: { rule: RepeatRule | null; dueDate: string }) {
  if (!rule || !dueDate) return null
  return (
    <div className="prepeat">
      <span className="prepeathead">Repeats:</span> {describeRepeat(rule, dueDate)}
    </div>
  )
}

// Local calendar date as "YYYY-MM-DD", matching the native date input's own
// value format — mirrors CreateTodoForm.tsx's identical helper.
function todayISODate(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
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

export default function TodoDetailForm() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const todoId = params.id

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [form, setForm] = useState<TodoFormState>({
    priority: 1,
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

  // Private Category is now an opt-in account preference (migration 018,
  // 2026-08-13), off by default — see AccountForm.tsx and
  // CreateRequestForm.tsx's identical gate.
  const [categoriesEnabled, setCategoriesEnabled] = useState(false)
  // Features band disclosure (2026-12-25, Jim's own mockup) — always
  // starts collapsed, no persistence; see the CSS comment on
  // .featuresband-toggle for the full reasoning.
  const [featuresOpen, setFeaturesOpen] = useState(false)
  // §6.35 Status toggle (migration 022) — see the file-level comment.
  // todoStatus is derived from the loaded done_date once, in the load
  // effect below (open if empty, done if not) — it does not live-track
  // form.doneDate afterward, since when this is off the Due/Done Date
  // fields it would otherwise sync with aren't rendered at all.
  const [todoDatesEnabled, setTodoDatesEnabled] = useState(false)
  // Priority (migration 120). Shown when the account shows it and this ToDo
  // has one. priorityStart is what was loaded: with the account option off,
  // saving leaves the stored Priority alone.
  const [todoPriorityEnabled, setTodoPriorityEnabled] = useState(true)
  const [priorityStart, setPriorityStart] = useState<{ stored: 1 | 2 | 3 | null; shown: boolean }>({
    stored: null,
    shown: true,
  })
  // profiles.todo_time_enabled (migration 067, 2026-09-16) — see
  // AccountForm.tsx's identical gate.
  const [todoTimeEnabled, setTodoTimeEnabled] = useState(false)
  // A ToDo that already has a Due/Done Time keeps showing it even with the
  // Time option off (2026-12-01, Jim) -- the option governs adding a time,
  // never hiding one already set, same rule as Repeat. Push/email
  // Reminders already use a stored Due Time regardless of the option.
  //
  // Features band (2026-12-07) — that rule now lives in load(): the Time
  // box opens checked when a time is stored, so timeShown is just the box.
  // timeCleared marks a Time (or Date) "Clear" from the band, so Save
  // still writes the now-empty times even though Time is hidden.
  const timeShown = todoTimeEnabled
  const [timeCleared, setTimeCleared] = useState(false)

  // Features band — retain/clear dialog, same shape as
  // RequestDetailForm.tsx's own: "Keep" hides the section and leaves the
  // saved value alone; "Clear" removes it when Save is clicked.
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
  // profiles.todo_repeat_enabled (migration 086, 2026-11-02) — see
  // AccountForm.tsx's identical gate.
  const [todoRepeatEnabled, setTodoRepeatEnabled] = useState(false)
  // profiles.todo_reminders_enabled (migration 041, 2026-08-22) — see
  // AccountForm.tsx's identical gate.
  const [todoRemindersEnabled, setTodoRemindersEnabled] = useState(false)
  // reminder_sent_at (shared with Requests, already read by the cron
  // route's own Phase A2) — "already sent" grey-out for Day before, same
  // rule as RequestDetailForm.tsx's identical addition. reminderDayOfSentAt
  // (migration 042, 2026-08-22) is the identical marker for "Day of."
  const [reminderSentAt, setReminderSentAt] = useState<string | null>(null)
  const [reminderDayOfSentAt, setReminderDayOfSentAt] = useState<string | null>(null)
  // "Minutes before" (migration 077/078, 2026-10-09) — same already-sent
  // idempotency marker shape as the two above.
  const [reminderMinutesBeforeSentAt, setReminderMinutesBeforeSentAt] = useState<string | null>(null)
  const [todoStatus, setTodoStatus] = useState<'open' | 'done'>('open')
  // Un-archive-on-clear (owner request, 2026-08-17) — the row's own
  // archived_at as loaded, carried unchanged through Save unless Done
  // Date is being cleared this Save (see handleSubmit). Not itself
  // editable — there's no Archive/Un-archive control on this screen,
  // only the side-effect of clearing Done Date (or, with Due/Done Dates
  // off, switching the Status chip back to Open).
  const [archivedAt, setArchivedAt] = useState<string | null>(null)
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

  const doneDateRef = useRef<HTMLInputElement>(null)

  // Auto-growing Description (2026-08-19, owner request) — see
  // RequestDetailForm.tsx's identical descRef effect for the full
  // reasoning (Create ToDo's fresh-typed-and-scrolls case is unaffected by
  // this, per the owner's own scoping).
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
  // profiles.tier). Dialog Text gets its own independent dictating/
  // recognitionRef pair further down, since the two fields could
  // theoretically both want to dictate.
  const descriptionDictation = useSpeechDictation(form.description, (value) => set('description', value))
  const dialogDictation = useSpeechDictation(dialogModalBody, setDialogModalBody)

  // Attachments (2026-08-26, formerly Locations) — AttachmentsPanel does
  // its own fetching once these are known.
  const [tier, setTier] = useState<'free' | 'subscriber'>('free')
  // Date created — read-only, print-only (2026-08-17). Not part of `form`
  // since it's never editable/saved; same pattern as ownerName/tier above.
  // Needed for the single-item print's new Priority/Date/[Due]/Done first
  // line, matching Main Screen's/Archive's own ToDos print redesign.
  const [createdAt, setCreatedAt] = useState<string | null>(null)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [authToken, setAuthToken] = useState<string | null>(null)

  // Repeat (Jim's own recurrence-method design, 2026-08-21) — same
  // rule/occurrence-index pair as RequestDetailForm.tsx's own copy.
  const [repeatRule, setRepeatRule] = useState<RepeatRule | null>(null)
  const [repeatOccurrenceIndex, setRepeatOccurrenceIndex] = useState<number | null>(null)
  // repeat_series_id — see RequestDetailForm.tsx's identical comment
  // (migration 068, 2026-09-23).
  const [repeatSeriesId, setRepeatSeriesId] = useState<string | null>(null)

  // Print (2026-08-15) — same reasoning/pattern as RequestDetailForm.tsx's
  // identical addition. dialogList already has everything Dialog needs;
  // Attachments need their own small fetch since AttachmentsPanel keeps its
  // own list private.
  const [printAttachments, setPrintAttachments] = useState<PrintAttachmentEntry[]>([])
  const [showPrint, setShowPrint] = useState(false)
  const [printTick, setPrintTick] = useState(0)
  // liveAttachmentCount (2026-10-02, owner-reported) — ConversionBanner's
  // own attachmentCount prop used to read straight off printAttachments.length,
  // which is fetched once at mount for the Print feature and never updated
  // again — adding an attachment during this same visit left "Copy to
  // Create Request" unaware it existed. Seeded from the same initial fetch
  // below, then kept live by AttachmentsPanel's own onContentChange callback.
  const [liveAttachmentCount, setLiveAttachmentCount] = useState(0)

  function set<K extends keyof TodoFormState>(key: K, value: TodoFormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  // Close/Cancel label (2026-08-20) — same pattern as RequestDetailForm.tsx/
  // ResponseDetailForm.tsx's identical addition: a snapshot of every field
  // Save actually writes, taken once on load, compared live on every
  // render. Includes todoStatus alongside form's own fields — when
  // todoDatesEnabled is off, that's the only thing the Status chips change;
  // when it's on, todoStatus never moves from its load-time value (nothing
  // else sets it while the chips aren't rendered), so it's a harmless
  // always-equal comparison in that case rather than a special-cased one.
  // Dialog/Attachments/Locations excluded — same reasoning as the other two
  // screens, both already write immediately and independently of Cancel.
  const initialFormRef = useRef<{
    priority: 1 | 2 | 3 | null
    dueDate: string
    dueTime: string
    doneDate: string
    doneTime: string
    categoryId: string | null
    description: string
    todoStatus: 'open' | 'done'
    repeatRule: RepeatRule | null
    reminderEnabled: boolean
    reminderDayOfEnabled: boolean
    overdueReminderEnabled: boolean
    reminderMinutesBeforeEnabled: boolean
    reminderMinutesBeforeValue: number
  } | null>(null)
  const effectivePriority = todoPriorityEnabled ? form.priority : priorityStart.shown ? null : priorityStart.stored
  const hasChanges =
    initialFormRef.current !== null &&
    (effectivePriority !== initialFormRef.current.priority ||
      form.dueDate !== initialFormRef.current.dueDate ||
      form.dueTime !== initialFormRef.current.dueTime ||
      form.doneDate !== initialFormRef.current.doneDate ||
      form.doneTime !== initialFormRef.current.doneTime ||
      form.description !== initialFormRef.current.description ||
      todoStatus !== initialFormRef.current.todoStatus ||
      (selectedCategory?.id ?? null) !== initialFormRef.current.categoryId ||
      JSON.stringify(repeatRule) !== JSON.stringify(initialFormRef.current.repeatRule) ||
      form.reminderEnabled !== initialFormRef.current.reminderEnabled ||
      form.reminderDayOfEnabled !== initialFormRef.current.reminderDayOfEnabled ||
      form.overdueReminderEnabled !== initialFormRef.current.overdueReminderEnabled ||
      form.reminderMinutesBeforeEnabled !== initialFormRef.current.reminderMinutesBeforeEnabled ||
      form.reminderMinutesBeforeValue !== initialFormRef.current.reminderMinutesBeforeValue)
  // contentChanged (2026-09-02, owner-reported) — see
  // RequestDetailForm.tsx's identical addition: a second flag, separate
  // from hasChanges, gating Save's own disabled state so adding a Dialog
  // entry or Attachment isn't left with a stuck-disabled Save button.
  const [contentChanged, setContentChanged] = useState(false)

  // Quick-Done band (§6.31) — added 2026-08-11, matching CreateTodoForm.tsx's
  // identical handleQuickDone. Fills Done Date with today only — no Done
  // Time to leave untouched, ToDos don't have one.
  //
  // Relabeled "Done, Save," 2026-11-10 (owner's own correction, matching
  // the donenote's own long-standing "click Done and Save" wording): this
  // now actually saves in the same click — mirrors handleSubmit's own
  // validate() check, then calls doSave with today's date passed as an
  // explicit override, since the set('doneDate', today) call just above
  // wouldn't be visible yet through form.doneDate's own closure.
  async function handleQuickDone() {
    const today = todayISODate()
    set('doneDate', today)
    doneDateRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })

    setError(null)
    if (!validate()) return

    await doSave(today)
  }

  // Calendar-reminder dialog (2026-09-17) — Add to Calendar now opens
  // AddToCalendarAlarmsDialog first, rather than downloading immediately;
  // the actual .ics build/download moved into performAddToCalendarDownload
  // below, called from the dialog's own onConfirm.
  const [calendarDialogOpen, setCalendarDialogOpen] = useState(false)

  // 2026-10-16, first real-device Capacitor test — same native branch as
  // RequestResponseForm.tsx's/ResponseDetailForm.tsx's identical handlers;
  // see NativeCalendarPlugin.java's own header comment for why the
  // alarm-offset dialog is skipped entirely on native.
  function handleAddToCalendar() {
    if (Capacitor.isNativePlatform()) {
      const link = window.location.href
      const fields = buildCalendarEventFields(
        {
          id: todoId,
          description: form.description,
          due_date: form.dueDate.trim() === '' ? null : form.dueDate,
          due_time: todoDatesEnabled && timeShown && form.dueTime.trim() !== '' ? form.dueTime : null,
          owner_name: null,
        },
        link,
        { kind: 'todo' }
      )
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

  // Add to Calendar (2026-09-16, owner's own request — "e.g. taking
  // certain pills") — a real button here, unlike Create ToDo's checkbox,
  // since this screen already has a real id/link to build the .ics's UID
  // and URL from. Same Blob-download mechanics as
  // RequestResponseForm.tsx's/ResponseDetailForm.tsx's own
  // handleAddToCalendar; buildIcsContent's { kind: 'todo' } option picks
  // the owner-facing DESCRIPTION wording (no "click to respond" framing,
  // no signup pitch — see ics.ts's own buildTodoIcsDescription comment).
  function performAddToCalendarDownload(alarms: IcsAlarmOffset[]) {
    const link = window.location.href
    const content = buildIcsContent(
      {
        id: todoId,
        description: form.description,
        due_date: form.dueDate.trim() === '' ? null : form.dueDate,
        due_time: todoDatesEnabled && timeShown && form.dueTime.trim() !== '' ? form.dueTime : null,
        owner_name: null,
      },
      link,
      // omitMethod (2026-09-16, owner-reported) — see buildIcsContent's own
      // header comment in ics.ts: METHOD:PUBLISH silently fails to add on
      // Android when opened from a local download.
      { kind: 'todo', omitMethod: true, alarms }
    )
    const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'would-you-please-todo.ics'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  // ToDo Reminders (migration 041, 2026-08-22) — same shape as
  // RequestDetailForm.tsx's own reminderBanner, minus the Contact-related
  // states a ToDo doesn't have. reminderArchived reuses this screen's own
  // archivedAt (already fetched for the un-archive-on-clear feature);
  // reminderAlreadySent reuses reminderSentAt, the same column the cron
  // route's own ToDo Reminder phase already reads/writes.
  const todoReminderArchived = archivedAt !== null
  const todoReminderPrereqsMissing = form.dueDate.trim() === ''
  const todoReminderIneligible = !todoReminderPrereqsMissing && !isReminderEligible(form.dueDate)
  const todoReminderAlreadySent = reminderSentAt !== null
  const todoReminderDisabled =
    todoReminderArchived || todoReminderPrereqsMissing || todoReminderIneligible || todoReminderAlreadySent

  // Overdue Due Date (owner, 2026-11-20: "If past the Due Date on a ToDo, it
  // should in ToDo Detail show the Due Date as red and bolded - which is
  // done for Requests") — same calendar-date-only comparison as
  // RequestDetailForm.tsx's own isOverdue (and every other overdue treatment
  // in this app). A Done ToDo or an archived one is never "overdue"
  // regardless of Due Date, matching the Reminder checkboxes' own grey-out
  // reasoning above.
  const isOverdue =
    archivedAt === null && form.doneDate.trim() === '' && form.dueDate.trim() !== '' && form.dueDate < todayISODate()

  // Barnaby mascot state (2026-12-19 rollout; precedence corrected
  // 2026-12-25, owner-reported) — same precedence as RequestDetailForm.tsx's
  // own, with the one ToDo-specific wrinkle: when Show Due/Done Dates
  // (ToDos) is off, there's no real Due Date to read "overdue"/"neutral"
  // off of, so it falls back to the plain Open/Done Status chip
  // (todoStatus) the same way isDone already does elsewhere in this file
  // (e.g. the AttachmentsPanel `isDone` prop below). Repeat now wins over
  // Done — the opposite of the original Dec 19 order, which checked Done
  // first: a repeating item that's marked Done is still an active series
  // (generation runs off Due Date, never Done Date, per CLAUDE.md's own
  // Repeat history), matching the Repeating state's own established
  // Barnaby copy, "Repeating is not affected by a Done status for this
  // item" — which that copy can never actually be seen to confirm if Done
  // silently hides the Repeating state outright.
  const todoIsDone = todoDatesEnabled ? form.doneDate.trim() !== '' : todoStatus === 'done'
  const barnabyState: BarnabyState =
    repeatRule !== null
      ? 'repeating'
      : todoIsDone
        ? 'completed'
        : todoDatesEnabled && isOverdue
          ? 'overdue'
          : !todoDatesEnabled || form.dueDate.trim() === ''
            ? 'neutral'
            : 'open'

  const todoReminderTooltip = todoReminderArchived
    ? 'Reminders are not available for archived ToDos.'
    : todoReminderPrereqsMissing
      ? 'Please select a Due Date before modifying the Reminder.'
      : todoReminderIneligible
        ? 'A Reminder is not available due to the short lead time.'
        : todoReminderAlreadySent
          ? 'The day-before Reminder has already been sent for this ToDo.'
          : undefined

  // "Day of" (migration 042, 2026-08-22) — no lead-time eligibility floor;
  // the only prereqs are a Due Date and not-yet-archived. todoDayOfAlreadySent
  // mirrors todoReminderAlreadySent's own shape, keyed off the independent
  // reminder_day_of_sent_at column.
  const todoDayOfAlreadySent = reminderDayOfSentAt !== null
  const todoDayOfDisabled = todoReminderArchived || todoReminderPrereqsMissing || todoDayOfAlreadySent
  const todoDayOfTooltip = todoReminderArchived
    ? 'Reminders are not available for archived ToDos.'
    : todoReminderPrereqsMissing
      ? 'Please select a Due Date before modifying the Reminder.'
      : todoDayOfAlreadySent
        ? 'The day-of Reminder has already been sent for this ToDo.'
        : undefined

  const todoOverdueReminderDone = form.doneDate.trim() !== ''
  const todoOverdueReminderDisabled = todoReminderArchived || todoOverdueReminderDone
  const todoOverdueReminderTooltip = todoReminderArchived
    ? 'Reminders are not available for archived ToDos.'
    : todoOverdueReminderDone
      ? 'This ToDo is already marked Done.'
      : undefined

  // "Minutes before" (migration 077/078, 2026-10-09) — needs Due Time as
  // well as Due Date; same already-sent and Done grey-outs as the other
  // three.
  const todoMinutesBeforePrereqsMissing = form.dueDate.trim() === '' || form.dueTime.trim() === ''
  const todoMinutesBeforeAlreadySent = reminderMinutesBeforeSentAt !== null
  const todoMinutesBeforeDisabled =
    todoReminderArchived || todoMinutesBeforePrereqsMissing || todoMinutesBeforeAlreadySent || todoOverdueReminderDone
  const todoMinutesBeforeTooltip = todoReminderArchived
    ? 'Reminders are not available for archived ToDos.'
    : todoOverdueReminderDone
      ? 'This ToDo is already marked Done.'
      : todoMinutesBeforePrereqsMissing
        ? 'A Minutes-before Reminder needs a Due Date and Due Time.'
        : todoMinutesBeforeAlreadySent
          ? 'The minutes-before Reminder has already been sent for this ToDo.'
          : undefined

  function todoReminderBanner() {
    return (
      <div className="reminderbanner">
        <p className="reminderbanner-title">Reminders until Done</p>
        <div className="reminderbanner-items">
          <label
            className={`reminderitem${todoReminderDisabled ? ' reminderitem-disabled' : ''}`}
            title={todoReminderTooltip}
          >
            <input
              type="checkbox"
              checked={form.reminderEnabled}
              disabled={todoReminderDisabled}
              onChange={(e) => set('reminderEnabled', e.target.checked)}
            />
            <span>Day before</span>
          </label>
          <label
            className={`reminderitem${todoDayOfDisabled ? ' reminderitem-disabled' : ''}`}
            title={todoDayOfTooltip}
          >
            <input
              type="checkbox"
              checked={form.reminderDayOfEnabled}
              disabled={todoDayOfDisabled}
              onChange={(e) => set('reminderDayOfEnabled', e.target.checked)}
            />
            <span>Day of</span>
          </label>
          <label
            className={`reminderitem${todoOverdueReminderDisabled ? ' reminderitem-disabled' : ''}`}
            title={todoOverdueReminderTooltip}
          >
            <input
              type="checkbox"
              checked={form.overdueReminderEnabled}
              disabled={todoOverdueReminderDisabled}
              onChange={(e) => set('overdueReminderEnabled', e.target.checked)}
            />
            <span>Day after</span>
          </label>
          {/* Minutes before only makes sense against an exact Due Time, so
              it's hidden entirely (not just greyed) until one is set
              (owner request, 2026-11-25). */}
          {timeShown && form.dueTime.trim() !== '' && (
          <label
            className={`reminderitem${todoMinutesBeforeDisabled ? ' reminderitem-disabled' : ''}`}
            title={todoMinutesBeforeTooltip}
          >
            <input
              type="checkbox"
              checked={form.reminderMinutesBeforeEnabled}
              disabled={todoMinutesBeforeDisabled}
              onChange={(e) => set('reminderMinutesBeforeEnabled', e.target.checked)}
            />
            <span>
              <select
                value={form.reminderMinutesBeforeValue}
                disabled={todoMinutesBeforeDisabled}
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
          )}
        </div>
      </div>
    )
  }

  async function loadDialog() {
    const { data } = await supabase
      .from('dialog')
      .select('id, kind, body, who, created_at, replies_to_id')
      .eq('request_id', todoId)
      .order('id')
    setDialogList((data as unknown as DialogEntry[]) ?? [])
  }

  function startPrint() {
    setShowPrint(true)
    // See RequestDetailForm.tsx's identical fix for the full write-up —
    // printTick guarantees a real dependency change on every click, even
    // when showPrint was already stuck true from a previous print whose
    // 'afterprint' never fired.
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
    if (!todoId) return
    let cancelled = false

    async function load() {
      setLoading(true)
      setLoadError(null)

      const [todoRes, catRes, ownerRes, attRes] = await Promise.all([
        supabase
          .from('requests')
          .select(
            'id, description, priority, due_date, due_time, done_date, done_time, created_at, category_id, archived_at, repeat_rule, repeat_occurrence_index, repeat_series_id, reminder_enabled, overdue_reminder_enabled, reminder_sent_at, reminder_day_of_enabled, reminder_day_of_sent_at, reminder_minutes_before_enabled, reminder_minutes_before_value, reminder_minutes_before_sent_at, categories(name, is_active)'
          )
          .eq('id', todoId)
          .single(),
        supabase.from('categories').select('id, name, is_active').order('name'),
        supabase
          .from('profiles')
          .select('display_name, todo_category_enabled, todo_priority_enabled, todo_dates_enabled, todo_time_enabled, todo_repeat_enabled, todo_reminders_enabled, tier')
          .single(),
        // Print (2026-08-15) — same reasoning as RequestDetailForm.tsx's
        // identical addition.
        supabase
          .from('attachments')
          .select('id, kind, file_name, reference_url, reference_note')
          .eq('request_id', todoId)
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

      if (todoRes.error || !todoRes.data) {
        setLoadError(todoRes.error?.message ?? 'Could not load this ToDo.')
        setLoading(false)
        return
      }

      type Row = {
        description: string
        priority: number | null
        due_date: string | null
        due_time: string | null
        done_date: string | null
        done_time: string | null
        created_at: string
        category_id: string | null
        archived_at: string | null
        repeat_rule: RepeatRule | null
        repeat_occurrence_index: number | null
        repeat_series_id: string | null
        reminder_enabled: boolean
        overdue_reminder_enabled: boolean
        reminder_sent_at: string | null
        reminder_day_of_enabled: boolean
        reminder_day_of_sent_at: string | null
        reminder_minutes_before_enabled: boolean
        reminder_minutes_before_value: number | null
        reminder_minutes_before_sent_at: string | null
        categories: { name: string; is_active: boolean } | null
      }
      const row = todoRes.data as unknown as Row

      const storedPriority = row.priority as 1 | 2 | 3 | null
      const priorityShown = (ownerRes.data?.todo_priority_enabled ?? true) && storedPriority !== null
      setTodoPriorityEnabled(priorityShown)
      setPriorityStart({ stored: storedPriority, shown: priorityShown })
      setForm({
        priority: storedPriority ?? 2,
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
      setCreatedAt(row.created_at)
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
      // default is on OR this ToDo already uses that feature, so nothing
      // already set ever opens hidden.
      setCategoriesEnabled((ownerRes.data?.todo_category_enabled ?? false) || !!row.category_id)
      setTodoDatesEnabled((ownerRes.data?.todo_dates_enabled ?? false) || !!row.due_date)
      setTodoTimeEnabled((ownerRes.data?.todo_time_enabled ?? false) || !!row.due_time || !!row.done_time)
      setTodoRepeatEnabled((ownerRes.data?.todo_repeat_enabled ?? false) || row.repeat_rule !== null)
      setTodoRemindersEnabled(
        (ownerRes.data?.todo_reminders_enabled ?? false) ||
          row.reminder_enabled ||
          row.reminder_day_of_enabled ||
          row.overdue_reminder_enabled ||
          row.reminder_minutes_before_enabled
      )
      setReminderSentAt(row.reminder_sent_at)
      setReminderDayOfSentAt(row.reminder_day_of_sent_at)
      setReminderMinutesBeforeSentAt(row.reminder_minutes_before_sent_at)
      setTier(ownerRes.data?.tier === 'subscriber' ? 'subscriber' : 'free')
      const initialTodoStatus = row.done_date ? 'done' : 'open'
      setTodoStatus(initialTodoStatus)
      setArchivedAt(row.archived_at)
      setRepeatRule(row.repeat_rule)
      setRepeatOccurrenceIndex(row.repeat_occurrence_index)
      setRepeatSeriesId(row.repeat_series_id)
      initialFormRef.current = {
        priority: storedPriority,
        dueDate: row.due_date ?? '',
        dueTime: row.due_time ?? '',
        doneDate: row.done_date ?? '',
        doneTime: row.done_time ?? '',
        categoryId: row.category_id ?? null,
        description: row.description ?? '',
        todoStatus: initialTodoStatus,
        repeatRule: row.repeat_rule,
        reminderEnabled: row.reminder_enabled,
        reminderDayOfEnabled: row.reminder_day_of_enabled,
        overdueReminderEnabled: row.overdue_reminder_enabled,
        reminderMinutesBeforeEnabled: row.reminder_minutes_before_enabled,
        reminderMinutesBeforeValue: row.reminder_minutes_before_value ?? 10,
      }

      await loadDialog()
      if (!cancelled) setLoading(false)
    }

    load()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todoId])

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
      request_id: todoId,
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

  // Admin Statistics instrumentation (migration 054, 2026-09-07) — mirrors
  // RequestDetailForm.tsx's own computeChangedFieldLabels(), narrowed to
  // the fields a ToDo actually has (no Due Time/Done Time; Priority added,
  // since ToDos have no recipient to gate it from). Dialog/Attachments are
  // not split here the way Requests' own CHANGED_FIELD_LABELS are — this
  // screen's own contentChanged flag (just below) doesn't distinguish
  // which one changed, so both collapse into a single 'Content' label
  // rather than overclaiming both changed when only one did.
  // effectiveDoneDate defaults to the live state so handleSubmit's own call
  // site needs no change; "Done, Save" (handleQuickDone below) passes
  // today's date explicitly instead, since a set('doneDate', today) call
  // moments earlier in the same click handler wouldn't be visible yet
  // through form.doneDate's own closure.
  function computeChangedFieldLabels(effectiveDoneDate: string = form.doneDate): string[] {
    if (!initialFormRef.current) return []
    const snap = initialFormRef.current
    const labels: string[] = []
    if (effectivePriority !== snap.priority) labels.push('Priority')
    if (form.dueDate !== snap.dueDate) labels.push('Due Date')
    if (form.description !== snap.description) labels.push('Description')
    if ((selectedCategory?.id ?? null) !== snap.categoryId) labels.push('Category')
    if (effectiveDoneDate !== snap.doneDate || todoStatus !== snap.todoStatus) labels.push('Done Date')
    if (contentChanged) labels.push('Content')
    return labels
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!validate()) return
    await doSave()
  }

  // Shared by handleSubmit (above) and the "Done, Save" quick-action button
  // (handleQuickDone, below) — doneDateOverride lets Done, Save supply
  // today's date as an explicit parameter rather than reading form.doneDate
  // back out of state.
  async function doSave(doneDateOverride?: string) {
    const rawDoneDate = doneDateOverride ?? form.doneDate
    const changedFieldLabels = computeChangedFieldLabels(rawDoneDate)
    const wasAlreadyDone = (initialFormRef.current?.doneDate ?? '') !== ''
    setSaving(true)

    // §6.35 Status (migration 022) — when todoDatesEnabled is off, done_date
    // is driven by the Open/Done chip rather than the (unrendered) Done Date
    // field: Done sets it to today only if it wasn't already set (an
    // existing done_date is preserved as-is, not overwritten); Open clears
    // it. due_date is left completely untouched either way in this state —
    // it's simply not shown or editable, same "hidden, not cleared"
    // convention as Category/Due Time elsewhere in this app.
    const effectiveDoneDate = todoDatesEnabled
      ? (rawDoneDate.trim() === '' ? null : rawDoneDate)
      : (todoStatus === 'done' ? (rawDoneDate.trim() === '' ? todayISODate() : rawDoneDate) : null)

    const { error: updateError } = await supabase
      .from('requests')
      .update({
        priority: effectivePriority,
        due_date: form.dueDate.trim() === '' ? null : form.dueDate,
        // Due/Done Time (migration 067) — only ever written when the
        // account has both Due/Done Dates and Time on; same "hidden, not
        // cleared" convention as Category/Due Time elsewhere in this app
        // when a gate is off (RequestDetailForm.tsx's own request_time_enabled
        // handling) — an existing value already on the row is left alone.
        ...((todoDatesEnabled && timeShown) || timeCleared
          ? {
              due_time: form.dueTime.trim() === '' ? null : form.dueTime,
              done_time: form.doneTime.trim() === '' ? null : form.doneTime,
            }
          : {}),
        done_date: effectiveDoneDate,
        category_id: selectedCategory?.id ?? null,
        description: form.description.trim(),
        repeat_rule: repeatRule,
        repeat_occurrence_index: repeatRule ? (repeatOccurrenceIndex ?? 1) : null,
        repeat_series_id: repeatSeriesId,
        reminder_enabled: form.reminderEnabled,
        reminder_day_of_enabled: form.reminderDayOfEnabled,
        overdue_reminder_enabled: form.overdueReminderEnabled,
        // Re-gated on the Due/Done Time account toggle and Due Time
        // actually being set, same reasoning as the due_time field above.
        reminder_minutes_before_enabled:
          todoDatesEnabled && timeShown && form.dueTime.trim() !== '' && form.reminderMinutesBeforeEnabled,
        reminder_minutes_before_value: form.reminderMinutesBeforeValue,
        // Un-archive-on-clear (owner request, 2026-08-17): a ToDo that was
        // archived returns to active status the moment Done Date is
        // cleared — whether that happens via the plain Done Date field
        // (todoDatesEnabled on) or the Status chip switching back to Open
        // (todoDatesEnabled off), both of which effectiveDoneDate already
        // reduces to null. Preserved unchanged otherwise, including the
        // harmless case where archivedAt is already null.
        archived_at: effectiveDoneDate === null ? null : archivedAt,
      })
      .eq('id', todoId)

    setSaving(false)

    if (updateError) {
      setError(updateError.message)
      return
    }

    // Feature-usage tracking (2026-11-23, migration 104) — see
    // RequestDetailForm.tsx's identical comment.
    if (repeatRule !== null) {
      void supabase
        .rpc('log_feature_usage', { p_feature: 'repeat_set' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (repeat_set) failed:', error.message)
        })
    }

    // Admin Statistics instrumentation (migration 054, 2026-09-07) —
    // fire-and-forget, after the real save already succeeded, same
    // "never let this block or fail Save" posture as RequestDetailForm.
    // tsx's own sendChangeNotification. 'Done' logs only on the actual
    // open-to-done transition, not on every save of an already-Done ToDo.
    // hasStatsWorthyChange (2026-09-29, owner-reported) — a save whose only
    // changed label is 'Done Date' already logs its own 'done' event below;
    // logging 'changed' too would double-count it under the separate
    // "Changed" column.
    if (hasStatsWorthyChange(changedFieldLabels)) {
      // .then() error logging added 2026-09-18 — see CreateRequestForm.tsx's
      // identical comment for the full reasoning.
      void supabase
        .rpc('log_event', {
          p_subject_type: 'todo',
          p_subject_id: todoId,
          p_action: 'changed',
          p_detail: { fields: changedFieldLabels },
        })
        .then(({ error }) => {
          if (error) console.error('log_event (todo changed) failed:', error.message)
        })
    }
    if (effectiveDoneDate !== null && !wasAlreadyDone) {
      void supabase
        .rpc('log_event', {
          p_subject_type: 'todo',
          p_subject_id: todoId,
          p_action: 'done',
          p_detail: { done_date: effectiveDoneDate },
        })
        .then(({ error }) => {
          if (error) console.error('log_event (todo done) failed:', error.message)
        })
    }

    // router.back(), not push('/') — see RequestDetailForm.tsx's identical
    // comment. This screen is only ever reached by clicking a ToDo row on
    // the Main Screen, so back() restores that screen's scroll position
    // instead of landing at the top.
    router.back()
  }

  function handleCancel() {
    router.back()
  }

  // "Archive this ToDo" (owner, 2026-09-16) — a standalone one-click archive
  // from the Detail screen itself, shown only once the ToDo is Done
  // (rendered inside ConversionBanner.tsx, to the left of its own "Create a
  // Request from this ToDo" button). Uses set_archived() (migration 055),
  // the same RPC Archive's own Archive action already calls — not a plain
  // client .update(), since that RPC also logs the Admin Statistics
  // 'archived' event in the same transaction. Navigates back on success,
  // same as Close/Cancel — an archived ToDo no longer belongs in the live
  // list this screen was opened from.
  async function handleArchiveThis() {
    setArchiving(true)
    const { error: archiveRpcError } = await supabase.rpc('set_archived', {
      p_request_ids: [todoId],
      p_archived: true,
    })
    setArchiving(false)
    if (archiveRpcError) {
      setError(archiveRpcError.message)
      return
    }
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
              aria-label="Print ToDo"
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
          <BarnabyIcon state={barnabyState} itemType="ToDo" todoDatesEnabled={todoDatesEnabled} screen="item-detail" hasItem size={56} placement="right" />
          <span className="glabel">ToDo</span>
          <span className="bandcluster">
            <IconButton
              icon="save"
              word={saving ? 'Saving…' : 'Save'}
              type="submit"
              form="todo-detail-form"
              disabled={saving || (!hasChanges && !contentChanged)}
            />
            <IconButton icon="close" word={hasChanges ? 'Cancel' : 'Close'} onClick={handleCancel} disabled={saving} />
          </span>
        </div>

        <div className="scroll">
          <form className="form" id="todo-detail-form" onSubmit={handleSubmit} noValidate>

            {/* Features band (2026-12-07, Jim) — the same per-item feature
                choices Create ToDo offers, so one can be added after the
                ToDo exists. Checked state comes from the account default OR
                this ToDo's own data (see load()). Time/Repeat/Reminders need
                Date, same as Create ToDo. */}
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
                    checked={todoDatesEnabled}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setTodoDatesEnabled(true)
                        return
                      }
                      const hideDependents = () => {
                        setTodoDatesEnabled(false)
                        setTodoTimeEnabled(false)
                        setTodoRepeatEnabled(false)
                        setTodoRemindersEnabled(false)
                        // Status chips take over Done once Date is off.
                        setTodoStatus(form.doneDate.trim() !== '' ? 'done' : 'open')
                      }
                      attemptFeatureUncheck(
                        'Date',
                        form.dueDate.trim() !== '' ||
                          form.dueTime.trim() !== '' ||
                          form.doneTime.trim() !== '' ||
                          repeatRule !== null,
                        () => {
                          // Clear removes the Due Date and what depends on
                          // it (times, Repeat, Reminders). A Done ToDo
                          // stays Done — its Done Date is kept.
                          hideDependents()
                          setTimeCleared(true)
                          setRepeatRule(null)
                          setForm((f) => ({
                            ...f,
                            dueDate: '',
                            dueTime: '',
                            doneTime: '',
                            reminderEnabled: false,
                            reminderDayOfEnabled: false,
                            overdueReminderEnabled: false,
                            reminderMinutesBeforeEnabled: false,
                          }))
                        },
                        hideDependents
                      )
                    }}
                  />
                  <span>Date</span>
                </label>
                <label
                  className={`featurecheck${!todoDatesEnabled ? ' featurecheck-disabled' : ''}`}
                  title={!todoDatesEnabled ? 'Please turn on Date first.' : undefined}
                >
                  <input
                    type="checkbox"
                    checked={todoTimeEnabled}
                    disabled={!todoDatesEnabled}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setTodoTimeEnabled(true)
                      } else {
                        attemptFeatureUncheck(
                          'Time',
                          form.dueTime.trim() !== '' || form.doneTime.trim() !== '',
                          () => {
                            setTodoTimeEnabled(false)
                            setTimeCleared(true)
                            setForm((f) => ({ ...f, dueTime: '', doneTime: '', reminderMinutesBeforeEnabled: false }))
                          },
                          () => setTodoTimeEnabled(false)
                        )
                      }
                    }}
                  />
                  <span>Time</span>
                </label>
                <label className="featurecheck">
                  <input
                    type="checkbox"
                    checked={todoPriorityEnabled}
                    onChange={(e) => setTodoPriorityEnabled(e.target.checked)}
                  />
                  <span>Priority</span>
                </label>
                <Link href="/account?open=todo" className="featuresband-link">Set Defaults</Link>
              </div>
              <div className="featuresband-row">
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
                <label
                  className={`featurecheck${!todoDatesEnabled ? ' featurecheck-disabled' : ''}`}
                  title={!todoDatesEnabled ? 'Please turn on Date first.' : undefined}
                >
                  <input
                    type="checkbox"
                    checked={todoRepeatEnabled}
                    disabled={!todoDatesEnabled}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setTodoRepeatEnabled(true)
                      } else {
                        attemptFeatureUncheck(
                          'Repeat',
                          repeatRule !== null,
                          () => {
                            setTodoRepeatEnabled(false)
                            setRepeatRule(null)
                          },
                          () => setTodoRepeatEnabled(false)
                        )
                      }
                    }}
                  />
                  <span>Repeat</span>
                </label>
                <label
                  className={`featurecheck${!todoDatesEnabled ? ' featurecheck-disabled' : ''}`}
                  title={!todoDatesEnabled ? 'Please turn on Date first.' : undefined}
                >
                  <input
                    type="checkbox"
                    checked={todoRemindersEnabled}
                    disabled={!todoDatesEnabled}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setTodoRemindersEnabled(true)
                        return
                      }
                      const anyReminderActive =
                        form.reminderEnabled ||
                        form.reminderDayOfEnabled ||
                        form.overdueReminderEnabled ||
                        form.reminderMinutesBeforeEnabled
                      if (!anyReminderActive) {
                        setTodoRemindersEnabled(false)
                        return
                      }
                      // Hiding the banner never stops reminders from
                      // sending, so the dialog offers turning them off.
                      setDiscardPrompt({
                        label: 'Reminders',
                        body: 'Reminders are set for this ToDo. Hiding them does not stop them from being sent. Keep them, or turn them all off?',
                        retainLabel: 'Keep Reminders',
                        clearLabel: 'Turn Off',
                        onRetain: () => setTodoRemindersEnabled(false),
                        onClear: () => {
                          setTodoRemindersEnabled(false)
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
                      `This ToDo has a value set for ${discardPrompt.label}. Keep it as saved, or clear it when you Save?`}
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

            {(todoPriorityEnabled || todoDatesEnabled) && (
            <div className="fgroup">
              {todoPriorityEnabled && <span className="flabel" id="pri-label">Priority</span>}
              <div className="frow" style={{ justifyContent: todoPriorityEnabled ? 'space-between' : 'flex-end', alignItems: 'center' }}>
                {todoPriorityEnabled && (
                <div className="chippair" role="radiogroup" aria-labelledby="pri-label">
                  <button
                    className={`chip${form.priority === 1 ? ' selected' : ''}`}
                    type="button"
                    aria-pressed={form.priority === 1}
                    onClick={() => set('priority', 1)}
                  >
                    ASAP
                  </button>
                  <button
                    className={`chip${form.priority === 2 ? ' selected' : ''}`}
                    type="button"
                    aria-pressed={form.priority === 2}
                    onClick={() => set('priority', 2)}
                  >
                    SOON
                  </button>
                  <button
                    className={`chip${form.priority === 3 ? ' selected' : ''}`}
                    type="button"
                    aria-pressed={form.priority === 3}
                    onClick={() => set('priority', 3)}
                  >
                    LATER
                  </button>
                </div>
                )}
                {/* Add to Calendar (2026-09-16) — see handleAddToCalendar's
                    own comment above. Placed here, beside Priority, for
                    visual consistency with Create ToDo's own checkbox in
                    the same spot — the two screens differ only in control
                    type (button vs. checkbox), not layout. Gated on
                    todoDatesEnabled: with Due/Done Dates off there's no Due
                    Date to calendar at all. */}
                {todoDatesEnabled && (
                  <IconButton icon="add" word="Calendar" label="Add to Calendar" onClick={handleAddToCalendar} />
                )}
              </div>
            </div>
            )}

            {todoDatesEnabled ? (
              <>
                {/* Quick-Done band (§6.31, added here 2026-08-11) — same
                    "donerow"/"donenote" pattern as Create ToDo and Request
                    Response, purely reactive to whether Done Date already holds
                    a value, however it got there.

                    Relabeled "Done, Save," 2026-11-10 — owner's own correction,
                    matching the donenote's own long-standing "click Done and
                    Save" wording: clicking it now actually saves (and leaves
                    the screen, same as the band's own Save button) in the
                    same click, rather than only filling the field below and
                    leaving Save as a separate second step. */}
                <div className="donerow">
                  <span className="donenote">
                    {form.doneDate.trim() === '' ? (
                      <><b>Note:</b> To quickly complete and save this ToDo, click Done.</>
                    ) : (
                      'This ToDo is now marked as Done.'
                    )}
                  </span>
                  <IconButton
                    icon="done"
                    word={saving ? 'Saving…' : 'Done'}
                    onClick={handleQuickDone}
                    disabled={form.doneDate.trim() !== '' || saving}
                  />
                </div>

                {/* ToDo Reminders panel (migration 041, 2026-08-22) — shown
                    above the Due/Done Dates row, per the owner's own
                    instruction, only once the account has both Show
                    Due/Done Dates (ToDos) and Add Reminders (ToDos) turned
                    on. */}
                {todoRemindersEnabled && todoReminderBanner()}

                {/* Due/Done Date+Time, redesigned 2026-10-08 (real iPhone
                    WebKit rendering bug — DateTimeField.tsx, see
                    CreateTodoForm.tsx's identical comment). Replaces the old
                    todoTimeEnabled-branched markup — timeEnabled alone now
                    covers both of the old branches. */}
                <DateTimeField
                  idPrefix="dd"
                  dateLabel="Due Date"
                  timeLabel="Due Time"
                  dateValue={form.dueDate}
                  onDateChange={(v) => set('dueDate', v)}
                  timeValue={form.dueTime}
                  onTimeChange={(v) => set('dueTime', v)}
                  timeEnabled={timeShown}
                  // 2026-12-07 (Jim) — a checked Time box shows Due Time
                  // directly, as on Create ToDo.
                  timeAlwaysExpanded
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
                  timeEnabled={timeShown}
                  dateInputRef={doneDateRef}
                  dateClassExtra={isDoneLate(form.dueDate, form.doneDate) ? 'overdue-date' : ''}
                />
              </>
            ) : (
              /* §6.35 PROPOSED Status row (migration 022, 2026-08-14) — matches
                 the owner's pasted ToDo Detail mockup exactly. Reuses
                 .sendrow+.chippair+.gatenote verbatim, same combo
                 AddContactForm.tsx already uses for Send Requests By. */
              <div className="fgroup">
                <span className="flabel" id="status-label">Status</span>
                <div className="sendrow">
                  <div className="chippair" role="radiogroup" aria-labelledby="status-label">
                    <button
                      className={`chip${todoStatus === 'open' ? ' selected' : ''}`}
                      type="button"
                      aria-pressed={todoStatus === 'open'}
                      onClick={() => setTodoStatus('open')}
                    >
                      Open
                    </button>
                    <button
                      className={`chip${todoStatus === 'done' ? ' selected' : ''}`}
                      type="button"
                      aria-pressed={todoStatus === 'done'}
                      onClick={() => setTodoStatus('done')}
                    >
                      Done
                    </button>
                  </div>
                  <div className="gatenote">
                    <b>Note:</b> To complete this ToDo, click Done and Save.
                  </div>
                </div>
              </div>
            )}

            {/* Un-archive-on-clear advisory (owner request, 2026-08-17) —
                only shows when this ToDo was loaded already archived AND
                Done Date is about to be cleared on Save (via the plain
                field when todoDatesEnabled is on, or the Status chip
                reading Open when it's off). Save itself does the actual
                work — see handleSubmit's archived_at expression. */}
            {archivedAt !== null &&
              (todoDatesEnabled ? form.doneDate.trim() === '' : todoStatus === 'open') && (
                <p className="subnote">
                  This ToDo will be returned to active status and will appear in your lists again once saved.
                </p>
              )}

            {/* Repeat (§6.42 PROPOSED, 2026-08-21) — available to every tier,
                still gated on Due/Done Dates being on (no Due Date to
                anchor generation on otherwise) AND todoRepeatEnabled
                (migration 086) — whether Repeat is offered at all on this
                account — same as CreateTodoForm.tsx's own counterpart.
                Free's own limit is now a cap on concurrently-active
                Repeats, enforced and explained by RepeatControl itself
                (redesigned 2026-11-02, see repeatRule.ts's own header
                comment). Greyed when archived or before a Due Date has
                been entered.

                `|| repeatRule !== null` added 2026-11-08, same owner report
                as RequestDetailForm.tsx's identical fix — turning off "Show
                Add Repeat option" after a ToDo was already set to repeat
                shouldn't hide that it still is (CLAUDE.md's Entitlements
                rule: gates govern adding, never viewing). todoDatesEnabled
                stays a hard requirement either side of the ||, unlike
                todoRepeatEnabled — with Due/Done Dates off there's no Due
                Date field left on screen for Repeat to anchor to at all. */}
            {/* 2026-12-07 — plain todoRepeatEnabled now: the Features band's
                Repeat box opens checked whenever repeatRule is set (see
                load()), so the view guarantee above still holds. */}
            {todoDatesEnabled && todoRepeatEnabled && (
              <RepeatControl
                rule={repeatRule}
                dueDate={form.dueDate}
                onSave={(rule) => {
                  setRepeatRule(rule)
                  setRepeatOccurrenceIndex((current) => current ?? 1)
                  setRepeatSeriesId((current) => current ?? crypto.randomUUID())
                }}
                onRemove={() => setRepeatRule(null)}
                disabled={form.dueDate.trim() === '' || archivedAt !== null}
                disabledReason={
                  archivedAt !== null
                    ? 'Repeats are not available for archived ToDos.'
                    : 'Please select a Due Date before adding a Repeat.'
                }
                tier={tier}
              />
            )}

            {/* Category row — only when the account has turned Private
                Category on (migration 018, 2026-08-13). See
                CreateRequestForm.tsx's identical gate for the full
                reasoning, and RequestDetailForm.tsx's note on the
                already-set-category edge case. */}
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

            <div className={`fgroup${descInvalid ? ' is-invalid' : ''}`}>
              <div className="descwrap">
                <textarea
                  ref={descRef}
                  className="ftextarea ftextarea-desc ftextarea-plain ftextarea-autosize req"
                  id="desc"
                  maxLength={DESCRIPTION_MAX}
                  placeholder="ToDo Description"
                  aria-label="ToDo Description"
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

            {/* Simplified empty-state row (§6.32, 2026-08-11): with no
                entries, a single .frow — .actlabel + Add Dialog — replaces
                the old always-shown .panel with its "No Dialog entries
                yet." placeholder text. */}
            <div className="fgroup">
              {sortedDialog.length === 0 ? (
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

            {/* Attachments (2026-08-26) — real file upload via
                AttachmentsPanel (mode="file"), same mechanism Requests
                already use; ToDos are just requests rows with
                contact_id = null, so no schema/permission change was
                needed. Supersedes the old mode="reference" Locations UI —
                migration 048 folds any pre-existing Locations into this
                ToDo's own Description before this switch takes effect. */}
            <AttachmentsPanel
              requestId={todoId}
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
                setLiveAttachmentCount(count)
              }}
            />

            {/* Request<->ToDo conversion (2026-08-26) — see
                ConversionBanner.tsx's own header comment. */}
            <ConversionBanner
              direction="todo-to-request"
              sourceType="owned"
              sourceId={todoId}
              isDone={todoDatesEnabled ? form.doneDate.trim() !== '' : todoStatus === 'done'}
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
                <IconButton icon="save" word={categorySaving ? 'Saving…' : 'Save'} onClick={handleAddCategorySave} disabled={categorySaving} />
                <IconButton icon="close" word="Cancel" onClick={() => setAddCategoryOpen(false)} disabled={categorySaving} />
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
                  <IconButton icon="save" word={dialogSaving ? 'Saving…' : 'Save'} onClick={handleDialogModalSave} disabled={dialogSaving} />
                  <IconButton icon="close" word="Cancel" onClick={() => setDialogModalOpen(false)} disabled={dialogSaving} />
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
          hasDueTime={todoDatesEnabled && timeShown && form.dueTime.trim() !== ''}
        />
      </div>

      {/* Single-item print, redesigned 2026-08-17 for consistency with Main
          Screen's and Archive's own ToDos print reports (same day's earlier
          batch) — supersedes the 2026-08-15 shape (Description first, no
          Priority column at all, Due/Done as a second .pr1.ptd line), which
          had the identical "missing Priority value" gap those two reports
          were just fixed for. Reuses .pcolbar.pdcols/.pr1.pdcols verbatim —
          same Priority/Date/[Due]/Done first line as the list reports, just
          without a sort arrow (nothing to sort with one record, same
          reasoning as RequestDetailForm.tsx's own header row). Date here is
          this ToDo's own created_at (newly fetched — see the `Row` type
          above), matching the list reports' "Date created is always shown"
          rule rather than being gated by todoDatesEnabled. */}
      {showPrint && (
        <div className="print-report">
          <div className="ptitle">ToDo</div>
          <div className={`pcolbar pdcols${todoDatesEnabled ? ' wide' : ''}`}>
            <span className="namecell">
              {todoPriorityEnabled && <span>Priority</span>}
              <span className="c-desc">Description</span>
            </span>
            <span className="c-dt">Created</span>
            {todoDatesEnabled && <span className="c-due">Due</span>}
            <span className="c-dn">Done</span>
          </div>
          <div className="prows">
            {(() => {
              const status = todoDatesEnabled
                ? form.doneDate
                  ? 'done'
                  : form.dueDate && form.dueDate < todayISODate()
                    ? 'overdue'
                    : 'open'
                : todoStatus
              return (
                <div className={`prow${status === 'overdue' ? ' overdue' : ''}${status === 'done' ? ' done' : ''}`}>
                  <div className={`pr1 pdcols${todoDatesEnabled ? ' wide' : ''}`}>
                    <span className="ppri">{todoPriorityEnabled ? (PRIORITY_LABEL[form.priority] ?? '') : ''}</span>
                    <span className="pdt">{formatMDY(createdAt)}</span>
                    {todoDatesEnabled && (
                      <span className="pdue">
                        {formatMDY(form.dueDate || null)}
                        {timeShown && form.dueTime && <span className="ptime">{'  '}{formatTime12h(form.dueTime)}</span>}
                      </span>
                    )}
                    <span className={`pdn${todoDatesEnabled && isDoneLate(form.dueDate, form.doneDate) ? ' late' : ''}`}>
                      {formatMDY(form.doneDate || null)}
                      {todoDatesEnabled && timeShown && form.doneTime && (
                        <span className="ptime">{'  '}{formatTime12h(form.doneTime)}</span>
                      )}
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
