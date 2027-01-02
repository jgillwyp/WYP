'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

import WypHeader from './WypHeader'
import AppFooter from './AppFooter'
import BarnabyIcon from './BarnabyIcon'
import { supabase, getCurrentUser } from '@/lib/supabaseClient'
import { type RepeatRule, describeRepeat } from '@/lib/repeatRule'
import { printWithExpandedWindow } from '@/lib/platform'
import { isDoneLate } from '@/lib/lateDone'
import { useShortLabelWhenTight } from '@/lib/useShortLabelWhenTight'
import { isKeyboardDevice, scrollLookupFieldToTop, scrollActiveLookupFieldToTop } from '@/lib/lookupField'
import IconButton from './IconButton'

/**
 * Archive (2026-08-14) — live conversion of
 * design/screens/WYP_archive_palette1.html. Lets a Done Sent Request,
 * Received Request, or ToDo be removed from the Main Screen's lists while
 * staying reachable through Search — matches the owner's own drafted PRD
 * §9.5 replacement text (decisions log, 2026-08-14, not yet merged into the
 * docx — see CLAUDE.md's Known gaps).
 *
 * Per-viewer archive scope (2026-08-14, owner-confirmed via AskUserQuestion:
 * "Per-viewer" over "Shared"). A Request is one row viewed by two different
 * accounts; archiving it from one side must not affect the other. Two
 * independent nullable columns (migration 028):
 *   - archived_at — the row's own owner archiving it from Sent (a Request)
 *     or their only list (a ToDo). Plain-RLS-writable ("requests: owners
 *     update own", migration 002) — no function needed, just a normal
 *     `.update()`.
 *   - received_archived_at — the recipient archiving their own copy from
 *     Received. RLS is owner-only, so this goes through the new
 *     archive_received_request() SECURITY DEFINER function (migration 028),
 *     same email-match-through-contacts pattern as
 *     set_response_done_as_recipient/add_dialog_as_recipient (migration
 *     012), called once per id.
 *
 * "Still findable through Search" (2026-08-14 PRD text) means neither column
 * is ever excluded from a query — MainScreen.tsx fetches Sent/Received/ToDos
 * in full and hides an archived row only while the search box is empty (see
 * that file's filteredSent/filteredReceived/filteredTodos). This screen does
 * the mirror-image job: it only ever shows a Done record that is NOT yet
 * archived (an already-archived record has nothing further to do here since
 * Un-Archive is deferred — see below).
 *
 * Selection-persistence rule (owner's own worked example, 2026-08-14): each
 * Record Type keeps its own `deselected` id set. Unchecking a record excludes
 * it from the next Archive Selected click; that deselection survives further
 * narrowing or widening of the Recipient/Requestor and/or Before Done Date
 * filters, as long as the record keeps matching. Switching Record Type is a
 * different list/context, not a filter refinement — deselection state is
 * kept separately per type and never carries across.
 *
 * The list starts empty until at least one filter is entered (ToDos has no
 * Recipient/Requestor field, so Before Done Date alone gates it) — matches
 * the mockup and the owner's own description ("would open with no Sent
 * Requests displayed").
 *
 * Before Done Date uses the app's standard `.ffloat.picker.native` date
 * field (unlike the mockup's own `.plaingroup`/`.finput.plain` workaround —
 * that substitution existed only because the standalone mockup file has no
 * Tailwind preflight reset; this live component has the real one, so the
 * normal pattern works here without modification). Calendar-picker-only
 * (2026-08-14, owner-reported on the mockup: manual m/d/y typing let
 * month/day roll over uncontrolled, never validated Feb 29, and accepted a
 * year like "276750") — a keydown listener blocks every key but Tab, so the
 * only way to set a value is the native picker, which can't produce an
 * invalid date. This is the one date field in the app with this behavior;
 * every other date/time field still allows typing plus a click-to-open
 * affordance (openPicker, 2026-08-11) — flagged as a deliberate, scoped
 * exception, not a retroactive app-wide change to the other 14 fields.
 *
 * UnArchive is now Live (2026-08-25, migration 046) — supersedes the
 * "out of scope" note that used to be here (owner, 2026-08-14: "I did not
 * tackle an 'Un-Archive' feature - that can be done later"; that "later" is
 * this batch). Jim pasted a mockup: a new Action chip row (Archive /
 * UnArchive) above the existing Record Type row, band button text
 * following suit ("Archive Selected (N)" / "UnArchive Selected (N)").
 * `action` state, persisted like currentType (ARCHIVE_ACTION_KEY,
 * sessionStorage, survives a fresh visit — not reset the way filters/
 * selection are, same reasoning as Record Type: it's "which mode am I in,"
 * not a per-search filter). Archive mode's candidate filter is unchanged
 * (Done and NOT yet archived); UnArchive mode is its mirror (archived,
 * regardless of the done_date check — an archived row can only exist if it
 * was Done at the time, so this is belt-and-suspenders, not a new
 * requirement). Sent/ToDos' own archived_at is already plain-RLS-writable
 * either direction, so UnArchive there is just `.update({archived_at:
 * null})`, no new function. Received goes through the new
 * unarchive_received_request() (migration 046), a direct mirror of
 * archive_received_request() (migration 028) with received_archived_at set
 * to null instead of now(). LIST_TITLE/instruction text/empty-state text/
 * print title are all action-aware now — see listTitle below.
 *
 * Print (2026-08-15) reuses Main Screen's own detailed print-report layout
 * verbatim — full Dialog thread, full Attachments/Locations list per
 * record, not just an icon — plus a Selection Criteria line built from this
 * screen's own filter state, and the .archcheck checkbox reused in a
 * dedicated narrow print column. See the Print helpers and criteriaText
 * further down this file. (Originally scoped as a plain window.print() when
 * this screen first went live 2026-08-14 — superseded the next day once the
 * owner asked for the same detailed layout here too.)
 *
 * Column-header sorting (2026-08-14, owner-reported: "the sorting does not
 * work for column headings in the displayed search results... it would be
 * helpful to have it react to users as they have learned to expect") — the
 * colbar's To/From, Date, Due, Done (Sent/Received) and Priority (ToDos)
 * headers are now real sort buttons, mirroring Main Screen's own ColSort
 * feature (2026-08-11) exactly, duplicated here rather than imported per
 * this app's small-stateless-helper convention. Sort state persists to
 * sessionStorage per Record Type, same pattern as currentType/
 * recipientQuery/beforeDone/deselected above. ToDos here has only Priority
 * to sort by — this screen never shows Category at all, unlike Main
 * Screen's own ToDos list.
 *
 * Search Text, Starting/Ending Done Date range, fixed instructional text,
 * and "From..." record-scope subtitle (2026-09-03) — Jim pasted a mockup
 * asking for more search criteria after using the screen for real. A new
 * `searchText` field sits beside Recipient/Requestor (own row when ToDos has
 * no Recipient field to pair it with) and matches against each row's own
 * Description, case-insensitive substring, the same convention Main
 * Screen's own search already uses. The single "Before Done Date" field is
 * gone, replaced by a `startingDone`/`endingDone` range pair (both ends
 * optional, either alone is a valid one-sided range) — both keep the
 * existing calendar-picker-only behavior (openPicker + the Tab-only keydown
 * guard) unchanged. The old action-dependent archnote paragraph is now one
 * fixed sentence covering all three Actions at once, per Jim's own exact
 * wording — the old Delete-specific "permanent, cannot be recovered"
 * sentence is dropped from here since the Delete confirmation modal
 * already states that warning on its own. A new small subtitle under each
 * Record Type's own title band explains why the list changes when Action
 * changes: "From Active Records" for Archive, "From Archived Records" for
 * UnArchive and Delete — resolved directly off the `rows` filter above
 * (Archive shows Done-not-yet-archived "active" rows; UnArchive and Delete
 * both show already-archived rows). Jim's own literal wording read "for
 * Archive and Delete it would be 'From Archived Records'" — flagged as
 * almost certainly a typo for "for UnArchive and Delete," since "From
 * Active Records" and "From Archived Records" can't both be true of
 * Archive mode at once. Jim confirmed the UnArchive/Delete reading is
 * correct the same day. Restyled the same day too, per his own follow-up
 * preference: the subtitle now sits inside the same grey `.band`
 * background as the title, stacked below it (`.archsecband`/`.archsecsub`,
 * §6.48 PROPOSED) — his preferred option over showing it beside the title
 * at a larger size.
 */

type RecordType = 'sent' | 'received' | 'todos'

type SentCandidate = {
  id: string
  description: string
  due_date: string | null
  done_date: string | null
  created_at: string
  archived_at: string | null
  contacts: { display_name: string } | null
  // dialog(count)/attachments(count) — 2026-08-19, closing a gap the owner
  // spotted: this screen's rows never showed the Dialog/Attachments icons
  // Main Screen's own Sent/Received/ToDos rows already have. Same PostgREST
  // count-embed technique as MainScreen.tsx's SentRow.
  dialog: { count: number }[] | null
  attachments: { count: number }[] | null
  // categories(name) — 2026-08-24, Category column/sort/row-display batch.
  // This screen's Sent query never selected it before; MainScreen.tsx's own
  // SentRow has had it since 2026-08-15 (Print's own categoryPrefix), but
  // Archive's on-screen rows never showed Category at all until now.
  categories: { name: string } | null
  // repeat_rule — migration 040, alongside this batch's other Repeat print
  // additions.
  repeat_rule: RepeatRule | null
  // Receipt Confirmation (migration 069, 2026-09-24) — Sent only, same
  // reasoning as MainScreen.tsx's own SentRow field comment.
  receipt_confirmation_requested: boolean
  receipt_confirmed_at: string | null
}

type ReceivedCandidate = {
  id: string
  description: string
  due_date: string | null
  done_date: string | null
  created_at: string
  owner_name: string | null
  received_archived_at: string | null
  // get_received_requests() (migration 012/027) already returns these —
  // MainScreen.tsx's ReceivedRow already reads them, this screen's own
  // ReceivedCandidate just hadn't picked them up yet.
  dialog_count: number
  attachment_count: number
  repeat_rule: RepeatRule | null
  // Receipt Confirmation (migration 071, 2026-09-25) — Jim, for consistency
  // with Dialog/Attachments already showing on Received: "the confirmed
  // icons should be shown in the Requests Received list." Same
  // already-returned-by-the-RPC situation as dialog_count/attachment_count
  // above.
  receipt_confirmation_requested: boolean
  receipt_confirmed_at: string | null
}

type TodoCandidate = {
  id: string
  description: string
  priority: number | null
  due_date: string | null
  done_date: string | null
  created_at: string
  archived_at: string | null
  // Dialog only — ToDos' own Locations have no icon of their own yet,
  // matching MainScreen.tsx's TodoRow (no attachments field there either).
  dialog: { count: number }[] | null
  // categories(name) — 2026-08-24, same batch as SentCandidate above.
  categories: { name: string } | null
  repeat_rule: RepeatRule | null
}

const PRIORITY_LABEL: Record<number, string> = { 1: 'ASAP', 2: 'SOON', 3: 'LATER' }

function formatMDY(value: string | null): string {
  if (!value) return ''
  const [y, m, d] = value.slice(0, 10).split('-')
  return `${m}-${d}-${y.slice(2)}`
}

// formatMDYFromTimestamp (2026-09-02, owner-reported: Dialog entries and the
// "Date" column showing tomorrow's date) — for a real timestamptz like
// created_at, unlike formatMDY above. formatMDY slices the ISO string's
// first 10 characters, correct for a date-only column (due_date/done_date)
// but wrong for created_at: it reads the UTC calendar date, which has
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

// Print (2026-08-15) — same shapes/helpers as MainScreen.tsx's own Print
// Reports, duplicated per this app's established convention. Owner: "the
// same formats would work along with the insertion of a checkbox in its own
// narrow column as is done with the on-screen view" — reuses the identical
// .print-report/.prow/.pdlg/.patt layout, with .archcheck's own checkbox
// added as a fourth column. The printed header now also shows the Selection
// Criteria line (added same day, once the owner's own three follow-up xlsx
// mockups supplied its exact wording/format) — see criteriaText() below,
// built from this component's own noun/query/search/startingDone/endingDone
// state (2026-09-03), the same values driving the on-screen filter.
type PrintDialogEntry = { id: string; kind: string; body: string; who: string | null; replies_to_id: string | null }
type PrintAttachmentEntry = {
  id: string
  kind: 'file' | 'reference'
  file_name: string | null
  reference_url: string | null
  reference_note: string | null
}
type PrintDetail = { dialog: PrintDialogEntry[]; attachments: PrintAttachmentEntry[] }
type PrintDetailMap = Record<string, PrintDetail>

// Category print prefix — 2026-08-24, same shape as MainScreen.tsx's
// identical helper. Sent/ToDos only (per-caller check below); Received
// never has a category to prefix with (Row.category is always null there).
function categoryPrefix(name: string | null | undefined): string {
  return name ? `[${name}] ` : ''
}

// "Repeats: ..." print line — same shared describeRepeat() builder every
// consumer uses; see MainScreen.tsx's identical copy.
function PrintRepeatLine({ rule, dueDate }: { rule: RepeatRule | null; dueDate: string | null }) {
  if (!rule || !dueDate) return null
  return (
    <div className="prepeat">
      <span className="prepeathead">Repeats:</span> {describeRepeat(rule, dueDate)}
    </div>
  )
}

// Receipt Confirmation print line (migration 069, 2026-09-24) — same
// .prepeat/.prepeathead shape, see MainScreen.tsx's identical copy.
function PrintReceiptConfirmationLine({
  requested,
  confirmedAt,
}: {
  requested: boolean
  confirmedAt: string | null
}) {
  if (!requested) return null
  return (
    <div className="prepeat">
      <span className="prepeathead">Receipt Confirmation:</span>{' '}
      {confirmedAt ? `Confirmed on ${formatMDYFromTimestamp(confirmedAt)}` : 'Awaiting confirmation'}
    </div>
  )
}

function PrintDialogList({ entries }: { entries: PrintDialogEntry[] }) {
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

function PrintAttachmentList({ entries, heading }: { entries: PrintAttachmentEntry[]; heading: string }) {
  if (entries.length === 0) return null
  return (
    <div className="patt">
      <div className="patthead">{heading}</div>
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

// Sent/ToDos: owner-scoped, plain RLS access, same as MainScreen.tsx's own
// loadOwnedPrintDetail(). Received: migration 029's get_received_print_detail
// RPC, same as MainScreen.tsx's own loadReceivedPrintDetail().
async function loadOwnedPrintDetail(ids: string[]): Promise<PrintDetailMap> {
  const map: PrintDetailMap = {}
  for (const id of ids) map[id] = { dialog: [], attachments: [] }
  if (ids.length === 0) return map
  const [dlgRes, attRes] = await Promise.all([
    supabase.from('dialog').select('id, request_id, kind, body, who, replies_to_id').in('request_id', ids).order('id'),
    supabase
      .from('attachments')
      .select('id, request_id, kind, file_name, reference_url, reference_note')
      .in('request_id', ids)
      .is('deleted_at', null)
      .order('created_at'),
  ])
  for (const d of (dlgRes.data as unknown as (PrintDialogEntry & { request_id: string })[]) ?? []) {
    map[d.request_id]?.dialog.push(d)
  }
  for (const a of (attRes.data as unknown as (PrintAttachmentEntry & { request_id: string })[]) ?? []) {
    map[a.request_id]?.attachments.push(a)
  }
  return map
}

async function loadReceivedPrintDetail(ids: string[]): Promise<PrintDetailMap> {
  const map: PrintDetailMap = {}
  for (const id of ids) map[id] = { dialog: [], attachments: [] }
  if (ids.length === 0) return map
  const { data } = await supabase.rpc('get_received_print_detail', { p_ids: ids })
  for (const row of (data as { request_id: string; dialog: PrintDialogEntry[]; attachments: PrintAttachmentEntry[] }[]) ?? []) {
    map[row.request_id] = { dialog: row.dialog ?? [], attachments: row.attachments ?? [] }
  }
  return map
}

// Same helper as CreateRequestForm.tsx/RequestDetailForm.tsx etc. — see this
// app's established convention for small stateless formatters duplicated
// per component rather than centralized in a shared lib file.
function openPicker(e: React.MouseEvent<HTMLInputElement>) {
  const el = e.currentTarget
  if (typeof el.showPicker === 'function') {
    try {
      el.showPicker()
    } catch {
      // ignore — calendar icon still opens it
    }
  }
}

// Column-header sorting (2026-08-14, owner-reported: "the sorting does not
// work for column headings in the displayed search results... it would be
// helpful to have it react to users as they have learned to expect").
// Duplicated from MainScreen.tsx's own ColSort/toggleSort/compareNullable/
// etc. rather than shared — this app's established convention for small
// stateless helpers (see openPicker above, formatMDY). Sent/Received share
// one Req sort (name/date/due/done, mirroring Main Screen's own To-From/
// Date/Due/Done columns); ToDos here has Priority plus, as of 2026-08-24,
// Category (see 'category' below) — this screen never showed Category at
// all before that date, matching MainScreen.tsx's own history.
type SortDir = 'asc' | 'desc'
// 'category' added 2026-08-24 — Sent-only in practice (Received never shows
// Category, PRD §2.3), but kept on the one shared ReqSortKey type rather
// than split into a Sent-specific type the way MainScreen.tsx's own
// SentSortKey is: this screen's colbar/sort is already driven by a single
// `currentReqSort`/`sortReqColumn` shared between Sent and Received (see
// below), and Received's own colbar simply never renders a Category
// ColSort button, so the key is never reachable from that side's UI.
type ReqSortKey = 'name' | 'date' | 'due' | 'done' | 'category'
// Extended 2026-08-17 from 'priority' alone — Archive's ToDos header now
// mirrors Main Screen's own Priority/Date/[Due]/Done column set (see
// TodoCandidate/Row above), so it needs the same four sort keys. 'category'
// added 2026-08-24, same batch as ReqSortKey above.
type TodoSortKey = 'priority' | 'date' | 'due' | 'done' | 'category'

const REQ_SORT_DEFAULT_DIR: Record<ReqSortKey, SortDir> = {
  name: 'asc',
  date: 'desc',
  due: 'desc',
  done: 'desc',
  category: 'asc',
}

const TODO_SORT_DEFAULT_DIR: Record<TodoSortKey, SortDir> = {
  priority: 'asc',
  date: 'desc',
  due: 'desc',
  done: 'desc',
  category: 'asc',
}

// Secondary tie-break, 2026-08-24 — same rule as MainScreen.tsx's own
// compareDueDesc: "if To, From, or Category is selected - secondarily sort
// the output by descending Due Date (except for ToDos if Due Dates are not
// shown - then for ToDos secondarily sort by descending Date)." Always
// descending, regardless of the primary column's own asc/desc direction —
// consulted only when the primary comparison returns 0 (a tie).
function compareDueDesc(a: string | null, b: string | null): number {
  return compareNullable(a, b, 'desc', compareStrings)
}

function toggleSort<K extends string>(
  current: { key: K; dir: SortDir },
  key: K,
  defaults: Record<K, SortDir>
): { key: K; dir: SortDir } {
  if (current.key === key) {
    return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  }
  return { key, dir: defaults[key] }
}

function compareNullable<T>(a: T | null, b: T | null, dir: SortDir, cmp: (a: T, b: T) => number): number {
  if (a === null && b === null) return 0
  if (a === null) return 1
  if (b === null) return -1
  const result = cmp(a, b)
  return dir === 'asc' ? result : -result
}

function compareStrings(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: 'base' })
}

function compareNumbers(a: number, b: number): number {
  return a - b
}

function readStoredSort<K extends string>(
  storageKey: string,
  allowedKeys: readonly K[],
  fallback: { key: K; dir: SortDir }
): { key: K; dir: SortDir } {
  if (typeof window === 'undefined') return fallback
  const raw = window.sessionStorage.getItem(storageKey)
  if (!raw) return fallback
  const [k, d] = raw.split(':')
  if ((allowedKeys as readonly string[]).includes(k) && (d === 'asc' || d === 'desc')) {
    return { key: k as K, dir: d as SortDir }
  }
  return fallback
}

function writeStoredSort(storageKey: string, sort: { key: string; dir: SortDir }) {
  window.sessionStorage.setItem(storageKey, `${sort.key}:${sort.dir}`)
}

function ColSort({
  className,
  label,
  active,
  dir,
  onClick,
  shortLabel,
}: {
  className: string
  label: string
  active: boolean
  dir: SortDir
  onClick: () => void
  // Shown only when the full label doesn't fit — see MainScreen.tsx's identical prop.
  shortLabel?: string
}) {
  const stateLabel = active ? `, currently sorted ${dir === 'asc' ? 'ascending' : 'descending'}` : ''
  // Short label only when the full one doesn't fit (2026-12-03) — see
  // useShortLabelWhenTight.ts.
  const [fitButtonRef, fitMeasureRef, showShort] = useShortLabelWhenTight(!active && !!shortLabel)
  return (
    <button
      ref={fitButtonRef}
      type="button"
      className={className}
      onClick={onClick}
      aria-label={`Sort by ${label}${stateLabel}`}
    >
      {active ? (
        <span className="pill">{label}&nbsp;{dir === 'asc' ? '▲' : '▼'}</span>
      ) : shortLabel ? (
        <>
          {showShort ? shortLabel : label}
          <span ref={fitMeasureRef} className="lbl-measure" aria-hidden="true">
            {label}
          </span>
        </>
      ) : (
        label
      )}
    </button>
  )
}

// Dialog/Attachments row icons (2026-08-19) — duplicated verbatim from
// MainScreen.tsx's own DialogIcon/AttachmentIcon (this app's established
// convention for small stateless per-file helpers, same as formatMDY/
// PRIORITY_LABEL elsewhere) so Archive's rows can show the same "something
// here" indicator Main Screen's own Sent/Received/ToDos rows already do —
// this screen never had them, closing a gap the owner spotted directly.
function DialogIcon() {
  return (
    <svg className="iico" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <title>Dialog present</title>
      <path
        d="M23,6 H37 A5,5 0 0 1 42,11 V19 A5,5 0 0 1 37,24 H30 L36,31 L28,24 H23 A5,5 0 0 1 18,19 V11 A5,5 0 0 1 23,6 Z"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M11,20 H25 A5,5 0 0 1 30,25 V33 A5,5 0 0 1 25,38 H17 L10,44 L13,38 H11 A5,5 0 0 1 6,33 V25 A5,5 0 0 1 11,20 Z"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function AttachmentIcon() {
  return (
    <svg className="iico" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <title>Attachments present</title>
      <path
        d="M32,14 L20,26 A6,6 0 0 0 28.5,34.5 L39,24 A10,10 0 0 0 24.5,9.5 L12.5,21.5 A14,14 0 0 0 32,41"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// Receipt Confirmation icons (migration 069, 2026-09-24; recolored
// 2026-09-25 — see MainScreen.tsx's own ReceiptAwaitingIcon/
// ReceiptConfirmedIcon for the full redesign reasoning) — duplicated
// verbatim, same convention as DialogIcon/AttachmentIcon above. Same bold
// checkmark shape/thickness for both states; Awaiting is hardcoded red
// (--alert-red), Confirmed stays on currentColor (--icon-grey).
function ReceiptAwaitingIcon() {
  return (
    <svg className="iico" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <title>Awaiting receipt confirmation</title>
      <path d="M9,25 L19,35 L39,12" stroke="var(--alert-red)" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ReceiptConfirmedIcon() {
  return (
    <svg className="iico" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <title>Receipt confirmed</title>
      <path d="M9,25 L19,35 L39,12" stroke="currentColor" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const ARCHIVE_SENT_SORT_KEY = 'wyp.archiveSentSort'
const ARCHIVE_RECEIVED_SORT_KEY = 'wyp.archiveReceivedSort'
const ARCHIVE_TODO_SORT_KEY = 'wyp.archiveTodoSort'

const NOUN: Record<RecordType, string | null> = { sent: 'Recipient', received: 'Requestor', todos: null }
const COL: Record<RecordType, string | null> = { sent: 'To', received: 'From', todos: null }
// Two maps, not one — Archive mode lists eligible-but-not-yet-archived
// (Done) records; UnArchive mode lists already-archived ones. See
// listTitle below, computed from `action`.
const LIST_TITLE_ARCHIVE: Record<RecordType, string> = {
  sent: 'Sent Requests (Done)',
  received: 'Received Requests (Done)',
  todos: 'ToDos (Done)',
}
const LIST_TITLE_UNARCHIVE: Record<RecordType, string> = {
  sent: 'Sent Requests (Archived)',
  received: 'Received Requests (Archived)',
  todos: 'ToDos (Archived)',
}
const DETAIL_LABEL: Record<RecordType, string> = {
  sent: 'Request',
  received: 'Response',
  todos: 'ToDo',
}

// State persistence (2026-08-14, owner-reported: "I was able to see the
// detail for a Request, but when I returned to the Archive screen, all of
// the entries and the search logic was cleared"). A row click navigates
// away via router.push, and Request/ToDo/Response Detail all return via
// router.back() (their own established convention) — this component fully
// remounts on the way back (no Cache Components/<Activity> enabled, same
// reasoning already documented on MainScreen.tsx), so every piece of
// useState here was resetting to its default on every round trip. Same
// fix, same sessionStorage-not-localStorage reasoning as Main Screen's own
// 2026-08-09 chip-persistence fix: a within-session view/selection state,
// not a durable account setting.
//
// Narrowed 2026-08-16 (owner-reported): the fix above unintentionally also
// persisted the Recipient/Requestor query, Before Done Date, and checkbox
// selection across a full Close-to-Main-Screen-and-back round trip, later
// in the same login session — the owner's own example: filter to a
// Recipient + Before Done Date, hand-deselect a few matching rows, Close,
// come back to Archive later, and find the same records shown but no
// longer checked, which he judged illogical ("they should be [selected]... Or,
// the Archive 'Session' could be just for the duration of having the
// Archive screen open... reset the selection criteria variables and show
// nothing selected — this would be my preference"). Took the stated
// preference: filters and selection now reset to empty on any fresh visit
// to /archive, and only survive the one round trip this section's original
// fix was built for — opening a single record's own Detail screen and
// coming straight back via router.back(). ARCHIVE_ROUNDTRIP_KEY is the
// marker distinguishing the two: openDetail() sets it immediately before
// navigating away; the mount effect below consumes (reads and clears) it —
// present means "this mount is that same return trip, keep what's stored,"
// absent means "this is a fresh arrival at Archive, reset to blank." Record
// Type (ARCHIVE_TYPE_KEY) is untouched by this — the owner's report was
// about the filter fields and selection only, and an empty filter already
// shows nothing regardless of which Record Type chip is active.
const ARCHIVE_TYPE_KEY = 'wyp.archiveType'
const ARCHIVE_ACTION_KEY = 'wyp.archiveAction'
const ARCHIVE_QUERY_KEY = 'wyp.archiveRecipientQuery'
const ARCHIVE_SEARCH_KEY = 'wyp.archiveSearchText'
const ARCHIVE_STARTING_DONE_KEY = 'wyp.archiveStartingDone'
const ARCHIVE_ENDING_DONE_KEY = 'wyp.archiveEndingDone'
const ARCHIVE_DESELECTED_KEY = 'wyp.archiveDeselected'
const ARCHIVE_ROUNDTRIP_KEY = 'wyp.archiveDetailRoundTrip'

// UnArchive (2026-08-25, migration 046) — same "which mode am I in, not a
// filter" reasoning and persistence shape as RecordType/readStoredType just
// above. Delete (2026-09-01, Jim's own follow-up ask, same session as the
// Contact-cascade-delete batch) is a third mode, not a fourth Record-Type-
// like dimension — same UI location and candidate-selection mechanism as
// Archive/UnArchive. Its candidate set is deliberately the ALREADY-ARCHIVED
// one (the ternary in the `rows` useMemo below already routes any non-
// 'archive' action to the `archived_at`-is-set branch, so Delete needed no
// filtering change at all) — permanent removal reads as a later "final
// cleanup" step on records already moved out of the way, not something you'd
// reach for on a record still sitting in the live Archive-eligible list.
// Flagged as a scoping judgment call, not an explicit instruction — easy to
// widen to the Done-not-yet-archived set too if Jim wants that. Never
// offered for Received Requests — see the Delete chip's own guard below and
// /api/requests/delete-many/route.ts's header comment for why.
type ArchiveAction = 'archive' | 'unarchive' | 'delete'

function readStoredType(): RecordType {
  if (typeof window === 'undefined') return 'sent'
  const v = window.sessionStorage.getItem(ARCHIVE_TYPE_KEY)
  return v === 'sent' || v === 'received' || v === 'todos' ? v : 'sent'
}

function readStoredAction(): ArchiveAction {
  if (typeof window === 'undefined') return 'archive'
  const v = window.sessionStorage.getItem(ARCHIVE_ACTION_KEY)
  return v === 'archive' || v === 'unarchive' || v === 'delete' ? v : 'archive'
}

function readStoredString(key: string): string {
  if (typeof window === 'undefined') return ''
  return window.sessionStorage.getItem(key) ?? ''
}

function readStoredDeselected(): Record<RecordType, Set<string>> {
  const empty = { sent: new Set<string>(), received: new Set<string>(), todos: new Set<string>() }
  if (typeof window === 'undefined') return empty
  try {
    const raw = window.sessionStorage.getItem(ARCHIVE_DESELECTED_KEY)
    if (!raw) return empty
    const parsed = JSON.parse(raw) as Record<RecordType, string[]>
    return {
      sent: new Set(parsed.sent ?? []),
      received: new Set(parsed.received ?? []),
      todos: new Set(parsed.todos ?? []),
    }
  } catch {
    return empty
  }
}

// Read-only check of the round-trip marker openDetail() sets — used by the
// three useState lazy initializers below to decide whether to read the
// stored filters/selection or start blank. Deliberately checked inside each
// initializer (which React guarantees runs exactly once per mount, before
// first paint) rather than via a setState call in a useEffect — the latter
// would cause an extra render and trips this codebase's
// react-hooks/set-state-in-effect lint rule for no benefit here, since the
// value is already known synchronously at mount time.
function isArchiveRoundTrip(): boolean {
  if (typeof window === 'undefined') return false
  return window.sessionStorage.getItem(ARCHIVE_ROUNDTRIP_KEY) === '1'
}

export default function ArchiveForm() {
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Bumped by the loadError block's own "Try Again" button (2026-09-11,
  // porting MainScreen.tsx's 2026-08-18 retry-with-backoff fix here) —
  // re-triggers the load effect below.
  const [reloadTick, setReloadTick] = useState(0)

  const [sentData, setSentData] = useState<SentCandidate[]>([])
  const [receivedData, setReceivedData] = useState<ReceivedCandidate[]>([])
  const [todoData, setTodoData] = useState<TodoCandidate[]>([])

  // Show Due/Done Dates (ToDos) — profiles.todo_dates_enabled, 2026-08-17.
  // Archive's ToDos view previously never read this at all (it only ever
  // showed Priority — Description, Done Date always). Owner: "Both the
  // screen presentation and the report should follow the new ToDos view and
  // related changes based on the related Account option" — Archive's ToDos
  // column layout now mirrors Main Screen's own, so it needs the same
  // account toggle. One-time read on mount, matching MainScreen.tsx's own
  // loadPrefs() pattern (this screen has no other reason yet to know the
  // signed-in user's id).
  const [todoDatesEnabled, setTodoDatesEnabled] = useState(false)
  // Show Priority (migration 120); see MainScreen.tsx's identical handling.
  const [todoPriorityEnabled, setTodoPriorityEnabled] = useState(true)

  // Show Private Category — split into independent Requests(sent)/ToDos
  // toggles, migration 073, 2026-09-30 (superseding the single shared
  // profiles.private_category_enabled this screen read since 2026-08-24 —
  // see the ReqSortKey/TodoSortKey comments above). Same one-time-on-mount
  // pattern as todoDatesEnabled just above.
  const [sentCategoriesEnabled, setSentCategoriesEnabled] = useState(false)
  const [todoCategoriesEnabled, setTodoCategoriesEnabled] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function loadPrefs() {
      const { data: userData } = await getCurrentUser()
      const uid = userData.user?.id ?? null
      if (cancelled || !uid) return
      const { data } = await supabase
        .from('profiles')
        .select('todo_dates_enabled, todo_priority_enabled, request_category_enabled, todo_category_enabled')
        .eq('id', uid)
        .single()
      if (cancelled) return
      setTodoDatesEnabled(data?.todo_dates_enabled ?? false)
      setTodoPriorityEnabled(data?.todo_priority_enabled ?? true)
      setSentCategoriesEnabled(data?.request_category_enabled ?? false)
      setTodoCategoriesEnabled(data?.todo_category_enabled ?? false)
    }
    loadPrefs()
    return () => {
      cancelled = true
    }
  }, [])

  const [currentType, setCurrentType] = useState<RecordType>(readStoredType)
  const [action, setAction] = useState<ArchiveAction>(readStoredAction)
  const [recipientQuery, setRecipientQuery] = useState(() =>
    isArchiveRoundTrip() ? readStoredString(ARCHIVE_QUERY_KEY) : ''
  )
  const [recipientBrowsing, setRecipientBrowsing] = useState(false)
  const [showRecipientResults, setShowRecipientResults] = useState(false)
  // Search Text / Starting-Ending Done Date range (2026-09-03) — see file
  // header comment. Same round-trip-only persistence as recipientQuery.
  const [searchText, setSearchText] = useState(() =>
    isArchiveRoundTrip() ? readStoredString(ARCHIVE_SEARCH_KEY) : ''
  )
  const [startingDone, setStartingDone] = useState(() =>
    isArchiveRoundTrip() ? readStoredString(ARCHIVE_STARTING_DONE_KEY) : ''
  )
  const [endingDone, setEndingDone] = useState(() =>
    isArchiveRoundTrip() ? readStoredString(ARCHIVE_ENDING_DONE_KEY) : ''
  )

  const [deselected, setDeselected] = useState<Record<RecordType, Set<string>>>(() =>
    isArchiveRoundTrip()
      ? readStoredDeselected()
      : { sent: new Set<string>(), received: new Set<string>(), todos: new Set<string>() }
  )

  useEffect(() => {
    window.sessionStorage.setItem(ARCHIVE_TYPE_KEY, currentType)
  }, [currentType])

  useEffect(() => {
    window.sessionStorage.setItem(ARCHIVE_ACTION_KEY, action)
  }, [action])

  useEffect(() => {
    window.sessionStorage.setItem(ARCHIVE_QUERY_KEY, recipientQuery)
  }, [recipientQuery])

  useEffect(() => {
    window.sessionStorage.setItem(ARCHIVE_SEARCH_KEY, searchText)
  }, [searchText])

  useEffect(() => {
    window.sessionStorage.setItem(ARCHIVE_STARTING_DONE_KEY, startingDone)
  }, [startingDone])

  useEffect(() => {
    window.sessionStorage.setItem(ARCHIVE_ENDING_DONE_KEY, endingDone)
  }, [endingDone])

  useEffect(() => {
    window.sessionStorage.setItem(
      ARCHIVE_DESELECTED_KEY,
      JSON.stringify({
        sent: [...deselected.sent],
        received: [...deselected.received],
        todos: [...deselected.todos],
      })
    )
  }, [deselected])

  // The three useState initializers above already read isArchiveRoundTrip()
  // synchronously at mount to decide whether to restore stored state or
  // start blank — this effect just consumes (clears) the marker afterward,
  // so the *next* mount defaults to "fresh" unless openDetail() sets it
  // again. No setState call here, so no cascading extra render.
  useEffect(() => {
    window.sessionStorage.removeItem(ARCHIVE_ROUNDTRIP_KEY)
  }, [])

  const [sentSort, setSentSort] = useState<{ key: ReqSortKey; dir: SortDir }>(() =>
    readStoredSort(ARCHIVE_SENT_SORT_KEY, ['name', 'date', 'due', 'done'] as const, { key: 'due', dir: 'desc' })
  )
  const [receivedSort, setReceivedSort] = useState<{ key: ReqSortKey; dir: SortDir }>(() =>
    readStoredSort(ARCHIVE_RECEIVED_SORT_KEY, ['name', 'date', 'due', 'done'] as const, { key: 'due', dir: 'desc' })
  )
  const [storedTodoSort, setTodoSort] = useState<{ key: TodoSortKey; dir: SortDir }>(() =>
    readStoredSort(ARCHIVE_TODO_SORT_KEY, ['priority', 'date', 'due', 'done'] as const, { key: 'priority', dir: 'asc' })
  )

  useEffect(() => {
    writeStoredSort(ARCHIVE_SENT_SORT_KEY, sentSort)
  }, [sentSort])

  useEffect(() => {
    writeStoredSort(ARCHIVE_RECEIVED_SORT_KEY, receivedSort)
  }, [receivedSort])

  useEffect(() => {
    writeStoredSort(ARCHIVE_TODO_SORT_KEY, storedTodoSort)
  }, [storedTodoSort])

  const [archiving, setArchiving] = useState(false)
  const [archiveError, setArchiveError] = useState<string | null>(null)
  const [confirmMessage, setConfirmMessage] = useState<string | null>(null)

  // Delete confirmation modal (2026-09-01) — Delete is irreversible, unlike
  // Archive/UnArchive, so it gets a confirm step before the band button
  // actually acts; reuses `archiving`/`archiveError` as the generic busy/
  // error flags rather than adding parallel ones.
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)

  // Print (2026-08-15) — same afterprint-driven pattern as MainScreen.tsx's
  // own Print Reports; printDetail is fetched fresh for whichever Record
  // Type's currently visible matches are being printed. No own masthead/
  // timestamp is rendered (dropped the same day it shipped) — the browser's
  // own print header already shows one, so ours was a literal duplicate,
  // "repeated... in reverse order" per the owner's own report comparing a
  // real printout against the design.
  const [showPrint, setShowPrint] = useState(false)
  const [printTick, setPrintTick] = useState(0)
  const [printDetail, setPrintDetail] = useState<PrintDetailMap>({})

  // Retry-with-backoff (2026-09-11, ported from MainScreen.tsx's 2026-08-18
  // fix) — a transient Supabase edge clock-skew error ("JWT issued at
  // future," self-corrects within a second or two) was rendering as the
  // literal, permanent content of this screen, with no way to recover short
  // of navigating away and back. Two retries (600ms, then 1600ms) before
  // giving up silently absorb the transient case; if every attempt still
  // fails (a real outage, not clock skew), a generic message plus a manual
  // Try Again control replaces the raw error text.
  useEffect(() => {
    let cancelled = false

    async function attempt() {
      return Promise.all([
        supabase
          .from('requests')
          .select('id, description, due_date, done_date, created_at, archived_at, contacts(display_name), dialog(count), attachments(count), categories(name), repeat_rule, receipt_confirmation_requested, receipt_confirmed_at')
          .not('contact_id', 'is', null)
          .order('done_date', { ascending: false, nullsFirst: false }),
        // get_received_requests() (migration 012, +received_archived_at via
        // migration 028) — same reasoning as MainScreen.tsx: no column links
        // a requests row to its recipient's own account, only to the
        // sender's Contact record for them. Already returns dialog_count/
        // attachment_count (migration 027) — no query change needed there.
        supabase.rpc('get_received_requests'),
        supabase
          .from('requests')
          .select('id, description, priority, due_date, done_date, created_at, archived_at, dialog(count), categories(name), repeat_rule')
          .is('contact_id', null)
          .order('done_date', { ascending: false, nullsFirst: false }),
      ])
    }

    async function load() {
      setLoading(true)
      setLoadError(null)

      const delaysMs = [0, 600, 1600]
      for (let i = 0; i < delaysMs.length; i++) {
        if (delaysMs[i] > 0) await new Promise((r) => setTimeout(r, delaysMs[i]))
        if (cancelled) return

        const [sentRes, receivedRes, todoRes] = await attempt()
        if (cancelled) return

        const firstError = sentRes.error ?? receivedRes.error ?? todoRes.error
        if (!firstError) {
          setSentData((sentRes.data as unknown as SentCandidate[]) ?? [])
          setReceivedData((receivedRes.data as unknown as ReceivedCandidate[]) ?? [])
          setTodoData((todoRes.data as unknown as TodoCandidate[]) ?? [])
          setLoading(false)
          return
        }

        console.error(`Archive load attempt ${i + 1} failed:`, firstError.message)
        if (i === delaysMs.length - 1) {
          setLoadError('Could not load Archive records. Check your connection and try again.')
          setLoading(false)
        }
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [reloadTick])

  // Normalized shape shared by all three record types below — name is null
  // for ToDos (no recipient), due/date are null for ToDos (never shown).
  // dueISO/dateISO/priority are the raw sortable values alongside the
  // already-formatted display strings (due/date/priLabel) — MM-DD-YY isn't
  // safely string-sortable, so sorting reads these instead (2026-08-14,
  // column-header sorting).
  type Row = {
    id: string
    name: string | null
    desc: string
    due: string | null
    date: string | null
    dueISO: string | null
    dateISO: string | null
    doneDisp: string
    doneISO: string
    priLabel: string
    priority: number | null
    // dialogCount/attachmentCount — 2026-08-19, see the Candidate types
    // above. attachmentCount is always 0 for a ToDo row.
    dialogCount: number
    attachmentCount: number
    // category — 2026-08-24, see the Candidate types' own comment. Always
    // null for Received (PRD §2.3 — no categories(name) embed to read it
    // from in the first place; ReceivedCandidate has no such field).
    category: string | null
    repeatRule: RepeatRule | null
    // Receipt Confirmation (migration 069, 2026-09-24; extended to Received
    // 2026-09-25, migration 071) — Sent and Received both set this from
    // real data; always false/null for ToDos (a ToDo has no recipient).
    receiptConfirmationRequested: boolean
    receiptConfirmedAt: string | null
  }

  const rows: Row[] = useMemo(() => {
    if (currentType === 'sent') {
      return sentData
        .filter((r) => (action === 'archive' ? r.done_date && !r.archived_at : !!r.archived_at))
        .map((r) => ({
          id: r.id,
          name: r.contacts?.display_name ?? null,
          desc: r.description,
          due: formatMDY(r.due_date),
          date: formatMDYFromTimestamp(r.created_at),
          dueISO: r.due_date ? r.due_date.slice(0, 10) : null,
          dateISO: r.created_at ? r.created_at.slice(0, 10) : null,
          doneDisp: formatMDY(r.done_date),
          doneISO: (r.done_date ?? '').slice(0, 10),
          priLabel: '',
          priority: null,
          dialogCount: r.dialog?.[0]?.count ?? 0,
          attachmentCount: r.attachments?.[0]?.count ?? 0,
          category: r.categories?.name ?? null,
          repeatRule: r.repeat_rule,
          receiptConfirmationRequested: r.receipt_confirmation_requested,
          receiptConfirmedAt: r.receipt_confirmed_at,
        }))
    }
    if (currentType === 'received') {
      return receivedData
        .filter((r) => (action === 'archive' ? r.done_date && !r.received_archived_at : !!r.received_archived_at))
        .map((r) => ({
          id: r.id,
          name: r.owner_name ?? null,
          desc: r.description,
          due: formatMDY(r.due_date),
          date: formatMDYFromTimestamp(r.created_at),
          dueISO: r.due_date ? r.due_date.slice(0, 10) : null,
          dateISO: r.created_at ? r.created_at.slice(0, 10) : null,
          doneDisp: formatMDY(r.done_date),
          doneISO: (r.done_date ?? '').slice(0, 10),
          priLabel: '',
          priority: null,
          dialogCount: r.dialog_count,
          attachmentCount: r.attachment_count,
          category: null,
          repeatRule: r.repeat_rule,
          receiptConfirmationRequested: r.receipt_confirmation_requested,
          receiptConfirmedAt: r.receipt_confirmed_at,
        }))
    }
    // 2026-08-17 — due/date populated (previously always null): Archive's
    // ToDos header/rows now mirror Main Screen's own Priority/Date/[Due]/
    // Done layout, so the same Row fields Sent/Received already use for
    // sorting/display carry ToDo's created_at/due_date too.
    return todoData
      .filter((t) => (action === 'archive' ? t.done_date && !t.archived_at : !!t.archived_at))
      .map((t) => ({
        id: t.id,
        name: null,
        desc: t.description,
        due: formatMDY(t.due_date),
        date: formatMDYFromTimestamp(t.created_at),
        dueISO: t.due_date ? t.due_date.slice(0, 10) : null,
        dateISO: t.created_at ? t.created_at.slice(0, 10) : null,
        doneDisp: formatMDY(t.done_date),
        doneISO: (t.done_date ?? '').slice(0, 10),
        priLabel: t.priority ? PRIORITY_LABEL[t.priority] : '',
        priority: t.priority ?? null,
        category: t.categories?.name ?? null,
        dialogCount: t.dialog?.[0]?.count ?? 0,
        attachmentCount: 0,
        repeatRule: t.repeat_rule,
        receiptConfirmationRequested: false,
        receiptConfirmedAt: null,
      }))
  }, [currentType, action, sentData, receivedData, todoData])

  const noun = NOUN[currentType]
  // listTitle (2026-08-25) — action-aware replacement for the old single
  // LIST_TITLE[currentType] lookup, now split into LIST_TITLE_ARCHIVE/
  // LIST_TITLE_UNARCHIVE (see those constants' own comment above).
  const listTitle = action === 'archive' ? LIST_TITLE_ARCHIVE[currentType] : LIST_TITLE_UNARCHIVE[currentType]
  const query = recipientQuery.trim()
  const search = searchText.trim()
  // noFilters (2026-09-03) — Search Text and the Starting/Ending Done Date
  // range join Recipient/Requestor as candidate gates; ToDos still ignores
  // `query` (no Recipient/Requestor field renders for it, see below) exactly
  // as the old single-field version did.
  const noFilters =
    currentType === 'todos'
      ? search === '' && startingDone === '' && endingDone === ''
      : query === '' && search === '' && startingDone === '' && endingDone === ''

  // Selection Criteria print line (2026-08-15, extended 2026-09-03 for
  // Search Text and the Starting/Ending Done Date range) — same "<label>
  // <value or (blank)>" format as the original, one clause per filter.
  const criteriaText =
    currentType === 'todos'
      ? `Search Text ${search || '(blank)'}     Starting Done Date ${startingDone ? formatMDY(startingDone) : '(blank)'}     Ending Done Date ${endingDone ? formatMDY(endingDone) : '(blank)'}`
      : `${noun} ${query || '(blank)'}     Search Text ${search || '(blank)'}     Starting Done Date ${startingDone ? formatMDY(startingDone) : '(blank)'}     Ending Done Date ${endingDone ? formatMDY(endingDone) : '(blank)'}`

  const matches = useMemo(() => {
    if (noFilters) return []
    return rows.filter((r) => {
      const matchesName = !noun || query === '' || (r.name ?? '').toLowerCase().includes(query.toLowerCase())
      const matchesSearch = search === '' || r.desc.toLowerCase().includes(search.toLowerCase())
      const matchesStartingDone = startingDone === '' || r.doneISO >= startingDone
      const matchesEndingDone = endingDone === '' || r.doneISO <= endingDone
      return matchesName && matchesSearch && matchesStartingDone && matchesEndingDone
    })
  }, [rows, noFilters, noun, query, search, startingDone, endingDone])

  // Applies the active Record Type's own sort state on top of the already-
  // filtered matches — a second pass, same reasoning as MainScreen.tsx's own
  // sortedSent/sortedReceived/sortedTodos (filtering and ordering are
  // independent concerns).
  const todoSort = useMemo<{ key: TodoSortKey; dir: SortDir }>(
    () =>
      !todoPriorityEnabled && storedTodoSort.key === 'priority'
        ? { key: todoDatesEnabled ? 'due' : 'date', dir: 'desc' }
        : storedTodoSort,
    [storedTodoSort, todoPriorityEnabled, todoDatesEnabled]
  )

  const sortedMatches = useMemo(() => {
    const list = [...matches]
    if (currentType === 'todos') {
      list.sort((a, b) => {
        switch (todoSort.key) {
          case 'priority':
            return compareNullable(a.priority, b.priority, todoSort.dir, compareNumbers)
          case 'date':
            return compareNullable(a.dateISO, b.dateISO, todoSort.dir, compareStrings)
          case 'due':
            return compareNullable(a.dueISO, b.dueISO, todoSort.dir, compareStrings)
          case 'done':
            return compareNullable(a.doneISO, b.doneISO, todoSort.dir, compareStrings)
          // Reinstated 2026-08-24 — see TodoSortKey's own comment above.
          // Tie-break: descending Due Date when Due Dates are shown, else
          // descending Date (created) — same owner rule as MainScreen.tsx's
          // own compareDueDesc call sites.
          case 'category': {
            const primary = compareNullable(a.category, b.category, todoSort.dir, compareStrings)
            if (primary !== 0) return primary
            return todoDatesEnabled ? compareDueDesc(a.dueISO, b.dueISO) : compareDueDesc(a.dateISO, b.dateISO)
          }
        }
      })
      return list
    }
    const sort = currentType === 'received' ? receivedSort : sentSort
    list.sort((a, b) => {
      switch (sort.key) {
        // Tie-break on descending Due Date — see compareDueDesc's own
        // comment above (2026-08-24). Reachable for Sent's own 'name'
        // (To) and 'category'; Received's colbar never renders a Category
        // ColSort button, so only 'name' (From) is reachable there.
        case 'name': {
          const primary = compareNullable(a.name, b.name, sort.dir, compareStrings)
          return primary !== 0 ? primary : compareDueDesc(a.dueISO, b.dueISO)
        }
        case 'date':
          return compareNullable(a.dateISO, b.dateISO, sort.dir, compareStrings)
        case 'due':
          return compareNullable(a.dueISO, b.dueISO, sort.dir, compareStrings)
        case 'done':
          return compareNullable(a.doneISO, b.doneISO, sort.dir, compareStrings)
        case 'category': {
          const primary = compareNullable(a.category, b.category, sort.dir, compareStrings)
          return primary !== 0 ? primary : compareDueDesc(a.dueISO, b.dueISO)
        }
      }
    })
    return list
  }, [matches, currentType, sentSort, receivedSort, todoSort, todoDatesEnabled])

  function sortReqColumn(key: ReqSortKey) {
    if (currentType === 'received') {
      setReceivedSort((s) => toggleSort(s, key, REQ_SORT_DEFAULT_DIR))
    } else {
      setSentSort((s) => toggleSort(s, key, REQ_SORT_DEFAULT_DIR))
    }
  }

  function sortTodoColumn(key: TodoSortKey) {
    setTodoSort(toggleSort(todoSort, key, TODO_SORT_DEFAULT_DIR))
  }

  const currentReqSort = currentType === 'received' ? receivedSort : sentSort

  const currentDeselected = deselected[currentType]
  const selectedCount = matches.filter((r) => !currentDeselected.has(r.id)).length

  // "All" master checkbox (2026-09-02, owner request) — reflects/drives the
  // checked state of every currently *displayed* row (sortedMatches, not the
  // full unsorted matches — same set toggleChecked's own per-row calls
  // already operate on), so it only ever acts on what the user can actually
  // see, consistent with every other filter/sort control on this screen.
  const allChecked = sortedMatches.length > 0 && sortedMatches.every((r) => !currentDeselected.has(r.id))

  // Distinct names present in the current Record Type's own (unfiltered)
  // data — same "minimal type-ahead over already-loaded candidate data"
  // approach as the mockup, not the full Contacts table: a Received row's
  // "Requestor" is a sender's profiles.display_name, not a Contact at all.
  const nameOptions = useMemo(() => {
    if (!noun) return []
    const names = new Set(rows.map((r) => r.name).filter((n): n is string => !!n))
    return [...names].sort()
  }, [rows, noun])

  const filteredNameOptions = recipientBrowsing || query === ''
    ? nameOptions
    : nameOptions.filter((n) => n.toLowerCase().includes(query.toLowerCase()))

  // See CreateRequestForm.tsx's identical footerHidden/effect pair for the
  // full write-up (2026-11-17, owner-reported scroll-position clamp).
  const footerHidden = Boolean(
    isKeyboardDevice() && noun && showRecipientResults && (query !== '' || recipientBrowsing)
  )

  useEffect(() => {
    if (footerHidden) scrollActiveLookupFieldToTop()
  }, [footerHidden])

  // Recipient/Requestor query and Before Done Date deliberately do NOT reset
  // here (2026-08-14, owner: "it would be useful to make entries for
  // contact name (Recipient or Requestor) and the Before Done Date remain
  // until changed within a session of the Archive screen being open
  // regardless of which chip is selected") — a user filtering for a
  // particular contact or cutoff date across Sent/Received/ToDos shouldn't
  // have to re-type either on every chip click; they persist until the user
  // explicitly edits or clears them. confirmMessage/archiveError still
  // reset — those are action feedback tied to whatever was just archived,
  // not a filter, and are stale the moment the list underneath changes.
  function selectType(type: RecordType) {
    setCurrentType(type)
    // Delete isn't offered for Received (see the Delete chip's own guard
    // below) — switching there while in Delete mode falls back to Archive
    // rather than leaving `action` pointing at a hidden, unselectable chip.
    if (type === 'received' && action === 'delete') {
      setAction('archive')
    }
    setConfirmMessage(null)
    setArchiveError(null)
  }

  // selectAction (2026-08-25) — mirrors selectType's own reset shape
  // exactly (confirmMessage/archiveError are stale action feedback the
  // moment the candidate list underneath changes; filters/selection are
  // deliberately left alone, same "not a filter" reasoning selectType's own
  // comment above already gives for Record Type).
  function selectAction(next: ArchiveAction) {
    setAction(next)
    setConfirmMessage(null)
    setArchiveError(null)
    setDeleteConfirmOpen(false)
  }

  function toggleChecked(id: string, checked: boolean) {
    setDeselected((prev) => {
      const next = new Set(prev[currentType])
      if (checked) next.delete(id)
      else next.add(id)
      return { ...prev, [currentType]: next }
    })
  }

  // Master "select/deselect all" checkbox, 2026-09-02 — owner request, seen
  // testing a 23-item Sent Requests Delete list. Only touches the ids in
  // sortedMatches (what's actually on screen right now), same scoping
  // toggleChecked's own single-row calls already use.
  function toggleAllChecked(checked: boolean) {
    setDeselected((prev) => {
      const next = new Set(prev[currentType])
      for (const r of sortedMatches) {
        if (checked) next.delete(r.id)
        else next.add(r.id)
      }
      return { ...prev, [currentType]: next }
    })
  }

  async function startPrint() {
    const ids = sortedMatches.map((r) => r.id)
    const detail = currentType === 'received' ? await loadReceivedPrintDetail(ids) : await loadOwnedPrintDetail(ids)
    setPrintDetail(detail)
    setShowPrint(true)
    // See RequestDetailForm.tsx's identical fix (2026-08-15) for the full
    // write-up — printTick guarantees a real dependency change on every
    // click, even when showPrint was already stuck true from a previous
    // print whose 'afterprint' never fired (owner-reported: a second click
    // on the same Print icon did nothing, but worked again after printing
    // from a different screen and back — that navigation remounted this
    // component, resetting showPrint to false, which is what "fixed" it).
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

  // handleActionSelected (renamed from handleArchiveSelected, 2026-08-25) —
  // branches on `action`. Archive keeps every rule/message this function
  // already had; UnArchive is its direct mirror — Sent/ToDos write
  // archived_at back to null directly (plain-RLS-writable either
  // direction, same as the Archive-side write), Received calls the new
  // unarchive_received_request() (migration 046) instead of
  // archive_received_request(). Both branches share the same
  // deselected-cleanup and setArchiving/setArchiveError shape.
  async function handleActionSelected() {
    const toAct = matches.filter((r) => !currentDeselected.has(r.id))
    if (toAct.length === 0) return // nothing checked — quiet no-op

    setArchiving(true)
    setArchiveError(null)

    const ids = toAct.map((r) => r.id)
    const isArchive = action === 'archive'
    const nowIso = new Date().toISOString()

    if (currentType === 'received') {
      const rpcName = isArchive ? 'archive_received_request' : 'unarchive_received_request'
      const results = await Promise.all(ids.map((id) => supabase.rpc(rpcName, { p_request_id: id })))
      const failed = results.find((r) => r.error)
      if (failed?.error) {
        setArchiving(false)
        setArchiveError(failed.error.message)
        return
      }
      setReceivedData((prev) =>
        prev.map((r) =>
          ids.includes(r.id) ? { ...r, received_archived_at: isArchive ? nowIso : null } : r
        )
      )
    } else {
      // set_archived() (migration 055, 2026-09-07) replaces the plain
      // client-side .update() this used to be — same RLS-equivalent
      // ownership scoping (owner_id = auth.uid(), enforced inside the
      // function instead of by the policy), now paired with the Admin
      // Statistics 'archived'/'unarchived' events write in the same
      // transaction. See docs/WYP_Admin_Statistics_Plan.md.
      const { error: updateError } = await supabase.rpc('set_archived', {
        p_request_ids: ids,
        p_archived: isArchive,
      })

      if (updateError) {
        setArchiving(false)
        setArchiveError(updateError.message)
        return
      }
      const patch = { archived_at: isArchive ? nowIso : null }
      if (currentType === 'sent') {
        setSentData((prev) => prev.map((r) => (ids.includes(r.id) ? { ...r, ...patch } : r)))
      } else {
        setTodoData((prev) => prev.map((r) => (ids.includes(r.id) ? { ...r, ...patch } : r)))
      }
    }

    setDeselected((prev) => {
      const next = new Set(prev[currentType])
      ids.forEach((id) => next.delete(id)) // no longer meaningful once acted on
      return { ...prev, [currentType]: next }
    })

    // Feature-usage tracking (2026-11-23, migration 104) — matches the
    // Checklist's own "Archive something, then find it again" wording;
    // UnArchive doesn't count toward it.
    if (isArchive) {
      void supabase
        .rpc('log_feature_usage', { p_feature: 'archive_used' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (archive_used) failed:', error.message)
        })
    }

    setArchiving(false)
    setConfirmMessage(
      isArchive
        ? `${toAct.length} ${toAct.length === 1 ? 'record' : 'records'} archived. ` +
          'No longer shown here or on the Main Screen — still included when a Search is done.'
        : `${toAct.length} ${toAct.length === 1 ? 'record' : 'records'} un-archived. ` +
          'Shown again here and on the Main Screen.'
    )
  }

  // handleDeleteSelected (2026-09-01) — permanent, so it's only ever called
  // from the confirmation modal's own Delete button, never straight off the
  // band button the way Archive/UnArchive are. Sent and ToDos only — the
  // Delete chip is hidden for Received (see that chip's own comment below),
  // so this never runs with currentType === 'received' in practice.
  async function handleDeleteSelected() {
    const toDelete = matches.filter((r) => !currentDeselected.has(r.id))
    if (toDelete.length === 0) {
      setDeleteConfirmOpen(false)
      return
    }

    setArchiving(true)
    setArchiveError(null)

    const ids = toDelete.map((r) => r.id)

    const { data: sessionData } = await supabase.auth.getSession()
    const token = sessionData.session?.access_token
    if (!token) {
      setArchiving(false)
      setArchiveError('Not signed in.')
      return
    }

    const res = await fetch('/api/requests/delete-many', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ requestIds: ids }),
    })
    const json = await res.json().catch(() => ({}) as { ok?: boolean; error?: string; detail?: string })

    setArchiving(false)

    if (!res.ok || !json.ok) {
      setArchiveError(json.detail || json.error || 'Could not delete these records.')
      return
    }

    if (currentType === 'sent') {
      setSentData((prev) => prev.filter((r) => !ids.includes(r.id)))
    } else {
      setTodoData((prev) => prev.filter((r) => !ids.includes(r.id)))
    }

    setDeselected((prev) => {
      const next = new Set(prev[currentType])
      ids.forEach((id) => next.delete(id))
      return { ...prev, [currentType]: next }
    })

    setDeleteConfirmOpen(false)
    setConfirmMessage(`${toDelete.length} ${toDelete.length === 1 ? 'record' : 'records'} permanently deleted.`)
  }

  function openDetail(id: string) {
    // Marks this as the one round trip whose filters/selection should
    // survive the remount on the way back — see ARCHIVE_ROUNDTRIP_KEY's
    // own comment above.
    window.sessionStorage.setItem(ARCHIVE_ROUNDTRIP_KEY, '1')
    if (currentType === 'sent') router.push(`/requests/${id}`)
    else if (currentType === 'received') router.push(`/requests/${id}/respond`)
    else router.push(`/todos/${id}`)
  }

  if (loading) {
    return (
      <div className="frame-none">
        <div className="app">
          <WypHeader />
          <div className="subempty">Loading…</div>
          <AppFooter subscriptionDisabled={false} />
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="frame-none">
        <div className="app">
          <WypHeader />
          <div className="subempty">
            {loadError}
            <br />
            <button className="btn-secondary" type="button" onClick={() => setReloadTick((t) => t + 1)} style={{ marginTop: 8 }}>
              Try Again
            </button>
          </div>
          <AppFooter subscriptionDisabled={false} />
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
              aria-label="Print Archive"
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

        <div className="band wrap-actions">
          <BarnabyIcon
            state="neutral"
            line1="Out of the way, not gone."
            line2="Archived items still show up the moment you search for them."
            screen="archive"
            size={56}
            placement="right"
          />
          <span className="glabel">Archive</span>
          <span className="bandcluster">
            {/* The Done checkmark, but worded with the action and count
                (Jim, 2026-12-30): every record starts out selected, so a
                bare "Done" could be taken for "I'm finished here". */}
            <IconButton
              icon="done"
              word={`${action === 'archive' ? 'Archive' : action === 'unarchive' ? 'UnArchive' : 'Delete'}${selectedCount > 0 ? ` (${selectedCount})` : ''}`}
              onClick={() => {
                if (action === 'delete') {
                  if (selectedCount > 0) setDeleteConfirmOpen(true)
                  return
                }
                handleActionSelected()
              }}
              disabled={archiving}
            />
            <IconButton icon="close" word="Close" onClick={() => router.push('/')} />
          </span>
        </div>

        <div className="scroll">
          <div className="archtyperow">
            <span className="archtypelabel">Action</span>
            <div className="archtypechips">
              <button
                className={`chip${action === 'archive' ? ' sel' : ''}`}
                type="button"
                onClick={() => selectAction('archive')}
              >
                Archive
              </button>
              <button
                className={`chip${action === 'unarchive' ? ' sel' : ''}`}
                type="button"
                onClick={() => selectAction('unarchive')}
              >
                UnArchive
              </button>
              {/* Delete (2026-09-01) — hidden for Received: the RLS-scoped
                  delete in /api/requests/delete-many only ever matches rows
                  the caller owns, and a recipient never owns the Request
                  they're viewing (same Entitlements reasoning as everywhere
                  else in this app). Hidden entirely rather than shown
                  disabled — see selectType's own guard above for what
                  happens if Delete was active when Record Type switches to
                  Received. */}
              {currentType !== 'received' && (
                <button
                  className={`chip${action === 'delete' ? ' sel' : ''}`}
                  type="button"
                  onClick={() => selectAction('delete')}
                >
                  Delete
                </button>
              )}
            </div>
          </div>

          <div className="archtyperow">
            <span className="archtypelabel">Record Type</span>
            <div className="archtypechips">
              <button
                className={`chip${currentType === 'sent' ? ' sel' : ''}`}
                type="button"
                onClick={() => selectType('sent')}
              >
                Sent Requests
              </button>
              <button
                className={`chip${currentType === 'received' ? ' sel' : ''}`}
                type="button"
                onClick={() => selectType('received')}
              >
                Received Requests
              </button>
              <button
                className={`chip${currentType === 'todos' ? ' sel' : ''}`}
                type="button"
                onClick={() => selectType('todos')}
              >
                ToDos
              </button>
            </div>
          </div>

          {archiveError && (
            <p className="ferror" role="alert">
              {archiveError}
            </p>
          )}

          <div className="form" style={{ paddingTop: 8 }}>
            {/* Recipient/Requestor + Search Text (2026-09-03) — one row when
                both apply (Sent/Received); Search Text alone for ToDos,
                which has no name field. Search Text matches each row's own
                Description, case-insensitive substring — same convention
                Main Screen's own search already uses. */}
            <div className="fgroup">
              <div className="frow" style={{ position: 'relative' }}>
                {noun && (
                  <span className="ffloat">
                    <input
                      className="finput"
                      id="archRecipient"
                      type="text"
                      autoComplete="off"
                      placeholder=" "
                      value={recipientQuery}
                      onChange={(e) => {
                        setRecipientQuery(e.target.value)
                        setRecipientBrowsing(false)
                        setShowRecipientResults(true)
                      }}
                      onFocus={(e) => {
                        e.target.select()
                        setRecipientBrowsing(true)
                        setShowRecipientResults(true)
                        scrollLookupFieldToTop(e.currentTarget)
                      }}
                      onBlur={() => setTimeout(() => setShowRecipientResults(false), 120)}
                    />
                    <label className="flabel" htmlFor="archRecipient">
                      <span className="lglyph" aria-hidden="true">
                        <svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                          <circle cx="16" cy="21" r="12" fill="none" stroke="#7E8A9A" strokeWidth="3.5" />
                          <line x1="24.5" y1="29.5" x2="36" y2="41" stroke="#7E8A9A" strokeWidth="3.5" strokeLinecap="round" />
                          <polygon points="17.5,14 42.5,14 28.5,25" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="5" strokeLinejoin="round" />
                          <polygon points="17.5,14 42.5,14 28.5,25" fill="#1F2933" />
                        </svg>
                      </span>
                      {noun}
                    </label>
                  </span>
                )}
                <span className="ffloat">
                  <input
                    className="finput"
                    id="archSearchText"
                    type="text"
                    autoComplete="off"
                    placeholder=" "
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                  />
                  <label className="flabel" htmlFor="archSearchText">
                    Search Text
                  </label>
                </span>
                {noun && showRecipientResults && (query !== '' || recipientBrowsing) && (
                  <div className="lookup-results" role="listbox">
                    {filteredNameOptions.length === 0 ? (
                      <div className="lookup-empty">No matches</div>
                    ) : (
                      filteredNameOptions.map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={`lookup-item${n.toLowerCase() === query.toLowerCase() ? ' selected' : ''}`}
                          role="option"
                          aria-selected={n.toLowerCase() === query.toLowerCase()}
                          onMouseDown={() => {
                            setRecipientQuery(n)
                            setShowRecipientResults(false)
                          }}
                        >
                          {n}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Starting/Ending Done Date range (2026-09-03) — replaces the
                old single Before Done Date field; either end alone is a
                valid one-sided range. Both keep the existing real
                .ffloat.picker.native pattern and calendar-picker-only
                behavior (a keydown listener blocks every key but Tab, so a
                value can only ever come from the native picker) — see file
                header comment. */}
            <div className="fgroup">
              <div className="frow">
              <span className="ffloat picker native">
                <input
                  className="finput"
                  id="archStartingDone"
                  type="date"
                  inputMode="none"
                  autoComplete="off"
                  value={startingDone}
                  onChange={(e) => setStartingDone(e.target.value)}
                  onClick={openPicker}
                  onKeyDown={(e) => {
                    if (e.key !== 'Tab') e.preventDefault()
                  }}
                />
                <label className="flabel" htmlFor="archStartingDone">
                  <span className="lglyph" aria-hidden="true">
                    <svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                      <rect x="7" y="10" width="34" height="32" rx="4" fill="none" stroke="#5A6675" strokeWidth="3.5" />
                      <line x1="7" y1="19" x2="41" y2="19" stroke="#5A6675" strokeWidth="3.5" />
                      <line x1="16" y1="5" x2="16" y2="12" stroke="#5A6675" strokeWidth="3.5" strokeLinecap="round" />
                      <line x1="32" y1="5" x2="32" y2="12" stroke="#5A6675" strokeWidth="3.5" strokeLinecap="round" />
                      <circle cx="16" cy="27" r="2.2" fill="#5A6675" />
                      <circle cx="24" cy="27" r="2.2" fill="#5A6675" />
                      <circle cx="32" cy="27" r="2.2" fill="#5A6675" />
                      <circle cx="16" cy="35" r="2.2" fill="#5A6675" />
                      <circle cx="24" cy="35" r="2.2" fill="#5A6675" />
                    </svg>
                  </span>
                  From
                </label>
              </span>
              <span className="ffloat picker native">
                <input
                  className="finput"
                  id="archEndingDone"
                  type="date"
                  inputMode="none"
                  autoComplete="off"
                  value={endingDone}
                  onChange={(e) => setEndingDone(e.target.value)}
                  onClick={openPicker}
                  onKeyDown={(e) => {
                    if (e.key !== 'Tab') e.preventDefault()
                  }}
                />
                <label className="flabel" htmlFor="archEndingDone">
                  <span className="lglyph" aria-hidden="true">
                    <svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                      <rect x="7" y="10" width="34" height="32" rx="4" fill="none" stroke="#5A6675" strokeWidth="3.5" />
                      <line x1="7" y1="19" x2="41" y2="19" stroke="#5A6675" strokeWidth="3.5" />
                      <line x1="16" y1="5" x2="16" y2="12" stroke="#5A6675" strokeWidth="3.5" strokeLinecap="round" />
                      <line x1="32" y1="5" x2="32" y2="12" stroke="#5A6675" strokeWidth="3.5" strokeLinecap="round" />
                      <circle cx="16" cy="27" r="2.2" fill="#5A6675" />
                      <circle cx="24" cy="27" r="2.2" fill="#5A6675" />
                      <circle cx="32" cy="27" r="2.2" fill="#5A6675" />
                      <circle cx="16" cy="35" r="2.2" fill="#5A6675" />
                      <circle cx="24" cy="35" r="2.2" fill="#5A6675" />
                    </svg>
                  </span>
                  To
                </label>
              </span>
              </div>
            </div>
          </div>

          {/* Stray duplicate Print icon removed 2026-08-15 — this band had its
              own leftover `onClick={() => window.print()}` button, never
              wired to startPrint()/showPrint at all. Clicking it opened the
              print dialog while .print-report was never mounted (showPrint
              stayed false) and everything else was hidden by .no-print,
              producing a genuinely blank page — almost certainly the exact
              bug the owner first reported ("the Archive report first
              printed a blank page"). WypHeader's own "Print Archive" icon
              (above, wired to the real startPrint) is the only Print
              control this screen needs; this one was a confusing, broken
              duplicate, not a second intentional entry point. */}
          {/* "From..." subtitle (2026-09-03, restyled same day per Jim's
              follow-up — §6.48 PROPOSED) — explains why the list changes
              when Action changes, without requiring the visitor to already
              know Archive shows active-Done records while UnArchive/Delete
              show already-archived ones. Jim confirmed the typo flagged in
              this file's own header comment: "for Archive and Delete"
              should have read "for UnArchive and Delete." Stacked inside
              the same grey `.band` background as the title, per Jim's own
              preference ("within the same color background... shown under
              the section title as in the mockup") over the alternative
              (larger font, to the right, wrapping together) — `.archsecband`
              switches `.band` from its usual single centered row to a
              column stack; `.archsecsub` is the subtitle line. */}
          <div className="band archsecband" style={{ marginTop: 0 }}>
            <span className="glabel" style={{ fontSize: 17 }}>{listTitle}</span>
            <span className="archsecsub">
              {action === 'archive' ? 'From Active Records' : 'From Archived Records'}
            </span>
          </div>

          <div className="archcolhead">
            <div className="archrow">
              <input
                className="archcheck"
                type="checkbox"
                checked={allChecked}
                onChange={(e) => toggleAllChecked(e.target.checked)}
                aria-label={allChecked ? 'Deselect all' : 'Select all'}
              />
              <div className="archbody">
                {currentType === 'todos' ? (
                  <div className={`colbar dcols${todoDatesEnabled ? ' wide' : ''}${todoCategoriesEnabled ? ' catcol' : ''}`}>
                    <span className="namecell">
                      {todoPriorityEnabled && (
                        <ColSort
                          className="c-pri"
                          label="Priority"
                          active={todoSort.key === 'priority'}
                          dir={todoSort.dir}
                          onClick={() => sortTodoColumn('priority')}
                        />
                      )}
                      {/* Description -> Category, sortable, when Private
                          Category is on; removed entirely when off —
                          2026-08-24, matching MainScreen.tsx's own batch.
                          Archive's ToDos view never showed Category at all
                          before this. */}
                      {todoCategoriesEnabled && (
                        <ColSort
                          className="c-cat"
                          label="Category"
                          shortLabel={todoSort.key === 'priority' ? 'Ctgry' : undefined}
                          active={todoSort.key === 'category'}
                          dir={todoSort.dir}
                          onClick={() => sortTodoColumn('category')}
                        />
                      )}
                    </span>
                    <ColSort
                      className="c-dt"
                      label="Created"
                      active={todoSort.key === 'date'}
                      dir={todoSort.dir}
                      onClick={() => sortTodoColumn('date')}
                    />
                    {todoDatesEnabled && (
                      <ColSort
                        className="c-due"
                        label="Due"
                        active={todoSort.key === 'due'}
                        dir={todoSort.dir}
                        onClick={() => sortTodoColumn('due')}
                      />
                    )}
                    <ColSort
                      className="c-dn"
                      label="Done"
                      active={todoSort.key === 'done'}
                      dir={todoSort.dir}
                      onClick={() => sortTodoColumn('done')}
                    />
                  </div>
                ) : (
                  <div className="colbar sr">
                    <span className="namecell">
                      <ColSort
                        className="c-nm"
                        label={COL[currentType] ?? ''}
                        active={currentReqSort.key === 'name'}
                        dir={currentReqSort.dir}
                        onClick={() => sortReqColumn('name')}
                      />
                      {/* Category column, Sent only — 2026-08-24, new (this
                          screen never showed Category at all before; see
                          ReqSortKey's own comment above for why Received
                          never renders this even though the type technically
                          allows the key). */}
                      {currentType === 'sent' && sentCategoriesEnabled && (
                        <ColSort
                          className="c-cat"
                          label="Category"
                          active={currentReqSort.key === 'category'}
                          dir={currentReqSort.dir}
                          onClick={() => sortReqColumn('category')}
                        />
                      )}
                    </span>
                    <ColSort
                      className="c-dt"
                      label="Created"
                      active={currentReqSort.key === 'date'}
                      dir={currentReqSort.dir}
                      onClick={() => sortReqColumn('date')}
                    />
                    <ColSort
                      className="c-due"
                      label="Due"
                      active={currentReqSort.key === 'due'}
                      dir={currentReqSort.dir}
                      onClick={() => sortReqColumn('due')}
                    />
                    <ColSort
                      className="c-dn"
                      label="Done"
                      active={currentReqSort.key === 'done'}
                      dir={currentReqSort.dir}
                      onClick={() => sortReqColumn('done')}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="rows">
            {noFilters && (
              <p className="subempty">
                Enter{' '}
                {currentType === 'todos'
                  ? 'Search Text and/or a Done Date range'
                  : `${noun}, Search Text, and/or a Done Date range`}{' '}
                above to see {action === 'archive' ? 'eligible' : 'archived'} records.
              </p>
            )}
            {!noFilters && matches.length === 0 && (
              <p className="subempty">{action === 'archive' ? 'No Done records match.' : 'No Archived records match.'}</p>
            )}
            {!noFilters &&
              sortedMatches.map((r) => {
                const checked = !currentDeselected.has(r.id)
                return (
                  <div key={r.id} className="row done archrow">
                    <input
                      className="archcheck"
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => toggleChecked(r.id, e.target.checked)}
                    />
                    <div
                      className="archbody"
                      role="button"
                      tabIndex={0}
                      title={`Opens ${DETAIL_LABEL[currentType]}`}
                      onClick={() => openDetail(r.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          openDetail(r.id)
                        }
                      }}
                    >
                      {currentType === 'todos' ? (
                        <>
                          <div className={`trd${todoDatesEnabled ? ' wide' : ''}`}>
                            <span className="pri">
                              {todoPriorityEnabled ? r.priLabel : todoCategoriesEnabled ? (r.category ?? '—') : ''}
                            </span>
                            <span className="dt">{r.date}</span>
                            {todoDatesEnabled && <span className="due">{r.due}</span>}
                            <span className={`dn${todoDatesEnabled && isDoneLate(r.dueISO, r.doneISO) ? ' late' : ''}`}>
                              {r.doneDisp}
                            </span>
                          </div>
                          <div className="r2">
                            {r.dialogCount > 0 && (
                              <span className="ii"><DialogIcon /></span>
                            )}
                            <span className="desc">
                              {/* Category on screen — 2026-08-24, matching
                                  MainScreen.tsx's own TodoRow treatment
                                  (r.category ?? '—' em-dash fallback, not
                                  omitted, when the toggle is on but this
                                  particular ToDo has no Category set). */}
                              {todoPriorityEnabled && todoCategoriesEnabled && (
                                <>
                                  <span className="cat">{r.category ?? '—'}</span>
                                  {' — '}
                                </>
                              )}
                              {r.desc}
                            </span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="r1">
                            <span className="nm">{r.name ?? '—'}</span>
                            <span className="dt">{r.date}</span>
                            <span className="due">{r.due}</span>
                            <span className={`dn${isDoneLate(r.dueISO, r.doneISO) ? ' late' : ''}`}>{r.doneDisp}</span>
                          </div>
                          <div className="r2">
                            {/* Receipt Confirmation icon — Sent and Received
                                both, 2026-09-25 (migration 071), matching
                                Dialog/Attachments' own always-shown-on-both
                                treatment just below. */}
                            {r.receiptConfirmationRequested && (
                              <span className="ii">
                                {r.receiptConfirmedAt ? <ReceiptConfirmedIcon /> : <ReceiptAwaitingIcon />}
                              </span>
                            )}
                            {r.dialogCount > 0 && (
                              <span className="ii"><DialogIcon /></span>
                            )}
                            {r.attachmentCount > 0 && (
                              <span className="ii"><AttachmentIcon /></span>
                            )}
                            <span className="desc">
                              {/* Category on screen, Sent only — 2026-08-24,
                                  new (this screen never showed Category at
                                  all before). r.category is always null for
                                  Received (see Row's own comment), so this
                                  condition is belt-and-suspenders — the
                                  currentType check alone would already be
                                  enough. */}
                              {currentType === 'sent' && sentCategoriesEnabled && (
                                <>
                                  <span className="cat">{r.category ?? '—'}</span>
                                  {' — '}
                                </>
                              )}
                              {r.desc}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
          </div>

          {confirmMessage && <div className="archconfirm">{confirmMessage}</div>}
        </div>

        <AppFooter subscriptionDisabled={false} hidden={footerHidden} />

        {deleteConfirmOpen && (
          <>
            <div className="scrim" onClick={() => (archiving ? null : setDeleteConfirmOpen(false))} />
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="archive-delete-title">
              <div className="modalhead">
                <p className="modal-title" id="archive-delete-title">
                  Delete {selectedCount} {selectedCount === 1 ? 'record' : 'records'}?
                </p>
              </div>

              <p className="subnote">
                This permanently deletes the selected {currentType === 'todos' ? 'ToDos' : 'Sent Requests'},
                including their full Dialog and Attachments history. This cannot be undone.
              </p>

              {archiveError && (
                <p className="ferror" role="alert">
                  {archiveError}
                </p>
              )}

              <div className="modalacts" style={{ marginTop: 12 }}>
                <button
                  className="btn-secondary"
                  type="button"
                  onClick={() => setDeleteConfirmOpen(false)}
                  disabled={archiving}
                >
                  Cancel
                </button>
                <button className="btn-danger" type="button" onClick={handleDeleteSelected} disabled={archiving}>
                  {archiving ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Print (2026-08-15) — same .print-report/.prow shape as
          MainScreen.tsx's own Print Reports, plus a checkbox column
          ("insertion of a checkbox in its own narrow column as is done with
          the on-screen view," owner) reusing .archcheck's own styling. Prints
          exactly sortedMatches — the currently visible, filtered-and-sorted
          set for the active Record Type — same "prints what you see"
          principle as every other Print button in the app. Selection
          Criteria line below the title (criteriaText, added same day). No
          own masthead — see the comment above the removed pmast/
          printGeneratedAt state further up this file. */}
      {showPrint && (
        <div className="print-report">
          <div className="ptitle">{listTitle}</div>
          <div className="pcriteria">
            <b>Selection Criteria:</b> {criteriaText}
          </div>
          {/* Column-header row, added 2026-08-15 — was missing entirely
              (owner-reported: "the Archive reports all do not show the
              column heading"), unlike Main Screen's own Sent/Received/ToDos
              print reports, which this screen's print layout otherwise
              mirrors. Static text with the current sort's arrow, matching
              Main Screen's print pcolbar convention — not interactive
              buttons, since nothing on a printed page can be clicked. */}
          {currentType === 'todos' ? (
            <div className={`pcolbar pdcols${todoDatesEnabled ? ' wide' : ''}`}>
              <span className="namecell">
                {todoPriorityEnabled && <span>Priority{todoSort.key === 'priority' ? (todoSort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>}
                {/* Category when shown, nothing at all when not —
                    2026-08-24, matching MainScreen.tsx's own print colbar. */}
                {todoCategoriesEnabled && (
                  <span className="c-desc">Category{todoSort.key === 'category' ? (todoSort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
                )}
              </span>
              <span className="c-dt">Created{todoSort.key === 'date' ? (todoSort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
              {todoDatesEnabled && (
                <span className="c-due">Due{todoSort.key === 'due' ? (todoSort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
              )}
              <span className="c-dn">Done{todoSort.key === 'done' ? (todoSort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
            </div>
          ) : (
            <div className="pcolbar psr">
              <span className="namecell">
                <span className="c-nm">{COL[currentType]}{currentReqSort.key === 'name' ? (currentReqSort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
                {/* Category heading (Sent only, per PRD §2.3 withholding Category
                    from Received) when shown, nothing at all when not — 2026-08-24. */}
                {currentType === 'sent' && sentCategoriesEnabled && (
                  <span className="c-desc">Category{currentReqSort.key === 'category' ? (currentReqSort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
                )}
              </span>
              <span className="c-dt">Created{currentReqSort.key === 'date' ? (currentReqSort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
              <span className="c-due">Due{currentReqSort.key === 'due' ? (currentReqSort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
              <span className="c-dn">Done{currentReqSort.key === 'done' ? (currentReqSort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
            </div>
          )}
          <div className="prows">
            {sortedMatches.length === 0 && <div className="pempty">No records match.</div>}
            {sortedMatches.map((r) => {
              const checked = !currentDeselected.has(r.id)
              const detail = printDetail[r.id]
              return (
                <div key={r.id} className="prow done archprow">
                  <div className="pr0">
                    <input className="archcheck" type="checkbox" checked={checked} readOnly disabled />
                  </div>
                  <div className="pbody">
                    {currentType === 'todos' ? (
                      <>
                        <div className={`pr1 pdcols${todoDatesEnabled ? ' wide' : ''}`}>
                          <span className="ppri">{todoPriorityEnabled ? r.priLabel : ''}</span>
                          <span className="pdt">{r.date}</span>
                          {todoDatesEnabled && <span className="pdue">{r.due}</span>}
                          <span className={`pdn${todoDatesEnabled && isDoneLate(r.dueISO, r.doneISO) ? ' late' : ''}`}>
                            {r.doneDisp}
                          </span>
                        </div>
                        <div className="pr2">
                          <span className="pdesc">{todoCategoriesEnabled && categoryPrefix(r.category)}{r.desc}</span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="pr1">
                          <span className="pnm">{r.name ?? '—'}</span>
                          <span className="pdt">{r.date}</span>
                          <span className="pdue">{r.due}</span>
                          <span className={`pdn${isDoneLate(r.dueISO, r.doneISO) ? ' late' : ''}`}>{r.doneDisp}</span>
                        </div>
                        <div className="pr2">
                          <span className="pdesc">{currentType === 'sent' && sentCategoriesEnabled && categoryPrefix(r.category)}{r.desc}</span>
                        </div>
                      </>
                    )}
                    <PrintRepeatLine rule={r.repeatRule} dueDate={r.dueISO} />
                    <PrintReceiptConfirmationLine
                      requested={r.receiptConfirmationRequested}
                      confirmedAt={r.receiptConfirmedAt}
                    />
                    {detail && <PrintDialogList entries={detail.dialog} />}
                    {detail && (
                      <PrintAttachmentList entries={detail.attachments} heading="Attachments" />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
