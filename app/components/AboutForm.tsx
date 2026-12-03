'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

import WypHeader from './WypHeader'
import AppFooter from './AppFooter'
import WelcomeDialog from './WelcomeDialog'
import { BUILD_ID, BUILD_DATE } from '@/version'
import { PUBLIC_VERSION } from '@/release'
import { supabase, getCurrentUser } from '@/lib/supabaseClient'
import { useSpeechDictation } from '@/lib/useSpeechDictation'
import { useFeedbackImages } from '@/lib/useFeedbackImages'
import { markLocalChecklistUsage } from '@/lib/featureUsage'

function formatBuildDate(value: string): string {
  return new Date(value).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

// Duplicated per-file, same convention as MainScreen.tsx's own MicIcon
// (built for this identical Feedback dialog, 2026-10-21).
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

export default function AboutForm() {
  const router = useRouter()

  // Private Tester Feedback (2026-11-20) — the identical dialog/send path
  // MainScreen.tsx's own Private Tester chip already offers (its own
  // openFeedbackDialog/handleSendFeedback comments give the full
  // reasoning), duplicated here per this codebase's established
  // per-file-component convention rather than extracted to a shared file.
  const [feedbackDialogOpen, setFeedbackDialogOpen] = useState(false)
  const [feedbackEmail, setFeedbackEmail] = useState<string | null>(null)
  const [feedbackSubject, setFeedbackSubject] = useState('Error')
  const [feedbackBody, setFeedbackBody] = useState('')
  const [feedbackSending, setFeedbackSending] = useState(false)
  const [feedbackError, setFeedbackError] = useState<string | null>(null)
  const [feedbackSent, setFeedbackSent] = useState(false)
  const feedbackDictation = useSpeechDictation(feedbackBody, setFeedbackBody)
  // Image attachments (2026-11-22) — see useFeedbackImages.ts's own header
  // comment. The hidden file input's own ref stays local here (not part of
  // the hook's returned object) — see that file's own comment on why.
  const feedbackImages = useFeedbackImages()
  const feedbackFileInputRef = useRef<HTMLInputElement>(null)

  // Re-view the Welcome dialog (2026-11-21) — Jim: "add a button or
  // underlined link on the About screen to 'See the Would You Please app
  // Welcome message.'" See WelcomeDialog.tsx's own header comment for why
  // this is a shared component rather than duplicated — this screen's own
  // dismiss just closes the dialog and stays on About, same as its real
  // first-shown trigger now does on MainScreen.tsx (2026-11-22, moved there
  // from Create Free Account — see that file's own comment).
  const [welcomeDialogOpen, setWelcomeDialogOpen] = useState(false)

  async function openFeedbackDialog() {
    setFeedbackDialogOpen(true)
    setFeedbackSent(false)
    setFeedbackError(null)
    feedbackImages.reset()
    if (!feedbackEmail) {
      const { data } = await getCurrentUser()
      setFeedbackEmail(data.user?.email ?? null)
    }
  }

  async function handleSendFeedback() {
    if (!feedbackBody.trim()) {
      setFeedbackError('Enter a message before sending.')
      return
    }
    setFeedbackSending(true)
    setFeedbackError(null)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const accessToken = sessionData.session?.access_token
      if (!accessToken) {
        setFeedbackError('Not signed in.')
        return
      }
      const res = await fetch('/api/feedback/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          subject: feedbackSubject,
          body: feedbackBody,
          images: feedbackImages.images,
          source: 'tester',
        }),
      })
      const json = (await res.json().catch(() => ({}))) as { sent?: boolean }
      if (json.sent) {
        markLocalChecklistUsage('feedback_sent')
        setFeedbackSent(true)
        setFeedbackBody('')
        feedbackImages.reset()
      } else {
        setFeedbackError('Could not send feedback. Please try again.')
      }
    } catch {
      setFeedbackError('Could not send feedback. Please try again.')
    } finally {
      setFeedbackSending(false)
    }
  }

  return (
    <div className="frame-none">
      <div className="app about">
        <WypHeader />

        <div className="band">
          <span className="glabel">About</span>
          <span className="bandcluster">
            <button className="btn" type="button" onClick={() => router.push('/')}>
              Close
            </button>
          </span>
        </div>

        <div className="scroll">
          <div className="about-idblock">
            <div className="about-idrow">
              <span className="about-idlab">Version</span>
              <span className="about-idval">{PUBLIC_VERSION}</span>
            </div>
            <div className="about-idrow">
              <span className="about-idlab">Build</span>
              <span className="about-idval">{BUILD_ID}</span>
            </div>
            <div className="about-idrow">
              <span className="about-idlab">Date</span>
              <time className="about-idval" dateTime={BUILD_DATE}>
                {formatBuildDate(BUILD_DATE)}
              </time>
            </div>
          </div>

          <section className="about-section">
            <h2 className="about-section-heading">Pre-Release Testing</h2>
            <p className="about-section-copy">
              Would You Please is currently in Pre-Release Testing, ahead of our full public
              launch. Signing up for a Free Account automatically makes you a Pre-Release
              Tester — use the &ldquo;Subscribed? (testing only)&rdquo; toggle in Account Options
              to try every Subscriber feature at no cost while you&apos;re testing, and if you
              choose to subscribe for real later, Pre-Release Testers get a discounted
              first-year rate.
            </p>
            <button
              type="button"
              className="linkbtn"
              style={{ marginTop: 8 }}
              onClick={() => setWelcomeDialogOpen(true)}
            >
              See the Would You Please app Welcome message
            </button>
          </section>

          <section className="about-section">
            <h2 className="about-section-heading">Suggestions &amp; Feedback</h2>
            <p className="about-section-copy">
              You&apos;re a Pre-Release Tester — if you have a suggestion, question, or hit a problem,
              we&apos;d like to hear it.
            </p>
            <div className="about-feedback-row">
              <button className="btn" type="button" onClick={() => openFeedbackDialog()}>
                Send Feedback
              </button>
              <span>
                or email{' '}
                <a href="mailto:feedback@wouldyouplease.com">feedback@wouldyouplease.com</a>
              </span>
            </div>
          </section>

        </div>
        <AppFooter subscriptionDisabled={false} />

        {/* Private Tester Feedback (2026-11-20) — same .scrim/.modal dialog
            MainScreen.tsx's own Private Tester chip already offers, see
            openFeedbackDialog's own comment above. feedback-modal
            (globals.css, 2026-11-23) — see MainScreen.tsx's own identical
            dialog for why. */}
        {feedbackDialogOpen && (
          <>
            <div className="scrim" onClick={() => setFeedbackDialogOpen(false)} />
            <div className="modal feedback-modal" role="dialog" aria-modal="true" aria-labelledby="about-feedback-dialog-title">
              <div className="modalhead">
                <p className="modal-title" id="about-feedback-dialog-title">
                  Pre-Release Tester Feedback
                </p>
              </div>
              <p className="subnote" style={{ marginTop: 10 }}>
                This is a temporary feedback channel for the Pre-Release Testing period only — a Feedback version is
                available for normal users under Help.
              </p>
              <div className="metarow" style={{ marginTop: 10 }}>
                <b>From:</b>
                <span>{feedbackEmail ?? 'Loading…'}</span>
              </div>
              <div className="fgroup" style={{ marginTop: 10 }}>
                <label
                  htmlFor="about-fb-subject"
                  style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4, color: 'var(--ink)' }}
                >
                  Subject
                </label>
                <select
                  id="about-fb-subject"
                  className="finput"
                  value={feedbackSubject}
                  onChange={(e) => setFeedbackSubject(e.target.value)}
                >
                  <option value="Error">Error</option>
                  <option value="Something Awkward">Something Awkward</option>
                  <option value="Something Missing">Something Missing</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="fgroup" style={{ marginTop: 10 }}>
                <div className="descwrap">
                  <textarea
                    className="ftextarea ftextarea-plain"
                    placeholder="What happened? What did you expect instead?"
                    aria-label="Feedback message"
                    style={{ minHeight: 168 }}
                    value={feedbackBody}
                    onChange={(e) => setFeedbackBody(e.target.value)}
                    onPaste={feedbackImages.handlePaste}
                  />
                  {feedbackDictation.supported && (
                    <button
                      type="button"
                      className={`micbtn${feedbackDictation.dictating ? ' listening' : ''}`}
                      aria-label={feedbackDictation.dictating ? 'Stop voice dictation' : 'Start voice dictation'}
                      onClick={feedbackDictation.toggle}
                    >
                      <MicIcon />
                    </button>
                  )}
                  {feedbackDictation.dictationNote && (
                    <span className="micnote">{feedbackDictation.dictationNote}</span>
                  )}
                </div>
              </div>
              <div className="feedback-img-row">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => feedbackFileInputRef.current?.click()}
                >
                  {feedbackImages.attachLabel}
                </button>
                <input
                  ref={feedbackFileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  style={{ display: 'none' }}
                  onChange={feedbackImages.handleFileInputChange}
                />
                <span className="subnote">{feedbackImages.hint}</span>
              </div>
              {feedbackImages.images.length > 0 && (
                <div className="feedback-img-thumbs">
                  {feedbackImages.images.map((img, i) => (
                    <div key={i} className="feedback-img-thumb">
                      <img src={img.dataUrl} alt={img.filename} />
                      <button
                        type="button"
                        className="feedback-img-thumb-remove"
                        aria-label={`Remove ${img.filename}`}
                        onClick={() => feedbackImages.removeImage(i)}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {feedbackImages.error && (
                <p className="ferror" role="alert">
                  {feedbackImages.error}
                </p>
              )}
              {feedbackError && (
                <p className="ferror" role="alert">
                  {feedbackError}
                </p>
              )}
              {feedbackSent && <p className="noticeband">Thanks — your feedback was sent.</p>}
              <div className="modalacts" style={{ marginTop: 12 }}>
                <button type="button" className="btn-secondary" onClick={() => setFeedbackDialogOpen(false)}>
                  {feedbackSent ? 'Close' : 'Cancel'}
                </button>
                {!feedbackSent && (
                  <button type="button" className="btn" onClick={handleSendFeedback} disabled={feedbackSending}>
                    {feedbackSending ? 'Sending…' : 'Send'}
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        <WelcomeDialog
          open={welcomeDialogOpen}
          dismissLabel="Close"
          onDismiss={() => setWelcomeDialogOpen(false)}
        />
      </div>
    </div>
  )
}
