'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

import './landing.css'
import { SUBSCRIBER_FEATURES, FREE_TIER_ADVANCED_FEATURES, SubscriberComparisonTable } from './SubscriptionPanels'
import { isAndroidDevice, isIOSDevice } from '@/lib/platform'

// Jim's own public TestFlight link for the renamed "Pre-Release Testers"
// External Testing group (turned on 2026-11-21) — see
// https://appstoreconnect.apple.com, Would You Please > TestFlight >
// Pre-Release Testers > Public Link.
const TESTFLIGHT_PUBLIC_LINK = 'https://testflight.apple.com/join/k3pMpXd3'

// Live conversion of design/marketing/WYP_landing_page.html, 2026-08-13 —
// owner asked for this to become the actual unauthenticated `/` route
// rather than a static-only mockup (see app/page.tsx and the decisions
// log's 2026-08-13 entry). Content, copy, and the hand-built hero SVG are
// carried over verbatim from the mockup; see that file's own header
// comment for the full design reasoning (why a hand-built SVG instead of
// the owner's AI-placeholder photo, why mobile-first, where the copy came
// from). Only mechanical JSX conversions were made here: class ->
// className, kebab-case SVG presentation attributes -> camelCase, <a> ->
// next/link's <Link> for in-app destinations, and Inter is not re-loaded
// via a Google Fonts <link> (app/layout.tsx already self-hosts it via
// next/font as --font-inter, already in scope here).
//
// Header + hero-top redesigned 2026-08-13, owner-reported testing on a
// phone: the original single-row header (logo + wordmark + both CTA
// buttons) squeezed everything on a narrow viewport — the logo failed to
// render at all, and "Start Free Account" truncated mid-word. Owner's own
// fix, described directly and matched here: drop both buttons from the
// header entirely (logo + wordmark + tagline only, given more room since
// nothing else competes for it — "Tracking Requests and ToDos" reuses the
// exact tagline WypHeader.tsx already uses elsewhere in the app, for
// consistency) and move Start Free Account / Sign In into the hero itself,
// stacked in a column beside the three headline lines rather than below
// the lede — a layout that holds on a phone without the headline wrapping
// mid-word ("Send it.", "Track it.", "Get it Done." as three explicit
// lines, not one wrapped sentence). Start Free Account is light-blue
// (`.btn-tint`) here specifically so it reads as secondary to the larger
// white `.btn-white` "Start Free Account" repeated in the final CTA band
// further down the page — owner's own reasoning: "it looks better when on
// the same page as the larger white background version deeper in the
// text." Sign In is white (`.btn-white`, smaller) — a real button now,
// not the old plain-text link, so it can't read as a caption under Start
// Free Account. Both CTAs point to `/login`; Start Free Account adds
// `?intent=signup` so the sign-in screen can show "Sign In for Free
// Account" instead of a bare "Sign In" — see app/login/page.tsx.
// errorMessage (2026-08-18, optional, no default required per this app's
// own no-required-props convention) — surfaces an expired/invalid
// magic-link failure that app/page.tsx parses out of the URL hash on
// mount. Rendered as a .noticeband near the top of the hero, the same
// component other screens already use for banner-style messages (its
// neutral Strip background, not a new error-banner treatment — this app
// has no bright-red banner precedent anywhere, only inline .ferror text,
// which doesn't fit a whole-sentence message here).
// testingDialogOpen (2026-08-28) — Start Free Account no longer navigates
// straight to /login?intent=signup. Jim: the app is in a small, limited
// Private Testing mode (migration 015's beta_allowlist/signup gate), and
// he'd rather a visitor learn that immediately on the landing page than
// click through to /login and land on that screen's own "Private Testing"
// gated message after typing an email. Both Start Free Account buttons
// (hero-top and the final CTA band) now open this dialog instead; Sign In
// is unaffected — an existing, already-allowlisted account still signs in
// normally. Reuses the shared .scrim/.modal frame (§6.12, globals.css) —
// with no .app ancestor on this page to confine it to a 480px frame, the
// overlay covers the full viewport, which is the right behavior for a
// full-width marketing page. RequestResponseForm.tsx's own, differently
// worded "Create your own Free Account" link (a different pitch, reached
// only by an anonymous recipient) is untouched — not in scope here.
// Dialog gained a "Already an invited tester? Sign In" link, 2026-08-30 —
// Jim's own follow-up concern: an already-allowlisted tester on a new
// device might reasonably click Start Free Account (not remembering they
// already have an account) and see this dialog with no way forward but
// email. That's a discoverability gap, not an actual block — can_create_
// account() (migration 015) already always returns true for any email
// already in auth.users, so Sign In has never been gated for a returning
// user on any device. Considered and rejected a `?tester` URL-parameter
// bypass instead (Jim's own initial idea): it's a shared secret that could
// leak beyond the intended test group, undermining the whole point of the
// gate, and it's one more thing testers would need to remember and type
// versus a button that's just there. The added link is a plain <Link
// href="/login"> — no new state, no gating logic, since Sign In already
// works correctly for this case.
//
// Rebuilt 2026-11-21, "Private Tester" renamed "Pre-Release Tester"
// app-wide — Jim turned on TestFlight's public link and asked for the
// rename to "match the new approach of public access to 'Pre-Release
// Tester' status." The premise this dialog was built on (migration 015's
// invite-only gate, "send an email to request access") is no longer true:
// signup has been fully open since 2026-11-17, and every new signup lands
// as a Pre-Release Tester automatically (migration 100) — there's nothing
// left to request. So this is no longer a blocking dead-end with a mailto
// link and a bare Close button; it's a plain heads-up with a real Continue
// action straight to /login?intent=signup, and Cancel to back out. "Already
// an invited tester? Sign In" retitled "Already a Pre-Release Tester? Sign
// In" to match. Jim also pasted a mockup of this same dialog adding a
// platform picker (iPhone/Android/Windows) before Continue, unsure whether
// that selection step is worth it — not built here, flagged back to him as
// a recommendation rather than assumed: skip the picker and auto-detect the
// platform instead (this app already has isIOSDevice()/isAndroidDevice()/
// etc. in src/lib/platform.ts for exactly this), showing one obvious
// platform-appropriate link with small text fallbacks for the other two —
// one fewer tap, and no risk of someone picking the wrong platform for
// their own device.
//
// Auto-detect built the same day, Jim agreeing ("The auto-detect is a
// better strategy"). detectedPlatform (isIOSDevice()/isAndroidDevice(),
// microtask-deferred in a mount effect, same pattern MainScreen.tsx's own
// installGuidance already uses) changes what Continue actually does, not
// just its label: iOS opens TESTFLIGHT_PUBLIC_LINK directly (Jim's own
// newly-enabled public link) rather than the web sign-up — Jim's whole
// reason for this batch was getting more real TestFlight installs, and the
// dialog's body text now says so plainly, including the one TestFlight
// prerequisite worth mentioning (installing the free TestFlight app
// itself). Android goes to /android (the existing direct-APK instructions
// page) instead of straight to web sign-up, for the same reason. Desktop/
// unrecognized keeps the original /login?intent=signup — there's no
// separate native app for that case, the website (and its own PWA install
// prompt once signed in) already is the product there.
//
// Jim also asked whether a *separate email* should walk Apple users through
// the TestFlight prerequisite — deliberately not built. Apple's own public
// join link already detects whether TestFlight is installed and walks a
// visitor through installing it (redirects to the App Store, then back into
// TestFlight) with no help needed from us; an email would only repeat that
// explanation before the person has even tapped the link. The one thing
// actually worth saying — "you'll need the free TestFlight app" — is said
// right here, inline, at the moment it's relevant, the same place this app
// already puts every other install explainer (see /android's own two-step
// instructions) rather than in a separate message to go read first. An
// email instead makes sense as a one-off recruiting tool for specific
// people Jim reaches out to directly (not organic landing-page visitors),
// which doesn't need app code — a template, if he wants one, not a feature.
export default function LandingPage({ errorMessage }: { errorMessage?: string | null }) {
  const [testingDialogOpen, setTestingDialogOpen] = useState(false)
  const [detectedPlatform, setDetectedPlatform] = useState<'ios' | 'android' | 'other'>('other')

  useEffect(() => {
    Promise.resolve().then(() => {
      setDetectedPlatform(isIOSDevice() ? 'ios' : isAndroidDevice() ? 'android' : 'other')
    })
  }, [])

  // A link to a section (e.g. /#text-messages, cited in the Twilio campaign)
  // can't be followed by the browser's own fragment jump: this page only
  // renders after app/page.tsx's session check, so the target doesn't exist
  // yet when the browser looks for it. Jump once it does.
  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (!id) return
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView())
  }, [])

  return (
    <div className="wyp-landing">
      <header className="topbar">
        <div className="wrap">
          <a className="brandmark" href="#top">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="16 8 212 200" width="42" height="40">
              <g>
                <path
                  d="M 52,22 H 156 A 24 24 0 0 1 180,46 V 138 A 24 24 0 0 1 156,162 H 86 L 44,198 L 52,162 A 24 24 0 0 1 28,138 V 46 A 24 24 0 0 1 52,22 Z"
                  fill="#FFFFFF"
                  stroke="#2A5FC8"
                  strokeWidth="11"
                  strokeLinejoin="round"
                />
                <rect x="52" y="46" width="104" height="11" rx="5.5" fill="#A7BCE8" />
                <rect x="52" y="70" width="104" height="11" rx="5.5" fill="#A7BCE8" />
                <rect x="52" y="94" width="76" height="11" rx="5.5" fill="#A7BCE8" />
                <rect x="52" y="118" width="58" height="11" rx="5.5" fill="#A7BCE8" />
                <polyline
                  points="104,122 140,158 210,52"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="40"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points="104,122 140,158 210,52"
                  fill="none"
                  stroke="#1A3A75"
                  strokeWidth="24"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            </svg>
            <span className="brand">
              <span className="word">Would You Please</span>
              <span className="tag">Tracking Requests and ToDos</span>
            </span>
          </a>
        </div>
      </header>

      <main id="top">
        {errorMessage && (
          <div className="noticeband" role="alert">
            <b>Sign-in link problem:</b> {errorMessage}
          </div>
        )}
        {/* Hero */}
        <section className="hero">
          <div className="wrap">
            <div className="hero-copy">
              <div className="hero-top">
                <div className="hero-lines">
                  <div className="hero-line">Send it.</div>
                  <div className="hero-line">Track it.</div>
                  <div className="hero-line">Get it Done.</div>
                </div>
                <div className="hero-btns">
                  <button type="button" className="btn-tint" onClick={() => setTestingDialogOpen(true)}>
                    Start Free Account
                  </button>
                  <Link className="btn-white" href="/login">Sign In</Link>
                </div>
              </div>
              <div className="h2">The simple way to ask anyone for anything — and actually see it through.</div>
              <div className="keyline">Achieve Very Efficient Task Delegation with Would You Please.</div>
              <div className="lede">
                Asks sent by email or chat get buried, forgotten, and lost in long threads.
                With Would You Please, every ask is turned into a structured, trackable
                request with a due date, a formal response, and a clear status — Open,
                Overdue, or Done — visible to both of you. Your personal ToDos live right
                alongside, on one dashboard.
              </div>
              <div className="reassure">
                No credit card needed for a very functional free version. Use it in your
                browser, as a native iOS app, or as a native Android app.
              </div>
            </div>

            {/* Hero illustration — hand-built SVG, not the AI placeholder photo;
                see design/marketing/WYP_landing_page.html's own header comment
                for why. A simplified, legible version of the app's own Main
                Screen, with floating callout badges echoing the owner's
                reference composition ("Send It" / "Track It" / "Get it Done"). */}
            <svg
              className="hero-art"
              viewBox="0 0 440 360"
              xmlns="http://www.w3.org/2000/svg"
              role="img"
              aria-label="A Would You Please dashboard showing tracked requests and their due dates"
            >
              {/* aria-hidden on this wrapping group (2026-10-21, owner-
                  reported QC finding) — role="img" on the <svg> above is
                  meant to present the whole thing as one opaque image with
                  the alt text as its only accessible content, but some
                  browser/screen-reader combinations still expose the
                  individual <text> elements inside as separately readable
                  nodes (confirmed in this app's own accessibility tree) —
                  narrating the mock dashboard data ("Prepare the June cash
                  flow report," etc.) as if it were real, right after
                  already reading the alt text. This group suppresses all
                  of it from assistive tech explicitly, rather than relying
                  on role="img" alone. */}
              <g aria-hidden="true">
              <circle cx="392" cy="46" r="30" fill="#ffffff" opacity=".08" />
              <circle cx="34" cy="300" r="46" fill="#ffffff" opacity=".07" />

              {/* dashboard card */}
              <rect x="46" y="34" width="330" height="272" rx="16" fill="#ffffff" />
              <rect x="46" y="34" width="330" height="40" rx="16" fill="#F6F7F9" />
              <rect x="46" y="58" width="330" height="16" fill="#F6F7F9" />
              <circle cx="64" cy="54" r="5" fill="#D8DEE7" />
              <circle cx="80" cy="54" r="5" fill="#D8DEE7" />
              <circle cx="96" cy="54" r="5" fill="#D8DEE7" />
              <text x="330" y="59" textAnchor="end" fontFamily="Inter, sans-serif" fontSize="12" fontWeight="800" fill="#2A5FC8">
                Would You Please
              </text>

              {/* section pills: Sent / Received / ToDos */}
              <rect x="62" y="84" width="70" height="20" rx="10" fill="#2A5FC8" />
              <text x="97" y="98" textAnchor="middle" fontFamily="Inter, sans-serif" fontSize="10" fontWeight="700" fill="#ffffff">
                Sent
              </text>
              <rect x="138" y="84" width="86" height="20" rx="10" fill="#E5ECF7" />
              <text x="181" y="98" textAnchor="middle" fontFamily="Inter, sans-serif" fontSize="10" fontWeight="700" fill="#5A6675">
                Received
              </text>
              <rect x="230" y="84" width="70" height="20" rx="10" fill="#E5ECF7" />
              <text x="265" y="98" textAnchor="middle" fontFamily="Inter, sans-serif" fontSize="10" fontWeight="700" fill="#5A6675">
                ToDos
              </text>

              {/* rows */}
              <g fontFamily="Inter, sans-serif">
                {/* row 1: open */}
                <rect x="62" y="118" width="298" height="1" fill="#E2E6EC" />
                <text x="62" y="140" fontSize="12" fontWeight="700" fill="#1F2933">Prepare the June cash flow report</text>
                <text x="360" y="140" textAnchor="end" fontSize="11" fontWeight="800" fill="#1F2933">08-17-26</text>

                {/* row 2: overdue (red) */}
                <rect x="62" y="152" width="298" height="1" fill="#E2E6EC" />
                <text x="62" y="174" fontSize="12" fontWeight="700" fill="#D32F2F">Hire referees for Valley Little League</text>
                <text x="360" y="174" textAnchor="end" fontSize="11" fontWeight="800" fill="#D32F2F">07-22-26</text>

                {/* row 3: open */}
                <rect x="62" y="186" width="298" height="1" fill="#E2E6EC" />
                <text x="62" y="208" fontSize="12" fontWeight="700" fill="#1F2933">Confirm the office lease renewal terms</text>
                <text x="360" y="208" textAnchor="end" fontSize="11" fontWeight="800" fill="#1F2933">08-19-26</text>

                {/* row 4: done (muted) */}
                <rect x="62" y="220" width="298" height="1" fill="#E2E6EC" />
                <text x="62" y="242" fontSize="12" fontWeight="600" fill="#5A6675">Renew the annual insurance policy</text>
                <text x="360" y="242" textAnchor="end" fontSize="11" fontWeight="600" fill="#5A6675">08-02-26</text>
              </g>

              {/* search/filter strip */}
              <rect x="62" y="258" width="298" height="26" rx="8" fill="#F6F7F9" />
              <circle cx="76" cy="271" r="5" fill="none" stroke="#7E8A9A" strokeWidth="2" />
              <line x1="80" y1="275" x2="85" y2="280" stroke="#7E8A9A" strokeWidth="2" strokeLinecap="round" />
              <text x="96" y="275" fontFamily="Inter, sans-serif" fontSize="10.5" fontWeight="600" fill="#8A93A0">
                Search requests and ToDos…
              </text>

              {/* floating badge: Send It */}
              <g transform="translate(2,178)">
                <rect width="118" height="34" rx="17" fill="#123B7A" />
                <path d="M14 17 L26 11 L23 17 L26 23 Z" fill="#ffffff" />
                <text x="40" y="21" fontFamily="Inter, sans-serif" fontSize="12" fontWeight="800" fill="#ffffff">Send It</text>
              </g>

              {/* floating badge: Done, with check. Widened to 200px (was 128px)
                  and given a #123B7A border, 2026-08-13 — see the mockup's own
                  comment on this group for the full owner-reported reasoning. */}
              <g transform="translate(216,264)">
                <rect width="200" height="48" rx="12" fill="#ffffff" stroke="#123B7A" strokeWidth="2" />
                <circle cx="24" cy="24" r="13" fill="#2A5FC8" />
                <path d="M18 24 L22 28 L31 18" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                <text x="44" y="21" fontFamily="Inter, sans-serif" fontSize="11" fontWeight="800" fill="#1F2933">Get it Done!</text>
                <text x="44" y="35" fontFamily="Inter, sans-serif" fontSize="9.5" fontWeight="600" fill="#5A6675">Confirmed & closed out</text>
              </g>

              {/* floating badge: Track It. Given the same #123B7A border,
                  2026-08-13 — see the mockup's own comment on this group. */}
              <g transform="translate(302,4)">
                <rect width="120" height="32" rx="16" fill="#1C8FA0" stroke="#123B7A" strokeWidth="2" />
                <circle cx="18" cy="16" r="9" fill="none" stroke="#ffffff" strokeWidth="2" />
                <line x1="18" y1="16" x2="18" y2="11" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
                <line x1="18" y1="16" x2="22" y2="18" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
                <text x="34" y="20" fontFamily="Inter, sans-serif" fontSize="12" fontWeight="800" fill="#ffffff">Track It</text>
              </g>
              </g>
            </svg>
          </div>
        </section>

        {/* Feature grid */}
        <section className="section">
          <div className="wrap">
            <div className="slabel">
              <span className="t">Everything you need to follow through</span>
              <span className="badge free">Free</span>
            </div>
            <div className="grid">
              <div className="card">
                <div className="ct">Trackable Requests</div>
                <div className="cb">Send a request to any contact with a due date. Status and overdue alerts keep it on the radar. Convert any Request into a ToDo in two taps.</div>
              </div>
              <div className="card">
                <div className="ct">Formal Responses</div>
                <div className="cb">Recipients reply with answers. A timestamped Done confirmation closes the loop — no more “did you get to it?”</div>
              </div>
              <div className="card hi">
                <div className="ct">Add to Calendar</div>
                <div className="cb">Every request a recipient receives drops onto their calendar in one tap — the due date never gets lost.</div>
              </div>
              <div className="card">
                <div className="ct">ToDos with Priorities</div>
                <div className="cb">Track your own tasks as ASAP, SOON, or LATER, organized by category. Convert any ToDo into a Request in two taps.</div>
              </div>
              <div className="card">
                <div className="ct">Dialog Threads</div>
                <div className="cb">Questions, answers, and comments stay attached to the item itself — a clear, auditable record, never lost in chat.</div>
              </div>
              <div className="card">
                <div className="ct">One Dashboard & Search</div>
                <div className="cb">Sent, Received, and My ToDos on one screen — filter, sort, print, and search. Find anything by person, category, or date.</div>
              </div>
            </div>
          </div>
        </section>

        {/* Advanced Features — pulled out of the 3-up grid above and given
            its own row, 2026-08-28, Jim's own pasted mockup: repeating the
            subscription pricing at the bottom of the page was cluttered,
            and this card reads better on its own line than squeezed into
            the grid. Reuses the .cols grid (now 2fr/1fr, see landing.css)
            with only one child, so the card naturally lands at 2/3 width
            with the remaining 1/3 left blank — the same ratio the
            Subscription/Coming soon row below uses, no new CSS needed.
            Bullets still render from FREE_TIER_ADVANCED_FEATURES
            (SubscriptionPanels.tsx), same single-source-of-truth pattern
            SUBSCRIBER_FEATURES already uses. */}
        <section className="section">
          <div className="wrap">
            <div className="cols">
              <div className="card hi">
                <div className="ct">Advanced Features <span className="ct-note">(limited unless subscribed)</span></div>
                <div className="cb cb-list">
                  {FREE_TIER_ADVANCED_FEATURES.map((f) => (
                    <div key={f.title}><b>{f.title}</b> — {f.desc}</div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Who benefits — owner request, 2026-08-17. Placed directly before
            Subscription/Coming soon per his own instruction. Copy is his
            own, lightly tightened ("including for a wide range of" ->
            "across") to read more naturally — meaning and the deliberate
            "implied, not claimed" framing (categories of people the product
            could serve, not an assertion of who currently uses it) are
            unchanged; flagged for his review rather than silently kept as
            typed. */}
        <section className="section">
          <div className="wrap">
            <div className="slabel">
              <span className="t">Who benefits from Would You Please?</span>
            </div>
            <div className="benefits">
              Busy people who assign tasks — across business, professional, community, religious, government, and political organizations, as well as individuals.
            </div>
          </div>
        </section>

        {/* Text messages (2026-12-02) — the public call to action for SMS
            opt-in, added for Twilio's A2P 10DLC campaign review, which
            rejected the campaign for lacking a visible, end-user-initiated
            CTA on our own website. Anchor id lets the campaign cite
            wouldyouplease.com/#text-messages. Receiving by Text is a
            Subscriber feature (Profile), so the CTA says so. */}
        <section className="section" id="text-messages">
          <div className="wrap">
            <div className="slabel">
              <span className="t">Get your Requests and Reminders by text</span>
            </div>
            <div className="benefits">
              {'Create an account at wouldyouplease.com, open your '}
              <b>Profile</b>
              {', choose '}
              <b>Text</b>
              {' under “Overrides for Receiving Messages,” enter your mobile number, and check the box to agree. We text you once to confirm; reply '}
              <b>YES</b>
              {' to start. Receiving by text is a Subscriber feature.'}
            </div>
            <p className="smsfine">
              By opting in, you agree to receive text messages from Would You Please about your Requests and
              Reminders. Message frequency varies. Message and data rates may apply. Reply STOP to opt out,
              HELP for help. Consent is not a condition of purchase.{' '}
              <Link href="/terms">Terms of Service</Link> &middot; <Link href="/privacy">Privacy Policy</Link>
            </p>
          </div>
        </section>

        {/* Subscription / Coming soon — subscription bullets (2026-08-27)
            render from SubscriptionPanels.tsx's own SUBSCRIBER_FEATURES, the
            same canonical list Account Options and /account/subscription
            already use, so this panel can't drift out of sync with the real
            feature set/pricing again the way it had (still listing a flat
            $17.95/yr with no first-year-discount/renewal split, and still
            pitching Voice search under "Coming soon" after Voice dictation
            for Description/Dialog Text had already shipped as a live
            Subscriber feature). The standalone "Keep everything forever"
            bullet that used to be appended here after the shared list was
            removed 2026-10-08 — Jim's own revised SUBSCRIBER_FEATURES now
            includes a real "Data Retention" bullet of its own, making this
            page's separate copy a duplicate. */}
        <section className="section alt">
          <div className="wrap">
            <div className="cols">
              <div>
                <div className="slabel">
                  <span className="t">Subscription</span>
                  <span className="subline">20% Discount</span>
                  <span className="badge sub">$39 1st yr</span>
                  <span className="subline">or, $5 monthly</span>
                </div>
                <div className="lpanel sub">
                  <ul>
                    {SUBSCRIBER_FEATURES.map((f) => (
                      <li key={f.title}><b>{f.title}</b> — {f.desc}</li>
                    ))}
                  </ul>
                  {/* Comparison table, 2026-08-27 — Jim's own instruction:
                      the landing page gets this always visible, not gated
                      behind a view toggle like Account Options' own
                      BecomeSubscriberPitch ("that could just be added
                      instead of offering it as a button selection"). Same
                      shared SubscriberComparisonTable component, reused
                      verbatim — globals.css's own .comparetable/.promo-sub
                      rules aren't scoped to .wyp-landing, so no landing.css
                      duplicate is needed. */}
                  <div className="promo-sub" style={{ marginTop: 14 }}>
                    Free vs. Subscriber Comparison
                  </div>
                  <SubscriberComparisonTable />
                  <div className="note">Just $3.25 a month for your first year — a fraction of team tools. Renews at $49/yr. The free plan keeps a full year of history. A month-to-month subscription is available for $5. Prices do not include sales tax, which is added at checkout where applicable.</div>
                </div>
              </div>
              <div>
                <div className="slabel">
                  <span className="t">Coming soon</span>
                </div>
                <div className="lpanel soon">
                  <ul>
                    <li><b>Voice search</b> — dictate a search instead of typing it.</li>
                    <li><b>Native apps</b> — Android is in private testing now; iPhone and Windows are next, with push notifications planned for all three.</li>
                  </ul>
                  <div className="note">Start on the web today — your account, requests, and ToDos carry over automatically when new features and apps arrive.</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Final CTA — reworked 2026-08-28, Jim's own pasted mockup: repeating
            the subscription pricing here (already stated once, right above,
            in the Subscription panel) was redundant clutter — "It seems
            that repeating the subscription costs in that bottom element is
            not needed." Back to a single bold headline ("Start free today
            at wouldyouplease.com" — the site name reads fine here now that
            it's the *only* line, unlike the crowded 2026-08-17 version this
            supersedes) plus one smaller subtext line, no price block at
            all. Mirrors the wording docs/WYP onepager.html's own .ctabar
            never actually dropped (its .big/.sub pair was never migrated to
            the live page's old two-.lead-line treatment) — reusing that
            proven shape here closes the divergence rather than inventing a
            third wording. */}
        <section className="section">
          <div className="wrap">
            <div className="ctaband">
              <div>
                <div className="lead">Start free today at wouldyouplease.com</div>
                <div className="subtext">No download. No setup. Send your first request in under a minute.</div>
              </div>
              <button type="button" className="btn-white" onClick={() => setTestingDialogOpen(true)}>
                Start Free Account
              </button>
            </div>
          </div>
        </section>
      </main>

      {testingDialogOpen && (
        <>
          <div className="scrim" onClick={() => setTestingDialogOpen(false)} />
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="testing-dialog-title">
            <p className="modal-title" id="testing-dialog-title">Pre-Release Testing</p>
            <p className="promo-p" style={{ margin: '0 0 12px' }}>
              {detectedPlatform === 'ios' ? (
                <>
                  You&rsquo;re on an iPhone or iPad — continue below to install Would You Please
                  through Apple&rsquo;s free TestFlight beta-testing app. If you don&rsquo;t
                  already have TestFlight, the link will prompt you to install it first; once
                  Would You Please is installed, open it to create your Free Account and join as
                  a Pre-Release Tester.
                </>
              ) : detectedPlatform === 'android' ? (
                <>
                  You&rsquo;re on Android — continue below for the direct install file (Would You
                  Please isn&rsquo;t on the Google Play Store yet). Once it&rsquo;s installed,
                  open it to create your Free Account and join as a Pre-Release Tester.
                </>
              ) : (
                <>
                  Would You Please is currently in Pre-Release Testing, ahead of our full public
                  launch. Anyone can join — continue below to create your own Free Account, and
                  you&rsquo;ll automatically become a Pre-Release Tester, with the option to try
                  every Subscriber feature for free while you&rsquo;re testing.
                </>
              )}
            </p>
            <p className="promo-p" style={{ margin: '0 0 12px' }}>
              Already a Pre-Release Tester? <Link href="/login">Sign In</Link>
            </p>
            <div className="modalacts">
              <button type="button" className="btn-secondary" onClick={() => setTestingDialogOpen(false)}>
                Cancel
              </button>
              {detectedPlatform === 'ios' ? (
                <a
                  className="btn"
                  href={TESTFLIGHT_PUBLIC_LINK}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setTestingDialogOpen(false)}
                >
                  Continue
                </a>
              ) : (
                <Link
                  className="btn"
                  href={detectedPlatform === 'android' ? '/android' : '/login?intent=signup'}
                  onClick={() => setTestingDialogOpen(false)}
                >
                  Continue
                </Link>
              )}
            </div>
          </div>
        </>
      )}

      <footer>
        <div className="wrap">
          <span>© 2026 Would You Please</span>
          <span>wouldyouplease.com</span>
          <span><Link href="/terms">Terms of Service</Link></span>
          <span><Link href="/privacy">Privacy Policy</Link></span>
        </div>
      </footer>
    </div>
  )
}
