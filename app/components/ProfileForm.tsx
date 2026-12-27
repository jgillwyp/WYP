'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import WypHeader from './WypHeader'
import AppFooter from './AppFooter'
import BarnabyIcon from './BarnabyIcon'
import ChangeEmailDialog from './ChangeEmailDialog'
import { supabase, getCurrentUser } from '@/lib/supabaseClient'
import { detectBrowserTimeZone, getAllTimeZones } from '@/lib/timeZones'
import { isKeyboardDevice, scrollLookupFieldToTop, scrollActiveLookupFieldToTop } from '@/lib/lookupField'
import { type PushPermission, getPushPermission, isAppTooOldForPush, isPushCapable, requestPushPermission } from '@/lib/pushNotifications'
import { clearBarnabyNameCache } from '@/lib/barnabyContent'

/**
 * Profile (2026-12-01) — converted from design/screens/WYP_profile_palette1.html.
 * Jim: the account holder's name and time zone could only ever be set once,
 * on Create Free Account, with nowhere to change them afterward.
 *
 * Edits the same profile fields Create Free Account collects: First Name,
 * Last Name, Display Name and Time Zone. All four already have UPDATE
 * grants to authenticated (Week 1 + migration 013), so no migration.
 *
 * Delivery choices (2026-12-02, migration 109, Jim's approved mockup,
 * docs/WYP_Notifications_Plan.md "Delivery choices"). Replaces the
 * 2026-12-01 Send by / Send Notifications for section:
 *   - Sending Messages: Requests by / Reminders by (Email / Text), the
 *     defaults copied onto each new Contact.
 *   - Overrides for Receiving Messages: Requests by / Request Reminders by /
 *     ToDo Reminders by (None / Email / Text / Device Notification). None is
 *     stored as null and means the sender's choice stands (email for ToDos).
 *   - Text and Device Notification are Subscriber-only (locked chips for a
 *     Free account), except ToDo Reminders by Device Notification.
 *   - Choosing Text shows Mobile Phone + a consent checkbox; Save texts
 *     "reply YES" (/api/sms/confirm-own-phone) and the inbound webhook
 *     confirms the number.
 *   - Shown in the browser too. Choosing Device Notification inside the app
 *     asks the phone for permission first; the "This device" line shows
 *     only inside the app.
 * notify_via is still written (push when ToDo Reminders = Device
 * Notification) until the cron jobs switch to delivery.ts.
 *
 * Name the Pigeon (2026-12-22, migration 116) — a Subscriber-only text
 * field for profiles.barnaby_name, substituted for "Barnaby" everywhere
 * the mascot speaks (app/src/lib/barnabyContent.ts's applyBarnabyName()).
 * Blank keeps the default. Cache busted on a successful Save so the new
 * name shows without needing a reload.
 *
 * Save stays disabled until something actually changes (same dirty-check
 * idea as Request/ToDo Detail), then saves and returns to wherever the
 * screen was opened from (Housekeeping or Account Options), via
 * router.back() — same as Contact Detail.
 */

type SendChoice = 'email' | 'text'
type RecvChoice = 'none' | 'email' | 'text' | 'push'

type ProfileState = {
  firstName: string
  lastName: string
  displayName: string
  timeZone: string
  sendReq: SendChoice
  sendRem: SendChoice
  recvReq: RecvChoice
  recvRem: RecvChoice
  recvTodo: RecvChoice
  phone: string
  barnabyName: string
}

const emptyState: ProfileState = {
  firstName: '',
  lastName: '',
  displayName: '',
  timeZone: '',
  sendReq: 'email',
  sendRem: 'email',
  recvReq: 'none',
  recvRem: 'none',
  recvTodo: 'none',
  phone: '',
  barnabyName: '',
}

type SmsStatus = {
  phone: string | null
  requestedAt: string | null
  givenAt: string | null
  optedOutAt: string | null
}

const CHOICE_LABEL: Record<RecvChoice, string> = {
  none: 'None',
  email: 'Email',
  text: 'Text',
  push: 'Device Notification',
}

function asRecv(v: unknown): RecvChoice {
  return v === 'email' || v === 'text' || v === 'push' ? v : 'none'
}
function recvToDb(v: RecvChoice): string | null {
  return v === 'none' ? null : v
}

// Same US-only helpers as ContactDetailForm.tsx (duplicated per this
// codebase's small-helper convention).
function normalizeUsPhoneToE164(input: string): string | null {
  const digits = input.replace(/\D/g, '')
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`
  return null
}
function formatE164ForDisplay(e164: string | null): string {
  if (!e164) return ''
  const digits = e164.replace(/^\+1/, '')
  if (digits.length !== 10) return e164
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
}

const LockGlyph = () => (
  <svg className="lockglyph" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="4" y="10.5" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="2.2" />
    <path d="M8 10.5V7.5a4 4 0 1 1 8 0v3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
)

export default function ProfileForm() {
  const router = useRouter()

  const [email, setEmail] = useState('')
  // Change Email dialog (2026-12-07, docs/WYP_Email_Change_Plan.md).
  const [changeEmailOpen, setChangeEmailOpen] = useState(false)
  // Shown only once migration 112 is live (its account_past_emails table
  // answers a read). Before that, changing the address would drop Received
  // history, so the link stays hidden.
  const [emailChangeReady, setEmailChangeReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    supabase
      .from('account_past_emails')
      .select('email', { head: true, count: 'exact' })
      .then(({ error }) => {
        if (!cancelled) setEmailChangeReady(!error)
      })
    return () => {
      cancelled = true
    }
  }, [])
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

  // Installed app only; decided after mount so the server render and the
  // first client render match.
  const [pushCapable, setPushCapable] = useState(false)
  const [devicePermission, setDevicePermission] = useState<PushPermission | null>(null)
  const [askingPermission, setAskingPermission] = useState(false)
  // Shown in the "This device" line if the phone's permission check fails,
  // so a broken native setup is visible instead of silently hiding the
  // section (2026-12-01, first Android test).
  const [pushError, setPushError] = useState<string | null>(null)
  // Set when a Device Notification tap is refused (phone notifications off,
  // or the check failed), so the "This device" line explains why the chip
  // didn't select instead of doing nothing (2026-12-03).
  const [pushTapRefused, setPushTapRefused] = useState(false)
  // Installed app built before push was added (2026-12-08): explain that
  // the app needs updating instead of showing the plugin error.
  const [appTooOld, setAppTooOld] = useState(false)

  const [tier, setTier] = useState<'free' | 'subscriber'>('free')
  const [sms, setSms] = useState<SmsStatus>({ phone: null, requestedAt: null, givenAt: null, optedOutAt: null })
  const [consentChecked, setConsentChecked] = useState(false)
  const [phoneInvalid, setPhoneInvalid] = useState(false)
  const [consentInvalid, setConsentInvalid] = useState(false)
  const [smsMessage, setSmsMessage] = useState<string | null>(null)
  const [resending, setResending] = useState(false)

  useEffect(() => {
    if (isAppTooOldForPush()) {
      let cancelled = false
      void Promise.resolve().then(() => {
        if (!cancelled) setAppTooOld(true)
      })
      return () => {
        cancelled = true
      }
    }
    if (!isPushCapable()) return
    let cancelled = false
    getPushPermission()
      .then((perm) => {
        if (cancelled) return
        setPushCapable(true)
        setDevicePermission(perm)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setPushCapable(true)
        setPushError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Device Notification on a Receiving row. Inside the app, ask the phone
  // for permission first; if refused, the row keeps its current choice. In
  // a browser, just select it (the note explains it needs the app).
  async function choosePush(key: 'recvReq' | 'recvRem' | 'recvTodo') {
    if (form[key] === 'push') return
    if (appTooOld) {
      setPushTapRefused(true)
      return
    }
    if (!pushCapable) {
      set(key, 'push')
      return
    }
    setAskingPermission(true)
    try {
      let perm = await getPushPermission()
      if (perm === 'prompt') perm = await requestPushPermission()
      setDevicePermission(perm)
      setPushError(null)
      if (perm === 'granted') set(key, 'push')
      setPushTapRefused(perm !== 'granted')
    } catch (err) {
      setPushError(err instanceof Error ? err.message : String(err))
      setPushTapRefused(true)
    } finally {
      setAskingPermission(false)
    }
  }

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
        .select(
          'first_name, last_name, display_name, time_zone, tier, default_request_send_by, default_reminder_send_by, receive_requests_by, receive_request_reminders_by, receive_todo_reminders_by, sms_phone, sms_consent_requested_at, sms_consent_given_at, sms_opted_out_at, barnaby_name'
        )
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
        sendReq: data.default_request_send_by === 'text' ? 'text' : 'email',
        sendRem: data.default_reminder_send_by === 'text' ? 'text' : 'email',
        recvReq: asRecv(data.receive_requests_by),
        recvRem: asRecv(data.receive_request_reminders_by),
        recvTodo: asRecv(data.receive_todo_reminders_by),
        phone: formatE164ForDisplay((data.sms_phone as string | null) ?? null),
        barnabyName: (data.barnaby_name as string | null) ?? '',
      }
      setTier(data.tier === 'subscriber' ? 'subscriber' : 'free')
      setSms({
        phone: (data.sms_phone as string | null) ?? null,
        requestedAt: (data.sms_consent_requested_at as string | null) ?? null,
        givenAt: (data.sms_consent_given_at as string | null) ?? null,
        optedOutAt: (data.sms_opted_out_at as string | null) ?? null,
      })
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
      (selectedTimeZone ?? form.timeZone) !== initial.timeZone ||
      form.sendReq !== initial.sendReq ||
      form.sendRem !== initial.sendRem ||
      form.recvReq !== initial.recvReq ||
      form.recvRem !== initial.recvRem ||
      form.recvTodo !== initial.recvTodo ||
      form.phone.trim() !== initial.phone.trim() ||
      form.barnabyName.trim() !== initial.barnabyName.trim())

  const isSubscriber = tier === 'subscriber'
  const recvKeys = ['recvReq', 'recvRem', 'recvTodo'] as const
  const anyRecvText = recvKeys.some((k) => form[k] === 'text')
  const anyRecvPush = recvKeys.some((k) => form[k] === 'push')
  const typedPhone = normalizeUsPhoneToE164(form.phone)
  const samePhone = typedPhone !== null && typedPhone === sms.phone
  const phoneConfirmed = samePhone && !!sms.givenAt && !sms.optedOutAt
  const phoneAwaiting = samePhone && !!sms.requestedAt && !sms.givenAt && !sms.optedOutAt
  // A new confirmation text goes out on Save when Text is chosen and this
  // number isn't already confirmed or already waiting for a YES.
  const needsConfirmation = isSubscriber && anyRecvText && !phoneConfirmed && !phoneAwaiting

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

    const phoneOk = !needsConfirmation || typedPhone !== null
    const consentOk = !needsConfirmation || consentChecked
    setPhoneInvalid(!phoneOk)
    setConsentInvalid(!consentOk)

    return hasFirstName && hasLastName && hasDisplayName && hasTimeZone && phoneOk && consentOk
  }

  async function sendConfirmationText(phone: string): Promise<string> {
    const { data: sessionData } = await supabase.auth.getSession()
    const accessToken = sessionData.session?.access_token
    if (!accessToken) return 'Your session has expired. Sign in again to get the confirmation text.'
    try {
      const res = await fetch('/api/sms/confirm-own-phone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ phone }),
      })
      const result = (await res.json()) as { sent?: boolean; reason?: string }
      if (result.sent) {
        return `We texted ${formatE164ForDisplay(phone)}. Reply YES to that text to start getting messages by text.`
      }
      if (result.reason === 'already_confirmed') return 'This number is already confirmed.'
      return 'Your settings were saved, but the confirmation text could not be sent. Try Resend below.'
    } catch {
      return 'Your settings were saved, but the confirmation text could not be sent. Try Resend below.'
    }
  }

  async function handleResend() {
    if (!sms.phone) return
    setResending(true)
    setSmsMessage(await sendConfirmationText(sms.phone))
    setResending(false)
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
        default_request_send_by: form.sendReq,
        default_reminder_send_by: form.sendRem,
        receive_requests_by: recvToDb(form.recvReq),
        receive_request_reminders_by: recvToDb(form.recvRem),
        receive_todo_reminders_by: recvToDb(form.recvTodo),
        // Kept in step until the cron jobs read receive_todo_reminders_by.
        notify_via: form.recvTodo === 'push' ? 'push' : 'email',
        barnaby_name: form.barnabyName.trim() === '' ? null : form.barnabyName.trim(),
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

    // So a renamed (or freshly-restricted-back-to-default) pigeon shows
    // right away, not only after the next reload.
    clearBarnabyNameCache()

    if (needsConfirmation && typedPhone) {
      const message = await sendConfirmationText(typedPhone)
      setSms({ phone: typedPhone, requestedAt: new Date().toISOString(), givenAt: null, optedOutAt: null })
      setConsentChecked(false)
      setInitial({ ...form, timeZone: selectedTimeZone ?? form.timeZone })
      setSmsMessage(message)
      setSaving(false)
      return
    }

    setSaving(false)
    router.back()
  }

  // One chip row. Locked (padlock, aria-disabled) for a Subscriber-only
  // choice on a Free account, per §6.22.
  function choiceRow<K extends 'sendReq' | 'sendRem' | 'recvReq' | 'recvRem' | 'recvTodo'>(
    key: K,
    label: string,
    options: readonly ProfileState[K][],
    subscriberOnly: readonly ProfileState[K][]
  ) {
    const labelId = `dlv-${key}`
    return (
      <div className="dlvrow">
        <span className="sublabel" id={labelId}>
          {label}
        </span>
        <div className="chippair" role="radiogroup" aria-labelledby={labelId}>
          {options.map((opt) => {
            const locked = !isSubscriber && subscriberOnly.includes(opt)
            if (locked) {
              return (
                <button key={opt} className="chip is-locked" type="button" aria-disabled="true">
                  <LockGlyph />
                  {CHOICE_LABEL[opt as RecvChoice]}
                </button>
              )
            }
            const selected = form[key] === opt
            return (
              <button
                key={opt}
                className={`chip${selected ? ' selected' : ''}`}
                type="button"
                aria-pressed={selected}
                disabled={opt === 'push' && askingPermission}
                onClick={() => {
                  if (opt === 'push') choosePush(key as 'recvReq' | 'recvRem' | 'recvTodo')
                  else set(key, opt)
                }}
              >
                {CHOICE_LABEL[opt as RecvChoice]}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="frame-none">
      <div className="app">
        <WypHeader />

        <div className="band">
          <BarnabyIcon
            state="neutral"
            line1="Just your name, time zone, and email."
            line2="Optionally choose Device Notification to get Reminders without email."
            screen="profile"
            size={56}
            placement="right"
          />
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
                    <span>
                      {'Your email address is also your sign-in ID. '}
                      {emailChangeReady && (
                        <button className="linkbtn" type="button" onClick={() => setChangeEmailOpen(true)}>
                          Change
                        </button>
                      )}
                    </span>
                  </div>
                </div>

                {/* First and Last Name share one row (Jim, 2026-12-02). */}
                <div className="fgroup frow" style={{ marginTop: 14, alignItems: 'flex-start' }}>
                  <span className={`ffloat${firstNameInvalid ? ' is-invalid' : ''}`} style={{ flex: '1 1 0%', minWidth: 0 }}>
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
                  </span>
                  <span className={`ffloat${lastNameInvalid ? ' is-invalid' : ''}`} style={{ flex: '1 1 0%', minWidth: 0 }}>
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
                  </span>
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

                <div className="fsection">Sending Messages</div>
                <div className="sectnote">Used for each new Contact. You can change them on the Contact.</div>
                <div className="fgroup">
                  <div className="sendrow stacked">
                    {choiceRow('sendReq', 'Requests by', ['email', 'text'] as const, ['text'] as const)}
                    {choiceRow('sendRem', 'Reminders by', ['email', 'text'] as const, ['text'] as const)}
                    <div className="gatenote">
                      {isSubscriber
                        ? 'Texting a Contact starts after they approve it; until then, email is used. A Contact with their own Would You Please account chooses how they receive messages.'
                        : 'Sending by Text is available with a subscription, see Subscription Features below.'}
                    </div>
                  </div>
                </div>

                <div className="fsection">Overrides for Receiving Messages</div>
                <div className="sectnote">
                  How you get Requests and Reminders, whoever sends them. None means the sender&rsquo;s choice is
                  used.
                </div>
                <div className="fgroup">
                  <div className="sendrow stacked">
                    {choiceRow('recvReq', 'Requests by', ['none', 'email', 'text', 'push'] as const, ['text', 'push'] as const)}
                    {choiceRow('recvRem', 'Request Reminders by', ['none', 'email', 'text', 'push'] as const, ['text', 'push'] as const)}
                    {choiceRow('recvTodo', 'ToDo Reminders by', ['none', 'email', 'text', 'push'] as const, ['text'] as const)}

                    {isSubscriber && anyRecvText && (
                      <div className="textblock">
                        <div className={`phone-row${phoneInvalid ? ' is-invalid' : ''}`}>
                          <button className="ccode opt" type="button" aria-label="Country code, United States, +1">
                            US&nbsp;+1 <span className="caret">&#9662;</span>
                          </button>
                          <span className="ffloat" style={{ flex: '1 1 auto', minWidth: 0, display: 'block' }}>
                            <input
                              className="finput req"
                              id="pph"
                              type="tel"
                              autoComplete="tel-national"
                              inputMode="tel"
                              placeholder=" "
                              value={form.phone}
                              onChange={(e) => {
                                set('phone', e.target.value)
                                if (phoneInvalid) setPhoneInvalid(false)
                                setSmsMessage(null)
                              }}
                            />
                            <label className="flabel" htmlFor="pph">
                              Mobile Phone
                            </label>
                          </span>
                        </div>
                        {phoneInvalid && <p className="ferror">Enter a 10-digit mobile number.</p>}

                        {needsConfirmation && (
                          <>
                            <label className="checkrow" style={{ marginTop: 8 }}>
                              <input
                                type="checkbox"
                                checked={consentChecked}
                                onChange={(e) => {
                                  setConsentChecked(e.target.checked)
                                  if (consentInvalid) setConsentInvalid(false)
                                }}
                              />
                              <span className="checktext" style={{ fontWeight: 400 }}>
                                I agree to receive text messages from Would You Please at this number for Requests and
                                Reminders, including ones other Would You Please users send me. Message frequency
                                varies. Message and data rates may apply. Reply STOP to stop, HELP for help.
                              </span>
                            </label>
                            {consentInvalid && <p className="ferror">Check the box to agree to text messages.</p>}
                            <div className="gatenote">
                              Saving sends a confirmation text to this number. Until you reply YES, these come by
                              email.
                            </div>
                          </>
                        )}
                        {phoneConfirmed && (
                          <div className="gatenote">{`Confirmed text number: ${formatE164ForDisplay(sms.phone)}`}</div>
                        )}
                        {phoneAwaiting && (
                          <div className="gatenote">
                            Waiting for your YES reply to the text we sent. Until then, these come by email.{' '}
                            <button type="button" className="linkbtn" onClick={handleResend} disabled={resending}>
                              {resending ? 'Resending…' : 'Resend'}
                            </button>
                          </div>
                        )}
                        {samePhone && sms.optedOutAt && (
                          <div className="gatenote">
                            You replied STOP, so these come by email. Reply START to that number to resume.
                          </div>
                        )}
                        {smsMessage && (
                          <div className="gatenote" role="status">
                            <b>{smsMessage}</b>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="gatenote">
                      {!isSubscriber
                        ? 'Receiving by Text, and Requests or Request Reminders by Device Notification, are available with a subscription. ToDo Reminders by Device Notification are free in the Would You Please app.'
                        : anyRecvPush
                          ? 'Device Notifications need the Would You Please app on your phone with notifications allowed; otherwise they come by email.'
                          : null}
                    </div>
                    {!isSubscriber && anyRecvPush && (
                      <div className="gatenote">
                        Device Notifications need the Would You Please app on your phone with notifications allowed;
                        otherwise they come by email.
                      </div>
                    )}
                    {appTooOld && (anyRecvPush || pushTapRefused) && (
                      <div className="lockrow">
                        <span>
                          This version of the Would You Please app can’t receive Device Notifications, so these come
                          by email. Update the app (in TestFlight on iPhone) to use them.
                        </span>
                      </div>
                    )}
                    {pushCapable && (anyRecvPush || pushTapRefused) && (
                      <div className="lockrow">
                        <span>
                          {pushError
                            ? `This device: notifications could not be checked (${pushError}).`
                            : devicePermission === 'granted'
                              ? 'This device: notifications are allowed.'
                              : devicePermission === 'denied'
                                ? 'This device: notifications are turned off for Would You Please, so these come by email. To turn them on, open the phone’s Settings, then Notifications, then Would You Please.'
                                : 'This device: choosing Device Notification will ask to allow notifications.'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="lockrow">
                  <span>Other messages (your Requests marked Done, summaries, account notices) come by email.</span>
                </div>

                <div className="fsection">Name the Pigeon</div>
                <div className="sectnote">
                  Give Barnaby a name of your own — it shows wherever Barnaby speaks. Leave blank to
                  keep &ldquo;Barnaby.&rdquo;
                </div>
                {isSubscriber ? (
                  <div className="fgroup ffloat">
                    <input
                      className="finput"
                      id="pbn"
                      type="text"
                      autoComplete="off"
                      maxLength={24}
                      placeholder=" "
                      value={form.barnabyName}
                      onChange={(e) => set('barnabyName', e.target.value)}
                    />
                    <label className="flabel" htmlFor="pbn">
                      Pigeon&rsquo;s Name
                    </label>
                  </div>
                ) : (
                  <div className="gatenote">Available with a subscription, see Subscription Features below.</div>
                )}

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

        {changeEmailOpen && (
          <ChangeEmailDialog
            currentEmail={email}
            onClose={() => setChangeEmailOpen(false)}
            onChanged={(newEmail) => setEmail(newEmail)}
          />
        )}
      </div>
    </div>
  )
}
