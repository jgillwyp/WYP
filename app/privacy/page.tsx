'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import WypHeader from '../components/WypHeader'
import BarnabyIcon from '../components/BarnabyIcon'
import IconButton from '../components/IconButton'
import './privacy.css'

// Privacy Policy — new route, 2026-09-01. Jim asked for a data privacy
// statement he could give to end users; offered a choice of a reviewable
// document vs. a live page, and he picked live. Built directly as plain
// prose content, not a Palette-1 "screen" — no design/screens mockup
// exists for this and none of the app's form/button component classes
// apply to a legal document, so the mockup-first rule doesn't fit here;
// see the decisions log's 2026-09-01 entry for the full reasoning. No
// RequireAuth — like the landing page and /login, this must be reachable
// by a signed-out visitor. Linked from the landing page's footer only for
// now; not yet linked from /login or the authenticated app's own Account
// screen, flagged as a lightweight follow-up if Jim wants it there too.
//
// Header/Close button (2026-09-02, owner request) — the page's own
// hand-built logo-lockup header + "Back to wouldyouplease.com" text link
// replaced with the actual shared WypHeader component every other screen
// uses. Close itself does NOT live in WypHeader's own action slot (that
// was the first draft) — Jim's follow-up wanted Close presented inside a
// grey-background .band/.glabel screen-title heading, "like the heading
// for Request Detail," specifically so it can't be misread as closing the
// whole app; an icon-style button sitting directly in the plain white
// header risked exactly that reading. So: WypHeader with no action, then
// a standard .band row ("Privacy Policy" / Close), same shared classes
// every other screen's title band uses. Close calls router.back() — this
// page is reached from several different places (the landing page's own
// footer, and the .subbanner-row Privacy button now on 9 different
// in-app screens), so there's no single fixed "return to" destination the
// way Contacts' own Close (-> '/') has; back() is this codebase's own
// established convention for exactly that situation (Request/ToDo/Contact
// Detail all do the same, see CLAUDE.md's Known gaps). This made the page
// a client component for the first time (WypHeader/useRouter both need
// it) — no other behavior on the page depends on that.
//
// Effective-date note (2026-09-02, same request) — moved out of a small
// grey caption line under an <h1> (now gone, see below) into a
// .noticeband, the same light-blue "Note: ..." treatment Request Detail
// uses for its own "The Request Recipient is notified of changes." The
// title itself moved into the new .band's own <h1 className="glabel">
// (kept as a real h1 — unlike the app's transient UI screens, this is a
// real content page and benefits from a proper heading for
// accessibility/SEO; .glabel is a plain class rule, so it renders
// identically on an h1 as it does on the span every other screen uses).
//
// Fixed header, scrolling body (2026-09-02, same-day follow-up,
// owner-reported) — the header/.band/.noticeband above used to scroll away
// with the rest of the page, so reaching Close required scrolling all the
// way back to the top first, unlike every other screen (.scroll,
// globals.css). Wrapped <main>+<footer> in a new .privacy-scroll div
// (privacy.css) so only that region scrolls; .wyp-privacy itself became a
// 100vh/100dvh flex column so the header/band/notice stay fixed above it —
// this page can't reuse .frame-none/.app/.scroll directly (those cap width
// at 480px, wrong for this wide reading-width page), so the same
// fixed-header mechanism is reproduced at its own scale instead.
//
// Content reflects this app's actual current practices as built, not
// generic boilerplate — see each section for specifics (Supabase, Vercel,
// Hostinger, the Office Online viewer, the browser's own Voice Dictation
// engine). Two things are explicitly NOT overstated: no real payment
// processor is live yet (Subscribed? is a testing-only toggle today), and
// the free-tier one-year retention model described in the PRD is not yet
// enforced by an automated deletion job — both are worded as current
// state, not aspirational claims. This is informational content, not
// legal advice — Jim (or a lawyer he engages) should review before
// treating this as a substitute for professional legal review, especially
// if WYP's user base later includes residents of jurisdictions with their
// own specific disclosure requirements (e.g. GDPR, CCPA).
//
// Account deletion (2026-11-16) — the Data retention and Your choices
// sections now describe the real in-app Delete My Account control
// (AccountForm.tsx, app/api/account/delete/route.ts) rather than
// "contact us," which was the only path before this. Built to satisfy
// Apple App Store Review Guideline 5.1.1(v) ahead of TestFlight External
// Testing, not driven by this policy page itself.
//
// Private Testing free trial + account-notice email (2026-11-16, same
// day, migration 098) — opening signup for Apple's reviewer (so they can
// use their own real email instead of a shared mailbox) also meant new
// signups now get a real, time-limited free trial of every Subscriber
// feature. Jim asked directly whether sending an account-notice email
// about that trial ending is already covered by this policy's own
// wording — it wasn't explicitly; "How we use your information"'s
// transactional-email bullet now names account/service notices
// explicitly, including the 30-day close notice this trial is committed
// to (see AdminTrialCloseForm.tsx / schedule_trial_close()).

// Copyright-line year (2026-09-02, owner request) — computed live in
// America/Los_Angeles rather than hardcoded, so the footer's "© YYYY"
// never goes stale. Duplicated here rather than imported, matching this
// codebase's own small-helper convention (the same function is already
// duplicated per file across the 9 .subbanner-row screens).
function losAngelesYear(): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric' }).format(new Date())
}

export default function PrivacyPolicyPage() {
  const router = useRouter()
  return (
    <div className="wyp-privacy">
      <WypHeader />

      <div className="band">
        <BarnabyIcon
          state="neutral"
          line1="The straight story on what this app collects, and why."
          line2="Not legal terminology — just a plain-language account of our own practices."
          screen="privacy"
          size={56}
          placement="right"
        />
        <h1 className="glabel">Privacy Policy</h1>
        <span className="bandcluster">
          <IconButton icon="close" word="Close" onClick={() => router.back()} />
        </span>
      </div>

      <div className="noticeband"><b>Note:</b> Effective September 1, 2026.</div>

      <div className="privacy-scroll">
      <main className="wrap">
        <p className="intro">
          Would You Please, Inc. (&ldquo;Would You Please,&rdquo; &ldquo;WYP,&rdquo; &ldquo;we,&rdquo;
          &ldquo;us&rdquo;) helps people track Requests they send to others and personal ToDos, with
          a formal response and a due date for each. This page explains what information we
          collect, how we use it, who we share it with, and the choices you have. Use of Would You
          Please is also governed by our <Link href="/terms">Terms of Service</Link>.
        </p>

        <h2>Information we collect</h2>
        <p>When you create a Would You Please account, we collect:</p>
        <ul>
          <li><b>Your email address</b> — used to sign you in. We use passwordless &ldquo;magic
            link&rdquo; sign-in; we never ask for or store a password.</li>
          <li><b>Your display name and time zone</b> — shown to people you send Requests to, and
            used to schedule Reminder emails at the right local time.</li>
          <li><b>Contacts you add</b> — the name, email address, phone number, and any notes you
            enter for people you plan to send Requests to.</li>
          <li><b>Requests, ToDos, and Dialog entries</b> — the descriptions, due dates,
            categories, priorities, and Question/Answer/Comment threads you and your Request
            recipients create.</li>
          <li><b>Attachments</b> — files you or a recipient upload to a Request, Response, or
            ToDo (subject to a storage limit that depends on your account tier).</li>
          <li><b>Your notification and display preferences</b> — settings like which Reminder
            emails you want, whether Due/Done times are shown, and similar in-app choices.</li>
          <li><b>How you want to be reached</b> — your Profile&rsquo;s choice of email, text, or
            device notification for Requests and Reminders, and, if you choose text, your mobile
            phone number and the date you confirmed it.</li>
          <li><b>Email addresses you used before</b> — if you change your account&rsquo;s email
            address on your Profile, we keep the old address so Requests sent to it still appear
            in your Received list. If someone else later creates an account with that address,
            it stops counting for you, except for Requests sent before then.</li>
        </ul>
        <p>
          If someone sends you a Request by email, you can respond through a secure, one-time
          link <b>without creating an account</b>. In that case we only handle the Request
          information the sender already entered (including your name, email, or phone number as
          a Contact they added) and whatever response, Dialog entry, or attachment you choose to
          submit through that link.
        </p>

        <h2>How we use your information</h2>
        <ul>
          <li>To operate the core product — creating, tracking, and displaying your Requests,
            ToDos, Dialog threads, and Attachments, and enforcing that each account can only see
            its own data.</li>
          <li>To send you transactional and account-service email: sign-in links, a notification
            when someone sends you a Request, the Reminder emails you&rsquo;ve chosen (day-before,
            day-of, and/or day-after a due date, or minutes before a due time), and notices about your own account or changes to
            the service &mdash; for example, if you joined during a free Pre-Release Testing period,
            an advance notice (at least 30 days) before that period ends.</li>
          <li>To run scheduled background checks (roughly hourly) that look for Requests and
            ToDos coming due or overdue, so the Reminder emails above can go out automatically.</li>
          <li>To maintain the security of the service — for example, restricting access to
            attachments and Dialog entries to the people who are actually part of that Request.</li>
        </ul>
        <p>
          We do not sell or share your SMS opt-in data or personal information with third parties
          for marketing purposes. We do not use your Requests, ToDos, or
          Dialog content to train any third-party AI model.
        </p>

        <h2>Who we share information with</h2>
        <p>
          We use a small number of service providers to operate Would You Please. Each only
          receives the information it needs to do its job:
        </p>
        <ul>
          <li><b>Supabase</b> — our database, authentication, and private file storage provider.
            Nearly all of the information described above is stored here.</li>
          <li><b>Vercel</b> — hosts the application and runs our scheduled Reminder-checking
            jobs.</li>
          <li><b>Hostinger</b> — delivers our outbound email (sign-in links, notifications, and
            Reminders) on our behalf.</li>
          <li><b>Microsoft Office Online Viewer</b> — used only if you choose to open a Word,
            Excel, or PowerPoint attachment; a temporary, expiring link to that specific file is
            sent to Microsoft&rsquo;s servers so it can be previewed in your browser.</li>
          <li><b>Your browser&rsquo;s built-in speech recognition</b> — if you use the optional
            Voice Dictation feature, your browser (not Would You Please) processes the audio using
            its own speech-to-text service; we only ever receive the resulting text.</li>
          <li><b>Twilio</b> — used only if you have approved receiving text messages, either from a
            Would You Please user who added you as a Contact or for your own account on your
            Profile; delivers and receives SMS messages on our behalf.</li>
          <li><b>Apple Push Notification service and Google Firebase Cloud Messaging</b> — used
            only if you choose Device Notification on your Profile and use the installed Would You
            Please app; they deliver those notifications to your phone. A notification contains a
            Request&apos;s or Reminder&apos;s description and due date, and your phone&apos;s own
            notification settings control whether and how it appears.</li>
        </ul>
        <div className="note">
          We do not currently use any advertising network or third-party tracking or analytics
          service. Free accounts will eventually see an ad-supported placement as part of our
          business model, but no advertising partner is connected today.
        </div>
        <p>
          <b>SMS Consent and Data Sharing:</b> No mobile information will be shared with
          third parties/affiliates for marketing/promotional purposes. All the above categories
          exclude text messaging originator opt-in data and consent; this information will not be
          shared with any third parties.
        </p>

        <h2>Payments</h2>
        <p>
          Would You Please is currently free to use while in Pre-Release Testing. We have not yet
          launched paid subscriptions or connected a payment processor, so we do not collect or
          store any billing or payment card information today. This policy will be updated with
          the relevant details before that changes.
        </p>

        <h2>Data retention</h2>
        <p>
          We retain your account information for as long as your account is active. We plan to
          delete completed (Done) Requests and ToDos automatically, along with their Dialog and
          Attachments: for free accounts, one year after they were marked Done; for subscribers,
          three years after Done by default, or a different period the subscriber chooses,
          including never. Items that are not yet Done, items set to repeat, your Contacts, and
          your account itself are not deleted this way. This is not in effect yet; until it is,
          free and paid accounts are retained on the same basis. Before it starts, and before any
          item is deleted, we will email you at least 30 days in advance. You can
          delete individual Contacts, Requests, ToDos, and Attachments yourself at any time within
          the app, and you can delete your entire account yourself from within the app (Account
          Options &rarr; Delete My Account) &mdash; you do not need to contact us to do this.
        </p>

        <h2>Security</h2>
        <p>
          Your data is protected by database-level access rules that restrict every account to
          its own information. Recipients who respond without an account use a secure, revocable
          link rather than open access to any data. Attachments are stored in a private location,
          not a publicly browsable one. The site is served over an encrypted (HTTPS) connection.
          No method of storage or transmission is 100% secure, but we work to protect your
          information using industry-standard practices.
        </p>

        <h2>Cookies and local storage</h2>
        <p>
          We do not use third-party advertising or tracking cookies. We use your browser&rsquo;s
          own local storage only for your convenience &mdash; for example, remembering a
          &ldquo;Keep me signed in&rdquo; preference, your last-used sign-in email, and filter or
          sort choices on your own device. This information stays on your device and is not sent
          to us or any third party.
        </p>

        <h2>Children&rsquo;s privacy</h2>
        <p>
          Would You Please is not directed to children, and we do not knowingly collect
          information from children under 13. If you believe a child has provided us with
          personal information, please contact us and we will remove it.
        </p>

        <h2>Your choices</h2>
        <p>
          You can review, edit, or delete your Contacts, Requests, ToDos, Dialog entries, and
          Attachments at any time from within the app, and you can delete your entire account
          yourself from within the app (Account Options &rarr; Delete My Account). To request a
          copy of your data, or ask us to remove a Contact&rsquo;s information you no longer have
          a use for, email us at the address below.
        </p>

        <h2>Changes to this policy</h2>
        <p>
          We may update this policy as the product changes. We&rsquo;ll update the effective date
          above when we do.
        </p>

        <h2>Contact us</h2>
        <p>
          Questions about this policy or your data? Email{' '}
          <a href="mailto:notifications@wouldyouplease.com">notifications@wouldyouplease.com</a>.
        </p>
      </main>

      <footer className="pfoot">
        <div className="wrap">
          <span>{`© ${losAngelesYear()} Would You Please, Inc. All rights reserved.`}</span>
          <span>wouldyouplease.com</span>
        </div>
      </footer>
      </div>
    </div>
  )
}
