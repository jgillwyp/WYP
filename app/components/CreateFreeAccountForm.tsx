'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import WypHeader from './WypHeader'
import BarnabyIcon from './BarnabyIcon'
import { supabase, getCurrentUser } from '@/lib/supabaseClient'
import { detectBrowserTimeZone, getAllTimeZones } from '@/lib/timeZones'
import { scrollLookupFieldToTop } from '@/lib/lookupField'
import IconButton from './IconButton'

/**
 * Create Free Account (first run) — converted by hand from
 * design/screens/WYP_create_free_account_palette1.html.
 *
 * NOT a sign-up screen. The mockup's own footer copy says it directly: "No
 * password on this account — you have already signed in with the one-time
 * link emailed to the address above." signInWithOtp creates the auth.users
 * row and, via the handle_new_user trigger (Week 1 SQL history), is
 * *supposed* to also create a matching profiles row with display_name =
 * null. This screen's job is to fill in the profile fields OTP alone can't
 * supply — First/Last/Display Name, Time Zone. (Phone and Notify Me By were
 * removed 2026-12-01 as unused; WYP reaches account holders by email, with
 * push planned, see docs/WYP_Notifications_Plan.md.)
 * Email is read-only (`.metarow`, §6.28), sourced from the session, not
 * collected here — consistent with "no separate signup step" in CLAUDE.md's
 * Auth section, not a conflict with it.
 *
 * UPDATE-with-INSERT-fallback, not UPDATE alone (2026-08-13 fix) — the
 * owner's own live test found his `profiles` table completely empty (zero
 * rows, not just his own row missing), meaning the trigger above never ran
 * for his account. A plain `.update().eq('id', ...)` against a row that
 * doesn't exist is not an error in Postgrest — it just matches and affects
 * nothing — so the old code always reported success and navigated to `/`
 * regardless, with nothing ever actually saved. `handleSubmit` below now
 * requests the updated row back (`.select('id')`) and, if that comes back
 * empty, inserts it instead — safe under RLS (`"profiles: insert own"`,
 * migration 002, `with check (id = auth.uid())`, same column set the
 * existing UPDATE grant already allows) and means this screen no longer
 * depends on the trigger having worked. See the decisions log, 2026-08-13.
 *
 * Wired as the mandatory first-run step 2026-08-11 (owner decision, see
 * decisions log): app/auth/callback/page.tsx redirects here whenever
 * profiles.display_name is null, exactly the behavior the original Week 1
 * schema comment on that column already described as the plan
 * ("NULL means account setup is incomplete, which is how /auth/callback
 * decides whether to route to Create my Free Account") — this file and that
 * redirect are what finally build it.
 *
 * No Cancel button — matches the mockup's own header comment: at this point
 * the person is authenticated but has no completed profile, so an exit here
 * would strand the account with no way back in except another magic link
 * landing here again. Cancel/Sign out belong on the returning-user Account
 * screen instead (still undesigned — see CLAUDE.md).
 *
 * Time Zone follows AddContactForm.tsx's exact pattern (lookup list,
 * browsing-on-focus, selectedTimeZone guard) but simpler: this screen is
 * where profiles.time_zone first gets a value, so there's no prior stored
 * value to prefer — it defaults straight from the browser and is editable
 * if that guess is wrong. Required migration 013 (grant UPDATE(time_zone)
 * on profiles to authenticated) to actually save — see docs/Week4 - SQL
 * history.txt; confirmed run by the owner, verified 2026-08-12.
 */

type AccountFormState = {
  firstName: string
  lastName: string
  displayName: string
  timeZone: string
}

const initialState: AccountFormState = {
  firstName: '',
  lastName: '',
  displayName: '',
  timeZone: '',
}

export default function CreateFreeAccountForm() {
  const router = useRouter()

  const [email, setEmail] = useState('')
  const [form, setForm] = useState<AccountFormState>(initialState)

  const [firstNameInvalid, setFirstNameInvalid] = useState(false)
  const [lastNameInvalid, setLastNameInvalid] = useState(false)
  const [displayNameInvalid, setDisplayNameInvalid] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [timeZones] = useState<string[]>(() => getAllTimeZones())
  const [selectedTimeZone, setSelectedTimeZone] = useState<string | null>(null)
  const [showTimeZoneResults, setShowTimeZoneResults] = useState(false)
  const [timeZoneInvalid, setTimeZoneInvalid] = useState(false)
  const [timeZoneBrowsing, setTimeZoneBrowsing] = useState(false)

  // Private Testing free trial notice (2026-11-16, migration 098) — shown
  // only when handle_new_user() actually granted this brand-new account
  // the trial (trial_subscriber_granted_at set) — never for an account
  // that signed up after the trial closed, or one Jim added manually via
  // Admin > Add Private Tester (which never sets this column at all, see
  // that migration's own header comment). trialCloseDate is fetched
  // separately (get_trial_close_date(), anon+authenticated-readable) so
  // the wording stays accurate if Jim reschedules it later.
  const [onTrial, setOnTrial] = useState(false)
  const [trialCloseDate, setTrialCloseDate] = useState<string | null>(null)

  // The one-time Welcome dialog (2026-11-21) used to show right here, on a
  // successful Save — moved to MainScreen.tsx instead, 2026-11-22. Jim's
  // own reasoning: shown as the last step of this form, it read as part of
  // account *setup*, which he (by his own admission, testing it himself)
  // clicked through without really reading — "it seems more natural to add
  // it in the app for the 1st time it is opened - since it is then part of
  // the app instead of part of the installation." That needed a real
  // column (profiles.welcome_dialog_shown_at, migration 102) since this
  // screen's own guaranteed-one-time property (reached only while
  // display_name is null) no longer does the job once the trigger point is
  // Main Screen's own, repeatedly-visited, first load — see MainScreen.tsx's
  // own loadPrefs() comment for the full mechanism.

  // Load the session email (for the read-only metarow) and any already-set
  // profile fields — a person can land back here again if an earlier Save
  // attempt errored partway, so this isn't purely a blank-slate screen.
  useEffect(() => {
    let cancelled = false

    async function load() {
      const { data: userData } = await getCurrentUser()
      if (cancelled || !userData.user) return
      setEmail(userData.user.email ?? '')

      const [{ data }, { data: closeDate }] = await Promise.all([
        supabase
          .from('profiles')
          .select('first_name, last_name, display_name, time_zone, trial_subscriber_granted_at')
          .eq('id', userData.user.id)
          .single(),
        supabase.rpc('get_trial_close_date'),
      ])
      if (cancelled) return

      setOnTrial(!!data?.trial_subscriber_granted_at)
      setTrialCloseDate((closeDate as string | null) ?? null)

      const zone = (data?.time_zone as string | null) || detectBrowserTimeZone()
      setForm({
        firstName: (data?.first_name as string | null) ?? '',
        lastName: (data?.last_name as string | null) ?? '',
        displayName: (data?.display_name as string | null) ?? '',
        timeZone: zone,
      })
      setSelectedTimeZone(zone)
    }

    load()
    return () => {
      cancelled = true
    }
  }, [])

  function set<K extends keyof AccountFormState>(key: K, value: AccountFormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  const timeZoneQueryEmpty = form.timeZone.trim() === ''

  const filteredTimeZones = timeZoneBrowsing || timeZoneQueryEmpty
    ? timeZones
    : timeZones.filter((z) => z.toLowerCase().includes(form.timeZone.trim().toLowerCase()))

  function selectTimeZone(z: string) {
    setSelectedTimeZone(z)
    set('timeZone', z)
    setShowTimeZoneResults(false)
    setTimeZoneInvalid(false)
  }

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

    const payload = {
      first_name: form.firstName.trim(),
      last_name: form.lastName.trim(),
      display_name: form.displayName.trim(),
      time_zone: selectedTimeZone,
    }

    // UPDATE first — the row is supposed to already exist (handle_new_user
    // trigger, Week 1 SQL history) from the moment the magic link created
    // the account. See this file's header comment re: migration 013, which
    // this write to time_zone specifically depended on (confirmed run).
    // .select('id') forces Postgrest to return the row(s) actually matched,
    // so an empty result is distinguishable from success — a bare
    // .update().eq(...) with no matching row is NOT an error, it just
    // silently affects nothing, which is exactly the bug this fixes.
    const { data: updated, error: updateError } = await supabase
      .from('profiles')
      .update(payload)
      .eq('id', userData.user.id)
      .select('id')

    if (updateError) {
      setSaving(false)
      setError(updateError.message)
      return
    }

    if (!updated || updated.length === 0) {
      // No row existed to update — see this file's header comment,
      // 2026-08-13. Insert it now instead of reporting success with
      // nothing saved.
      const { error: insertError } = await supabase
        .from('profiles')
        .insert({ id: userData.user.id, ...payload })

      if (insertError) {
        setSaving(false)
        setError(insertError.message)
        return
      }
    }

    setSaving(false)
    router.push('/')
  }

  return (
    <div className="frame-none">
      <div className="app">
        <WypHeader />

        <div className="band">
          <BarnabyIcon
            state="neutral"
            line1="Welcome to Would You Please!"
            line2="Just a name, time zone, and email, and you're ready to go."
            screen="create-free-account"
            size={56}
            placement="right"
          />
          <span className="glabel">Create Free Account</span>
          <span className="bandcluster">
            <IconButton
              icon="save"
              word={saving ? 'Saving…' : 'Save'}
              type="submit"
              form="create-free-account-form"
              disabled={saving}
            />
          </span>
        </div>

        {onTrial && (
          <div className="noticeband">
            {trialCloseDate
              ? `Note: You're joining during Pre-Release Testing — full, free access to every Subscriber feature through ${trialCloseDate}. After that date, normal Free and Subscriber plans apply.`
              : `Note: You're joining during Pre-Release Testing — full, free access to every Subscriber feature for now. We'll email you at least 30 days before that changes.`}
          </div>
        )}

        <div className="scroll">
          <form
            className="form"
            id="create-free-account-form"
            onSubmit={handleSubmit}
            noValidate
          >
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
                id="ufn"
                type="text"
                autoComplete="given-name"
                placeholder=" "
                value={form.firstName}
                onChange={(e) => {
                  set('firstName', e.target.value)
                  if (firstNameInvalid) setFirstNameInvalid(false)
                }}
              />
              <label className="flabel" htmlFor="ufn">
                First Name
              </label>
              {firstNameInvalid && <p className="ferror">Enter a First Name.</p>}
            </div>

            <div className={`fgroup ffloat${lastNameInvalid ? ' is-invalid' : ''}`}>
              <input
                className="finput req"
                id="uln"
                type="text"
                autoComplete="family-name"
                placeholder=" "
                value={form.lastName}
                onChange={(e) => {
                  set('lastName', e.target.value)
                  if (lastNameInvalid) setLastNameInvalid(false)
                }}
              />
              <label className="flabel" htmlFor="uln">
                Last Name
              </label>
              {lastNameInvalid && <p className="ferror">Enter a Last Name.</p>}
            </div>

            <div className={`fgroup ffloat${displayNameInvalid ? ' is-invalid' : ''}`}>
              <input
                className="finput req"
                id="udn"
                type="text"
                placeholder=" "
                value={form.displayName}
                onChange={(e) => {
                  set('displayName', e.target.value)
                  if (displayNameInvalid) setDisplayNameInvalid(false)
                }}
              />
              <label className="flabel" htmlFor="udn">
                Display Name
              </label>
              {displayNameInvalid && <p className="ferror">Enter a Display Name.</p>}
            </div>
            <div className="lockrow">
              <span>Recipients see your Display Name on every request you send.</span>
            </div>

            <div className="fgroup ffloat picker" style={{ marginTop: 14, position: 'relative' }}>
              <input
                className="finput req"
                id="utz"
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
              <label className="flabel" htmlFor="utz">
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

            {error && (
              <p className="ferror" role="alert" style={{ marginTop: 4 }}>
                {error}
              </p>
            )}
          </form>

          <div className="minreq">
            <b>No password on this account.</b>&nbsp; You signed in with a code emailed to the address above,
            so there is nothing to change, reset, or forget.
          </div>
        </div>
      </div>
    </div>
  )
}
