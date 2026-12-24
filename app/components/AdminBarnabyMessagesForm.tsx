'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import WypHeader from './WypHeader'
import BarnabyIcon, { type BarnabyState } from './BarnabyIcon'
import { supabase } from '@/lib/supabaseClient'
import { clearBarnabyMessagesCache } from '@/lib/barnabyContent'

/**
 * Admin > Barnaby Content (2026-12-22, migration 115) — lets Jim amend any
 * Barnaby speech bubble over time without a code change each time. Built
 * as a table + edit dialog (not an in-context "Edit mode" live on every
 * real screen) per the recommendation he confirmed: easier to review the
 * whole matrix at once, and some states (Overdue, Repeating) are awkward
 * to reach live anyway. The edit dialog's own live preview (a real
 * BarnabyIcon, fed the typed-in text directly — no `screen` prop, so no DB
 * lookup) is what gives this WYSIWYG without needing a second edit UI
 * scattered across every real screen.
 *
 * SCREENS below must stay in sync with every `screen`/`section` actually
 * passed to <BarnabyIcon> across the app — see app/components/BarnabyIcon.tsx's
 * own header comment and app/src/lib/barnabyContent.ts for how a row
 * matches a live icon. A row with no matching screen just never shows
 * anywhere, failing safe.
 */

const SCREENS: { value: string; label: string; sectionHint?: string }[] = [
  { value: 'item-detail', label: 'Request/ToDo Detail (Detail, Response Detail, Request Response)' },
  { value: 'main', label: 'Main Screen', sectionHint: 'request, todo, housekeeping, or search' },
  { value: 'create-request', label: 'Create Request' },
  { value: 'create-todo', label: 'Create ToDo' },
  { value: 'contacts', label: 'Contacts' },
  { value: 'add-contact', label: 'Add Contact' },
  { value: 'contact-detail', label: 'Contact Detail' },
  { value: 'private-categories', label: 'Private Categories' },
  { value: 'account-options', label: 'Account Options' },
  { value: 'profile', label: 'Profile' },
  { value: 'account-status', label: 'Account Status' },
  { value: 'create-free-account', label: 'Create Free Account' },
  { value: 'archive', label: 'Archive' },
  { value: 'calendar', label: 'Calendar' },
  { value: 'storage-management', label: 'Storage Management' },
  { value: 'text-messaging', label: 'Text Messaging', sectionHint: 'pending, active, or stopped' },
  { value: 'help-getting-started', label: 'Help — Getting Started' },
  { value: 'help-creating-request', label: 'Help — Creating a Request' },
  { value: 'help-responding-request', label: 'Help — Responding to a Request' },
  { value: 'help-todo-features', label: 'Help — ToDo Features' },
  { value: 'tester-checklist', label: 'Pre-Release Tester Checklist' },
  { value: 'features-checklist', label: 'Features Usage Checklist' },
  { value: 'privacy', label: 'Privacy Policy' },
  { value: 'terms', label: 'Terms of Service' },
]

const STATES: { value: string; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'completed', label: 'Done' },
  { value: 'neutral', label: 'Neutral' },
  { value: 'repeating', label: 'Repeating' },
]

const ITEM_TYPES: { value: 'both' | 'request' | 'todo'; label: string }[] = [
  { value: 'both', label: 'Both / N-A' },
  { value: 'request', label: 'Request' },
  { value: 'todo', label: 'ToDo' },
]

const SUBSCRIBED_OPTIONS: { value: 'both' | 'yes' | 'no'; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'yes', label: 'Subscriber only' },
  { value: 'no', label: 'Free only' },
]

// Mirrors BARNABY_STATES' own code branching (BarnabyIcon.tsx) — Role only
// matters for Request Open/Overdue, ToDo Dates only for ToDo Neutral. Both
// default to 'both' and are offered on every row regardless of State/Type,
// same as Subscribed already is for a state that ignores it.
const ROLE_OPTIONS: { value: 'both' | 'sent' | 'received'; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'sent', label: 'Sent (owner)' },
  { value: 'received', label: 'Received (recipient)' },
]

const TODO_DATES_OPTIONS: { value: 'both' | 'on' | 'off'; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'on', label: 'Dates On' },
  { value: 'off', label: 'Dates Off' },
]

type MessageRow = {
  id: number
  screen: string
  section: string | null
  state: string
  item_type: 'both' | 'request' | 'todo'
  subscribed: 'both' | 'yes' | 'no'
  role: 'both' | 'sent' | 'received'
  todo_dates: 'both' | 'on' | 'off'
  preface: string | null
  primary_text: string | null
  clarifying_text: string | null
  is_active: boolean
}

type Draft = {
  id: number | null
  screen: string
  section: string
  state: string
  itemType: 'both' | 'request' | 'todo'
  subscribed: 'both' | 'yes' | 'no'
  role: 'both' | 'sent' | 'received'
  todoDates: 'both' | 'on' | 'off'
  preface: string
  primaryText: string
  clarifying: string
  inactive: boolean
}

function blankDraft(): Draft {
  return {
    id: null,
    screen: SCREENS[0].value,
    section: '',
    state: 'neutral',
    itemType: 'both',
    subscribed: 'both',
    role: 'both',
    todoDates: 'both',
    preface: '',
    primaryText: '',
    clarifying: '',
    inactive: false,
  }
}

function draftFromRow(row: MessageRow): Draft {
  return {
    id: row.id,
    screen: row.screen,
    section: row.section ?? '',
    state: row.state,
    itemType: row.item_type,
    subscribed: row.subscribed,
    role: row.role,
    todoDates: row.todo_dates,
    preface: row.preface ?? '',
    primaryText: row.primary_text ?? '',
    clarifying: row.clarifying_text ?? '',
    inactive: !row.is_active,
  }
}

function screenLabel(screen: string): string {
  return SCREENS.find((s) => s.value === screen)?.label ?? screen
}

export default function AdminBarnabyMessagesForm() {
  const router = useRouter()

  const [rows, setRows] = useState<MessageRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  const [editing, setEditing] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setLoadError(null)
      const { data, error } = await supabase.rpc('admin_list_barnaby_messages')
      if (cancelled) return
      if (error) {
        setLoadError(error.message)
        setLoading(false)
        return
      }
      setRows((data ?? []) as MessageRow[])
      setLoading(false)
    }
    load()
    return () => {
      cancelled = true
    }
  }, [reloadTick])

  function openAdd() {
    setFormError(null)
    setEditing(blankDraft())
  }

  function openEdit(row: MessageRow) {
    setFormError(null)
    setEditing(draftFromRow(row))
  }

  function closeEdit() {
    if (saving || deleting) return
    setEditing(null)
  }

  async function handleSave() {
    if (!editing) return
    if (editing.screen.trim() === '') {
      setFormError('Choose a Screen.')
      return
    }

    setSaving(true)
    setFormError(null)
    const { error } = await supabase.rpc('admin_save_barnaby_message', {
      p_id: editing.id,
      p_screen: editing.screen,
      p_section: editing.section.trim() === '' ? null : editing.section.trim(),
      p_state: editing.state,
      p_item_type: editing.itemType,
      p_subscribed: editing.subscribed,
      p_role: editing.role,
      p_todo_dates: editing.todoDates,
      p_preface: editing.preface,
      p_primary: editing.primaryText,
      p_clarifying: editing.clarifying,
      p_is_active: !editing.inactive,
    })
    setSaving(false)

    if (error) {
      setFormError(error.message)
      return
    }

    clearBarnabyMessagesCache()
    setEditing(null)
    setReloadTick((t) => t + 1)
  }

  async function handleDelete() {
    if (!editing || editing.id === null) return
    setDeleting(true)
    setFormError(null)
    const { error } = await supabase.rpc('admin_delete_barnaby_message', { p_id: editing.id })
    setDeleting(false)

    if (error) {
      setFormError(error.message)
      return
    }

    clearBarnabyMessagesCache()
    setEditing(null)
    setReloadTick((t) => t + 1)
  }

  const sectionHint = editing ? SCREENS.find((s) => s.value === editing.screen)?.sectionHint : undefined

  return (
    <div className="frame-none">
      <div className="app">
        <WypHeader />

        <div className="band">
          <span className="glabel">Barnaby Content</span>
          <span className="bandcluster">
            <button className="btn" type="button" onClick={openAdd}>
              Add&nbsp;Message
            </button>
            <button className="btn-secondary" type="button" onClick={() => router.back()}>
              Close
            </button>
          </span>
        </div>

        <div className="scroll">
          <p className="subnote" style={{ padding: '14px var(--pad) 0' }}>
            A screen&rsquo;s Barnaby shows this text only once at least one active row here
            matches its Screen/Section/State/Type/Subscribed — otherwise it keeps its own
            built-in default. More than one active row for the same match is shown at random.
          </p>

          {loading && <div className="subempty">Loading…</div>}
          {!loading && loadError && (
            <div className="subempty">
              {loadError}
              <br />
              <button className="btn-secondary" type="button" onClick={() => setReloadTick((t) => t + 1)} style={{ marginTop: 8 }}>
                Try Again
              </button>
            </div>
          )}
          {!loading && !loadError && rows.length === 0 && (
            <div className="subempty">No Barnaby content overrides yet — use Add Message.</div>
          )}
          {!loading && !loadError && rows.length > 0 && (
            <div className="hkrows">
              {rows.map((row) => (
                <div
                  key={row.id}
                  className="hkrow"
                  role="button"
                  tabIndex={0}
                  onClick={() => openEdit(row)}
                  onKeyDown={(e) => { if (e.key === 'Enter') openEdit(row) }}
                >
                  <span className="hktext">
                    {!row.is_active && <span className="cattag">Inactive</span>}
                    <span className="hktitle">
                      {screenLabel(row.screen)}
                      {row.section ? ` — ${row.section}` : ''} — {STATES.find((s) => s.value === row.state)?.label ?? row.state}
                    </span>
                    <span className="hknote">
                      {' '}
                      — {row.item_type !== 'both' ? `${row.item_type === 'request' ? 'Request' : 'ToDo'}, ` : ''}
                      {row.subscribed !== 'both' ? `${row.subscribed === 'yes' ? 'Subscriber only' : 'Free only'}, ` : ''}
                      {row.role !== 'both' ? `${row.role === 'sent' ? 'Sent' : 'Received'}, ` : ''}
                      {row.todo_dates !== 'both' ? `Dates ${row.todo_dates === 'on' ? 'On' : 'Off'}, ` : ''}
                      {row.preface || row.primary_text || '(uses built-in text)'}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {editing && (
        <>
          <div className="scrim" onClick={closeEdit} />
          <div className="modal category-modal" role="dialog" aria-modal="true" aria-labelledby="barnaby-edit-title">
            <p className="modal-title" id="barnaby-edit-title">
              {editing.id === null ? 'Add Barnaby Message' : 'Edit Barnaby Message'}
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-start', margin: '4px 0 20px' }}>
              <BarnabyIcon
                state={editing.state as BarnabyState}
                role={editing.role === 'received' ? 'received' : 'sent'}
                todoDatesEnabled={editing.todoDates !== 'off'}
                preface={editing.preface || undefined}
                line1={editing.primaryText || undefined}
                line2={editing.clarifying || undefined}
                size={56}
                placement="right"
              />
            </div>

            <div className="fgroup">
              <label htmlFor="bn-screen" style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4, color: 'var(--ink)' }}>
                Screen
              </label>
              <select
                id="bn-screen"
                className="finput"
                value={editing.screen}
                onChange={(e) => setEditing({ ...editing, screen: e.target.value })}
              >
                {SCREENS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="fgroup ffloat" style={{ marginTop: 10 }}>
              <input
                className="finput"
                id="bn-section"
                type="text"
                autoComplete="off"
                placeholder=" "
                value={editing.section}
                onChange={(e) => setEditing({ ...editing, section: e.target.value })}
              />
              <label className="flabel" htmlFor="bn-section">
                Section {sectionHint ? `(${sectionHint})` : '(leave blank unless the screen above has sections)'}
              </label>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
              <div className="fgroup" style={{ flex: 1 }}>
                <label htmlFor="bn-state" style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4, color: 'var(--ink)' }}>
                  State
                </label>
                <select
                  id="bn-state"
                  className="finput"
                  value={editing.state}
                  onChange={(e) => setEditing({ ...editing, state: e.target.value })}
                >
                  {STATES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="fgroup" style={{ flex: 1 }}>
                <label htmlFor="bn-type" style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4, color: 'var(--ink)' }}>
                  Type
                </label>
                <select
                  id="bn-type"
                  className="finput"
                  value={editing.itemType}
                  onChange={(e) => setEditing({ ...editing, itemType: e.target.value as Draft['itemType'] })}
                >
                  {ITEM_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="fgroup" style={{ flex: 1 }}>
                <label htmlFor="bn-sub" style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4, color: 'var(--ink)' }}>
                  Subscribed?
                </label>
                <select
                  id="bn-sub"
                  className="finput"
                  value={editing.subscribed}
                  onChange={(e) => setEditing({ ...editing, subscribed: e.target.value as Draft['subscribed'] })}
                >
                  {SUBSCRIBED_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
              <div className="fgroup" style={{ flex: 1 }}>
                <label htmlFor="bn-role" style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4, color: 'var(--ink)' }}>
                  Role (Request Open/Overdue only)
                </label>
                <select
                  id="bn-role"
                  className="finput"
                  value={editing.role}
                  onChange={(e) => setEditing({ ...editing, role: e.target.value as Draft['role'] })}
                >
                  {ROLE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="fgroup" style={{ flex: 1 }}>
                <label htmlFor="bn-tododates" style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4, color: 'var(--ink)' }}>
                  ToDo Dates (ToDo Neutral only)
                </label>
                <select
                  id="bn-tododates"
                  className="finput"
                  value={editing.todoDates}
                  onChange={(e) => setEditing({ ...editing, todoDates: e.target.value as Draft['todoDates'] })}
                >
                  {TODO_DATES_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="fgroup ffloat" style={{ marginTop: 10 }}>
              <input
                className="finput"
                id="bn-preface"
                type="text"
                autoComplete="off"
                placeholder=" "
                value={editing.preface}
                onChange={(e) => setEditing({ ...editing, preface: e.target.value })}
              />
              <label className="flabel" htmlFor="bn-preface">
                Preface (blank keeps the built-in header)
              </label>
            </div>

            <div className="fgroup" style={{ marginTop: 10 }}>
              <div className="descwrap">
                <textarea
                  className="ftextarea ftextarea-plain"
                  placeholder="Primary statement or question (blank keeps the built-in Line 1)"
                  rows={2}
                  value={editing.primaryText}
                  onChange={(e) => setEditing({ ...editing, primaryText: e.target.value })}
                />
              </div>
            </div>

            <div className="fgroup" style={{ marginTop: 10 }}>
              <div className="descwrap">
                <textarea
                  className="ftextarea ftextarea-plain"
                  placeholder="Clarifying text (blank keeps the built-in Line 2)"
                  rows={2}
                  value={editing.clarifying}
                  onChange={(e) => setEditing({ ...editing, clarifying: e.target.value })}
                />
              </div>
            </div>

            <label className="checkrow" style={{ marginTop: 10 }}>
              <input
                type="checkbox"
                checked={editing.inactive}
                disabled={saving || deleting}
                onChange={(e) => setEditing({ ...editing, inactive: e.target.checked })}
              />
              <span className="checktext">
                Inactive
                <span className="checknote">
                  An Inactive message is kept but never shown or picked at random — use this to
                  retire a variant without losing it.
                </span>
              </span>
            </label>

            {formError && (
              <p className="ferror" style={{ marginTop: 10 }}>
                {formError}
              </p>
            )}

            <div className="modalacts" style={{ marginTop: 12 }}>
              {editing.id !== null && (
                <button className="btn-danger" type="button" onClick={handleDelete} disabled={saving || deleting}>
                  {deleting ? 'Deleting…' : 'Delete'}
                </button>
              )}
              <button className="btn-secondary" type="button" onClick={closeEdit} disabled={saving || deleting}>
                Cancel
              </button>
              <button className="btn" type="button" onClick={handleSave} disabled={saving || deleting}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
