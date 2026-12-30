'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import WypHeader from '../components/WypHeader'
import BarnabyIcon from '../components/BarnabyIcon'
import IconButton from '../components/IconButton'
import '../privacy/privacy.css'

// Terms of Service — new route, 2026-12-02. Twilio's A2P 10DLC campaign
// review requires a page titled "Terms & Conditions" or "Terms of Service"
// that has an SMS Terms section, a "message and data rates may apply"
// disclosure, and the registered Brand name. Until now the only legal page
// was /privacy (titled "Terms and Privacy Policy"), which Twilio's checker
// won't accept for either role. Same layout and stylesheet as /privacy
// (prose content, no mockup, no RequireAuth). Written to describe the
// service accurately; not legal advice — a lawyer should review it.

function losAngelesYear(): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric' }).format(new Date())
}

export default function TermsOfServicePage() {
  const router = useRouter()
  return (
    <div className="wyp-privacy">
      <WypHeader />

      <div className="band">
        <BarnabyIcon
          state="neutral"
          line1="The formal terms behind using this app."
          line2="Worth a skim, especially the SMS section if you've turned on texting."
          screen="terms"
          size={56}
          placement="right"
        />
        <h1 className="glabel">Terms of Service</h1>
        <span className="bandcluster">
          <IconButton icon="close" word="Close" onClick={() => router.back()} />
        </span>
      </div>

      <div className="noticeband"><b>Note:</b> Effective December 27, 2026.</div>

      <div className="privacy-scroll">
      <main className="wrap">
        <p className="intro">
          These Terms of Service govern your use of Would You Please, the Request and ToDo
          tracking service operated by Would You Please, Inc. (&ldquo;Would You Please,&rdquo;
          &ldquo;we,&rdquo; &ldquo;us&rdquo;), including the website at wouldyouplease.com, the
          Would You Please apps, and the email and text messages we send. By using Would You
          Please, you agree to these terms and to our{' '}
          <Link href="/privacy">Privacy Policy</Link>.
        </p>

        <h2>The service</h2>
        <p>
          Would You Please lets you send Requests to your Contacts, track their responses and due
          dates, and keep personal ToDos. A person who receives a Request can respond through a
          secure link without creating an account.
        </p>

        <h2>Your account</h2>
        <p>
          You sign in with a code sent to your email address. You are responsible for activity on
          your account and for keeping access to your email secure. You may delete your account at
          any time from Account Options.
        </p>

        <h2>Acceptable use</h2>
        <ul>
          <li>Only add Contacts and send Requests to people you have a genuine reason to contact.</li>
          <li>Do not use Would You Please to send spam, harassment, or unlawful content.</li>
          <li>Only choose Text for a Contact who expects to hear from you. A Contact receives texts
            only after approving them on our consent page.</li>
          <li>Do not try to access another person&rsquo;s data or interfere with the service.</li>
        </ul>

        <h2>Your content</h2>
        <p>
          You keep ownership of the Requests, ToDos, Dialog entries, and Attachments you create.
          You give us permission to store, process, and deliver that content only as needed to
          operate the service for you and the people you share it with.
        </p>

        <h2>Data retention</h2>
        <p>
          We plan to delete Done Requests and ToDos automatically, along with their Dialog and
          Attachments: one year after they were marked Done for free accounts, and three years
          after Done by default for Subscribers, who can choose a different period, including
          never. Open and repeating items, Contacts, and your account itself are not deleted this
          way. This schedule is not in effect yet. Before it starts, and before anything is
          deleted, we will email you at least 30 days&rsquo; notice. See our{' '}
          <Link href="/privacy">Privacy Policy</Link> for more.
        </p>

        <h2>Subscriptions</h2>
        <p>
          Some features require a paid subscription. Prices, billing period, and renewal terms are
          shown before you subscribe. Subscriptions renew automatically until canceled; you can
          cancel at any time in Account Options, and your Subscriber features continue through the
          end of the period already paid for. Applicable sales tax is added at checkout.
        </p>

        <h2>SMS Terms</h2>
        <p>
          Would You Please sends text messages about Requests and Reminders to people who have
          agreed to receive them:
        </p>
        <ul>
          <li><b>Contacts</b> of a Would You Please user, after the Contact approves texting on
            our consent page. These messages tell you about Requests that user sends you, changes
            to them, and Reminders about their due dates.</li>
          <li><b>Would You Please account holders</b> who choose Text on their Profile, enter a
            mobile number, check the consent box, and reply YES to our confirmation text. These
            messages include Requests, Reminders, and ToDo Reminders &mdash; your own, and ones
            other Would You Please users send you.</li>
        </ul>
        <p>
          <b>Program name:</b> Would You Please. <b>Message frequency varies</b> with the Requests
          and Reminders involved. <b>Message and data rates may apply.</b> Consent to receive text
          messages is not a condition of any purchase.
        </p>
        <p>
          <b>To stop</b> text messages, reply <b>STOP</b> to any message; you will receive one
          message confirming you have been unsubscribed and no further texts after that. A Contact
          can also stop texts from the link in the approval email, and an account holder can
          change Profile back to email. <b>To start again</b>, reply <b>START</b> or <b>YES</b>.
          <b> For help</b>, reply <b>HELP</b> or email{' '}
          <a href="mailto:notifications@wouldyouplease.com">notifications@wouldyouplease.com</a>.
        </p>
        <p>
          Carriers are not liable for delayed or undelivered messages. We do not sell or share
          your SMS opt-in data or personal information with third parties for marketing purposes;
          see our <Link href="/privacy">Privacy Policy</Link>.
        </p>

        <h2>Availability and changes</h2>
        <p>
          We work to keep Would You Please available and reliable, but the service is provided
          &ldquo;as is&rdquo; without warranties of any kind. We may change or discontinue
          features, and we may update these terms; when we do, we will update the effective date
          above.
        </p>

        <h2>Limitation of liability</h2>
        <p>
          To the extent permitted by law, Would You Please, Inc. is not liable for indirect,
          incidental, or consequential damages, including missed deadlines, arising from use of the
          service.
        </p>

        <h2>Governing law</h2>
        <p>These terms are governed by the laws of the State of California.</p>

        <h2>Contact us</h2>
        <p>
          Questions about these terms? Email{' '}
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
