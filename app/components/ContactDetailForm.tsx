'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'

import WypHeader from './WypHeader'
import AppFooter from './AppFooter'
import BarnabyIcon from './BarnabyIcon'
import { supabase, getCurrentUser } from '@/lib/supabaseClient'
import { detectBrowserTimeZone, getAllTimeZones } from '@/lib/timeZones'
import { isKeyboardDevice, scrollLookupFieldToTop, scrollActiveLookupFieldToTop } from '@/lib/lookupField'
import IconButton from './IconButton'

/**
 * Contact Detail (2026-08-09) — converted from
 * design/screens/WYP_contact_detail_palette1.html. "Exactly the same as
 * Create Contact except for the screen title" (owner's instruction), plus
 * one deliberate difference: Save + Close, not Save + Cancel — see the
 * mockup's file header comment for why. Mirrors AddContactForm.tsx's actual
 * live fields (Name/Email/Phone/Notes/Time Zone).
 *
 * Time Zone (Week 3, migration 007): same required §6.16 lookup as
 * AddContactForm.tsx — see that file's header comment for the full
 * reasoning, including the browse-on-focus fix (2026-08-09) via
 * `timeZoneBrowsing`. The one difference here: this contact may already
 * have its own `time_zone` from a previous Save, which takes priority over
 * the profiles.time_zone / browser-detection fallback chain used when
 * adding a new one.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// "Notify me when this is approved" sticky default (2026-10-20, migration
// 082) — see AddContactForm.tsx's identical constant/state for the full
// reasoning.
const SMS_NOTIFY_OWNER_KEY = 'wyp.smsNotifyOwnerDefault'

// See CreateRequestForm.tsx's identical constant for the full reasoning
// (globals.css's ftextarea-plain/.charcount comment; owner request
// 2026-08-16).
const NOTES_MAX = 500

type ContactFormState = {
  name: string
  email: string
  phone: string
  phoneExt: string
  notes: string
  timeZone: string
}

// Same E.164 -> display-format helper as TextMessagingForm.tsx (duplicated
// per this codebase's own small-helper convention) — sms_consent_phone is
// stored +1XXXXXXXXXX; the "Contact-verified text-to number" status line
// shows it the way a phone number is normally read.
function formatE164ForDisplay(e164: string | null): string {
  if (!e164) return ''
  const digits = e164.replace(/^\+1/, '')
  if (digits.length !== 10) return e164
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
}

// Same E.164 normalizer as TextMessagingForm.tsx (duplicated per this
// codebase's own small-helper convention) — US-only (+1). Used here
// (2026-10-20) to detect a phone number edit on an already-approved
// Contact: consent is tied to the specific number carriers were told
// about, not the Contact more broadly, so a changed number needs its own
// fresh approval. See the phoneChanged() check below.
// MM-DD-YYYY in the viewer's own local time zone, for a timestamptz
// (sms_opted_out_at). Local getters on purpose — slicing the ISO string
// would read the UTC calendar date, the bug formatMDYFromTimestamp fixed
// elsewhere (2026-09-03).
function formatMDYYYYLocal(value: string): string {
  const d = new Date(value)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${mm}-${dd}-${d.getFullYear()}`
}

function normalizeUsPhoneToE164(input: string): string | null {
  const digits = input.replace(/\D/g, '')
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`
  return null
}

export default function ContactDetailForm() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const contactId = params.id

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Bumped by the loadError block's own "Try Again" button (2026-10-20,
  // porting MainScreen.tsx's 2026-08-18 / ContactsList.tsx's 2026-09-11
  // fix here too) — re-triggers the load effect below.
  const [reloadTick, setReloadTick] = useState(0)

  const [form, setForm] = useState<ContactFormState>({ name: '', email: '', phone: '', phoneExt: '', notes: '', timeZone: '' })
  // Close/Cancel dirty-check (2026-10-20, owner request — "including the
  // Text chip being clicked") — same load-time-snapshot idea
  // RequestDetailForm.tsx/ResponseDetailForm.tsx/TodoDetailForm.tsx already
  // use (2026-08-20), kept in useState rather than useRef (those files'
  // own pattern) specifically because ESLint's react-hooks/refs rule
  // flags a .current read inside this file's own hasChanges/JSX, even
  // though it allows the identical shape elsewhere — a state snapshot
  // behaves identically here (set once, at load) and sidesteps the rule
  // entirely rather than fighting its heuristic. sendBy is included
  // directly, so clicking Text's confirmation dialog (which sets it
  // immediately, before Save) already counts as a change with no
  // special-casing needed.
  const [initialForm, setInitialForm] = useState<(ContactFormState & { sendBy: 'email' | 'text'; reminderSendBy: 'email' | 'text' }) | null>(null)
  // sendBy, SMS consent status (2026-10-13, migration 079) — Text unlocks
  // for subscribers (see the `tier` gate on the chip below); the chip
  // itself only stages the choice, same as every other field here. Save
  // persists it, and a first-time switch to 'text' fires the verification
  // email (see handleSubmit's own comment). smsConsent mirrors the status
  // text in Jim's own mockup ("Awaiting a text messaging approval for:
  // [phone]" / "Contact-verified text-to number: [number]").
  const [sendBy, setSendBy] = useState<'email' | 'text'>('email')
  // Reminders by (2026-12-02, migration 109) — second row beside Requests
  // by (send_by). One text approval covers both rows; anyText drives every
  // consent/approval check that used to look at sendBy alone.
  const [reminderSendBy, setReminderSendBy] = useState<'email' | 'text'>('email')
  const [smsDialogTarget, setSmsDialogTarget] = useState<'request' | 'reminder'>('request')
  const anyText = sendBy === 'text' || reminderSendBy === 'text'
  const [smsConsent, setSmsConsent] = useState<{
    given_at: string | null
    phone: string | null
    requested_at: string | null
    opted_out_at: string | null
  }>({ given_at: null, phone: null, requested_at: null, opted_out_at: null })
  const [smsDialogOpen, setSmsDialogOpen] = useState(false)
  // Phone-number-change re-approval (2026-10-20) — see phoneChanged() and
  // handleSubmit() below.
  const [smsPhoneChangeDialogOpen, setSmsPhoneChangeDialogOpen] = useState(false)
  // Resend Approval Request (2026-10-21, owner-reported — a tester may not
  // easily find the original email). See handleResendApproval() below.
  const [resending, setResending] = useState(false)
  const [resendMessage, setResendMessage] = useState<string | null>(null)
  const [notifyOwner, setNotifyOwner] = useState(() => {
    try {
      return localStorage.getItem(SMS_NOTIFY_OWNER_KEY) === '1'
    } catch {
      return false
    }
  })

  const [nameInvalid, setNameInvalid] = useState(false)
  const [emailInvalid, setEmailInvalid] = useState(false)

  // "Has a new email address" offer (2026-12-07). The notice email sent when
  // someone changes their account email links here with ?newEmail=; this
  // shows "Update it from old to new?" under the Email field, leaving the
  // old address visible. Update only fills the field — nothing changes until
  // Save, same as any other edit. Read after mount (window isn't available
  // during the server render).
  const [suggestedEmail, setSuggestedEmail] = useState<string | null>(null)
  const [emailOfferDismissed, setEmailOfferDismissed] = useState(false)
  // Stepping through every Contact with the old address (2026-12-07, Jim:
  // "could it step through multiple contacts with the same old email
  // address"). The emailed link names only one Contact; this screen finds
  // the others (yours only — RLS) and carries the rest forward in ?next=,
  // so Save or Close moves on to the next one instead of going back.
  // null = not worked out yet; [] = nothing left after this one.
  const [nextContactIds, setNextContactIds] = useState<string[] | null>(null)
  useEffect(() => {
    queueMicrotask(() => {
      const search = new URLSearchParams(window.location.search)
      const value = search.get('newEmail')?.trim().toLowerCase()
      setEmailOfferDismissed(false)
      if (value && EMAIL_RE.test(value)) {
        setSuggestedEmail(value)
        const next = search.get('next')
        // A ?next= (even empty) means we're already part way through.
        setNextContactIds(next === null ? null : next.split(',').filter(Boolean))
      } else {
        setSuggestedEmail(null)
        setNextContactIds([])
      }
    })
  }, [contactId])
  // First Contact in the chain: find your other Contacts still on the old
  // address (the one this Contact loaded with), oldest first.
  useEffect(() => {
    if (!suggestedEmail || nextContactIds !== null || initialForm === null) return
    const oldEmail = initialForm.email.trim()
    if (!oldEmail || oldEmail.toLowerCase() === suggestedEmail) {
      queueMicrotask(() => setNextContactIds([]))
      return
    }
    let cancelled = false
    const pattern = oldEmail.replace(/[\\%_]/g, (c) => `\\${c}`)
    void supabase
      .from('contacts')
      .select('id')
      .ilike('email', pattern)
      .neq('id', contactId)
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        if (cancelled) return
        setNextContactIds((data ?? []).map((r) => r.id as string))
      })
    return () => {
      cancelled = true
    }
  }, [suggestedEmail, nextContactIds, initialForm, contactId])

  // Where Save/Close go when this screen was opened from the "new email
  // address" notice: the next Contact with the old address, else the
  // Contacts list (an emailed link has no in-app history to go back to).
  // Returns false when not in that flow, so the caller does its usual back().
  function continueEmailUpdate(): boolean {
    if (!suggestedEmail) return false
    const remaining = nextContactIds ?? []
    if (remaining.length > 0) {
      const [nextId, ...rest] = remaining
      router.replace(
        `/contacts/${nextId}?newEmail=${encodeURIComponent(suggestedEmail)}&next=${rest.join(',')}`,
      )
    } else {
      router.push('/contacts')
    }
    return true
  }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Request Activity Summary (2026-09-01) — Open/Done/Total recap of this
  // Contact's own Requests, per Jim's own crude reference mockup. A plain
  // RLS-scoped client query ("requests: owners select own", migration 003)
  // — no new RPC needed, same reasoning given for the Sent/Rec'd counts on
  // the Contacts print report (migration 030), except this is a live-read
  // count, not a print-only one. "Open" here folds in Overdue, matching the
  // Main Screen Open chip's own 2026-08-13 convention (a Request with no
  // done_date is Open regardless of whether it's also overdue).
  const [activity, setActivity] = useState<{ open: number; done: number; total: number } | null>(null)

  // Delete Contact (2026-09-01) — see delete-cascade/route.ts's own header
  // comment for the full reasoning (hard delete, not deleted_at).
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const [timeZones] = useState<string[]>(() => getAllTimeZones())
  const [selectedTimeZone, setSelectedTimeZone] = useState<string | null>(null)
  const [showTimeZoneResults, setShowTimeZoneResults] = useState(false)
  const [timeZoneInvalid, setTimeZoneInvalid] = useState(false)
  const [timeZoneBrowsing, setTimeZoneBrowsing] = useState(false)

  // tier — 2026-08-25, closing a gap flagged the same day the ad banner was
  // first gated on Main Screen: it, and every owner-side screen, still
  // showed .adslot unconditionally. This is the signed-in owner's own
  // account, so their own tier is the right thing to gate on (unlike a
  // Request's Attachments, which follow the issuer's tier per this file's
  // own Entitlements precedent — an ad-free benefit is personal, not a
  // property of any one Contact/Request). A separate, always-run fetch
  // rather than piggybacking on the `profiles.time_zone` query above, which
  // only runs in the rare pre-migration-007 fallback branch and would leave
  // `tier` unset for the common case.
  const [tier, setTier] = useState<'free' | 'subscriber'>('free')

  useEffect(() => {
    let cancelled = false
    async function loadTier() {
      const { data } = await supabase.from('profiles').select('tier').single()
      if (!cancelled) setTier(data?.tier === 'subscriber' ? 'subscriber' : 'free')
    }
    loadTier()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!contactId) return
    let cancelled = false
    async function loadActivity() {
      const { data } = await supabase.from('requests').select('done_date').eq('contact_id', contactId)
      if (cancelled) return
      const rows = data ?? []
      const done = rows.filter((r) => r.done_date !== null).length
      setActivity({ open: rows.length - done, done, total: rows.length })
    }
    loadActivity()
    return () => {
      cancelled = true
    }
  }, [contactId])

  useEffect(() => {
    if (!contactId) return
    let cancelled = false

    async function load() {
      setLoading(true)
      setLoadError(null)

      // Retry-with-backoff (2026-10-20, porting MainScreen.tsx's
      // 2026-08-18 / ContactsList.tsx's 2026-09-11 fix here too) — this
      // screen's own load never had it, so a transient Supabase edge
      // clock-skew error ("JWT issued at future," self-corrects within a
      // second or two) was rendering as the literal raw error text, with
      // just the header left on screen.
      type ContactRow = {
        display_name: string | null
        email: string | null
        phone: string | null
        phone_ext: string | null
        notes: string | null
        time_zone: string | null
        send_by: 'email' | 'text' | null
        reminder_send_by: 'email' | 'text' | null
        sms_consent_given_at: string | null
        sms_consent_phone: string | null
        sms_consent_requested_at: string | null
        sms_opted_out_at: string | null
      }
      let data: ContactRow | null = null
      const delaysMs = [0, 600, 1600]
      for (let i = 0; i < delaysMs.length; i++) {
        if (delaysMs[i] > 0) await new Promise((r) => setTimeout(r, delaysMs[i]))
        if (cancelled) return

        const result = await supabase
          .from('contacts')
          .select(
            'display_name, email, phone, phone_ext, notes, time_zone, send_by, reminder_send_by, sms_consent_given_at, sms_consent_phone, sms_consent_requested_at, sms_opted_out_at'
          )
          .eq('id', contactId)
          .single()
        if (cancelled) return

        if (!result.error && result.data) {
          data = result.data
          break
        }
        console.error(`Contact load attempt ${i + 1} failed:`, result.error?.message)
      }

      if (!data) {
        setLoadError('Could not load this Contact. Check your connection and try again.')
        setLoading(false)
        return
      }

      const loadedSendBy = data.send_by === 'text' ? 'text' : 'email'
      setSendBy(loadedSendBy)
      const loadedReminderSendBy = data.reminder_send_by === 'text' ? 'text' : 'email'
      setReminderSendBy(loadedReminderSendBy)
      setSmsConsent({
        given_at: data.sms_consent_given_at,
        phone: data.sms_consent_phone,
        requested_at: data.sms_consent_requested_at,
        opted_out_at: data.sms_opted_out_at,
      })

      // This contact predates migration 007 (or was never given one) — fall
      // back the same way AddContactForm.tsx does for a new contact: the
      // owner's own profiles.time_zone if set, else the browser's detected
      // zone, with the same sticky write-back to profiles.time_zone if it
      // had to fall all the way to detection.
      let resolvedZone = data.time_zone
      let profileZone: string | null = null
      if (!resolvedZone) {
        const { data: profileData } = await supabase.from('profiles').select('time_zone').single()
        if (cancelled) return
        profileZone = profileData?.time_zone ?? null
        resolvedZone = profileZone ?? detectBrowserTimeZone()
      }

      const loaded = {
        name: data.display_name ?? '',
        email: data.email ?? '',
        phone: data.phone ?? '',
        phoneExt: data.phone_ext ?? '',
        notes: data.notes ?? '',
        timeZone: resolvedZone,
      }
      setForm(loaded)
      setInitialForm({ ...loaded, sendBy: loadedSendBy, reminderSendBy: loadedReminderSendBy })
      setSelectedTimeZone(resolvedZone)
      setLoading(false)

      if (!data.time_zone && !profileZone) {
        const { data: userData } = await getCurrentUser()
        if (!cancelled && userData.user) {
          await supabase.from('profiles').update({ time_zone: resolvedZone }).eq('id', userData.user.id)
        }
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [contactId, reloadTick])

  function set<K extends keyof ContactFormState>(key: K, value: ContactFormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  // Only offer while the loaded address still differs from the suggested one.
  const showEmailOffer =
    !emailOfferDismissed &&
    initialForm !== null &&
    !!suggestedEmail &&
    form.email.trim().toLowerCase() !== suggestedEmail

  const hasChanges =
    initialForm !== null &&
    (form.name !== initialForm.name ||
      form.email !== initialForm.email ||
      form.phone !== initialForm.phone ||
      form.phoneExt !== initialForm.phoneExt ||
      form.notes !== initialForm.notes ||
      form.timeZone !== initialForm.timeZone ||
      sendBy !== initialForm.sendBy ||
      reminderSendBy !== initialForm.reminderSendBy)

  const timeZoneQueryEmpty = form.timeZone.trim() === ''

  const filteredTimeZones = timeZoneBrowsing || timeZoneQueryEmpty
    ? timeZones
    : timeZones.filter((z) => z.toLowerCase().includes(form.timeZone.trim().toLowerCase()))

  // See CreateRequestForm.tsx's identical footerHidden/effect pair for the
  // full write-up (2026-11-17, owner-reported scroll-position clamp).
  const footerHidden = isKeyboardDevice() && showTimeZoneResults

  useEffect(() => {
    if (footerHidden) scrollActiveLookupFieldToTop()
  }, [footerHidden])

  function selectTimeZone(z: string) {
    setSelectedTimeZone(z)
    set('timeZone', z)
    setShowTimeZoneResults(false)
    setTimeZoneInvalid(false)
  }

  function validate(): boolean {
    const hasName = form.name.trim() !== ''
    const hasEmail = EMAIL_RE.test(form.email.trim())
    const hasTimeZone = selectedTimeZone !== null
    setNameInvalid(!hasName)
    setEmailInvalid(!hasEmail)
    setTimeZoneInvalid(!hasTimeZone)
    return hasName && hasEmail && hasTimeZone
  }

  // Phone-number-change re-approval (2026-10-20, owner's own carrier-
  // consent research): approval is tied to the specific phone number, not
  // the Contact more broadly, so editing the number on an already-approved
  // text Contact needs a fresh approval for the new number — otherwise
  // request_sms_consent's own sms_consent_given_at reset (migration 083)
  // would silently flip a "Contact-verified" Contact back to "awaiting"
  // with no explanation. Guarded on sendBy === 'text' at the call site
  // (an email-only Contact's phone can change freely), and on
  // !smsConsent.opted_out_at — an opted-out Contact has no current
  // approval for a number change to invalidate.
  function phoneChanged(): boolean {
    if (!smsConsent.given_at || smsConsent.opted_out_at) return false
    const normalized = normalizeUsPhoneToE164(form.phone)
    return !!normalized && normalized !== smsConsent.phone
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!validate()) return

    if (anyText && phoneChanged()) {
      setSmsPhoneChangeDialogOpen(true)
      return
    }

    await performSave()
  }

  async function performSave() {
    setSaving(true)

    const { error: updateError } = await supabase
      .from('contacts')
      .update({
        display_name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || null,
        phone_ext: form.phoneExt.trim() || null,
        send_by: sendBy,
        reminder_send_by: reminderSendBy,
        notes: form.notes.trim() || null,
        time_zone: selectedTimeZone,
      })
      .eq('id', contactId)

    setSaving(false)

    if (updateError) {
      setError(updateError.message)
      return
    }

    // SMS consent-request email (migration 079, 2026-10-13) — best-effort,
    // fire-and-forget, same posture as CreateRequestForm.tsx's own Initial
    // Request email block: a failure here must never undo or block the
    // Contact save that already succeeded above. Fires the first time Text
    // is chosen for this Contact (never requested before) — switching
    // Email -> Text -> Email -> Text again on an already-pending Contact
    // doesn't re-send, there's no resend affordance yet for that case —
    // or (2026-10-20) when the phone number on an already-approved
    // Contact changed, re-requesting approval for the new number; that
    // path reaches here only via the phoneChanged() dialog above, which
    // already confirmed the user wants to proceed.
    // Feature-usage tracking (2026-11-23, migration 104) — fired whenever
    // Text is the saved send method at all, independent of the narrower
    // "only re-request consent under these conditions" gate just below.
    if (anyText) {
      void supabase
        .rpc('log_feature_usage', { p_feature: 'request_texting' })
        .then(({ error }) => {
          if (error) console.error('log_feature_usage (request_texting) failed:', error.message)
        })
    }

    if (anyText && ((!smsConsent.given_at && !smsConsent.requested_at) || phoneChanged())) {
      try {
        const { data: consentToken } = await supabase.rpc('request_sms_consent', {
          p_contact_id: contactId,
          p_notify_owner: notifyOwner,
        })
        if (consentToken) {
          const { data: sessionData } = await supabase.auth.getSession()
          const accessToken = sessionData.session?.access_token
          if (accessToken) {
            fetch('/api/sms/send-consent-request', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
              body: JSON.stringify({
                contactId,
                link: `${window.location.origin}/textmessaging?token=${consentToken}`,
              }),
            }).catch(() => {
              // Best-effort — see comment above.
            })
          }
        }
      } catch {
        // Best-effort — see comment above.
      }
    }

    // router.back(), not push('/contacts') — this screen is only ever
    // reached by clicking a row on the Contacts list, so back() restores
    // that list's scroll position instead of landing at its top. Same
    // reasoning as RequestDetailForm.tsx / TodoDetailForm.tsx.
    if (continueEmailUpdate()) return
    router.back()
  }

  // Resend Approval Request (2026-10-21) — stays on this screen (unlike
  // performSave, which navigates away), so the banner's own date and
  // status need updating locally rather than relying on a fresh load.
  // Mints a fresh token via the same request_sms_consent RPC the original
  // request and the phone-change re-request both already use — this
  // necessarily invalidates whatever link was in the earlier email (one
  // token per Contact, overwritten on every call, same as that earlier
  // flow), so the Contact needs to use the most recently emailed link.
  async function handleResendApproval() {
    setResending(true)
    setResendMessage(null)

    try {
      const { data: consentToken, error: rpcError } = await supabase.rpc('request_sms_consent', {
        p_contact_id: contactId,
        p_notify_owner: notifyOwner,
      })
      if (rpcError || !consentToken) {
        setResendMessage('Could not resend the approval request. Please try again.')
        return
      }

      const { data: sessionData } = await supabase.auth.getSession()
      const accessToken = sessionData.session?.access_token
      if (!accessToken) {
        setResendMessage('Could not resend the approval request. Please try again.')
        return
      }

      const res = await fetch('/api/sms/send-consent-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          contactId,
          link: `${window.location.origin}/textmessaging?token=${consentToken}`,
        }),
      })
      const json = (await res.json().catch(() => ({}))) as { sent?: boolean }

      if (json.sent) {
        setSmsConsent((s) => ({ ...s, requested_at: new Date().toISOString() }))
        setResendMessage('Approval request resent.')
      } else {
        setResendMessage('Could not resend the approval request. Please try again.')
      }
    } catch {
      setResendMessage('Could not resend the approval request. Please try again.')
    } finally {
      setResending(false)
    }
  }

  function handleClose() {
    if (continueEmailUpdate()) return
    router.back()
  }

  async function handleDeleteConfirmed() {
    setDeleting(true)
    setDeleteError(null)

    const { data: sessionData } = await supabase.auth.getSession()
    const token = sessionData.session?.access_token
    if (!token) {
      setDeleteError('Not signed in.')
      setDeleting(false)
      return
    }

    const res = await fetch('/api/contacts/delete-cascade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ contactId }),
    })
    const json = await res.json().catch(() => ({}) as { ok?: boolean; error?: string; detail?: string })

    setDeleting(false)

    if (!res.ok || !json.ok) {
      setDeleteError(json.detail || json.error || 'Could not delete this Contact.')
      return
    }

    // Not router.back() — the Contact no longer exists, so returning "back"
    // could land on a stale Detail screen for it. Contacts list is the one
    // route that reaches this screen in the first place.
    router.push('/contacts')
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
          <div className="subempty">
            {loadError}
            <br />
            <button className="btn-secondary" type="button" onClick={() => setReloadTick((t) => t + 1)} style={{ marginTop: 8 }}>
              Try Again
            </button>
          </div>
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
            line1="Here's everything we need to know about this Contact."
            line2="The Activity Summary shows how many Requests you've sent them."
            screen="contact-detail"
            size={56}
            placement="right"
          />
          <span className="glabel">Contact</span>
          <span className="bandcluster">
            <IconButton
              icon="save"
              word={saving ? 'Saving…' : 'Save'}
              type="submit"
              form="contact-detail-form"
              disabled={saving}
            />
            <IconButton icon="close" word={hasChanges ? 'Cancel' : 'Close'} onClick={handleClose} disabled={saving} />
          </span>
        </div>

        {/* Status panel (2026-10-20, Jim's own mockup) — a prominent,
            always-visible band (same Strip background Request Detail's own
            "Note: ..." .noticeband uses) rather than the small inline
            .gatenote line further down, which still covers every other
            send-by-text state (opted out / already approved / not yet
            requested). Only this one state gets promoted to a banner.
            .linkband, not .noticeband, for the flex layout (text + Resend
            button) — same component the old Response Link band used,
            already built for exactly this "Strip background, text plus a
            button" shape. Resend added 2026-10-21, owner-reported: a
            tester may not easily find the original email. */}
        {tier === 'subscriber' && anyText && smsConsent.requested_at && !smsConsent.given_at && !smsConsent.opted_out_at && (
          <div className="linkband">
            <span style={{ flex: '1 1 220px', minWidth: 0 }}>
              A text messaging approval request was sent on {new Date(smsConsent.requested_at).toLocaleDateString('en-US')}.
              Until approved, Requests are sent by email.
              {resendMessage && (
                <>
                  <br />
                  <b>{resendMessage}</b>
                </>
              )}
            </span>
            <button className="btn" type="button" onClick={handleResendApproval} disabled={resending}>
              {resending ? 'Resending…' : 'Resend Approval Request'}
            </button>
          </div>
        )}

        <div className="scroll">
          <form className="form" id="contact-detail-form" onSubmit={handleSubmit} noValidate>
            <div className={`fgroup ffloat${nameInvalid ? ' is-invalid' : ''}`}>
              <input
                className="finput req"
                id="nm"
                type="text"
                autoComplete="name"
                placeholder=" "
                value={form.name}
                onChange={(e) => {
                  set('name', e.target.value)
                  if (nameInvalid) setNameInvalid(false)
                }}
              />
              <label className="flabel" htmlFor="nm">
                Name
              </label>
              {nameInvalid && <p className="ferror">Enter a Name.</p>}
            </div>

            <div className={`fgroup ffloat${emailInvalid ? ' is-invalid' : ''}`}>
              <input
                className="finput req"
                id="em"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder=" "
                value={form.email}
                onChange={(e) => {
                  set('email', e.target.value)
                  if (emailInvalid) setEmailInvalid(false)
                }}
                aria-invalid={emailInvalid}
                aria-describedby={emailInvalid ? 'em-error' : undefined}
              />
              <label className="flabel" htmlFor="em">
                Email
              </label>
              {emailInvalid && (
                <p className="ferror" id="em-error">
                  Enter a valid email address.
                </p>
              )}
            </div>

            {showEmailOffer && suggestedEmail && (
              <div
                className="linkband"
                style={{ margin: '0 0 12px', border: '3px solid var(--ink)', borderRadius: 10 }}
              >
                <span style={{ flex: '1 1 220px', minWidth: 0 }}>
                  {'This Contact now uses a new email address. Update it from '}
                  <b>{form.email}</b>
                  {' to '}
                  <b>{suggestedEmail}</b>
                  {'?'}
                  {nextContactIds && nextContactIds.length > 0 && (
                    <>
                      <br />
                      {nextContactIds.length === 1
                        ? 'You have 1 more Contact with the old address. Save or Close takes you to it.'
                        : `You have ${nextContactIds.length} more Contacts with the old address. Save or Close takes you to the next one.`}
                    </>
                  )}
                </span>
                <span className="bandcluster">
                  <button
                    className="btn"
                    type="button"
                    onClick={() => {
                      set('email', suggestedEmail)
                      if (emailInvalid) setEmailInvalid(false)
                      setEmailOfferDismissed(true)
                    }}
                  >
                    Update
                  </button>
                  <button className="btn-secondary" type="button" onClick={() => setEmailOfferDismissed(true)}>
                    Keep
                  </button>
                </span>
              </div>
            )}

            <div className="fgroup">
              <div className="phone-row">
                <button className="ccode opt" type="button" aria-label="Country code, United States, +1">
                  US&nbsp;+1 <span className="caret">&#9662;</span>
                </button>
                <span className="ffloat" style={{ flex: '1 1 auto', minWidth: 0, display: 'block' }}>
                  <input
                    className={`finput${anyText ? '' : ' opt'}`}
                    id="ph"
                    type="tel"
                    autoComplete="tel-national"
                    inputMode="tel"
                    placeholder=" "
                    value={form.phone}
                    onChange={(e) => set('phone', e.target.value)}
                  />
                  <label className="flabel" htmlFor="ph">
                    Phone
                  </label>
                </span>
                {/* Ext. (2026-08-18) — see AddContactForm.tsx's identical
                    field for the full E.164/migration-034 reasoning. */}
                <span
                  className="ffloat"
                  style={{ flex: '0 0 84px', minWidth: 0, display: 'block' }}
                >
                  <input
                    className={`finput${anyText ? '' : ' opt'}`}
                    id="pext"
                    type="text"
                    autoComplete="off"
                    inputMode="numeric"
                    placeholder=" "
                    value={form.phoneExt}
                    onChange={(e) => set('phoneExt', e.target.value)}
                  />
                  <label className="flabel" htmlFor="pext">
                    Ext.
                  </label>
                </span>
              </div>
            </div>

            <div className="fgroup">
              <div className="frow" style={{ position: 'relative' }}>
                <span className="ffloat">
                  <input
                    className="finput req"
                    id="tz"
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
                  <label className="flabel" htmlFor="tz">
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
                </span>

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
            </div>

            {/* Send Messages to this Contact (2026-12-02, Jim's approved
                mockup, migration 109): Requests by (send_by) and Reminders
                by (reminder_send_by), Email / Text. Text is Subscriber-only.
                The first Text choice on either row opens the approval
                dialog; once approval was asked for (or given), or the other
                row is already Text, Text just selects. */}
            <div className="fgroup">
              <span className="flabel">Send Messages to this Contact</span>
              <div className="sendrow stacked">
                {([
                  ['request', 'Requests by', sendBy, setSendBy],
                  ['reminder', 'Reminders by', reminderSendBy, setReminderSendBy],
                ] as const).map(([target, label, value, setValue]) => (
                  <div className="dlvrow" key={target}>
                    <span className="sublabel" id={`sendby-${target}`}>
                      {label}
                    </span>
                    <div className="chippair" role="radiogroup" aria-labelledby={`sendby-${target}`}>
                      <button
                        className={`chip${value === 'email' ? ' selected' : ''}`}
                        type="button"
                        aria-pressed={value === 'email'}
                        onClick={() => setValue('email')}
                      >
                        Email
                      </button>
                      {tier === 'subscriber' ? (
                        <button
                          className={`chip${value === 'text' ? ' selected' : ''}`}
                          type="button"
                          aria-pressed={value === 'text'}
                          onClick={() => {
                            if (value === 'text') return
                            const approvalUnderway =
                              anyText ||
                              ((smsConsent.given_at || smsConsent.requested_at) && !smsConsent.opted_out_at)
                            if (approvalUnderway) {
                              setValue('text')
                            } else {
                              setSmsDialogTarget(target)
                              setSmsDialogOpen(true)
                            }
                          }}
                        >
                          Text
                        </button>
                      ) : (
                        <button className="chip is-locked" type="button" aria-disabled="true">
                          <svg className="lockglyph" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <rect x="4" y="10.5" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="2.2" />
                            <path d="M8 10.5V7.5a4 4 0 1 1 8 0v3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                          </svg>
                          Text
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {tier === 'subscriber' && smsConsent.opted_out_at ? (
                  // Shown regardless of sendBy (2026-11-24, Jim's own
                  // wording): a STOP reply flips send_by back to 'email'
                  // (set_sms_opt_out_by_phone), so gating this on
                  // sendBy === 'text' hid the one explanation for why this
                  // Contact stopped getting texts. Built as one template
                  // string, per this file family's SWC-whitespace caution.
                  <div className="gatenote">
                    {`Texting stopped by ${form.name.trim() || 'this Contact'} on ${formatMDYYYYLocal(smsConsent.opted_out_at)}`}
                  </div>
                ) : tier === 'subscriber' ? (
                  anyText &&
                  // Awaiting approval has its own .noticeband above instead
                  // of this inline note (2026-10-20) — null here, not a
                  // duplicate message.
                  !(smsConsent.requested_at && !smsConsent.given_at && !smsConsent.opted_out_at) && (
                    <div className="gatenote">
                      {smsConsent.given_at
                          ? `Contact-verified text-to number: ${formatE164ForDisplay(smsConsent.phone)}`
                          : 'Saving will email this Contact a link to approve text messaging.'}
                    </div>
                  )
                ) : (
                  <div className="gatenote">
                    Sending by Text is available with a subscription, see Subscription Features below.
                  </div>
                )}
                <div className="gatenote">
                  If this Contact has a Would You Please account, their own Profile settings decide how they
                  receive messages.
                </div>
              </div>
            </div>

            {smsDialogOpen && (
              <>
                <div className="scrim" onClick={() => setSmsDialogOpen(false)} />
                <div className="modal" role="dialog" aria-modal="true" aria-labelledby="sms-dialog-title">
                  <p className="modal-title" id="sms-dialog-title">
                    Send Messages by Text
                  </p>
                  <p className="promo-p" style={{ margin: '0 0 12px' }}>
                    This Contact must approve receiving text messages before any will be sent. Saving will
                    email them a link to confirm their phone number and approve Text Messaging &mdash; until
                    they approve, messages will keep going by Email.
                  </p>
                  <label className="checkrow">
                    <input
                      type="checkbox"
                      checked={notifyOwner}
                      onChange={(e) => {
                        const next = e.target.checked
                        setNotifyOwner(next)
                        try {
                          localStorage.setItem(SMS_NOTIFY_OWNER_KEY, next ? '1' : '0')
                        } catch {
                          // Best-effort — a missed sticky default costs nothing.
                        }
                      }}
                    />
                    <span className="checktext">Notify me when this is approved.</span>
                  </label>
                  <div className="modalacts">
                    <button type="button" className="btn-secondary" onClick={() => setSmsDialogOpen(false)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        if (smsDialogTarget === 'reminder') setReminderSendBy('text')
                        else setSendBy('text')
                        setSmsDialogOpen(false)
                      }}
                    >
                      Continue
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* Phone-number-change re-approval (2026-10-20) — see
                phoneChanged()'s own comment. Reworded from the dialog
                above, which presumes first-time consent; this Contact is
                already approved, just not at the number currently typed. */}
            {smsPhoneChangeDialogOpen && (
              <>
                <div className="scrim" onClick={() => setSmsPhoneChangeDialogOpen(false)} />
                <div className="modal" role="dialog" aria-modal="true" aria-labelledby="sms-phone-change-title">
                  <p className="modal-title" id="sms-phone-change-title">
                    Send Messages by Text
                  </p>
                  <p className="promo-p" style={{ margin: '0 0 12px' }}>
                    This Contact must approve receiving text messages at this new phone number. Saving will
                    email them a link to confirm the phone number and approve Text Messaging &mdash; until
                    they approve, messages will be sent by Email.
                  </p>
                  <label className="checkrow">
                    <input
                      type="checkbox"
                      checked={notifyOwner}
                      onChange={(e) => {
                        const next = e.target.checked
                        setNotifyOwner(next)
                        try {
                          localStorage.setItem(SMS_NOTIFY_OWNER_KEY, next ? '1' : '0')
                        } catch {
                          // Best-effort — a missed sticky default costs nothing.
                        }
                      }}
                    />
                    <span className="checktext">Notify me when this is approved.</span>
                  </label>
                  <div className="modalacts">
                    <button type="button" className="btn-secondary" onClick={() => setSmsPhoneChangeDialogOpen(false)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        setSmsPhoneChangeDialogOpen(false)
                        await performSave()
                      }}
                    >
                      Continue
                    </button>
                  </div>
                </div>
              </>
            )}

            <div className="fgroup">
              <textarea
                className="ftextarea ftextarea-plain opt"
                id="nt"
                maxLength={NOTES_MAX}
                placeholder="Notes (optional)"
                aria-label="Notes (optional)"
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
              />
              <p className={`charcount${form.notes.length >= NOTES_MAX ? ' limit' : ''}`}>
                {form.notes.length} / {NOTES_MAX}
              </p>
            </div>

            {error && (
              <p className="ferror" role="alert" style={{ marginTop: 4 }}>
                {error}
              </p>
            )}
          </form>

          <div className="minreq">
            <b>Minimum required</b>&nbsp; A Name and an Email. Phone is optional and can be used for Text delivery with a subscription.
          </div>

          {/* Requests recap + Delete Contact, redesigned 2026-09-11 per Jim's
              own mockup — supersedes the bordered 3-column grid of large
              (22px) blue numbers under a separate "Request Activity
              Summary" title: too large/prominent for what's meant to be a
              quick recap. Now one plain inline row ("Requests  Open: N
              Done: N Total: N"), sharing the same .actsummary box as the
              Delete Contact button rather than that button sitting alone
              in its own div flush against the outer edge — the box's own
              padding is what gives Delete Contact real breathing room from
              the screen edge. .actsummary-label and .actsummary-stats are
              separate flex children (not one text run) specifically so a
              too-narrow width wraps "Requests" onto its own line rather
              than mid-phrase, per Jim's own instruction; .actsummary-stats
              itself is nowrap so Open/Done/Total always stay together as
              one unit. Delete Contact renders unconditionally (matches the
              old behavior) — only the stats span waits on `activity`. */}
          <div className="actsummary" role="group" aria-label="Request Activity Summary">
            <span className="actsummary-label">Requests</span>
            {activity && (
              <span className="actsummary-stats">
                Open: {activity.open}&nbsp;&nbsp;Done: {activity.done}&nbsp;&nbsp;Total: {activity.total}
              </span>
            )}
            <button className="btn-danger" type="button" onClick={() => setDeleteOpen(true)}>
              Delete Contact
            </button>
          </div>
        </div>

        {deleteOpen && (
          <>
            <div className="scrim" onClick={() => (deleting ? null : setDeleteOpen(false))} />
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="delete-contact-title">
              <div className="modalhead">
                <p className="modal-title" id="delete-contact-title">
                  Delete {form.name || 'this Contact'}?
                </p>
              </div>

              {activity && (
                <div className="actsummary" role="group" aria-label="Request Activity Summary">
                  <span className="actsummary-label">Requests</span>
                  <span className="actsummary-stats">
                    Open: {activity.open}&nbsp;&nbsp;Done: {activity.done}&nbsp;&nbsp;Total: {activity.total}
                  </span>
                </div>
              )}

              <p className="subnote" style={{ marginTop: 10 }}>
                This permanently deletes {form.name || 'this Contact'} and every Request sent to
                them, including their full Dialog and Attachments history.
              </p>

              {activity && activity.open > 0 && (
                <div className="deletewarn" role="alert">
                  {/* Built as one template string rather than relying on
                      JSX's own whitespace-collapsing rules across a wrapped
                      expression/text boundary — Jim reported a real missing
                      space ("Snyderclicks") from the original line-wrapped
                      JSX text version, 2026-09-01. */}
                  {`${activity.open} Open ${activity.open === 1 ? 'Request is' : 'Requests are'} still outstanding. If ${form.name || 'this Contact'} clicks a Response link for one of them after you delete, they will see “this link is no longer available.”`}
                </div>
              )}

              {deleteError && (
                <p className="ferror" role="alert">
                  {deleteError}
                </p>
              )}

              <div className="modalacts" style={{ marginTop: 12 }}>
                <button
                  className="btn-secondary"
                  type="button"
                  onClick={() => setDeleteOpen(false)}
                  disabled={deleting}
                >
                  Cancel
                </button>
                <button className="btn-danger" type="button" onClick={handleDeleteConfirmed} disabled={deleting}>
                  {deleting ? 'Deleting…' : 'Delete Contact'}
                </button>
              </div>
            </div>
          </>
        )}

        <AppFooter tier={tier} hidden={footerHidden} />
      </div>
    </div>
  )
}
