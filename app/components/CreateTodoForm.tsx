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
import AddToCalendarAlarmsDialog from './AddToCalendarAlarmsDialog'
import { Capacitor } from '@capacitor/core'
import { supabase, getCurrentUser } from '@/lib/supabaseClient'
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_ITEM,
  dedupeFileName,
  fileExtension,
  formatBytes,
  isBlockedFileType,
} from '@/lib/attachments'
import { isReminderEligible } from '@/lib/email'
import { buildCalendarEventFields, buildIcsContent, type IcsAlarmOffset } from '@/lib/ics'
import { type RepeatRule } from '@/lib/repeatRule'
import { useSpeechDictation } from '@/lib/useSpeechDictation'
import { isDoneLate } from '@/lib/lateDone'
import { printWithExpandedWindow } from '@/lib/platform'
import { isKeyboardDevice, scrollLookupFieldToTop, scrollActiveLookupFieldToTop } from '@/lib/lookupField'
import NativeCalendar from '@/lib/nativeCalendar'
import {
  takeConversionCarry,
  applyConversionSideEffect,
  applyConversionContentCopy,
  type ConversionCarryPayload,
} from '@/lib/conversionCarry'

/**
 * Create ToDo (§9.4) — converted by hand from
 * design/screens/WYP_create_todo_palette1.html, following CreateRequestForm.tsx's
 * conventions exactly (Category lookup + Add Category modal, Add Dialog modal
 * with staged entries written on Save) minus what a ToDo doesn't have —
 * Recipient — plus what only a ToDo has: the Priority chip row.
 *
 * Due Date added 2026-08-10, closing out Week 3's last open item — optional,
 * unlike a Request's required Due Date: `requests.due_date` is already a
 * plain nullable `date` column (no `not null`, confirmed in
 * `docs/Week2 - SQL history.txt`), and every screen that reads it already
 * handles a null value correctly (Main Screen's sort/format, Request
 * Detail/ToDo Detail's own display) — no sentinel value or SQL workaround
 * needed for "no due date" to mean exactly that in the database. Uses the
 * same `.opt` Row-Tint-while-empty treatment as Done Date elsewhere, not the
 * Ink-bordered `.req` styling Create Request's own (required) Due Date uses.
 *
 * Done Date added the same day, alongside Due Date — owner: "the reason a
 * Create ToDo should allow a Done Date is to allow completed ToDos to be
 * entered if desired." Both fields sit in one combined row (owner's own
 * rough draft), both `.opt`. No Done Time — "the ToDos do not need Done
 * Time" — unlike a Request's Done Date/Time pair, which keeps its Time
 * field; ToDo Detail's own Done Time was removed the same day for the same
 * reason.
 *
 * Quick-Done band added 2026-08-10 (owner's own rough draft, pasted in) —
 * mirrors Request Response's `.donerow`/`.donenote` (§6.31): a "Done" button
 * that fills Done Date with today, purely reactive to whether Done Date
 * already holds a value however it got there. Owner's own wording, used
 * verbatim: active "Note: To quickly complete this ToDo, click Done and
 * Save." / inactive "This ToDo is now marked as Done." (reworded 2026-08-17
 * — owner-reported, "just click Save" read as if the user still needed to
 * take a Save-related action; the state is already saved once Done Date
 * holds a value). Sets Done Date only — there's no Done Time on a ToDo to
 * touch.
 *
 * profiles.todo_dates_enabled (migration 022, 2026-08-14) — off by default,
 * continuing the "Keep It as Simple as Possible" path started by migrations
 * 018/019. Off collapses the quick-Done band and Due/Done Date row above
 * into a single §6.35 Status chip row (Open/Done, `.sendrow`+`.chippair`+
 * `.gatenote` — the same combo AddContactForm.tsx already uses for its
 * Send Requests By picker, not a new component) — owner: "the Status
 * element as an Open or Done chip and an accompanying Note... it does not
 * seem that any database changes are needed" — Status is a UI-only
 * reinterpretation of done_date (Done sets it to today on Save if not
 * already set; Open clears it), not a new fact to store. due_date itself
 * is simply never shown or touched here in the off state — a brand-new
 * ToDo just has no Due Date until the account turns this back on. See
 * AccountForm.tsx.
 */

type Category = {
  id: string
  name: string
  is_active: boolean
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
const MINUTES_BEFORE_DEFAULT = 10

const initialState: TodoFormState = {
  // Owner: "the Create a ToDo should default the the 'Soon' Priority... the
  // appropriate Priority for a 'normal' ToDo — which can be changed by the
  // end-user to either ASAP or Later as they desire." 2 = SOON, matching
  // PRIORITY_LABEL's own numbering (MainScreen.tsx: 1=ASAP, 2=SOON, 3=LATER).
  priority: 2,
  dueDate: '',
  dueTime: '',
  doneDate: '',
  doneTime: '',
  categoryName: '',
  description: '',
  // ToDo Reminders (migration 041, 2026-08-22; extended with "Day of" and
  // new defaults, migration 042, 2026-08-22 same day; "Daily thereafter"
  // renamed "Day after" and simplified to a single send, migration 043,
  // 2026-08-22 same day) — hardcoded fallback only, overwritten on mount
  // by the account's own todo_reminder_default_day_before/day_of/day_after
  // columns (profiles, migration 044 — split from a shared Request/ToDo
  // trio, migration 043). Only shown/editable when the account's
  // todo_reminders_enabled is on; the per-item reminder_enabled/day_of/
  // overdue columns themselves are shared with Requests on the `requests`
  // table (only the account-level defaults are split, not the row schema).
  reminderEnabled: true,
  reminderDayOfEnabled: false,
  overdueReminderEnabled: false,
  reminderMinutesBeforeEnabled: false,
  reminderMinutesBeforeValue: MINUTES_BEFORE_DEFAULT,
}

// The lookup-field browse-on-focus length gate was removed entirely
// 2026-11-18 — see CreateRequestForm.tsx's own identical comment for the
// full write-up. A focused Category field with an empty query now always
// shows the full list, scrollable via `.lookup-results`'s own overflow.

// See CreateRequestForm.tsx's identical constants for the full reasoning
// (globals.css's ftextarea-plain/.charcount comment; owner request
// 2026-08-16 to drop the floating label on scrollable text boxes and cap
// Dialog Text to match Description).
const DESCRIPTION_MAX = 500
const DIALOG_MAX = 500

// Local calendar date as "YYYY-MM-DD", matching the native date input's own
// value format — built from Y/M/D components (not toISOString(), which is
// UTC and can land on the wrong day near midnight in most US time zones).
// Mirrors RequestResponseForm.tsx's identical helper.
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

// Voice dictation for Description (2026-08-19) — owner: "I see it as a good
// option for entry of the Description during a Create... it could be a
// subscription option." Browser-native (Web Speech API — Chrome/Edge/Safari
// ship SpeechRecognition or webkitSpeechRecognition; no vendor, no per-use
// cost), gated the same way Attachments/Locations already are, off the
// signed-in owner's own live `tier`. A minimal local type stands in for the
// real (non-standard, not part of TS's default DOM lib) SpeechRecognition
// API rather than reaching for `any`. Browser-support testing/fallback
// polish is deliberately deferred to post-Private-Testing (owner's own
// call) — for now the mic icon simply doesn't render when the API isn't
// present (voiceSupported below), computed in an effect rather than during
// render so server and first client render agree (no hydration mismatch),
// letting the feature honestly be described as "available if your browser
// supports it (and most do)" rather than assumed present. Duplicated per
// component (CreateRequestForm.tsx has its own copy) — same convention as
// openPicker/todayISODate above.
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

export default function CreateTodoForm() {
  const router = useRouter()

  const [form, setForm] = useState<TodoFormState>(initialState)

  // categoriesEnabled/todoDatesEnabled/todoTimeEnabled/todoRepeatEnabled/
  // todoRemindersEnabled (below) are the Features band's own live checked
  // state (Stage 3, 2026-11-02) — same repurposing as
  // CreateRequestForm.tsx's identical five variables; see that file's own
  // header comment above its matching declarations for the full
  // reasoning. Each still starts from its matching profiles column once
  // the load below resolves, then the Features band's own checkboxes are
  // the only thing that changes these from then on — this one Request's
  // live per-item override, never written back to the account. Every
  // existing gate reading them below (the Status-vs-Dates mode switch,
  // DateTimeField's timeEnabled props, RepeatControl, the Reminders
  // banner, the Category section) is unchanged from Stage 1/2 — "is the
  // account's feature on" and "is this ToDo's Features checkbox checked"
  // collapse into the same question once the band exists.
  //
  // todoDatesEnabled is the one with real extra weight: unlike Request's
  // five (each gates one independent field), unchecking Date here swaps
  // the ENTIRE Priority-adjacent block from Due/Done Date+Time fields over
  // to the simpler Open/Done Status chip pair (§6.35) — a pre-existing,
  // already-built toggle, not something new this stage introduces. Time/
  // Repeat/Reminders all structurally depend on Date already (none of them
  // can render without it), so unchecking Date also force-unchecks those
  // three — see the Features band's own Date onChange handler for the
  // full cascade.
  const [categoriesEnabled, setCategoriesEnabled] = useState(false)
  // Features band disclosure (2026-12-25, Jim's own mockup) — always
  // starts collapsed, no persistence; see the CSS comment on
  // .featuresband-toggle for the full reasoning.
  const [featuresOpen, setFeaturesOpen] = useState(false)
  const [todoDatesEnabled, setTodoDatesEnabled] = useState(false)
  const [todoTimeEnabled, setTodoTimeEnabled] = useState(false)
  const [todoRepeatEnabled, setTodoRepeatEnabled] = useState(false)
  // Done Date's own lazy reveal (Stage 3, 2026-11-02) — owner: "The Done
  // information being available for entering finished ToDos is a nice,
  // but probably rarely used feature. It could have a '+ Add Done Date'
  // or '+ Add Done Date and Done Time' underlined text to add the one or
  // two fields when desired." Unlike Due Date (always shown directly the
  // moment Date is checked — see the DateTimeField usage below), Done
  // Date stays collapsed behind its own link until clicked; the label
  // itself says "...and Done Time" when todoTimeEnabled is also on, since
  // clicking it then reveals both fields at once (Done Time uses the same
  // timeAlwaysExpanded as Due Time, once Done Date itself is expanded).
  const [doneDateExpanded, setDoneDateExpanded] = useState(false)
  // Add to Calendar (2026-09-16) — see the checkbox's own JSX comment below
  // for why this is a checkbox here rather than the button ToDo Detail
  // gets: no real id exists yet to build a link/UID from until Save
  // succeeds.
  const [addToCalendar, setAddToCalendar] = useState(false)
  // Calendar-reminder dialog (2026-09-18, revised — owner: "should not
  // initiate the Alarm dialog [on check]... only come up when the ToDo is
  // saved") — checking the box above is now just a plain intent flag again;
  // AddToCalendarAlarmsDialog instead opens once handleSubmit's own Save has
  // actually succeeded, holding pendingCalendarTodoId (the real id Save just
  // produced) until the dialog resolves. Navigating away (router.back()) is
  // deferred to the dialog's own Cancel/Confirm handlers in that case, since
  // the whole point is showing this after Save, not before it.
  const [calendarDialogOpen, setCalendarDialogOpen] = useState(false)
  const [pendingCalendarTodoId, setPendingCalendarTodoId] = useState<string | null>(null)
  // profiles.todo_reminders_enabled (migration 041, 2026-08-22) — see
  // AccountForm.tsx's identical gate. Only meaningful alongside
  // todoDatesEnabled — a brand-new ToDo with dates off has no Due Date for
  // a Reminder to anchor on either way.
  const [todoRemindersEnabled, setTodoRemindersEnabled] = useState(false)
  const [todoStatus, setTodoStatus] = useState<'open' | 'done'>('open')

  // Request<->ToDo conversion (2026-08-26) — a pending payload from Request
  // Detail's or Response Detail's own "Create a ToDo from this Request"
  // banner, if that's how this screen was reached. See
  // CreateRequestForm.tsx's identical addition for the full reasoning.
  const [pendingConversion] = useState<ConversionCarryPayload | null>(() => takeConversionCarry())
  const [categories, setCategories] = useState<Category[]>([])
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null)
  const [showCategoryResults, setShowCategoryResults] = useState(false)
  const [categoryBrowsing, setCategoryBrowsing] = useState(false)

  const [addCategoryOpen, setAddCategoryOpen] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [categorySaving, setCategorySaving] = useState(false)
  const [categoryError, setCategoryError] = useState<string | null>(null)

  type DialogEntry = { kind: 'question' | 'comment'; body: string }
  const [dialogEntries, setDialogEntries] = useState<DialogEntry[]>([])
  const [dialogModalOpen, setDialogModalOpen] = useState(false)
  const [dialogModalKind, setDialogModalKind] = useState<'question' | 'comment'>('question')
  const [dialogModalBody, setDialogModalBody] = useState('')
  const [dialogModalError, setDialogModalError] = useState<string | null>(null)
  const dialogTextRef = useRef<HTMLTextAreaElement>(null)
  const [ownerName, setOwnerName] = useState<string | null>(null)

  const [descInvalid, setDescInvalid] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Attachments (2026-08-26) — replaces the old Locations feature outright;
  // same real-file mechanism a Request already uses (AttachmentsPanel.tsx's
  // mode='file'), since a ToDo is just a requests row with contact_id =
  // null and every attachments RLS policy/API route is already keyed on
  // ownership alone. Staged as real File objects, same "hold as client-side
  // draft state, write once Save succeeds and there's a real id" pattern
  // dialogEntries already uses above; uploaded via /api/attachments/upload
  // in doSubmit, not written directly (that route is the only place a
  // kind = 'file' row can be created — migration 025).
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

  // Features band (Stage 3, 2026-11-02) — the Reminders section's own "has
  // this actually been changed from its defaults" snapshot, same fix and
  // same reasoning as CreateRequestForm.tsx's identical ref.
  const reminderDefaultsSnapshotRef = useRef<{
    reminderEnabled: boolean
    reminderDayOfEnabled: boolean
    overdueReminderEnabled: boolean
    reminderMinutesBeforeEnabled: boolean
    reminderMinutesBeforeValue: number
  } | null>(null)

  // Repeat (Jim's own recurrence-method design, 2026-08-21) — same staged
  // pattern as CreateRequestForm.tsx's own copy. Gated on todoDatesEnabled
  // as well as tier — a ToDo with Due/Done Dates turned off has no Due Date
  // field for Repeat to anchor on. The carry-forward prompt asks about
  // staged Attachments, same "Dialog never carries forward" wording.
  const [repeatRule, setRepeatRule] = useState<RepeatRule | null>(null)
  const [carryPromptOpen, setCarryPromptOpen] = useState(false)
  const [carryFileIndexes, setCarryFileIndexes] = useState<Set<number>>(new Set())

  // Voice dictation for Description (2026-08-19) — same feature and
  // reasoning as CreateRequestForm.tsx's own copy; see the module-level
  // comment on getSpeechRecognition() above for the full write-up.
  const descriptionDictation = useSpeechDictation(form.description, (value) => set('description', value))

  // Dialog Text gets its own independent dictating/recognitionRef pair
  // (2026-08-20) — see CreateRequestForm.tsx's identical addition for the
  // full reasoning.
  const dialogDictation = useSpeechDictation(dialogModalBody, setDialogModalBody)

  const doneDateRef = useRef<HTMLInputElement>(null)

  // Request<->ToDo conversion pre-fill (2026-08-26) — Description and Due
  // Date carry straight over; Category is matched by name once the
  // categories list loads, below.
  useEffect(() => {
    if (!pendingConversion) return
    // Deferred a tick — same react-hooks/set-state-in-effect fix
    // CreateRequestForm.tsx's identical effect uses.
    queueMicrotask(() => {
      setForm((f) => ({
        ...f,
        description: pendingConversion.description,
        dueDate: pendingConversion.dueDate ?? f.dueDate,
      }))
      // Features band (Stage 3, 2026-11-02) — a restored Due Date needs
      // Date checked too, or it'd be hidden behind the Status chip mode.
      if (pendingConversion.dueDate) setTodoDatesEnabled(true)
    })
  }, [pendingConversion])

  useEffect(() => {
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
          if (match) setSelectedCategory(match)
        }
      })

    // todo_reminder_default_day_before/day_of/day_after (migration 044,
    // 2026-08-23, split from the shared reminder_default_day_before/day_of/
    // day_after trio, migration 043) pre-fill the three Reminders-until-Done
    // checkboxes below — read once here, same as CreateRequestForm.tsx's
    // identical addition (which now reads its own request_reminder_
    // default_* trio instead), never a live gate.
    supabase
      .from('profiles')
      .select(
        'display_name, todo_category_enabled, todo_dates_enabled, todo_time_enabled, todo_repeat_enabled, todo_reminders_enabled, tier, todo_reminder_default_day_before, todo_reminder_default_day_of, todo_reminder_default_day_after, todo_reminder_default_minutes_before_enabled, todo_reminder_default_minutes_before_value'
      )
      .single()
      .then(({ data }) => {
        setOwnerName(data?.display_name ?? null)
        setCategoriesEnabled(data?.todo_category_enabled ?? false)
        const datesEnabled = data?.todo_dates_enabled ?? false
        setTodoDatesEnabled(datesEnabled)
        // Features band (Stage 3, 2026-11-02) — Time/Repeat/Reminders are
        // each independently stored on profiles, with nothing server-side
        // keeping them false whenever todo_dates_enabled is false (Account
        // Options only disables *toggling* them while Date is off, it
        // doesn't retroactively clear a value set before Date was last
        // turned off). Without this, an account with that real combination
        // would load a Features chip that's checked AND disabled at once,
        // and could render the Reminders banner with no Due Date for it to
        // anchor on. Forced false here, on load only — never writes back
        // to the account, same as every other Features-band variable.
        setTodoTimeEnabled(datesEnabled && (data?.todo_time_enabled ?? false))
        setTodoRepeatEnabled(datesEnabled && (data?.todo_repeat_enabled ?? false))
        setTodoRemindersEnabled(datesEnabled && (data?.todo_reminders_enabled ?? false))
        setTier(data?.tier === 'subscriber' ? 'subscriber' : 'free')
        setForm((f) => ({
          ...f,
          reminderEnabled: data?.todo_reminder_default_day_before ?? f.reminderEnabled,
          reminderDayOfEnabled: data?.todo_reminder_default_day_of ?? f.reminderDayOfEnabled,
          overdueReminderEnabled: data?.todo_reminder_default_day_after ?? f.overdueReminderEnabled,
          reminderMinutesBeforeEnabled: data?.todo_reminder_default_minutes_before_enabled ?? f.reminderMinutesBeforeEnabled,
          reminderMinutesBeforeValue: data?.todo_reminder_default_minutes_before_value ?? f.reminderMinutesBeforeValue,
        }))
        // Features band (Stage 3, 2026-11-02) — see CreateRequestForm.tsx's
        // identical snapshot for the full reasoning (owner-reported: the
        // pre-filled defaults alone were reading as "staged data" the
        // moment Reminders was checked).
        reminderDefaultsSnapshotRef.current = {
          reminderEnabled: data?.todo_reminder_default_day_before ?? initialState.reminderEnabled,
          reminderDayOfEnabled: data?.todo_reminder_default_day_of ?? initialState.reminderDayOfEnabled,
          overdueReminderEnabled: data?.todo_reminder_default_day_after ?? initialState.overdueReminderEnabled,
          reminderMinutesBeforeEnabled:
            data?.todo_reminder_default_minutes_before_enabled ?? initialState.reminderMinutesBeforeEnabled,
          reminderMinutesBeforeValue:
            data?.todo_reminder_default_minutes_before_value ?? initialState.reminderMinutesBeforeValue,
        }
      })
    // pendingConversion is a stable, set-once value from its own lazy
    // useState initializer (see above) and this effect must run once on
    // mount only — same pattern CreateRequestForm.tsx's identical effect
    // uses for the same reason.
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
  // (see that route's own header comment). Same as CreateRequestForm.tsx's
  // identical copy.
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

  async function uploadStagedFiles(todoId: string, carryIndexes: Set<number>) {
    const { data: sessionData } = await supabase.auth.getSession()
    const accessToken = sessionData.session?.access_token
    if (!accessToken) throw new Error('Your session has expired.')

    const { uploadAttachmentWithRetry } = await import('@/lib/attachmentsClient')

    for (let i = 0; i < stagedFiles.length; i++) {
      const file = stagedFiles[i]
      // Retry-with-backoff (2026-09-15) — see uploadAttachmentWithRetry's
      // own doc comment for the full reasoning (owner-reported: a staged
      // attachment failed on a weak cellular connection).
      const result = await uploadAttachmentWithRetry(file, todoId, {
        authToken: accessToken,
        carryIntoRepeats: carryIndexes.has(i),
      })
      if (!result.ok) throw new Error(result.message)
    }

    // Feature-usage tracking (2026-11-23, migration 104) — see
    // CreateRequestForm.tsx's identical comment.
    if (stagedFiles.length > 0) {
      void supabase
        .rpc('log_feature_usage', { p_feature: 'attachment_added' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (attachment_added) failed:', error.message)
        })
    }
  }

  function set<K extends keyof TodoFormState>(key: K, value: TodoFormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  // Features band — retain/discard confirm dialog (Stage 3, 2026-11-02),
  // same shape and same reasoning as CreateRequestForm.tsx's identical
  // pair of declarations. body/retainLabel/clearLabel/extra (2026-11-03)
  // added for Reminders' own richer dialog — see CreateRequestForm.tsx's
  // identical declaration for the full reasoning.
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
      onClear()
      return
    }
    setDiscardPrompt({ label, onClear, onRetain })
  }

  // Features band (Stage 3, 2026-11-02) — same "Retain can leave real data
  // sitting in state behind an unchecked, hidden checkbox" reasoning as
  // CreateRequestForm.tsx's identical derived value; reads wherever
  // repeatRule is used for something real (Send's own insert payload, the
  // carry-forward-Attachments prompt gate).
  const effectiveRepeatRule = todoDatesEnabled && todoRepeatEnabled ? repeatRule : null

  // Voice dictation toggle (2026-08-19) — see CreateRequestForm.tsx's
  // identical handler for the full reasoning.
  // Quick-Done band (2026-08-10) — same pattern as Request Response's
  // handleQuickDone: fills Done Date with today. No Done Time to leave
  // untouched here — ToDos don't have one.
  //
  // Relabeled "Done, Save," 2026-11-10 (owner's own correction, matching
  // the donenote's own long-standing "click Done and Save" wording): this
  // now actually saves in the same click — mirrors handleSubmit's own
  // validate()/repeat-carry-forward-gate sequence, then calls doSubmit
  // with today's date passed as an explicit override, since the
  // set('doneDate', today) call just above wouldn't be visible yet through
  // form.doneDate's own closure by the time doSubmit would otherwise read
  // it.
  async function handleQuickDone() {
    const today = todayISODate()
    set('doneDate', today)
    // Features band (Stage 3, 2026-11-02) — Done Date now stays collapsed
    // behind "+ Add Done Date" until expanded; filling it via the quick-
    // Done button has to expand it too, or there'd be nothing to scroll to
    // and the value that just got set would be invisible.
    setDoneDateExpanded(true)
    doneDateRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })

    setError(null)
    if (!validate()) return

    if (effectiveRepeatRule && stagedFiles.length > 0 && !carryPromptOpen) {
      setCarryFileIndexes(new Set(stagedFiles.map((_, i) => i)))
      setCarryPromptOpen(true)
      return
    }

    await doSubmit(today)
  }

  // ToDo Reminders (migration 041, 2026-08-22, owner's own itemized
  // request) — same shape as CreateRequestForm.tsx's own reminderBanner,
  // minus the Contact-related grey-out states a ToDo doesn't have (no
  // Recipient here). "Day before" greys out until a Due Date is filled
  // in and eligible (isReminderEligible, same 3-day floor as a Request's
  // own); "Day after" (renamed from "Daily thereafter," migration 043,
  // 2026-08-22 — column unchanged, meaning simplified to a single send)
  // greys out once Done Date already holds a value — nothing left to
  // notify about on a ToDo that's already done.
  const todoReminderPrereqsMissing = form.dueDate.trim() === ''
  const todoReminderIneligible = !todoReminderPrereqsMissing && !isReminderEligible(form.dueDate)
  const todoReminderDisabled = todoReminderPrereqsMissing || todoReminderIneligible
  const todoReminderTooltip = todoReminderPrereqsMissing
    ? 'Please select a Due Date before modifying the Reminder.'
    : todoReminderIneligible
      ? 'A Reminder is not available due to the short lead time.'
      : undefined

  // "Day of" (migration 042, 2026-08-22) — no lead-time eligibility floor;
  // the only prereq is a Due Date, same reasoning as the Request-side
  // screens' own "Day of" addition.
  const todoDayOfDisabled = todoReminderPrereqsMissing
  const todoDayOfTooltip = todoDayOfDisabled
    ? 'Please select a Due Date before modifying the Reminder.'
    : undefined

  // Also greyed until a Due Date is entered (owner, 2026-11-30, matching
  // Create Request).
  const todoOverdueReminderDisabled = todoReminderPrereqsMissing || form.doneDate.trim() !== ''
  const todoOverdueReminderTooltip = todoReminderPrereqsMissing
    ? 'Please select a Due Date before modifying the Reminder.'
    : form.doneDate.trim() !== ''
      ? 'This ToDo is already marked Done.'
      : undefined

  // "Minutes before" (migration 077/078, 2026-10-09). Owner, 2026-11-30:
  // always shown (greyed) like Create Request, and enabled as soon as a Due
  // Time is entered, whether or not a Due Date is yet — a missing Due Date
  // is caught on Save (validate()).
  const todoMinutesBeforePrereqsMissing = !todoTimeEnabled || form.dueTime.trim() === ''
  const todoMinutesBeforeTooltip = todoMinutesBeforePrereqsMissing
    ? 'A Minutes-before Reminder needs a Due Time.'
    : undefined

  function todoReminderBanner() {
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
          {/* Always shown, greyed until a Due Time exists (owner,
              2026-11-30 — supersedes the 2026-11-25 hide-until-Due-Time
              rule on this screen, so Create ToDo matches Create Request). */}
          <label
            className={`reminderitem${todoMinutesBeforePrereqsMissing ? ' reminderitem-disabled' : ''}`}
            title={todoMinutesBeforeTooltip}
          >
            <input
              type="checkbox"
              checked={form.reminderMinutesBeforeEnabled}
              disabled={todoMinutesBeforePrereqsMissing}
              onChange={(e) => set('reminderMinutesBeforeEnabled', e.target.checked)}
            />
            <span>
              <select
                value={form.reminderMinutesBeforeValue}
                disabled={todoMinutesBeforePrereqsMissing}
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
          {todoMinutesBeforePrereqsMissing && (
            <span className="reminderbanner-hint">(Due Time must be selected.)</span>
          )}
        </div>
      </div>
    )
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
    if (!hasDesc) return false
    // Minutes before can be checked once a Due Time exists, before a Due
    // Date is entered (owner, 2026-11-30) — catch the missing Due Date here.
    if (
      todoDatesEnabled &&
      todoRemindersEnabled &&
      !todoMinutesBeforePrereqsMissing &&
      form.reminderMinutesBeforeEnabled &&
      form.dueDate.trim() === ''
    ) {
      setError('Please select a Due Date for the Minutes-before Reminder.')
      return false
    }
    return true
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (!validate()) return

    // Repeat carry-forward gate — same pattern as CreateRequestForm.tsx's
    // own copy. Only interrupts Save once, and only when there's something
    // to ask about; carryPromptOpen guards against re-showing after the
    // user has already confirmed a selection and re-clicked Save.
    if (effectiveRepeatRule && stagedFiles.length > 0 && !carryPromptOpen) {
      setCarryFileIndexes(new Set(stagedFiles.map((_, i) => i)))
      setCarryPromptOpen(true)
      return
    }

    await doSubmit()
  }

  // doneDateOverride (2026-11-10, "Done, Save" — see handleQuickDone below)
  // lets the quick-Done button pass today's date straight through as an
  // explicit parameter, rather than relying on form.doneDate, which a
  // set('doneDate', today) call made moments earlier in the same click
  // handler wouldn't have updated yet by the time this function reads it.
  // The carry-forward-prompt's own Continue button still calls doSubmit()
  // with no override — by the time that confirm click happens, a render
  // has already come and gone, so form.doneDate is no longer stale there.
  async function doSubmit(doneDateOverride?: string) {
    setSaving(true)

    const { data: userData, error: userError } = await getCurrentUser()
    if (userError || !userData.user) {
      setError('Your session has expired. Sign in again and retry.')
      setSaving(false)
      return
    }

    // §6.35 Status (migration 022) — when todoDatesEnabled is off, done_date
    // is driven by the Open/Done chip rather than the (unrendered) Done Date
    // field: Done sets it to today only if it isn't already set (nothing to
    // preserve here on a brand-new ToDo), Open leaves it null. due_date
    // stays null too — there's no way to set one in this simplified state.
    const rawDoneDate = doneDateOverride ?? form.doneDate
    const effectiveDoneDate = todoDatesEnabled
      ? (rawDoneDate.trim() === '' ? null : rawDoneDate)
      : (todoStatus === 'done' ? (rawDoneDate.trim() === '' ? todayISODate() : rawDoneDate) : null)

    // Features band (Stage 3, 2026-11-02) — same "Retain can leave real
    // data sitting in state behind an unchecked checkbox" reasoning as
    // CreateRequestForm.tsx: unchecked has to mean "not part of this
    // ToDo" at Save time, not just "not shown."
    const { data: newTodo, error: insertError } = await supabase
      .from('requests')
      .insert({
        owner_id: userData.user.id,
        contact_id: null,
        category_id: categoriesEnabled ? (selectedCategory?.id ?? null) : null,
        description: form.description.trim(),
        priority: form.priority,
        due_date: todoDatesEnabled && form.dueDate.trim() !== '' ? form.dueDate : null,
        // Due/Done Time (migration 067) — only ever written when the
        // account has both Due/Done Dates and Time on. See
        // TodoDetailForm.tsx's identical handling.
        ...(todoDatesEnabled && todoTimeEnabled
          ? {
              due_time: form.dueTime.trim() === '' ? null : form.dueTime,
              done_time: form.doneTime.trim() === '' ? null : form.doneTime,
            }
          : {}),
        done_date: effectiveDoneDate,
        reminder_enabled: todoDatesEnabled && todoRemindersEnabled && form.reminderEnabled,
        reminder_day_of_enabled: todoDatesEnabled && todoRemindersEnabled && form.reminderDayOfEnabled,
        overdue_reminder_enabled: todoDatesEnabled && todoRemindersEnabled && form.overdueReminderEnabled,
        // Re-gated on Reminders being checked AND Due Time actually being
        // set (and the Due/Done Time account toggle being on, same as the
        // due_time field above) — not just the checkbox's own stored
        // value.
        reminder_minutes_before_enabled:
          todoDatesEnabled &&
          todoRemindersEnabled &&
          todoTimeEnabled &&
          form.dueTime.trim() !== '' &&
          form.reminderMinutesBeforeEnabled,
        reminder_minutes_before_value: form.reminderMinutesBeforeValue,
        repeat_rule: effectiveRepeatRule,
        repeat_occurrence_index: effectiveRepeatRule ? 1 : null,
        // repeat_series_id — see CreateRequestForm.tsx's identical comment
        // (migration 068, 2026-09-23).
        repeat_series_id: effectiveRepeatRule ? crypto.randomUUID() : null,
      })
      .select('id')
      .single()

    if (insertError || !newTodo) {
      setSaving(false)
      setError(insertError?.message ?? 'Could not save the ToDo.')
      return
    }

    if (dialogEntries.length > 0) {
      const who = ownerName ?? userData.user.email ?? 'Unknown'
      const { error: dialogError } = await supabase.from('dialog').insert(
        dialogEntries.map((entry) => ({
          request_id: newTodo.id,
          author_user_id: userData.user.id,
          who,
          kind: entry.kind,
          body: entry.body,
        }))
      )

      if (dialogError) {
        setSaving(false)
        setError(
          `ToDo saved, but Dialog entries could not be saved: ${dialogError.message}`
        )
        return
      }

      // Feature-usage tracking (2026-11-23, migration 103) — see
      // CreateRequestForm.tsx's identical comment and featureUsage.ts's own
      // header comment.
      void supabase
        .rpc('log_feature_usage', { p_feature: 'dialog_entry' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (dialog_entry) failed:', error.message)
        })
    }

    // Attachments write third, same "hold as draft state until there's a
    // real id" reasoning as Dialog above — /api/attachments/upload is the
    // only path that can create a kind = 'file' row (migration 025).
    if (stagedFiles.length > 0) {
      try {
        await uploadStagedFiles(newTodo.id, carryFileIndexes)
      } catch (err) {
        setSaving(false)
        setError(
          `ToDo saved, but attachments could not be uploaded: ${
            err instanceof Error ? err.message : 'unknown error'
          }`
        )
        return
      }
    }

    // Request<->ToDo conversion side effect (2026-08-26) — applied only
    // now, with this new ToDo already fully saved. See
    // CreateRequestForm.tsx's identical addition for the full reasoning.
    // Content copy (2026-08-27, "Include Attachments and Dialog") runs the
    // same way and for the same reason.
    if (pendingConversion) {
      await applyConversionSideEffect(pendingConversion)
      await applyConversionContentCopy(pendingConversion, newTodo.id)
    }

    // Admin Statistics instrumentation (migration 054, 2026-09-07) —
    // fire-and-forget; a ToDo created already Done (todoStatus === 'done'
    // with no dates enabled, or an explicit Done Date typed in) logs both
    // events, matching how Requests/ToDos "Done" is defined everywhere
    // else in the plan: wherever done_date ends up set, not just later
    // edits. See docs/WYP_Admin_Statistics_Plan.md.
    // .then() error logging added 2026-09-18 (owner-reported: "Created"
    // stayed at 0 for real activity) — see CreateRequestForm.tsx's
    // identical comment for the full reasoning.
    void supabase
      .rpc('log_event', { p_subject_type: 'todo', p_subject_id: newTodo.id, p_action: 'created' })
      .then(({ error }) => {
        if (error) console.error('log_event (todo created) failed:', error.message)
      })

    // Feature-usage tracking (2026-11-23, migration 104) — see
    // CreateRequestForm.tsx's identical comment.
    void supabase
      .rpc('log_feature_usage', { p_feature: 'todo_created' })
      .then(({ error }) => {
        if (error) console.error('log_feature_usage (todo_created) failed:', error.message)
      })
    if (effectiveRepeatRule !== null) {
      void supabase
        .rpc('log_feature_usage', { p_feature: 'repeat_set' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (repeat_set) failed:', error.message)
        })
    }
    if (effectiveDoneDate !== null) {
      void supabase
        .rpc('log_event', {
          p_subject_type: 'todo',
          p_subject_id: newTodo.id,
          p_action: 'done',
          p_detail: { done_date: effectiveDoneDate },
        })
        .then(({ error }) => {
          if (error) console.error('log_event (todo done) failed:', error.message)
        })
    }

    // Add to Calendar (2026-09-16, revised 2026-09-18 — see
    // pendingCalendarTodoId's own comment above) — the deferred action the
    // checkbox above just remembered the intent for; only reachable now
    // that Save produced a real id/link to build the .ics's UID and URL
    // from. Rather than download immediately, this opens
    // AddToCalendarAlarmsDialog and holds navigation until it resolves —
    // the actual download happens in that dialog's own onConfirm below.
    //
    // 2026-10-16, first real-device Capacitor test — on native, skip the
    // dialog and go straight to a real calendar event via
    // NativeCalendarPlugin.java (see its own header comment for why the
    // alarm-offset choice can't be pre-set through that path), then
    // navigate away immediately, matching the non-calendar branch below.
    if (addToCalendar) {
      if (Capacitor.isNativePlatform()) {
        const link = `${window.location.origin}/todos/${newTodo.id}`
        const fields = buildCalendarEventFields(
          {
            id: newTodo.id,
            description: form.description.trim(),
            // Features band (Stage 3, 2026-11-02) — gated the same way the
            // insert payload above already is, so the calendar event never
            // shows a Due Date the saved ToDo itself doesn't actually have
            // (a Retain-ed value sitting hidden in state with Date
            // unchecked).
            due_date: todoDatesEnabled && form.dueDate.trim() !== '' ? form.dueDate : null,
            due_time: todoDatesEnabled && todoTimeEnabled && form.dueTime.trim() !== '' ? form.dueTime : null,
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
        setSaving(false)
        router.back()
        return
      }
      setPendingCalendarTodoId(newTodo.id)
      setCalendarDialogOpen(true)
      setSaving(false)
      return
    }

    setSaving(false)
    // router.back(), not push('/') — matches Request/ToDo/Contact Detail's
    // own convention (2026-08-09) and, combined with MainScreen.tsx's new
    // scrollTop restore (2026-08-13), returns to Main Screen at the same
    // scroll position instead of a fresh top-of-page load. This was the one
    // create-a-new-item screen still using push('/'), which is what the
    // owner was actually seeing when he reported "add or edit a ToDo"
    // together — Detail's edit path already used back() but had no scroll
    // restore to rely on either, until now.
    router.back()
  }

  // Builds and downloads the ToDo's .ics, called from
  // AddToCalendarAlarmsDialog's own onConfirm once Save has already
  // succeeded — see pendingCalendarTodoId's comment above for why this
  // fires post-Save rather than at the moment the checkbox was checked. A
  // failure here shouldn't undo or block the save that already succeeded,
  // so it's wrapped and swallowed rather than surfaced as an error. Same
  // Blob-download mechanics as RequestResponseForm.tsx's/
  // ResponseDetailForm.tsx's own handleAddToCalendar.
  function downloadTodoCalendarIcs(todoId: string, alarms: IcsAlarmOffset[]) {
    try {
      const link = `${window.location.origin}/todos/${todoId}`
      const content = buildIcsContent(
        {
          id: todoId,
          description: form.description.trim(),
          // Features band (Stage 3, 2026-11-02) — see the native-calendar
          // branch's identical gate above for the full reasoning.
          due_date: todoDatesEnabled && form.dueDate.trim() !== '' ? form.dueDate : null,
          due_time: todoDatesEnabled && todoTimeEnabled && form.dueTime.trim() !== '' ? form.dueTime : null,
          owner_name: null,
        },
        link,
        // omitMethod (2026-09-16, owner-reported) — see buildIcsContent's
        // own header comment in ics.ts: METHOD:PUBLISH silently fails to
        // add on Android when opened from a local download.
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
    } catch {
      // Swallowed — see comment above.
    }
  }

  function handleCancel() {
    router.back()
  }

  return (
    <div className="frame-none">
      <div className="app">
        <WypHeader
          action={
            <button
              className="iconbtn"
              type="button"
              aria-label="Print ToDo"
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

        <div className="band">
          <BarnabyIcon
            state="neutral"
            line1="A ToDo is just for you — no Recipient needed."
            line2="Use Due/Done Dates in Account Options if you'd like to track them."
            screen="create-todo"
            size={56}
            placement="right"
          />
          <span className="glabel">Create ToDo</span>
          <span className="bandcluster">
            <button className="btn" type="submit" form="create-todo-form" disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button className="btn-secondary" type="button" onClick={handleCancel} disabled={saving}>
              Cancel
            </button>
          </span>
        </div>

        <div className="scroll">
          <form className="form" id="create-todo-form" onSubmit={handleSubmit} noValidate>

            {/* Features band (§6.4x PROPOSED, Stage 3, 2026-11-02) — Jim's
                own "Features Exposure" design, ported from Create Request
                (Stage 2) with ToDo's own order (Date, Time, Categories,
                Repeat, Reminders — no Confirmation, ToDos have no Receipt
                Confirmation feature). Date always shows and is never
                disabled; Time/Repeat/Reminders are greyed with a tooltip
                whenever Date is unchecked, matching the identical
                dependency Account Options already enforces for these same
                three toggles. Unchecking Date cascades: it also force-
                unchecks Time/Repeat/Reminders (none of the three can exist
                without a Due Date to anchor on — see the state-declaration
                comment above), through the SAME retain/discard choice
                picked for Date's own Due/Done Date values, rather than a
                separate prompt per feature. */}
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
                      } else {
                        attemptFeatureUncheck(
                          'Date',
                          form.dueDate.trim() !== '' || form.doneDate.trim() !== '',
                          () => {
                            // Clear — Date and everything that depends on
                            // it (Time/Repeat/Reminders) all reset for
                            // real, not just hidden.
                            setTodoDatesEnabled(false)
                            setTodoTimeEnabled(false)
                            setTodoRepeatEnabled(false)
                            setTodoRemindersEnabled(false)
                            setDoneDateExpanded(false)
                            setRepeatRule(null)
                            setForm((f) => ({
                              ...f,
                              dueDate: '',
                              dueTime: '',
                              doneDate: '',
                              doneTime: '',
                              reminderEnabled: false,
                              reminderDayOfEnabled: false,
                              overdueReminderEnabled: false,
                              reminderMinutesBeforeEnabled: false,
                            }))
                          },
                          () => {
                            // Retain — same cascade of unchecking Time/
                            // Repeat/Reminders (they can't be checked with
                            // Date off regardless), but their own
                            // underlying values stay in state, hidden,
                            // same as Date's own dueDate/doneDate.
                            // Status mode has its own, separate Open/Done
                            // representation (todoStatus) — synced here
                            // from the retained Done Date so the Status
                            // chip doesn't silently disagree with a
                            // Done Date that's still sitting hidden in
                            // state (effectiveDoneDate, in doSubmit, reads
                            // todoStatus once Date is off, never
                            // form.doneDate directly).
                            setTodoDatesEnabled(false)
                            setTodoTimeEnabled(false)
                            setTodoRepeatEnabled(false)
                            setTodoRemindersEnabled(false)
                            setDoneDateExpanded(false)
                            setTodoStatus(form.doneDate.trim() !== '' ? 'done' : 'open')
                          }
                        )
                      }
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
                            set('dueTime', '')
                            set('doneTime', '')
                          },
                          () => setTodoTimeEnabled(false)
                        )
                      }
                    }}
                  />
                  <span>Time</span>
                </label>
                <Link href="/account?open=todo" className="featuresband-link">Manage default settings</Link>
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
                      } else {
                        // Reminders gets its own dialog, not the generic
                        // attemptFeatureUncheck one (2026-11-03) — see
                        // CreateRequestForm.tsx's identical block for the
                        // full reasoning. Trigger is "is anything currently
                        // on," not "did the user change anything," since
                        // untouched account defaults can still have Day
                        // Before etc. on.
                        const anyReminderActive =
                          form.reminderEnabled ||
                          form.reminderDayOfEnabled ||
                          form.overdueReminderEnabled ||
                          form.reminderMinutesBeforeEnabled

                        if (!anyReminderActive) {
                          setTodoRemindersEnabled(false)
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
                          setDiscardPrompt({
                            label: 'Reminders',
                            body: 'There are default values set for Reminders.',
                            retainLabel: 'Retain Defaults',
                            clearLabel: 'Clear Defaults',
                            onRetain: () => setTodoRemindersEnabled(false),
                            onClear: () => {
                              setTodoRemindersEnabled(false)
                              clearAllReminders()
                            },
                          })
                        } else {
                          setDiscardPrompt({
                            label: 'Reminders',
                            body: 'There are default values set for Reminders.',
                            retainLabel: 'Retain',
                            clearLabel: 'Clear Changes',
                            onRetain: () => setTodoRemindersEnabled(false),
                            onClear: () => {
                              setTodoRemindersEnabled(false)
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
                                setTodoRemindersEnabled(false)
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

            {/* Priority (§2.1 core object field — ToDo-only). */}
            <div className="fgroup">
              <span className="flabel" id="pri-label">Priority</span>
              <div className="frow" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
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
                {/* Add to Calendar (2026-09-16, owner's own request — "e.g.
                    taking certain pills") — a checkbox here, not a button,
                    since this screen has no real ToDo id yet: checking it
                    just remembers the intent, and handleSubmit triggers the
                    actual .ics download once Save produces a real id (same
                    deferred-until-a-real-id-exists reasoning as staged
                    Dialog/Attachments elsewhere on this screen). Text sized
                    to match .checknote (12px, --ink-soft), per the owner's
                    own note, rather than the heavier default label weight —
                    this is a small aside next to Priority, not a primary
                    field. Gated on todoDatesEnabled: with Due/Done Dates
                    off there's no Due Date to calendar at all. */}
                {todoDatesEnabled && (
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12,
                      color: 'var(--ink-soft)',
                      fontWeight: 400,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={addToCalendar}
                      onChange={(e) => setAddToCalendar(e.target.checked)}
                      style={{ accentColor: 'var(--brand-blue)' }}
                    />
                    Add to Calendar
                  </label>
                )}
              </div>
            </div>

            {todoDatesEnabled ? (
              <>
                {/* Quick-Done band (§6.31, 2026-08-10) — same "donerow"/"donenote"
                    pattern as Request Response, purely reactive to whether Done
                    Date already holds a value, however it got there (clicking
                    Done here or typing directly into the field below both land
                    in the same state — no separate "did they click Done" flag).

                    Relabeled "Done, Save," 2026-11-10 — owner's own correction,
                    matching the donenote's own long-standing "click Done and
                    Save" wording: clicking it now actually saves in the same
                    click (handleQuickDone calls doSubmit directly), rather
                    than only filling the field above and leaving Save as a
                    separate second step. */}
                <div className="donerow">
                  <span className="donenote">
                    {form.doneDate.trim() === '' ? (
                      <><b>Note:</b> To quickly complete this ToDo, click Done, Save.</>
                    ) : (
                      'This ToDo is now marked as Done.'
                    )}
                  </span>
                  <button
                    className="btn"
                    type="button"
                    onClick={handleQuickDone}
                    disabled={form.doneDate.trim() !== '' || saving}
                  >
                    {saving ? 'Saving…' : 'Done, Save'}
                  </button>
                </div>

                {/* ToDo Reminders panel (migration 041, 2026-08-22) — shown
                    above the Due/Done Dates row, per the owner's own
                    instruction, only once the account has both Show
                    Due/Done Dates (ToDos) and Add Reminders (ToDos) turned
                    on. */}
                {todoRemindersEnabled && todoReminderBanner()}

                {/* Due/Done Date+Time, redesigned 2026-10-08 (real iPhone
                    WebKit rendering bug: the native date/time control needs
                    more width than a side-by-side pair gives it on a phone,
                    confirmed working fine on Android/desktop — Date and
                    Time no longer share a row anywhere in the app,
                    DateTimeField.tsx). Replaces the old todoTimeEnabled-
                    branched markup (paired side-by-side rows when on, a
                    combined Due Date + Done Date row when off) — timeEnabled
                    alone now covers both of the old branches. Done Date's
                    purpose here: "the reason a Create ToDo should allow a
                    Done Date is to allow completed ToDos to be entered if
                    desired." */}
                {/* Due Time direct-display (Stage 3, 2026-11-02) — Jim:
                    Due Time should show as a greyed field once Time is
                    checked, not require an extra "+ Add Due Time" click —
                    same timeAlwaysExpanded flag Create Request's own Due
                    Time already uses (Stage 2). Due Date itself is never
                    behind its own lazy reveal — showing directly the
                    moment Date is checked, same as Request's required Due
                    Date, is what Date itself already is. */}
                <DateTimeField
                  idPrefix="dd"
                  dateLabel="Due Date"
                  timeLabel="Due Time"
                  dateValue={form.dueDate}
                  onDateChange={(v) => set('dueDate', v)}
                  timeValue={form.dueTime}
                  onTimeChange={(v) => set('dueTime', v)}
                  timeEnabled={todoTimeEnabled}
                  timeAlwaysExpanded
                />
                {/* Done Date's own lazy reveal (Stage 3, 2026-11-02) — see
                    doneDateExpanded's own state-declaration comment for
                    Jim's full wording. Once expanded, Done Time (if Time
                    is checked) shows directly too — timeAlwaysExpanded —
                    matching the single-click "+ Add Done Date and Done
                    Time" label below rather than requiring a second
                    "+ Add Done Time" click within it. */}
                {doneDateExpanded ? (
                  <DateTimeField
                    idPrefix="dnd"
                    dateLabel="Done Date"
                    timeLabel="Done Time"
                    dateValue={form.doneDate}
                    onDateChange={(v) => set('doneDate', v)}
                    timeValue={form.doneTime}
                    onTimeChange={(v) => set('doneTime', v)}
                    timeEnabled={todoTimeEnabled}
                    timeAlwaysExpanded
                    dateInputRef={doneDateRef}
                    dateClassExtra={isDoneLate(form.dueDate, form.doneDate) ? 'overdue-date' : ''}
                  />
                ) : (
                  <button
                    type="button"
                    className="linkbtn"
                    style={{ marginTop: 6, marginBottom: 14 }}
                    onClick={() => setDoneDateExpanded(true)}
                  >
                    + Add Done Date{todoTimeEnabled ? ' and Done Time' : ''}
                  </button>
                )}
              </>
            ) : (
              /* §6.35 PROPOSED Status row (migration 022, 2026-08-14) — Due/Done
                 Dates turned off collapses the quick-Done band and Due/Done Date
                 row above into a single Open/Done chip pair, matching the
                 owner's pasted ToDo Detail mockup. Reuses .sendrow+.chippair+
                 .gatenote verbatim — the same combo AddContactForm.tsx already
                 uses for Send Requests By — rather than inventing new markup. */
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

            {/* Repeat (§6.42 PROPOSED, 2026-08-21) — available to every tier;
                Free's own limit is now a cap on concurrently-active
                Repeats, enforced and explained by RepeatControl itself
                (redesigned 2026-11-02, see repeatRule.ts's own header
                comment). Gated on todoRepeatEnabled (migration 086) AND
                todoDatesEnabled: with Due/Done Dates turned off there's no
                Due Date field for Repeat to anchor generation on (Jim's own
                confirmed rule — "the Due Date should be the determinant").
                Greyed with its own reason once Due/Done Dates is on but no
                Due Date has been entered yet. */}
            {todoDatesEnabled && todoRepeatEnabled && (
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
                Category on (migration 018, 2026-08-13). See
                CreateRequestForm.tsx's identical gate for the full
                reasoning. */}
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

            {/* ToDo Description (§6.10): 500-char limit, the only required
                field. Plain placeholder, not a floating label — see
                globals.css's ftextarea-plain comment. */}
            <div className={`fgroup${descInvalid ? ' is-invalid' : ''}`}>
              {/* descwrap positions the mic button in the textarea's own
                  bottom-right corner (2026-08-19) — subscriber-only voice
                  dictation, same feature as CreateRequestForm.tsx's
                  identical block. Only rendered when the API is actually
                  present (voiceSupported). */}
              <div className="descwrap">
                <textarea
                  className="ftextarea ftextarea-desc ftextarea-plain req"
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

            {/* Dialog — Add Dialog modal, Answer always locked (empty
                thread). Simplified empty-state row (§6.32, 2026-08-11):
                with nothing staged yet, a single .frow — .actlabel + Add
                Dialog — replaces the old bare-button .fieldact. Once an
                entry is staged, reverts to the stacked action row (§6.26):
                button alone above the list. */}
            <div className="fgroup">
              {dialogEntries.length === 0 ? (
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

            {/* Attachments (2026-08-26) — replaces the old Locations feature
                outright; same real-file mechanism a Request's Create screen
                already uses (staged as File objects, uploaded once Save
                produces a real id). Free-with-a-storage-cap as of
                2026-08-27 (was subscriber-only) — see
                CreateRequestForm.tsx's identical change. */}
            <div className="fgroup">
              {stagedFiles.length === 0 ? (
                <div className="frow">
                  <span className="actlabel">
                    Attachments{' '}
                    <span className="subnote">
                      (optional{tier !== 'subscriber' ? ', 100 MB total' : ''})
                    </span>
                  </span>
                  <button className="btn" type="button" onClick={() => fileInputRef.current?.click()}>
                    Add Attachment
                  </button>
                </div>
              ) : (
                <>
                  <div className="fieldact">
                    <button className="btn" type="button" onClick={() => fileInputRef.current?.click()}>
                      Add Attachment
                    </button>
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
                  {/* No lockglyph icon (2026-08-19 fix) — see
                      CreateRequestForm.tsx's identical Answer chip for the
                      full reasoning; the icon's extra width was pushing
                      Comment onto a second line on a phone. */}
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

        {/* Repeat carry-forward prompt — same pattern and wording as
            CreateRequestForm.tsx's own copy. Shown once, at Save, only when
            a Repeat is set and there are staged Attachments to ask about. */}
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
                Dialog is not carried into repeated ToDos. Select any Attachments that should be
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

        <AddToCalendarAlarmsDialog
          open={calendarDialogOpen}
          onCancel={() => {
            setCalendarDialogOpen(false)
            router.back()
          }}
          onConfirm={(alarms) => {
            setCalendarDialogOpen(false)
            if (pendingCalendarTodoId) downloadTodoCalendarIcs(pendingCalendarTodoId, alarms)
            router.back()
          }}
          hasDueTime={todoDatesEnabled && todoTimeEnabled && form.dueTime.trim() !== ''}
        />
      </div>
    </div>
  )
}
