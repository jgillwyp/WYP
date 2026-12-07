'use client'

import { useState } from 'react'

import { supabase } from '@/lib/supabaseClient'

/**
 * ChangeEmailDialog — moves the signed-in account to a new email address
 * (2026-12-07, docs/WYP_Email_Change_Plan.md, migration 112). Opened from
 * Profile's "Change" link next to Email. Three steps:
 *
 *  1. Enter the new address -> supabase.auth.updateUser({ email }). With
 *     "Secure email change" OFF, Supabase sends one code, to the NEW address
 *     (through our Send Email hook, app/api/auth/send-email/route.ts).
 *  2. Enter the code -> verifyOtp({ type: 'email_change' }), then refresh the
 *     session so it carries the new address, then /api/account/email-changed
 *     'finalize' (Stripe email, notice to the old address).
 *  3. Done: optional "tell people who have me as a Contact", and an offer to
 *     update the caller's own Contacts that still use the old address
 *     ('apply').
 *
 * Received history needs nothing here: migration 112's trigger records the
 * old address the moment Supabase changes it, and the received-side database
 * functions keep matching it.
 *
 * Must be rendered inside `.app` (the positioned ancestor .scrim/.modal use).
 */

type Step = 'enter' | 'code' | 'done'

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

async function postEmailChanged(body: Record<string, unknown>) {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Your session has ended. Please sign in again.')
  const res = await fetch('/api/account/email-changed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error ?? 'Request failed.')
  return json
}

function friendlyUpdateError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('already') && (m.includes('registered') || m.includes('exists') || m.includes('used'))) {
    return 'That email address is already used by another Would You Please account.'
  }
  if (m.includes('rate') || m.includes('seconds')) {
    return 'Please wait a minute before asking for another code.'
  }
  return message
}

export default function ChangeEmailDialog({
  currentEmail,
  onClose,
  onChanged,
}: {
  currentEmail: string
  onClose: () => void
  onChanged: (newEmail: string) => void
}) {
  const [step, setStep] = useState<Step>('enter')
  const [newEmail, setNewEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const [ownContactCount, setOwnContactCount] = useState(0)
  const [updateOwnContacts, setUpdateOwnContacts] = useState(true)
  const [notifyContacts, setNotifyContacts] = useState(false)

  const target = newEmail.trim().toLowerCase()

  async function sendCode() {
    setError(null)
    setInfo(null)
    if (!EMAIL_PATTERN.test(target)) {
      setError('Please enter a valid email address.')
      return
    }
    if (target === currentEmail.trim().toLowerCase()) {
      setError('That is already your email address.')
      return
    }
    setBusy(true)
    const { error: err } = await supabase.auth.updateUser({ email: target })
    setBusy(false)
    if (err) {
      setError(friendlyUpdateError(err.message))
      return
    }
    setStep('code')
  }

  async function resendCode() {
    setError(null)
    setInfo(null)
    setBusy(true)
    const { error: err } = await supabase.auth.updateUser({ email: target })
    setBusy(false)
    if (err) {
      setError(friendlyUpdateError(err.message))
      return
    }
    setCode('')
    setInfo(`A new code was sent to ${target}.`)
  }

  async function confirmCode() {
    setError(null)
    setInfo(null)
    const token = code.replace(/\D/g, '')
    if (!/^\d{4,10}$/.test(token)) {
      setError('Enter the code from the email.')
      return
    }
    setBusy(true)
    const { error: verifyErr } = await supabase.auth.verifyOtp({ email: target, token, type: 'email_change' })
    if (verifyErr) {
      setBusy(false)
      setError(
        verifyErr.code === 'otp_expired'
          ? 'That code is no longer valid. Send a new one below.'
          : verifyErr.message
      )
      return
    }
    // The session must carry the new address before anything else reads it.
    await supabase.auth.refreshSession()
    try {
      const result = await postEmailChanged({ action: 'finalize' })
      setOwnContactCount(Number(result?.ownContactCount ?? 0))
    } catch (err) {
      // The change itself already happened; the follow-ups are secondary.
      console.error('[ChangeEmailDialog] finalize failed', err)
    }
    setBusy(false)
    onChanged(target)
    setStep('done')
  }

  async function finish() {
    const wantsOwn = ownContactCount > 0 && updateOwnContacts
    if (!wantsOwn && !notifyContacts) {
      onClose()
      return
    }
    setError(null)
    setBusy(true)
    try {
      await postEmailChanged({ action: 'apply', updateOwnContacts: wantsOwn, notifyContacts })
      setBusy(false)
      onClose()
    } catch (err) {
      setBusy(false)
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    }
  }

  return (
    <>
      <div className="scrim" onClick={step === 'done' || busy ? undefined : onClose} />
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="change-email-title">
        <h2 className="modal-title" id="change-email-title">
          {step === 'done' ? 'Email Address Changed' : 'Change Email Address'}
        </h2>

        {step === 'enter' && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void sendCode()
            }}
            noValidate
          >
            <p className="checknote" style={{ margin: '0 0 12px' }}>
              Your history comes with you. Requests sent to {currentEmail} will still appear in Received.
            </p>
            <div className={`fgroup ffloat${error ? ' is-invalid' : ''}`}>
              <input
                className="finput"
                id="newemail"
                type="email"
                inputMode="email"
                autoCapitalize="off"
                spellCheck={false}
                autoComplete="email"
                placeholder=" "
                value={newEmail}
                onChange={(e) => {
                  setNewEmail(e.target.value)
                  if (error) setError(null)
                }}
                autoFocus
              />
              <label className="flabel" htmlFor="newemail">New email address</label>
            </div>
            {error && <p className="ferror" role="alert">{error}</p>}
            <div className="modalacts" style={{ marginTop: 14 }}>
              <button className="btn-secondary" type="button" onClick={onClose} disabled={busy}>
                Cancel
              </button>
              <button className="btn" type="submit" disabled={busy}>
                {busy ? 'Sending…' : 'Send Code'}
              </button>
            </div>
          </form>
        )}

        {step === 'code' && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void confirmCode()
            }}
            noValidate
          >
            <p className="checknote" style={{ margin: '0 0 12px' }}>
              We sent a code to <b>{target}</b>. Enter it here to finish the change.
            </p>
            <div className={`fgroup ffloat${error ? ' is-invalid' : ''}`}>
              <input
                className="finput"
                id="emailcode"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={12}
                placeholder=" "
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/[^\d ]/g, ''))
                  if (error) setError(null)
                }}
                autoFocus
              />
              <label className="flabel" htmlFor="emailcode">Code</label>
            </div>
            {error && <p className="ferror" role="alert">{error}</p>}
            {info && <p className="subnote">{info}</p>}
            <p className="subnote">
              No email? Check spam, or{' '}
              <button className="linkbtn" type="button" onClick={() => void resendCode()} disabled={busy}>
                send a new code
              </button>
              .
            </p>
            <div className="modalacts" style={{ marginTop: 14 }}>
              <button className="btn-secondary" type="button" onClick={onClose} disabled={busy}>
                Cancel
              </button>
              <button className="btn" type="submit" disabled={busy}>
                {busy ? 'Confirming…' : 'Confirm'}
              </button>
            </div>
          </form>
        )}

        {step === 'done' && (
          <>
            <p className="checknote" style={{ margin: '0 0 12px' }}>
              {`Your account now uses ${target}. Requests sent to your old address will still appear in Received.`}
            </p>
            {ownContactCount > 0 && (
              <label className="checkrow">
                <input
                  type="checkbox"
                  checked={updateOwnContacts}
                  onChange={(e) => setUpdateOwnContacts(e.target.checked)}
                />
                <span className="checktext" style={{ fontWeight: 400 }}>
                  {ownContactCount === 1
                    ? 'Update my Contact that still uses my old address.'
                    : `Update my ${ownContactCount} Contacts that still use my old address.`}
                </span>
              </label>
            )}
            <label className="checkrow">
              <input
                type="checkbox"
                checked={notifyContacts}
                onChange={(e) => setNotifyContacts(e.target.checked)}
              />
              <span className="checktext" style={{ fontWeight: 400 }}>
                Tell people who have me as a Contact about my new address.
              </span>
            </label>
            {error && <p className="ferror" role="alert">{error}</p>}
            <div className="modalacts" style={{ marginTop: 14 }}>
              <button className="btn" type="button" onClick={() => void finish()} disabled={busy}>
                {busy ? 'Saving…' : 'Done'}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  )
}
