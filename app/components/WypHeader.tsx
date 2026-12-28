import Link from 'next/link'
import WypLogo from './WypLogo'

/**
 * Header band (§6.8) — logo lockup + wordmark + tagline.
 * Shared by every screen. Blue band, white lettering (2026-12-27, matching
 * the app icon); the mark itself is WypLogo, shared with LandingPage.
 *
 * `action` is an optional right-aligned slot (2026-08-07) — e.g. the Print
 * icon on Create Request / Respond to Request. It used to live in the band
 * cluster next to Send/Cancel, but crowded those buttons and wrapped the
 * screen title on narrow Android widths. The header has the room; Main
 * Screen's Log Out moved the opposite direction (out of its header) for the
 * same underlying reason — see that screen's mockup for the sibling fix.
 *
 * The logo links to '/' (2026-11-12) — Main Screen when signed in, the
 * public landing page otherwise. No confirm-before-leaving dialog, even on
 * a screen with real unsaved staged data (Create Request's Dialog/
 * Attachments, etc.) — matches this app's own established precedent that
 * Close/Cancel always navigates immediately with no confirmation anywhere
 * else in the app (the dynamic Close-vs-Cancel label exists instead of a
 * confirm step, not alongside one).
 */
export default function WypHeader({ action }: { action?: React.ReactNode }) {
  return (
    <div className="hdr">
      <Link href="/" className="logo" aria-label="Would You Please — go to Main Screen">
        <WypLogo />
      </Link>
      <span className="brand">
        <span className="word">Would You Please</span>
        <span className="tag">Tracking Requests and ToDos</span>
      </span>
      {action}
    </div>
  )
}
