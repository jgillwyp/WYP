'use client'

import { useState } from 'react'
import Link from 'next/link'

import WypHeader from './WypHeader'

/**
 * Profile text opt-in — public demo (2026-12-02), for Twilio's A2P 10DLC
 * campaign review. Rendered at /textmessaging/demo/profile. The real form
 * is the "Overrides for Receiving Messages" section of Profile
 * (ProfileForm.tsx), which is behind sign-in, so a reviewer can't reach it;
 * Twilio's form has no way to attach screenshots, so this public replica
 * stands in for it, same reasoning as TextMessagingDemoForm.tsx.
 *
 * No Supabase import, no API call: nothing here reads or writes real data
 * and no text is ever sent. First render (server and client) is the full
 * pending form, with no effect or loading state, so a crawler that runs no
 * JavaScript still sees it.
 *
 * Keep the consent wording, the "Saving sends a confirmation text" note,
 * the post-Save message, and the confirmation SMS body byte-for-byte in
 * sync with ProfileForm.tsx and app/api/sms/confirm-own-phone/route.ts —
 * that's what Twilio is reviewing.
 */

const DEMO_PHONE_DISPLAY = '(555) 123-4567'

const CONFIRMATION_SMS =
  'Would You Please: reply YES to get Requests and Reminders by text at this number, including ones other WYP users send you. Msg frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help.'

type Choice = 'none' | 'email' | 'text' | 'push'
const CHOICE_LABEL: Record<Choice, string> = {
  none: 'None',
  email: 'Email',
  text: 'Text',
  push: 'Device Notification',
}
const CHOICES: Choice[] = ['none', 'email', 'text', 'push']

export default function ProfileTextDemoForm() {
  const [recvReq, setRecvReq] = useState<Choice>('text')
  const [recvRem, setRecvRem] = useState<Choice>('text')
  const [recvTodo, setRecvTodo] = useState<Choice>('none')
  const [phone, setPhone] = useState(DEMO_PHONE_DISPLAY)
  const [consentChecked, setConsentChecked] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [stage, setStage] = useState<'form' | 'awaiting' | 'confirmed'>('form')

  const anyText = recvReq === 'text' || recvRem === 'text' || recvTodo === 'text'

  function handleSave() {
    setFormError(null)
    if (!anyText) {
      setFormError('Choose Text on at least one row to see the text-message opt-in.')
      return
    }
    if (phone.replace(/\D/g, '').length !== 10) {
      setFormError('Enter a 10-digit mobile number.')
      return
    }
    if (!consentChecked) {
      setFormError('Check the box to agree to text messages.')
      return
    }
    setStage('awaiting')
  }

  function row(label: string, value: Choice, setValue: (c: Choice) => void) {
    return (
      <div className="dlvrow">
        <span className="sublabel">{label}</span>
        <div className="chippair" role="radiogroup" aria-label={label}>
          {CHOICES.map((opt) => (
            <button
              key={opt}
              type="button"
              className={`chip${value === opt ? ' selected' : ''}`}
              aria-pressed={value === opt}
              disabled={stage !== 'form'}
              onClick={() => setValue(opt)}
            >
              {CHOICE_LABEL[opt]}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="frame-none">
      <div className="app">
        <WypHeader />
        <div className="band">
          <span className="glabel">Profile</span>
        </div>
        <div className="scroll">
          <div style={{ padding: '14px var(--pad)' }}>
            <div className="noticeband" style={{ marginBottom: 14 }}>
              Demonstration of the text-message opt-in on a signed-in user&rsquo;s Profile. Nothing on this page
              is saved and no text is sent.
            </div>

            <div className="fsection">Overrides for Receiving Messages</div>
            <div className="sectnote">
              How you get Requests and Reminders, whoever sends them. None means the sender&rsquo;s choice is
              used.
            </div>
            <div className="fgroup">
              <div className="sendrow stacked">
                {row('Requests by', recvReq, setRecvReq)}
                {row('Request Reminders by', recvRem, setRecvRem)}
                {row('ToDo Reminders by', recvTodo, setRecvTodo)}

                {anyText && (
                  <div className="textblock">
                    <div className="phone-row">
                      <button className="ccode opt" type="button" aria-label="Country code, United States, +1">
                        US&nbsp;+1 <span className="caret">&#9662;</span>
                      </button>
                      <span className="ffloat" style={{ flex: '1 1 auto', minWidth: 0, display: 'block' }}>
                        <input
                          className="finput req"
                          id="demo-pph"
                          type="tel"
                          autoComplete="tel-national"
                          inputMode="tel"
                          placeholder=" "
                          value={phone}
                          disabled={stage !== 'form'}
                          onChange={(e) => setPhone(e.target.value)}
                        />
                        <label className="flabel" htmlFor="demo-pph">
                          Mobile Phone
                        </label>
                      </span>
                    </div>

                    {stage === 'form' && (
                      <>
                        <label className="checkrow" style={{ marginTop: 8 }}>
                          <input
                            type="checkbox"
                            checked={consentChecked}
                            onChange={(e) => setConsentChecked(e.target.checked)}
                          />
                          <span className="checktext" style={{ fontWeight: 400 }}>
                            I agree to receive text messages from Would You Please at this number for Requests and
                            Reminders, including ones other Would You Please users send me. Message frequency
                            varies. Message and data rates may apply. Reply STOP to stop, HELP for help.
                          </span>
                        </label>
                        <div className="gatenote">
                          Saving sends a confirmation text to this number. Until you reply YES, these come by
                          email.
                        </div>
                      </>
                    )}

                    {stage === 'awaiting' && (
                      <>
                        <div className="gatenote" role="status">
                          <b>{`We texted ${phone}. Reply YES to that text to start getting messages by text.`}</b>
                        </div>
                        <div className="gatenote">
                          Waiting for your YES reply to the text we sent. Until then, these come by email.
                        </div>
                      </>
                    )}

                    {stage === 'confirmed' && (
                      <div className="gatenote">{`Confirmed text number: ${phone}`}</div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {formError && (
              <p className="ferror" role="alert" style={{ marginTop: 10 }}>
                {formError}
              </p>
            )}

            {stage === 'form' && (
              <button type="button" className="btn" style={{ width: '100%', marginTop: 16 }} onClick={handleSave}>
                Save
              </button>
            )}

            {stage !== 'form' && (
              <div className="panel" style={{ marginTop: 16, padding: 12 }}>
                <div className="sublabel" style={{ marginBottom: 6 }}>
                  Confirmation text sent to {phone}
                </div>
                <p className="promo-p" style={{ margin: 0 }}>
                  {CONFIRMATION_SMS}
                </p>
                {stage === 'awaiting' && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ marginTop: 12 }}
                    onClick={() => setStage('confirmed')}
                  >
                    Show what happens after a YES reply
                  </button>
                )}
                {stage === 'confirmed' && (
                  <p className="promo-p" style={{ marginTop: 12, marginBottom: 0 }}>
                    After the YES reply, Requests and Reminders chosen above come by text. Replying STOP at any
                    time stops all texts; replying START or YES resumes them.
                  </p>
                )}
              </div>
            )}

            <p className="promo-p" style={{ marginTop: 14, textAlign: 'center' }}>
              <Link href="/terms">Terms of Service</Link> &middot; <Link href="/privacy">Privacy Policy</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
