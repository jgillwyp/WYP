'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import WypHeader from './WypHeader'
import AppFooter from './AppFooter'
import { supabase, getCurrentUser } from '@/lib/supabaseClient'
import { detectBrowserTimeZone, getAllTimeZones } from '@/lib/timeZones'
import { isKeyboardDevice, scrollLookupFieldToTop, scrollActiveLookupFieldToTop } from '@/lib/lookupField'

/**
 * Profile (2026-12-01) — converted from design/screens/WYP_profile_palette1.html.
 * Jim: the account holder's name and time zone could only ever be set once,
 * on Create Free Account, with nowhere to change them afterward.
 *
 * Edits the same profile fields Create Free Account collects: First Name,
 * Last Name, Display Name and Time Zone. All four already have UPDATE
 * grants to authenticated (Week 1 + migration 013), so no migration.
 *
 * The mockup's "Reminders and Notifications" section (Email / App
 * notifications, Reminders / All) is deliberately NOT built here — it ships
 * with push notifications (docs/WYP_Notifications_Plan.md, step 3), and
 * only inside the installed app. A setting that changes nothing would be
 * misleading.
 *
 * Save stays disabled until something actually changes (same dirty-check
 * idea as Request/ToDo Detail), then saves and returns to wherever the
 * screen was opened from (Housekeeping or Account Options), via
 * router.back() — same as Contact Detail.
 */

type ProfileState = {
  firstName: string
  lastName: string
  displayName: string
  timeZone: string
}

const emptyState: ProfileState = { firstName: '', lastName: '', displayName: '', timeZone: '' }

export default function ProfileForm() {
  const router = useRouter()

  const [email, setEmail] = useState('')
  const [form, setForm] = useState<ProfileState>(emptyState)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [firstNameInvalid, setFirstNameInvalid] = useState(false)
  const [lastNameInvalid, setLastNameInvalid] = useState(false)
  const [displayNameInvalid, setDisplayNameInvalid] = useState(false)

  const [timeZones] = useState<string[]>(() => getAllTimeZones())
  const [selectedTimeZone, setSelectedTimeZone] = useState<string | null>(null)
  const [showTimeZoneResults, setShowTimeZoneResults] = useState(false)
  const [timeZoneInvalid, setTimeZoneInvalid] = useState(false)
  const [timeZoneBrowsing, setTimeZoneBrowsing] = useState(false)

  // Snapshot of the values as loaded, for the Save button's dirty check.
  // State, not a ref: it's read during render.
  const [initial, setInitial] = useState<ProfileState | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      const { data: userData } = await getCurrentUser()
      if (cancelled) return
      if (!userData.user) {
        setLoadError('Your session has expired. Sign in again.')
        setLoading(false)
        return
      }
      setEmail(userData.user.email ?? '')

      const { data, error: profileError } = await supabase
        .from('profiles')
        .select('first_name, last_name, display_name, time_zone')
        .eq('id', userData.user.id)
        .single()
      if (cancelled) return
      if (profileError || !data) {
        setLoadError('Could not load your profile. Close and try again.')
        setLoading(false)
        return
      }

      const storedZone = (data.time_zone as string | null) ?? null
      const loaded: ProfileState = {
        firstName: (data.first_name as string | null) ?? '',
        lastName: (data.last_name as string | null) ?? '',
        displayName: (data.display_name as string | null) ?? '',
        timeZone: storedZone ?? detectBrowserTimeZone(),
      }
      // Snapshot what is actually stored, so a browser-detected fallback
      // zone (no stored zone yet) counts as a change worth saving.
      setInitial({ ...loaded, timeZone: storedZone ?? '' })
      setForm(loaded)
      setSelectedTimeZone(loaded.timeZone)
      setLoading(false)
    }

    load()
    return () => {
      cancelled = true
    }
  }, [])

  function set<K extends keyof ProfileState>(key: K, value: ProfileState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  const timeZoneQueryEmpty = form.timeZone.trim() === ''
  const filteredTimeZones =
    timeZoneBrowsing || timeZoneQueryEmpty
      ? timeZones
      : timeZones.filter((z) => z.toLowerCase().includes(form.timeZone.trim().toLowerCase()))

  function selectTimeZone(z: string) {
    setSelectedTimeZone(z)
    set('timeZone', z)
    setShowTimeZoneResults(false)
    setTimeZoneInvalid(false)
  }

  const hasChanges =
    initial !== null &&
    (form.firstName.trim() !== initial.firstName.trim() ||
      form.lastName.trim() !== initial.lastName.trim() ||
      form.displayName.trim() !== initial.displayName.trim() ||
      (selectedTimeZone ?? form.timeZone) !== initial.timeZone)

  // Same footer-hiding behavior as Add Contact's Time Zone field.
  const footerHidden = isKeyboardDevice() && showTimeZoneResults
  useEffect(() => {
    if (footerHidden) scrollActiveLookupFieldToTop()
  }, [footerHidden])

  function validate(): boolean {
    const hasFirstName = form.firstName.trim() !== ''
    const hasLastName = form.lastName.trim() !== ''
    const hasDisplayName = form.displayName.trim() !== ''
    const hasTimeZone = selectedTimeZone !== null

    setFirstNameInvalid(!hasFirstName)
    setLastNameInvalid(!hasLastName)
    setDisplayNameInvalid(!hasDisplayName)
    setTimeZoneInvalid(!hasTimeZone)

    return hasFirstName && hasLastName && hasDisplayName && hasTimeZone
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!validate()) return

    setSaving(true)
    const { data: userData, error: userError } = await getCurrentUser()
    if (userError || !userData.user) {
      setError('Your session has expired. Sign in again and retry.')
      setSaving(false)
      return
    }

    const { data: updated, error: updateError } = await supabase
      .from('profiles')
      .update({
        first_name: form.firstName.trim(),
        last_name: form.lastName.trim(),
        display_name: form.displayName.trim(),
        time_zone: selectedTimeZone,
      })
      .eq('id', userData.user.id)
      .select('id')

    // An UPDATE that matches no row is not an error in Postgrest — check
    // for it explicitly (same trap CreateFreeAccountForm.tsx documents).
    if (updateError || !updated || updated.length === 0) {
      setSaving(false)
      setError(updateError?.message ?? 'Your profile could not be saved. Try again.')
      return
    }

    setSaving(false)
    router.back()
  }

  return (
    <div className="frame-none">
      <div className="app">
        <WypHeader />

        <div className="band">
          <span className="glabel">Profile</span>
          <span className="bandcluster">
            <button
              className="btn"
              type="submit"
              form="profile-form"
              disabled={saving || loading || !hasChanges}
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button className="btn-secondary" type="button" onClick={() => router.back()}>
              {hasChanges ? 'Cancel' : 'Close'}
            </button>
          </span>
        </div>

        <div className="scroll">
          {loading ? (
            <p className="subnote" style={{ padding: '14px var(--pad)' }}>Loading…</p>
          ) : loadError ? (
            <p className="ferror" role="alert" style={{ padding: '14px var(--pad)' }}>
              {loadError}
            </p>
          ) : (
            <>
              <form className="form" id="profile-form" onSubmit={handleSubmit} noValidate>
                <div className="fgroup">
                  <div className="metarow">
                    <span className="mlabel">Email:</span>
                    <span className="mval">{email}</span>
                  </div>
                  <div className="lockrow">
                    <span>Your email address is also your sign-in ID.</span>
                  </div>
                </div>

                <div className={`fgroup ffloat${firstNameInvalid ? ' is-invalid' : ''}`} style={{ marginTop: 14 }}>
                  <input
                    className="finput req"
                    id="pfn"
                    type="text"
                    autoComplete="given-name"
                    placeholder=" "
                    value={form.firstName}
                    onChange={(e) => {
                      set('firstName', e.target.value)
                      if (firstNameInvalid) setFirstNameInvalid(false)
                    }}
                  />
                  <label className="flabel" htmlFor="pfn">
                    First Name
                  </label>
                  {firstNameInvalid && <p className="ferror">Enter a First Name.</p>}
                </div>

                <div className={`fgroup ffloat${lastNameInvalid ? ' is-invalid' : ''}`}>
                  <input
                    className="finput req"
                    id="pln"
                    type="text"
                    autoComplete="family-name"
                    placeholder=" "
                    value={form.lastName}
                    onChange={(e) => {
                      set('lastName', e.target.value)
                      if (lastNameInvalid) setLastNameInvalid(false)
                    }}
                  />
                  <label className="flabel" htmlFor="pln">
                    Last Name
                  </label>
                  {lastNameInvalid && <p className="ferror">Enter a Last Name.</p>}
                </div>

                <div className={`fgroup ffloat${displayNameInvalid ? ' is-invalid' : ''}`}>
                  <input
                    className="finput req"
                    id="pdn"
                    type="text"
                    placeholder=" "
                    value={form.displayName}
                    onChange={(e) => {
                      set('displayName', e.target.value)
                      if (displayNameInvalid) setDisplayNameInvalid(false)
                    }}
                  />
                  <label className="flabel" htmlFor="pdn">
                    Display Name
                  </label>
                  {displayNameInvalid && <p className="ferror">Enter a Display Name.</p>}
                </div>
                <div className="lockrow">
                  <span>Recipients see your Display Name on every Request you send.</span>
                </div>

                <div className="fgroup ffloat picker" style={{ marginTop: 14, position: 'relative' }}>
                  <input
                    className="finput req"
                    id="ptz"
                    type="text"
                    autoComplete="off"
                    placeholder=" "
                    value={form.timeZone}
                    onChange={(e) => {
                      set('timeZone', e.target.value)
                      if (selectedTimeZone && e.target.value !== selectedTimeZone) {
                        setSelectedTimeZone(null)
                      }
                      setTimeZoneBrowsing(false)
                      setShowTimeZoneResults(true)
                    }}
                    onFocus={(e) => {
                      e.target.select()
                      setTimeZoneBrowsing(true)
                      setShowTimeZoneResults(true)
                      scrollLookupFieldToTop(e.currentTarget)
                    }}
                    onBlur={() => setTimeout(() => setShowTimeZoneResults(false), 120)}
                  />
                  <label className="flabel" htmlFor="ptz">
                    <span className="lglyph" aria-hidden="true">
                      <svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                        <circle cx="16" cy="21" r="12" fill="none" stroke="#7E8A9A" strokeWidth="3.5" />
                        <line x1="24.5" y1="29.5" x2="36" y2="41" stroke="#7E8A9A" strokeWidth="3.5" strokeLinecap="round" />
                        <polygon points="17.5,14 42.5,14 28.5,25" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="5" strokeLinejoin="round" />
                        <polygon points="17.5,14 42.5,14 28.5,25" fill="#1F2933" />
                      </svg>
                    </span>
                    Time Zone
                  </label>
                  {timeZoneInvalid && <p className="ferror">Select a Time Zone.</p>}

                  {showTimeZoneResults && (
                    <div className="lookup-results" role="listbox">
                      {filteredTimeZones.length === 0 ? (
                        <div className="lookup-empty">No matching Time Zone.</div>
                      ) : (
                        filteredTimeZones.map((z) => (
                          <button
                            key={z}
                            type="button"
                            className={`lookup-item${selectedTimeZone === z ? ' selected' : ''}`}
                            role="option"
                            aria-selected={selectedTimeZone === z}
                            onMouseDown={() => selectTimeZone(z)}
                          >
                            {z}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
                <div className="lockrow">
                  <span>Your ToDo Reminders are sent by this time zone.</span>
                </div>

                {error && (
                  <p className="ferror" role="alert" style={{ marginTop: 10 }}>
                    {error}
                  </p>
                )}
              </form>

              <div className="minreq">
                <b>No password on this account.</b>&nbsp; You sign in with a code emailed to
                the address above, so there is nothing to change, reset, or forget.
              </div>
            </>
          )}
        </div>

        <AppFooter hidden={footerHidden} />
      </div>
    </div>
  )
}
