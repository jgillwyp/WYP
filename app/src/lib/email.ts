/**
 * PRD §7.3 "Notification Email Templates" (v12.9) — subject/body rendering
 * for the Initial Request email and its day-before Reminder, plus the
 * Tight-window rule that governs both. Week 5 Priority 1 (see
 * docs/WYP_Week5_Plan.md and the 2026-08-12 decisions log entry).
 *
 * This module is pure and isomorphic — no env var access, no network call,
 * safe to import from a client component (for the Tight-window advisory UI)
 * or a server Route Handler (for the actual send). The Resend API call
 * itself, which needs RESEND_API_KEY, lives only in
 * app/api/email/send-request/route.ts — a server-only boundary, same
 * reasoning CLAUDE.md already gives for keeping service_role out of the
 * browser, applied to a secret API key instead.
 *
 * Reuses app/src/lib/ics.ts's buildIcsContent for the .ics attachment
 * (PRD: "Carries the same .ics attachment as the Calendar (.ics) attachment
 * requirement above") rather than duplicating that RFC 5545 logic a third
 * time — see the route handler.
 */

// ----------------------------------------------------------------------------
// Reminder eligibility (PRD §7.3, revised 2026-08-15) — supersedes the
// original "less than 24 hours between Send and Due" Tight-window rule
// (isTightWindow/TIGHT_WINDOW_HOURS, now removed). The PRD's own text had
// already flagged that 24-hour figure as "a proposed default, not yet
// confirmed against a specific requirement"; the owner's replacement is
// simpler and calendar-based rather than clock-precise: "trying to hit a
// precisely 24-hour preceding time to a Request Due is not necessary — a
// day-before would suffice... if a Request is set for the next day, no
// reminder is needed." Extended one step further at the owner's own
// instruction (the Reminder checkbox should grey out until there's a real
// day-before day available to send on): a Reminder is only possible when
// the Due Date is MORE than two calendar days out — i.e. Due Date <= the
// day after tomorrow is ineligible, Due Date >= three days from now is
// eligible. Pure calendar-day arithmetic (both dates truncated to local
// midnight), not hours — a Request due at 11:59 PM three days out is exactly
// as eligible as one due at 12:01 AM the same calendar day.
//
// ICS_DEFAULT_DUE_TIME is no longer needed here — Due Time never enters this
// calculation at all, per the owner's own "the wording... could be used for
// requests either without a Due Time or if there was a Due Time set."
// ----------------------------------------------------------------------------
export const MIN_DAYS_FOR_REMINDER = 3

export function isReminderEligible(dueDate: string | null, now: Date = new Date()): boolean {
  if (!dueDate) return false
  const [y, m, d] = dueDate.slice(0, 10).split('-').map(Number)
  const due = new Date(y, m - 1, d)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const daysUntilDue = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
  return daysUntilDue >= MIN_DAYS_FOR_REMINDER
}

// Added 2026-08-22 — owner: on Create Request/Request Detail, the "morning
// before" Reminder checkbox shouldn't need a Contact selected first (only to
// know the recipient's time zone) if the Due Date already has a wide enough
// margin that a time-zone shift can't push it out of eligibility either way.
// One day of buffer past MIN_DAYS_FOR_REMINDER's own 3-day floor comfortably
// absorbs any real-world zone difference (at most a calendar day). Below
// this threshold, Contact is still required — close to the floor, a zone
// shift really could flip eligibility, so the UI keeps asking for it.
export const MIN_DAYS_TO_SKIP_CONTACT_CHECK = 4

export function hasAmpleReminderLeadTime(dueDate: string | null, now: Date = new Date()): boolean {
  if (!dueDate) return false
  const [y, m, d] = dueDate.slice(0, 10).split('-').map(Number)
  const due = new Date(y, m - 1, d)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const daysUntilDue = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
  return daysUntilDue >= MIN_DAYS_TO_SKIP_CONTACT_CHECK
}

// ----------------------------------------------------------------------------
// Branded HTML wrapper (2026-08-22, owner request) — every HTML email body
// this module builds gets passed through wrapEmailHtml() before being sent,
// so the logo/colors live in one place rather than six. Table-based layout,
// every rule inline — no <style> block, no flexbox/grid, since Outlook
// desktop's Word rendering engine ignores both; this is the same
// lowest-common-denominator approach every transactional-email guide
// recommends. Logo is a PNG (public/email/wyp-logo-horizontal-dark.png,
// rasterized from the canonical wyp_logo_horizontal_dark_bg.svg asset
// source at 3.7x its 220px display width for retina sharpness, same
// rasterize-high-display-small pattern already used for the PWA icons,
// public/icons/icon-source.svg -> icon-192.png/icon-512.png) — SVG isn't
// reliably supported in an email <img> (Outlook desktop doesn't render it
// at all), so this follows the same PNG-fallback convention.
//
// Confirmed with the owner: brand-blue header band with the logo's white/
// light-blue "dark background" variant reversed out of it, not a white
// header with the outlined variant — see the decisions log for the
// rejected alternative.
//
// siteUrl is required on every field type from here down (added to
// TodoReminderEmailFields and the two digest builders' own signatures,
// neither of which needed it before this batch) purely to build the
// absolute logo URL — email clients don't resolve a relative image path.
//
// Revised 2026-08-22, same day, from the owner's own screenshots of the
// first version rendered in Outlook Web and Gmail: (1) card widened from
// 600px to 1200px and left-aligned rather than centered — the owner's own
// call, a deliberate departure from the 600px-safe-width convention most
// transactional-email guides recommend, since he wanted more breathing
// room than a centered 600px card gives on a wide reading pane. (2) The
// body area's background is now Strip (--strip, #E5ECF7, the same token
// the live app uses for Row Tint/optional-field backgrounds) instead of
// plain white, with the Request/ToDo Description itself highlighted in a
// white box (buildDescriptionBox()) so it visually pops against the
// Strip backdrop — same white-vs-tint contrast language the app's own UI
// already uses. (3) The closing "New to Would You Please?" line is now a
// standalone, larger, Blue-Pressed-colored (--blue-pressed, #1E4AA0)
// question, with its own emailButton() below reading "Learn more or set
// up a free account" — previously a single small inline sentence with an
// embedded text link.
// ----------------------------------------------------------------------------
const EMAIL_BRAND_BLUE = '#2A5FC8'
const EMAIL_BLUE_PRESSED = '#1E4AA0'
const EMAIL_STRIP = '#E5ECF7'
const EMAIL_INK = '#1F2933'
// Switched from the white-reversed "dark_bg" logo variant to the brand-blue/
// navy "light_bg" variant, 2026-08-22, per Jim's own clarification: the
// header band itself is now Strip-colored (matching the rest of the card),
// not brand-blue, so the logo needs the counterpart asset meant for a light
// background — see wyp_assets_source.md's own `wyp_logo_horizontal_light_
// bg.svg` entry (Project knowledge base), copied into public/email/ the
// same way the dark variant was.
//
// This copy of the wordmark diverges from the canonical asset in two ways,
// both scoped to public/email/wyp-logo-horizontal-light.svg only — not
// proposed as a change to wyp_assets_source.md or the live app's own header
// (LandingPage.tsx), which render it as real vector SVG rather than a fixed-
// resolution raster and may not have the same problem:
//   1. Wordmark font-weight 800 -> 700. Jim's own test, at increasing
//      display widths (220 -> 340 -> 480px), kept reading as "letters run
//      together" regardless of size — the tell that this was never a
//      resolution/blur problem sizing could fix, but Arial's synthetic-bold
//      rendering at weight 800 visually crowding adjacent glyphs once
//      rasterized. 700 reads as clearly separated letterforms at every size
//      tested.
//   2. viewBox/canvas widened 820x220 -> 900x220. Attempts to *loosen*
//      letter-spacing (from the canonical -0.5 up toward 0 or positive)
//      to fix the same symptom instead clipped the wordmark against the
//      right edge of the 820-wide canvas — this rasterizer (ImageMagick's
//      librsvg delegate) appears to apply letter-spacing values much more
//      aggressively than a browser would, so even a small positive value
//      pushed "Please" partly off-canvas. Left letter-spacing at 0 (safe,
//      predictable) and gave the wordmark 80 extra units of room instead —
//      the mark and text block's own coordinates are unchanged, only the
//      canvas got wider. Verified visually (Read tool) before finalizing,
//      not just by inspecting the SVG source.
// Cache-busted with a trailing ?v= — the path itself never changes across
// edits to the underlying PNG, and both Outlook's own image proxy (which
// fetches and caches external images server-side, keyed by URL) and some
// mobile mail clients hold onto that cached copy well past when the file on
// disk changed. Jim confirmed this exact symptom 2026-08-22: two of three
// fixes in one deploy showed correctly (no border, tighter spacing) while
// the third (wider tagline) kept showing the old, smaller version — since
// all three shipped in the same file, a stale deploy can't explain a partial
// result, but a stale cached image can. Bump the version number any time
// this PNG's pixel content changes; a new query string is a new cache key.
const EMAIL_LOGO_PATH = '/email/wyp-logo-horizontal-light.png?v=2'

// Root-caused 2026-08-22, from Jim's own Outlook Web screenshot showing a
// broken-image icon in the header band: wouldyouplease.com (the bare apex
// domain, no "www") 308-redirects to www.wouldyouplease.com at the Vercel
// domain-config level — confirmed directly by fetching the logo URL through
// both hosts. A clicked link (the "Click to respond" button, or the closing
// signup button) follows a redirect like this transparently in every mail
// client, but a hotlinked <img src> does not always survive one — Outlook
// Web's own image proxy is the one that visibly failed on it. NEXT_PUBLIC_
// SITE_URL is presumably set to the bare apex form, which every email in
// this module inherits as its own siteUrl. Rather than depend on Jim
// changing that env var (which would fix this but is a Vercel dashboard
// change outside this codebase), the logo URL specifically is normalized to
// the www host here — narrow enough that a local/preview siteUrl (localhost,
// a *.vercel.app preview) is untouched, since neither hostname matches.
function emailAssetUrl(siteUrl: string, path: string): string {
  try {
    const u = new URL(siteUrl)
    if (u.hostname === 'wouldyouplease.com') u.hostname = 'www.wouldyouplease.com'
    return `${u.origin}${path}`
  } catch {
    return `${siteUrl}${path}`
  }
}

function wrapEmailHtml(siteUrl: string, bodyHtml: string): string {
  const logoUrl = emailAssetUrl(siteUrl, EMAIL_LOGO_PATH)
  return [
    '<!DOCTYPE html>',
    '<html>',
    // <head>/format-detection meta added 2026-11-09 — owner-reported,
    // iPhone, the sign-in code's two-group display ("1234 5678"):
    // holding down on the code to copy it offered "Call" instead,
    // because iOS's own Data Detectors read a short digit run with a
    // space in it as a phone number. This is the standard, universally
    // supported way to tell iOS/Apple Mail's text system not to treat
    // *anything* in this email as a phone number, date, address, or
    // email address worth auto-linking — every other mail client simply
    // ignores a meta tag it doesn't recognize, so this is safe to apply
    // to every email this app sends, not just the sign-in code. See
    // signInCodeBox's own x-apple-data-detectors="false" below for a
    // second, Apple-Mail-specific belt-and-suspenders layer scoped to
    // the code itself.
    '<head><meta charset="utf-8"><meta name="format-detection" content="telephone=no, date=no, address=no, email=no"></head>',
    '<body style="margin:0; padding:0; background:#F4F5F7;">',
    // Outer wrapper padding removed and the card's own HTML width attribute
    // changed from a fixed "1200" to "100%", 2026-08-22, seventh same-day
    // follow-up — Jim's own phone screenshots: the 24px/12px outer padding
    // plus a fixed pixel width attribute meant several mobile mail apps
    // rendered the full 1200px-wide table at its literal size and shrank
    // the whole thing to fit the screen, leaving grey letterboxing down
    // both sides that ate roughly a third of the usable width. A fixed
    // HTML width attribute is what old desktop clients (Outlook's Word
    // engine) fall back to when they ignore CSS, but it's exactly what
    // defeats `max-width` on a client that *does* respect it — the
    // standard fluid-table fix is to keep the pixel cap in `style` only
    // and let the HTML attribute itself say "100%", so the table is
    // genuinely fluid up to 1200px rather than fixed-then-scaled.
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F5F7;"><tr><td align="left" style="padding:0;">',
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:1200px; width:100%; background:${EMAIL_STRIP}; border-radius:10px; overflow:hidden; font-family:Arial, Helvetica, sans-serif;">`,
    // Logo width history: 220 -> 340 -> 480 -> 300px, 2026-08-22, fourth
    // same-day follow-up. 480px was itself the overcorrection — Jim's next
    // test called it "larger than desired" and flagged too much vertical
    // space in the header. The real fix for "letters run together" turned
    // out not to be size at all (see EMAIL_LOGO_PATH's comment: the
    // wordmark's own font-weight was the actual cause), so once that was
    // fixed at the source, the display width could come back down — 300px
    // is comfortably smaller than either prior attempt.
    //
    // Header band switched from brand-blue to Strip, same day, third
    // follow-up — Jim's own clarification: the logo's background in his
    // reference mockup is the same Strip color already used for the rest
    // of the card, with the logo itself in its normal brand-blue/navy
    // "light background" coloring rather than the white-reversed "dark
    // background" variant. See EMAIL_LOGO_PATH's own comment above. Header
    // padding cut from 28px to 16px (top/bottom) in the same pass, to
    // directly address "too much vertical space" — the smaller logo alone
    // already reduces the header's height substantially, since it scales
    // with width, but the padding was worth trimming too.
    // Vertical gap between the logo and the button tightened, same
    // follow-up — header bottom padding 16px -> 8px, body top padding
    // 28px -> 8px (its bottom/side padding is untouched, so the rest of
    // the body's own spacing is unaffected).
    `<tr><td style="background:${EMAIL_STRIP}; padding:16px 24px 8px;"><img src="${logoUrl}" width="300" alt="Would You Please" style="display:block; border:0; outline:none; width:300px; max-width:100%; height:auto;"></td></tr>`,
    `<tr><td style="padding:8px 24px 28px; color:${EMAIL_INK}; font-size:15px; line-height:1.5;">`,
    bodyHtml,
    '</td></tr>',
    '</table>',
    '</td></tr></table>',
    '</body>',
    '</html>',
  ].join('\n')
}

// A single primary call-to-action rendered as a filled brand-blue button —
// every email here has exactly one (Click to respond, Open Request, Open
// ToDo, Click to confirm receipt, or the closing signup CTA); a digest's
// own per-row links stay plain text (a button per <li> in a list of
// several reads as visual noise, plain brand-blue link text doesn't). When
// Receipt Confirmation applies (2026-09-24, see offerReceiptConfirmation
// on RequestEmailBodyFields above), that one button carries two lines of
// text — emailButtonTwoLine below — rather than becoming a second,
// separately-linked button (collapsed to one 2026-10-08, see its own
// comment for why).
//
// emailButtonRaw takes inner HTML rather than plain text, so
// buildRequestEmailHtml can nest a de-emphasized <span> around the
// Requestor's own name inside the button (2026-08-22) without that name
// fighting the rest of the label for visual weight. emailButton is the
// plain-text convenience wrapper every other call site still uses.
// margin: 4px 8px 4px 0 (2026-09-25, owner-reported) — on a phone, the
// Receipt Confirmation button and the primary "Click to respond..." button
// (buildRequestEmailHtml, both inline-block) wrap onto separate lines with
// no gap between them, reading as one run-together block. Vertical margin
// here gives every button breathing room whether it wraps or not; the
// right margin doubles as the horizontal gap between two buttons sitting
// side by side, making the confirm button's own manual spacer span
// (previously the only source of horizontal spacing) redundant.
function emailButtonRaw(href: string, innerHtml: string): string {
  return `<a href="${href}" style="display:inline-block; background:${EMAIL_BRAND_BLUE}; color:#FFFFFF; text-decoration:none; font-weight:700; font-size:15px; padding:12px 22px; border-radius:8px; margin:4px 8px 4px 0; font-family:Arial, Helvetica, sans-serif;">${innerHtml}</a>`
}

function emailButton(href: string, text: string): string {
  return emailButtonRaw(href, text)
}

// Combined Receipt Confirmation button (2026-10-08) — collapses what was,
// 2026-09-24 through 2026-10-07, two separate side-by-side buttons (Click
// to confirm receipt + the usual Click to respond...) into one. Owner-
// reported concern: a recipient could click the second button without
// intending to confirm receipt and be "surprised" that it confirmed
// anyway (RequestResponseForm.tsx's own ?confirm=1 auto-confirm only ever
// fired off the first button's link, so that specific worry wasn't
// actually possible — but two buttons where only one says "confirm
// receipt" reads as confusing regardless of what each one technically
// does). One button now, always carrying ?confirm=1, with the primary
// instruction set larger/bold and the secondary one smaller/lighter
// beneath it — Jim's own mockup, matching this module's existing
// brand-blue button styling.
function emailButtonTwoLine(href: string, primaryHtml: string, secondaryHtml: string): string {
  return `<a href="${href}" style="display:inline-block; background:${EMAIL_BRAND_BLUE}; color:#FFFFFF; text-decoration:none; padding:12px 22px; border-radius:8px; margin:4px 8px 4px 0; font-family:Arial, Helvetica, sans-serif;"><span style="display:block; font-weight:700; font-size:17px;">${primaryHtml}</span><span style="display:block; font-weight:400; font-size:13px; margin-top:4px;">${secondaryHtml}</span></a>`
}

// Highlights the sender's own Description text in a white box against the
// Strip-colored body — the one piece of real user content in every email
// that includes it, so it's the one thing given its own visual weight.
function emailDescriptionBox(html: string): string {
  return `<div style="background:#FFFFFF; border-radius:8px; padding:14px 16px; margin:0 0 14px;">${html}</div>`
}

// Closing "New to Would You Please?" signup CTA — a standalone question in
// Blue Pressed, larger than body text, followed by its own button (not an
// inline text link) below it. Button text (2026-09-12, Jim's own wording,
// matching the capitalization style of the "Click to respond..." button
// above it — lowercase verbs, capitalized Request/ToDo entity nouns) states
// the concrete value prop directly ("send Requests & manage your ToDos")
// rather than the previous generic "Learn more or set up a free account,"
// for a quicker read of what's actually being offered.
export const SIGNUP_CTA_TEXT = 'Get a Free Account to: send Requests & manage your ToDos'

// Key-phrase line under "New to Would You Please?" (2026-11-26, Jim's own
// wording) — "free version available" rather than "free trial" so it never
// implies a cutoff period.
const SIGNUP_KEYLINE = 'Efficient task delegation, free version available.'

// Recipient account status (2026-10-03, owner-reported) — until now, this
// footer showed the signup pitch unconditionally, even to a Recipient who
// already has their own WYP account (e.g. a self-sent Request, or two
// people who both happen to be account holders). 'none' is the only status
// that shows the CTA; 'free'/'subscriber' show a short thank-you instead —
// both the caller's own job to determine via a real auth.users/profiles
// lookup (get_account_status_by_email, migration 076) before building the
// email, since this module itself has no database access (see the file
// header comment). Wording is Jim's own, verbatim.
export type RecipientAccountStatus = 'none' | 'free' | 'subscriber'

function accountStatusThankYou(status: 'free' | 'subscriber'): string {
  return status === 'subscriber'
    ? 'Thank you for being a Would You Please Subscriber.'
    : 'Thank you for being a Would You Please Free Account user.'
}

function emailSignupFooter(siteUrl: string, accountStatus: RecipientAccountStatus): string {
  if (accountStatus !== 'none') {
    return `<p style="margin:18px 0 0; color:${EMAIL_BLUE_PRESSED};">${accountStatusThankYou(accountStatus)}</p>`
  }
  return [
    `<p style="margin:18px 0 8px; font-size:17px; font-weight:700; color:${EMAIL_BLUE_PRESSED};">New to Would You Please?</p>`,
    `<p style="margin:0 0 10px;">${SIGNUP_KEYLINE}</p>`,
    `<p style="margin:0;">${emailButton(siteUrl, SIGNUP_CTA_TEXT)}</p>`,
  ].join('\n')
}

// Plain-text mirror of emailSignupFooter above — same call sites
// (buildRequestEmailText, buildReminderNoticeText), same wording, minus
// SIGNUP_CTA_TEXT's own internal colon (a button's line break, not a
// sentence), so the trailing colon before the URL reads as the only one.
function textSignupFooterLines(siteUrl: string, accountStatus: RecipientAccountStatus): string[] {
  if (accountStatus !== 'none') return [accountStatusThankYou(accountStatus)]
  return [`New to Would You Please? ${SIGNUP_KEYLINE}`, `${SIGNUP_CTA_TEXT.replace(':', '')}:`, siteUrl]
}

// ----------------------------------------------------------------------------
// Formatting — MM-DD-YY / 12-hour time, matching the app-wide formatMDY /
// formatTime12h convention already duplicated per-component elsewhere
// (RequestDetailForm.tsx, RequestResponseForm.tsx, ...). This module is
// itself the shared home for email rendering, so there's exactly one copy
// here rather than a second duplication.
// ----------------------------------------------------------------------------
function formatMDY(value: string): string {
  const [y, m, d] = value.slice(0, 10).split('-')
  return `${m}-${d}-${y.slice(2)}`
}

function formatTime12h(value: string): string {
  const [hStr, mStr] = value.split(':')
  let h = parseInt(hStr, 10)
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12
  if (h === 0) h = 12
  return `${h}:${mStr} ${ampm}`
}

// ----------------------------------------------------------------------------
// Subject — PRD: "A Would You Please Request from <sender Display Name>,
// Due: <Due Date>[ <Due Time>]" — the "from <name>" clause is omitted when
// the sender has no Display Name on file, "matching the existing .ics
// description fallback" (buildIcsDescription in ics.ts). Reminder: identical
// subject, prefixed "REMINDER: ".
// ----------------------------------------------------------------------------
// 'reminder_day_of' added 2026-08-22 (owner's own follow-up to the itemized-
// docx batch) — the third Reminders-until-Done checkbox, "Day of." Reuses
// this same subject builder and the same buildRequestEmailHtml/Text body
// as 'reminder' (the day-before Reminder) — only the subject prefix differs
// ("DUE TODAY:" rather than "REMINDER:"), since "reminder" as a prefix on
// an email arriving the same morning something is due reads as ambiguous
// about how much runway is left; "DUE TODAY" doesn't.
// 'updated' added 2026-09-02 (owner request, with his own mocked-up email
// screenshot) — sent to the Recipient whenever the owner edits an existing
// Request via Request Detail. Reuses this same subject builder/prefix
// convention rather than a separate function, matching 'reminder'/
// 'reminder_day_of''s own precedent.
export function buildRequestEmailSubject(
  kind: 'initial' | 'reminder' | 'reminder_day_of' | 'updated',
  ownerName: string | null,
  dueDate: string,
  dueTime: string | null
): string {
  const from = ownerName ? ` from ${ownerName}` : ''
  const due = formatMDY(dueDate) + (dueTime && dueTime.trim() !== '' ? ` ${formatTime12h(dueTime)}` : '')
  const base = `A Would You Please Request${from}, Due: ${due}`
  if (kind === 'reminder') return `REMINDER: ${base}`
  if (kind === 'reminder_day_of') return `DUE TODAY: ${base}`
  if (kind === 'updated') return `UPDATED: ${base}`
  return base
}

// ----------------------------------------------------------------------------
// Body — redesigned 2026-08-16 (owner request), replacing the original PRD
// §7.3 plain-text layout. Owner: showing the bare response link was meant to
// build confidence the recipient wasn't being sent somewhere untrusted, but
// with the link sitting at the very end of the Request Description (the old
// layout), a mobile mail app's own calendar-event preview — which truncates
// a long description with an ellipsis — could hide the link entirely,
// leaving the recipient unaware a link was ever offered. New order,
// corrected same day per the owner's own follow-up (his first example had
// Description before the link; he then asked for the two reversed so the
// link is the very first thing in the body): the call-to-action link
// ("Click to respond or mark as completed") first, then the Description,
// then the conditional Reminder note, then one combined note about
// attachments/Dialog, then a closing "New to Would You Please?" signup
// link. The link text itself is now a real HTML anchor (see
// buildRequestEmailHtml) rather than a bare URL the recipient has to trust
// on sight — a clickable, labeled link plus the existing Reply-To (set to
// the sender's own account email, not a spoofed From) already gives more
// confidence than pasting the raw URL ever did.
//
// Closing link destination changed from /login to the bare site root
// (fields.siteUrl, no path) — owner's own example uses "WYP URL, currently
// https://wyp-three.vercel.app" verbatim. The original 2026-08-11 reasoning
// for linking straight to /login predates the real marketing landing page
// (LandingPage.tsx, shipped 2026-08-13) — the root URL now serves a proper
// sales-first page with its own Start Free Account / Sign In CTAs, so
// sending a new recipient there first is no longer a dead end the way it
// would have been when /login was the only thing living at "/".
// ----------------------------------------------------------------------------
// Change-notification fields (2026-09-02, owner request, with his own
// mocked-up email screenshot — "I think all changes warrant an email to the
// other party... We don't currently need an option not to send an email.")
// — every edit to an existing Request's tracked fields, or an added Dialog
// entry/Attachment, sends an "UPDATED:" email to the other party (owner
// edits -> Recipient; Recipient edits -> owner). CHANGED_FIELD_LABELS is the
// one canonical vocabulary both the owner-to-Recipient and Recipient-to-
// owner email builders below draw from, and the one allow-list the two API
// routes validate a client-supplied field list against before it can appear
// in an email sent to a third party — a client can only ever request one of
// these fixed labels, never arbitrary text. Deliberately excludes the
// Reminders-until-Done checkboxes and Repeat (both a sender's own internal
// preference, not something the PRD's or Jim's own mockup described
// reporting) — flagged as a scoping call, not a literal instruction.
export const CHANGED_FIELD_LABELS = [
  'Due Date',
  'Due Time',
  'Description',
  // 'Category' removed 2026-12-07 — private to the sender (PRD §2.3), so a
  // Category change never notifies the recipient.
  'Done Date',
  'Done Time',
  'Dialog',
  'Attachments',
  // 2026-12-07 — the owner turned on Receipt Confirmation from Request
  // Detail's Features band; the email itself then carries the button.
  'Receipt Confirmation',
  // 2026-12-08 — the owner sent another confirmation request for one still
  // unanswered. Worded "requested again" wherever it's shown.
  'Receipt Confirmation Again',
] as const

// How a label reads in a text, a push or a list (2026-12-08).
export function changedFieldDisplay(f: string): string {
  return f === 'Receipt Confirmation Again' ? 'Receipt Confirmation requested again' : f
}
export type ChangedFieldLabel = (typeof CHANGED_FIELD_LABELS)[number]

export function sanitizeChangedFields(fields: unknown): ChangedFieldLabel[] {
  if (!Array.isArray(fields)) return []
  const allowed = new Set<string>(CHANGED_FIELD_LABELS)
  const seen = new Set<string>()
  const out: ChangedFieldLabel[] = []
  for (const f of fields) {
    if (typeof f !== 'string' || !allowed.has(f) || seen.has(f)) continue
    seen.add(f)
    out.push(f as ChangedFieldLabel)
  }
  return out
}

// Admin Statistics' own "Changed" count (2026-09-29, owner-reported: "since
// there is a separate 'Done' column, it seems appropriate not to include
// 'Done' changes in the count for 'Changed'") — a save whose only tracked
// field was Done Date and/or Done Time already shows up in the "Done"
// column (a separate events row, action 'done'); logging a 'changed' event
// for that same save double-counted it under "Changed" too. A save that
// changes Done Date/Time *alongside* something else (e.g. Description) is
// still a real, substantive edit and still counts — this only suppresses
// the case where Done is the entire story. Used by every 'changed'-event
// call site (send-request-update/route.ts, send-request-update-to-owner/
// route.ts, TodoDetailForm.tsx) to decide whether to log the event at all,
// not by the admin_stats_requests()/admin_stats_todos() SQL functions
// themselves, which just count existing 'changed' rows — the fix belongs
// where the event gets created, not in how it's later tallied.
export function hasStatsWorthyChange(fields: string[]): boolean {
  return fields.some((f) => f !== 'Done Date' && f !== 'Done Time')
}

// Singular/plural-aware "what changed" sentence, plain text (no markup) —
// shared by both the HTML box below and the plain-text builders, so the
// one field/fields distinction only has to be written once. 2026-09-02,
// owner-reported: a single changed field ("Due Date") had read "The
// following data fields... has changed" — wrong grammar either way, since
// the old wording never varied "field(s)"/"has"/"have" on count.
// A repeated confirmation request (2026-12-08) isn't a changed field, so it
// gets its own sentence: "A Receipt Confirmation is requested again."
function changedFieldsSentence(fields: string[], format: (f: string) => string): string {
  const again = fields.includes('Receipt Confirmation Again')
  const rest = fields.filter((f) => f !== 'Receipt Confirmation Again')
  const parts: string[] = []
  if (rest.length > 0) {
    const noun = rest.length === 1 ? 'data field' : 'data fields'
    const verb = rest.length === 1 ? 'has' : 'have'
    parts.push(`The following ${noun} for this Request ${verb} changed: ${rest.map(format).join(', ')}.`)
  }
  if (again) parts.push('A Receipt Confirmation is requested again.')
  return parts.join(' ')
}

// Notice box for the "what changed" sentence plus the button, grouped
// together in one white callout against the Strip-colored body — matches
// Jim's own mocked-up screenshot, which shows the sentence directly above
// the button inside one highlighted box. Reuses emailDescriptionBox's own
// white-box treatment rather than a new visual language.
function emailChangedFieldsBox(fields: string[], buttonHtml: string): string {
  return [
    '<div style="background:#FFFFFF; border-radius:8px; padding:14px 16px; margin:0 0 18px;">',
    `<p style="margin:0 0 12px;">${changedFieldsSentence(fields, (f) => `<b>${escapeHtml(f)}</b>`)}</p>`,
    `<p style="margin:0;">${buttonHtml}</p>`,
    '</div>',
  ].join('\n')
}

type RequestEmailBodyFields = {
  description: string
  link: string
  // Set only for the 'updated' subject kind — see emailChangedFieldsBox
  // above. null/omitted (every other kind) renders the button on its own,
  // unchanged from before this batch.
  changedFields?: string[] | null
  // Replaced 2026-08-22 (second same-day follow-up) — was a single boolean
  // (reminderPromised) gating one fixed "day before" sentence. Now a full
  // ReminderSchedule describing all three independent Reminders-until-Done
  // checkboxes, since the old sentence went stale the moment "Day of" and
  // "Daily thereafter" existed as options of their own. null/undefined
  // omits the sentence entirely — used by the day-before/day-of Reminder
  // emails themselves (app/api/cron/tick/route.ts Phases A1/A1b), which
  // don't restate the full schedule inside a reminder that's already part
  // of it. A real ReminderSchedule value always renders a sentence, even
  // when every flag is false, per Jim's own explicit "none" example — the
  // Initial Request email (the only current caller that supplies one)
  // should say "no Reminders" rather than stay silent about it.
  reminderSchedule?: ReminderSchedule | null
  siteUrl: string
  // Added 2026-08-22 (same-day follow-up): the reminder sentence now names
  // the actual Due Date/Time it's promising, and the CTA button now names
  // the Requestor, per Jim's own literal wording — both need data this
  // type didn't previously carry through from the caller.
  dueDate: string
  dueTime: string | null
  ownerName: string | null
  // Added 2026-09-13 — when set, the CTA button switches to
  // REQUEST_DONE_LINK_TEXT below instead of the usual "click to respond"
  // phrasing, since there's nothing left to respond to. Always sent
  // regardless of Done state (this direction, owner edits notifying the
  // Recipient, is never gated) — only the wording changes. Optional/
  // undefined (the Initial Request email and the day-before/day-of Reminder
  // emails, none of which are ever sent for an already-Done Request) is
  // equivalent to null — same "not done" phrasing.
  doneDate?: string | null
  // Receipt Confirmation (2026-09-24, migration 069; collapsed to one
  // button 2026-10-08, see emailButtonTwoLine) — present on every email
  // built from this template (Initial Request, Day-before/Day-of
  // Reminder, and the change-notification email) while the Request still
  // wants a receipt confirmed and hasn't gotten one yet. The caller
  // computes that condition (receipt_confirmation_requested &&
  // !receipt_confirmed_at) — this module has no database access of its
  // own. Also suppressed whenever doneDate is set, same reasoning
  // REQUEST_DONE_LINK_TEXT already uses: nothing left to confirm receipt
  // of once the Request is Done.
  offerReceiptConfirmation?: boolean
  // Recipient account status (2026-10-03) — see RecipientAccountStatus's
  // own comment above emailSignupFooter. The caller looks this up once per
  // send; every current caller of this template is recipient-facing, so
  // this is always required, not optional/defaulted.
  recipientAccountStatus: RecipientAccountStatus
}

// Minimal HTML-escaping for the one piece of this email that's real user
// text (the sender's own Description) — everything else here is a fixed
// string this module itself wrote. Order matters: & first, so the escapes
// just added for the other four characters don't get re-escaped.
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Both the button text and the reminder sentence below were extended
// 2026-08-22 per Jim's own literal wording: "Click to respond or mark this
// Request from <RequestorName> as completed" (the Requestor's name nested
// inline, since Outlook/Gmail both render the Subject line far enough from
// the body that Jim didn't want to rely on it alone for "whose Request is
// this"), and "A reminder email will arrive the day before the Due Date of
// <DueDate>." / "...Due Date and Time of <DueDate> <DueTime>." when a Due
// Time is set.
//
// The name was originally wrapped in a de-emphasized <span style="font-
// weight:400;">, on the reasoning that a lighter weight would read as a
// secondary detail rather than competing with the core instruction —
// reversed same day per Jim's own test: against the button's bold 700
// weight, the unbolded name read as a rendering/formatting error rather
// than an intentional style choice. The name is now the same weight as
// the rest of the label.
// Replaced 2026-08-22 (second same-day follow-up), then simplified again
// the same day when "Daily thereafter" itself was retired — Jim's own
// spam-complaint concern about an open-ended recurring nudge — in favor of
// a single-shot "Day after" notice, the direct replacement for what used
// to be the automatic Overdue-transition email (cron Phase B/C). This
// collapses what had been a deliberately asymmetric three-way branch (Day
// before/Day of took an "on the day ___" phrase, Daily thereafter took a
// bare adverb with no "on") into one uniform shape — all three Reminder
// types are now "on the day ___", so a single withOn() helper handles
// every case:
//   none:      "...you are scheduled to receive no Reminders."
//   one:       "...Reminders only on the day before." / "...only on the
//              day of." / "...only on the day after."
//   two:       "...Reminders: <A> and <B>." (whichever two)
//   all three: "...Reminders: the day before, the day of, and the day
//              after."
//
// Jim confirmed separately: the "Day of" Reminder needs no Due-Time-passed
// check of its own — a morning-of notice is sufficient regardless of
// whether the Due Time later passes that same day; the new "Day after"
// notice (once, the calendar day following Due Date) is what covers a
// lapsed Due Time, not a same-day check.
//
// Exported so app/src/lib/ics.ts's buildIcsDescription (the .ics
// attachment's own DESCRIPTION field, kept deliberately in sync with this
// email body's wording since 2026-08-16) can call this directly rather
// than duplicate an 8-branch sentence generator a second time and risk the
// two drifting apart — the same kind of exception ics.ts's own module
// comment already carves out of this app's usual per-file-duplication
// convention for exactly this reason (shared, non-trivial logic with more
// than one real caller).
// Extended 2026-10-09 (migration 077) with a 4th, independent option —
// "Minutes before," a precise lead time ahead of the exact Due Date+Time
// (Jim's own example: 10 minutes for a call, 30+ for a medical
// appointment's travel time) rather than a calendar-day-based notice.
// `minutesBeforeValue` is only meaningful when `minutesBefore` is true;
// every existing combination of the original three day-level flags
// produces exactly the same sentence as before this change — only a
// combination that includes `minutesBefore` produces new phrasing, added
// below rather than woven into the original three-way branch.
export type ReminderSchedule = {
  dayBefore: boolean
  dayOf: boolean
  dayAfter: boolean
  minutesBefore: boolean
  minutesBeforeValue?: number | null
}

export function buildReminderScheduleSentence(
  dueDate: string,
  dueTime: string | null,
  schedule: ReminderSchedule
): string {
  const due = formatMDY(dueDate) + (dueTime && dueTime.trim() !== '' ? ` ${formatTime12h(dueTime)}` : '')
  const dateLabel = dueTime && dueTime.trim() !== '' ? 'Due Date and Time' : 'Due Date'
  const prefix = `For the ${dateLabel} of ${due}, you are scheduled to receive `

  type DayKey = 'dayBefore' | 'dayOf' | 'dayAfter'
  const dayKeys: DayKey[] = []
  if (schedule.dayBefore) dayKeys.push('dayBefore')
  if (schedule.dayOf) dayKeys.push('dayOf')
  if (schedule.dayAfter) dayKeys.push('dayAfter')

  const dayNoun = (key: DayKey): string => (key === 'dayBefore' ? 'day before' : key === 'dayOf' ? 'day of' : 'day after')
  const onDay = (key: DayKey): string => `on the ${dayNoun(key)}`

  if (!schedule.minutesBefore) {
    if (dayKeys.length === 0) return `${prefix}no Reminders.`
    if (dayKeys.length === 1) return `${prefix}Reminders only ${onDay(dayKeys[0])}.`
    if (dayKeys.length === 2) return `${prefix}Reminders: ${onDay(dayKeys[0])} and ${onDay(dayKeys[1])}.`
    return `${prefix}Reminders: the day before, the day of, and the day after.`
  }

  const minutes = schedule.minutesBeforeValue ?? 0
  const minutesPhrase = minutes === 0 ? 'the moment it is due' : `${minutes} minutes before it is due`

  if (dayKeys.length === 0) return `${prefix}a Reminder ${minutesPhrase}.`

  const items = [...dayKeys.map((k) => `the ${dayNoun(k)}`), minutesPhrase]
  const joined =
    items.length === 2 ? `${items[0]} and ${items[1]}` : `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
  return `${prefix}Reminders: ${joined}.`
}

// Shown instead of the usual "click to respond"/"view or modify" phrasing
// whenever a Request already has a Done Date at send time (2026-09-13,
// Jim's own wording) — shared by both directions of the change-notification
// feature below (buildRequestEmailHtml/Text, owner→Recipient; and
// buildOwnerUpdateEmailHtml/Text, Recipient→owner), since neither's usual
// phrasing makes sense once there's nothing left to respond to or modify
// toward completion.
export const REQUEST_DONE_LINK_TEXT = 'This Request is Done, click to see or edit it'

// Receipt Confirmation's own primary CTA text (2026-09-24) — Jim's own
// mockup wording, verbatim. As of 2026-10-08 this is the one button's
// large/bold primary line; the usual "Click to respond..." text becomes
// the smaller secondary line beneath it instead of a second button.
export const RECEIPT_CONFIRM_LINK_TEXT = 'Click to confirm receipt'

function showReceiptConfirmButton(fields: RequestEmailBodyFields): boolean {
  return !!fields.offerReceiptConfirmation && !fields.doneDate
}

export function buildRequestEmailHtml(fields: RequestEmailBodyFields): string {
  const buttonInner = fields.doneDate
    ? REQUEST_DONE_LINK_TEXT
    : fields.ownerName
      ? `Click to respond or mark this Request from ${escapeHtml(fields.ownerName)} as completed`
      : 'Click to respond or mark this Request as completed'

  // Combined Receipt Confirmation button (2026-10-08, see
  // emailButtonTwoLine) — one button, always linking to fields.link with
  // ?confirm=1 appended so RequestResponseForm.tsx can auto-confirm on
  // load without requiring an extra Send click; the usual "Click to
  // respond..." instruction becomes the smaller secondary line rather than
  // a second, separately-linked button.
  const buttonHtml = showReceiptConfirmButton(fields)
    ? emailButtonTwoLine(
        `${fields.link}?confirm=1`,
        RECEIPT_CONFIRM_LINK_TEXT,
        fields.ownerName
          ? `Optionally respond or mark this Request from ${escapeHtml(fields.ownerName)} as completed`
          : 'Optionally respond or mark this Request as completed'
      )
    : emailButtonRaw(fields.link, buttonInner)
  const parts =
    fields.changedFields && fields.changedFields.length > 0
      ? [emailChangedFieldsBox(fields.changedFields, buttonHtml)]
      : [`<p style="margin:0 0 18px;">${buttonHtml}</p>`]
  parts.push(emailDescriptionBox(`<p style="margin:0;">${escapeHtml(fields.description).replace(/\r?\n/g, '<br>')}</p>`))

  if (fields.reminderSchedule) {
    parts.push(
      `<p style="margin:0 0 14px;">${buildReminderScheduleSentence(fields.dueDate, fields.dueTime, fields.reminderSchedule)}</p>`
    )
  }

  parts.push(
    '<p style="margin:0 0 14px;">You can also see any attachments and add questions or comments to this Request with the above link.</p>',
    emailSignupFooter(fields.siteUrl, fields.recipientAccountStatus)
  )

  return wrapEmailHtml(fields.siteUrl, parts.join('\n'))
}

// Plain-text alternative part — not something the owner asked for by name,
// but standard multipart/alternative practice alongside an HTML body: some
// mail clients and spam filters weight a text-only message more favorably,
// and a few older/text-only clients can't render the HTML part at all.
// Same content and order as buildRequestEmailHtml, bare URLs instead of
// anchors.
export function buildRequestEmailText(fields: RequestEmailBodyFields): string {
  const buttonLine = fields.doneDate
    ? `${REQUEST_DONE_LINK_TEXT}:`
    : fields.ownerName
      ? `Click to respond or mark this Request from ${fields.ownerName} as completed:`
      : 'Click to respond or mark this Request as completed:'
  // Combined Receipt Confirmation line (2026-10-08) — one link, not two,
  // matching the HTML version's single-button collapse (emailButtonTwoLine).
  const primaryLine = showReceiptConfirmButton(fields)
    ? `${RECEIPT_CONFIRM_LINK_TEXT} (optionally respond or mark this Request${fields.ownerName ? ` from ${fields.ownerName}` : ''} as completed):`
    : buttonLine
  const primaryLink = showReceiptConfirmButton(fields) ? `${fields.link}?confirm=1` : fields.link
  const lines =
    fields.changedFields && fields.changedFields.length > 0
      ? [
          changedFieldsSentence(fields.changedFields, (f) => f),
          '',
          primaryLine,
          primaryLink,
          '',
          fields.description,
        ]
      : [primaryLine, primaryLink, '', fields.description]

  if (fields.reminderSchedule) {
    lines.push('', buildReminderScheduleSentence(fields.dueDate, fields.dueTime, fields.reminderSchedule))
  }

  lines.push(
    '',
    'You can also see any attachments and add questions or comments to this Request with the above link.',
    '',
    ...textSignupFooterLines(fields.siteUrl, fields.recipientAccountStatus)
  )

  return lines.join('\n')
}

// ----------------------------------------------------------------------------
// From / Reply-To — PRD: "From: Would You Please's own sending domain, with
// the display name set to '<sender Display Name> via Would You Please' and
// Reply-To set to the sender's own account Email — not the sender's literal
// address as the header From, since mail providers generally reject or
// spam-flag transactional mail claiming to be From a domain they do not
// control." The sending address itself (the part after @) is
// wouldyouplease.com once Jim's domain DNS is configured.
// ----------------------------------------------------------------------------
export const EMAIL_FROM_ADDRESS = 'notifications@wouldyouplease.com'

export function buildRequestEmailFromName(ownerName: string | null): string {
  return ownerName ? `${ownerName} via Would You Please` : 'Would You Please'
}

// ============================================================================
// Chron notification templates — day-before Reminders (ToDos), individual
// Overdue notices/nudges (Recipients), and the two Requestor-facing digests.
// Added 2026-08-17 alongside app/api/cron/tick/route.ts and migration 032.
// Owner's own design pass (2026-08-17 chat) — see that migration's header
// comment and the decisions log for the full requirements. All pure/
// isomorphic, same reasoning as the rest of this module: no env access, no
// network call, safe to import from the cron route or (in principle) a
// future UI preview.
// ============================================================================

// ----------------------------------------------------------------------------
// "Day after" notice — sent once to a Request's Recipient, the calendar day
// following Due Date. Originally built 2026-08-17 as an open-ended
// hourly-then-daily recurring "Overdue nudge"; simplified 2026-08-22 (Jim's
// own spam-complaint concern) into a single-shot send, the direct
// replacement for the old moment-of-lapse Overdue transition email —
// function/variable names below still say "Overdue" since the wording
// itself ("the Due Date... has passed and it has not been reported as
// Done") is equally accurate for a single day-after send; only the cron
// route's own call pattern changed, not this template.
// ----------------------------------------------------------------------------
// Link text — changed 2026-08-19 (owner's own concern: generic "Request
// Detail" anchor text on an unsolicited-feeling Overdue notice risked being
// reported as spam). This is the recipient's own /r/[token] link (see
// mintLink in app/api/cron/tick/route.ts) — the recipient can both mark the
// Request Done there and, as of migration 036/RequestResponseForm.tsx's own
// Reminder checkbox (2026-08-19), opt out of further Reminder emails, so the
// action-oriented wording is literally true, not just friendlier-sounding.
//
// Made conditional 2026-09-28 — Jim, from a screenshot: "This phrase is
// only valid if the Requester's Account Options, Create Request, 'Show
// Reminders' is checked." Correct: when the owner's own
// request_reminders_enabled is off, the Reminders-until-Done banner (and
// its Reminder checkboxes) is hidden entirely on both recipient-facing
// screens (Request Response/Response Detail, gated on
// owner_request_reminders_enabled) — there's genuinely nothing to "turn
// off" if the recipient clicks through, so the claim would be false.
function reminderNoticeLinkText(remindersShown: boolean): string {
  return remindersShown
    ? 'Open Request to mark Done or to turn off notifications'
    : 'Open Request to mark Done'
}

// Reminder-family notice — replaces the old, single-purpose
// buildOverdueRecipientEmailSubject/Html/Text (2026-09-25, owner-reported
// bug + full rewrite). Owner-reported: the manual "Send Reminder" button
// (app/api/email/send-reminder/route.ts) always sent this Overdue-styled
// email regardless of the Request's actual state — for a Request due four
// days out and still awaiting Receipt Confirmation, it wrongly said
// "OVERDUE... has passed." His own corrected spec ("Reminder messages.pdf"):
// exactly one of three states, in priority order —
//   1. awaiting_confirmation: still awaiting Receipt Confirmation,
//      regardless of before/after Due Date. Subject "REMINDER", body asks
//      for confirmation, adds the Receipt Confirmation button.
//   2. before_due: Due Date hasn't passed yet. Subject "REMINDER", plain
//      reminder wording, no additional button.
//   3. after_due: Due Date has passed. Subject "OVERDUE", the original
//      "has passed... not reported as Done" wording, no additional button.
// Used by the manual Send Reminder button and the automatic Day-after cron
// send (app/api/cron/tick/route.ts Phase B) for all three states, and by
// the automatic Day-before/Day-of cron sends (Phases A1/A1b) for state 1
// only — confirmed with Jim: those two keep their own existing detailed
// body (full Description, reminder-schedule sentence) for states 2/3,
// switching to this terse wording only when Receipt Confirmation is still
// outstanding.
export type ReminderUrgency = 'awaiting_confirmation' | 'before_due' | 'after_due'

type ReminderNoticeFields = {
  ownerName: string | null
  description: string
  dueDate: string
  dueTime: string | null
  link: string
  siteUrl: string
  // remindersShown (2026-09-28) — the owner's own request_reminders_enabled
  // ("Show Reminders," Account Options → Create Request), read purely to
  // pick the right button wording — see reminderNoticeLinkText's own
  // comment. Required, not optional/defaulted here, so every caller has to
  // consciously supply a real value rather than silently drifting stale.
  remindersShown: boolean
  // Recipient account status (2026-10-03) — see RecipientAccountStatus's
  // own comment above emailSignupFooter.
  recipientAccountStatus: RecipientAccountStatus
}

export function buildReminderNoticeSubject(
  urgency: ReminderUrgency,
  ownerName: string | null,
  dueDate: string,
  dueTime: string | null
): string {
  const from = ownerName ? ` from ${ownerName}` : ''
  const due = formatMDY(dueDate) + (dueTime && dueTime.trim() !== '' ? ` ${formatTime12h(dueTime)}` : '')
  const prefix = urgency === 'after_due' ? 'OVERDUE' : 'REMINDER'
  return `${prefix}: A Would You Please Request${from}, Due: ${due}`
}

function reminderNoticeMessage(urgency: ReminderUrgency, dueDate: string, dueTime: string | null): string {
  const due = formatMDY(dueDate) + (dueTime && dueTime.trim() !== '' ? ` ${formatTime12h(dueTime)}` : '')
  if (urgency === 'awaiting_confirmation') {
    return `This is a reminder to confirm receipt of this Request by clicking the button below. The Due Date is ${due}.`
  }
  if (urgency === 'before_due') {
    return `This is a reminder for the Request described below with a Due Date of ${due}.`
  }
  return `The Due Date for this Request has passed (${due}) and it has not been reported as Done.`
}

// Combined Receipt Confirmation button, same collapse as
// buildRequestEmailHtml (2026-10-08) — one button/link, always carrying
// ?confirm=1 when still awaiting confirmation, with the usual
// reminderNoticeLinkText instruction as the smaller secondary line rather
// than a second button.
export function buildReminderNoticeHtml(urgency: ReminderUrgency, fields: ReminderNoticeFields): string {
  const primaryButtonHtml =
    urgency === 'awaiting_confirmation'
      ? emailButtonTwoLine(
          `${fields.link}?confirm=1`,
          RECEIPT_CONFIRM_LINK_TEXT,
          `Optionally ${reminderNoticeLinkText(fields.remindersShown).charAt(0).toLowerCase()}${reminderNoticeLinkText(fields.remindersShown).slice(1)}`
        )
      : emailButtonRaw(fields.link, reminderNoticeLinkText(fields.remindersShown))
  const body = [
    `<p style="margin:0 0 18px;">${reminderNoticeMessage(urgency, fields.dueDate, fields.dueTime)}</p>`,
    `<p style="margin:0 0 18px;">${primaryButtonHtml}</p>`,
    emailDescriptionBox(`<p style="margin:0;">${escapeHtml(fields.description).replace(/\r?\n/g, '<br>')}</p>`),
    emailSignupFooter(fields.siteUrl, fields.recipientAccountStatus),
  ].join('\n')
  return wrapEmailHtml(fields.siteUrl, body)
}

export function buildReminderNoticeText(urgency: ReminderUrgency, fields: ReminderNoticeFields): string {
  const lines = [reminderNoticeMessage(urgency, fields.dueDate, fields.dueTime), '']
  if (urgency === 'awaiting_confirmation') {
    const secondary = reminderNoticeLinkText(fields.remindersShown)
    lines.push(
      `${RECEIPT_CONFIRM_LINK_TEXT} (optionally ${secondary.charAt(0).toLowerCase()}${secondary.slice(1)}):`,
      `${fields.link}?confirm=1`,
      ''
    )
  } else {
    lines.push(`${reminderNoticeLinkText(fields.remindersShown)}:`, fields.link, '')
  }
  lines.push(fields.description, '', ...textSignupFooterLines(fields.siteUrl, fields.recipientAccountStatus))
  return lines.join('\n')
}

// ----------------------------------------------------------------------------
// ToDo day-before Reminder — sent to the owner's own account email (a ToDo
// has no Recipient). Gated entirely on todo_dates_enabled by the cron route,
// not by any per-ToDo checkbox (owner: "Gated on ToDo Dates enabled").
// ----------------------------------------------------------------------------
type TodoReminderEmailFields = {
  description: string
  dueDate: string
  link: string
  siteUrl: string
  // remindersShown (2026-09-28) — see reminderNoticeLinkText's own comment;
  // same idea, the ToDo-side toggle (profiles.todo_reminders_enabled,
  // Account Options → ToDo). Supersedes this field group's own older
  // "a ToDo has no per-item Reminder toggle" assumption, true when
  // TODO_REMINDER_LINK_TEXT was first written (2026-08-19) but outdated
  // since the ToDo Reminders feature (2026-08-22) added exactly that.
  remindersShown: boolean
}

export function buildTodoReminderEmailSubject(dueDate: string): string {
  return `REMINDER: Your Would You Please ToDo, Due: ${formatMDY(dueDate)}`
}

// Link text — changed 2026-08-19, same spam-risk reasoning as
// reminderNoticeLinkText above. Made conditional 2026-09-28, same reasoning
// and same day as that function's own change.
function todoReminderLinkText(remindersShown: boolean): string {
  return remindersShown ? 'Open ToDo to mark Done or to turn off notifications' : 'Open ToDo to mark Done'
}

export function buildTodoReminderEmailHtml(fields: TodoReminderEmailFields): string {
  const body = [
    `<p style="margin:0 0 18px;">This ToDo is due tomorrow, ${formatMDY(fields.dueDate)}.</p>`,
    `<p style="margin:0 0 18px;">${emailButton(fields.link, todoReminderLinkText(fields.remindersShown))}</p>`,
    emailDescriptionBox(`<p style="margin:0;">${escapeHtml(fields.description).replace(/\r?\n/g, '<br>')}</p>`),
  ].join('\n')
  return wrapEmailHtml(fields.siteUrl, body)
}

export function buildTodoReminderEmailText(fields: TodoReminderEmailFields): string {
  return [
    `This ToDo is due tomorrow, ${formatMDY(fields.dueDate)}.`,
    '',
    `${todoReminderLinkText(fields.remindersShown)}:`,
    fields.link,
    '',
    fields.description,
  ].join('\n')
}

// ----------------------------------------------------------------------------
// ToDo "Day of" Reminder — same shape as the day-before Reminder above, sent
// the morning the ToDo is actually due rather than the morning before.
// Added 2026-08-22 alongside the third Reminders-until-Done checkbox
// (reminder_day_of_enabled, migration 042) — owner's own follow-up: still
// using ToDos for real business needs, a day-before Reminder alone isn't
// always enough lead time, and a same-day option was requested. Gated by
// the cron route on both profiles.todo_reminders_enabled and the per-ToDo
// reminder_day_of_enabled column, independent of the day-before Reminder's
// own reminder_enabled/reminder_sent_at.
// ----------------------------------------------------------------------------
type TodoDayOfEmailFields = {
  description: string
  dueDate: string
  link: string
  siteUrl: string
  // remindersShown (2026-09-28) — see TodoReminderEmailFields' identical field.
  remindersShown: boolean
}

export function buildTodoDayOfEmailSubject(dueDate: string): string {
  return `DUE TODAY: Your Would You Please ToDo, Due: ${formatMDY(dueDate)}`
}

export function buildTodoDayOfEmailHtml(fields: TodoDayOfEmailFields): string {
  const body = [
    `<p style="margin:0 0 18px;">This ToDo is due today, ${formatMDY(fields.dueDate)}.</p>`,
    `<p style="margin:0 0 18px;">${emailButton(fields.link, todoReminderLinkText(fields.remindersShown))}</p>`,
    emailDescriptionBox(`<p style="margin:0;">${escapeHtml(fields.description).replace(/\r?\n/g, '<br>')}</p>`),
  ].join('\n')
  return wrapEmailHtml(fields.siteUrl, body)
}

export function buildTodoDayOfEmailText(fields: TodoDayOfEmailFields): string {
  return [
    `This ToDo is due today, ${formatMDY(fields.dueDate)}.`,
    '',
    `${todoReminderLinkText(fields.remindersShown)}:`,
    fields.link,
    '',
    fields.description,
  ].join('\n')
}

// ----------------------------------------------------------------------------
// ToDo "Day after" notice — the ToDo counterpart to a Request's own "Day
// after" notice above. Sent once, the calendar day after Due Date, to the
// owner's own account email — same recipient as the day-before/day-of ToDo
// Reminders, since a ToDo has no Recipient of its own. Gated by the cron
// route on profiles.todo_reminders_enabled AND the per-ToDo
// overdue_reminder_enabled column (shared with Requests, same table).
// Originally built 2026-08-22 as "Daily thereafter" (a genuine recurring
// daily cadence — the first new-capability piece added for ToDos, since
// they'd never had any Overdue mechanism before that batch); simplified to
// single-shot the same day, alongside the Request-side change, per Jim's
// own spam-complaint concern. Function/variable names below still say
// "Overdue" for the same reason the Request-side template comment gives.
// ----------------------------------------------------------------------------
type TodoOverdueEmailFields = {
  description: string
  dueDate: string
  link: string
  siteUrl: string
  // remindersShown (2026-09-28) — see TodoReminderEmailFields' identical field.
  remindersShown: boolean
}

export function buildTodoOverdueEmailSubject(dueDate: string): string {
  return `OVERDUE: Your Would You Please ToDo, Due: ${formatMDY(dueDate)}`
}

export function buildTodoOverdueEmailHtml(fields: TodoOverdueEmailFields): string {
  const body = [
    `<p style="margin:0 0 18px;">The Due Date for this ToDo has passed (${formatMDY(fields.dueDate)}) and it has not been marked Done.</p>`,
    `<p style="margin:0 0 18px;">${emailButton(fields.link, todoReminderLinkText(fields.remindersShown))}</p>`,
    emailDescriptionBox(`<p style="margin:0;">${escapeHtml(fields.description).replace(/\r?\n/g, '<br>')}</p>`),
  ].join('\n')
  return wrapEmailHtml(fields.siteUrl, body)
}

export function buildTodoOverdueEmailText(fields: TodoOverdueEmailFields): string {
  return [
    `The Due Date for this ToDo has passed (${formatMDY(fields.dueDate)}) and it has not been marked Done.`,
    '',
    `${todoReminderLinkText(fields.remindersShown)}:`,
    fields.link,
    '',
    fields.description,
  ].join('\n')
}

// ----------------------------------------------------------------------------
// "Minutes before" Reminder — a fourth, independent Reminders-until-Done
// option alongside Day before/Day of/Day after (migration 077, 2026-10-09).
// Jim's own example: a 10-minute lead time suits a scheduled call, but a
// medical appointment needs 30+ for travel time — a single fixed "morning
// of"/"day of" notice can't serve both, so this is a genuinely precise,
// per-item configurable lead time rather than a calendar-day-based one.
// Sent by app/api/cron/minutes-before/route.ts, a separate, more frequent
// cron tick than the hourly Day-before/of/after family (see migration 077's
// own header comment for why). Deliberately doesn't claim exact-minute
// phrasing ("due in N minutes") — the actual send can trail the configured
// moment by up to the cron's own tick interval, so the wording states the
// real Due Date/Time instead, framed as "your requested N-minute reminder."
// Request version sent to the Recipient (same recipientAccountStatus-aware
// footer as every other Recipient-facing template); ToDo version sent to
// the owner's own account email, same as every other ToDo notice above.
// ----------------------------------------------------------------------------
type MinutesBeforeEmailFields = {
  description: string
  dueDate: string
  dueTime: string
  minutesBefore: number
  link: string
  siteUrl: string
  ownerName: string | null
  recipientAccountStatus: RecipientAccountStatus
  // remindersShown (2026-10-09) — reuses the exact reminderNoticeLinkText
  // helper the other Request-facing Reminder/Overdue notices already use,
  // closing the same "...or to turn off notifications" gap fixed
  // app-wide 2026-09-28 (a visible control claiming to exist only when
  // the owner's own Show Reminders is actually on) rather than reopening
  // it for this new 4th option.
  remindersShown: boolean
}

export function buildMinutesBeforeEmailSubject(ownerName: string | null, dueDate: string, dueTime: string): string {
  const from = ownerName ? ` from ${ownerName}` : ''
  return `REMINDER: A Would You Please Request${from}, Due: ${formatMDY(dueDate)} ${formatTime12h(dueTime)}`
}

function minutesBeforeMessage(dueDate: string, dueTime: string, minutesBefore: number): string {
  const due = `${formatMDY(dueDate)} ${formatTime12h(dueTime)}`
  const lead = minutesBefore === 0 ? 'at the moment it is due' : `${minutesBefore} minutes before it is due`
  return `This is your requested reminder, ${lead}. The Due Date and Time is ${due}.`
}

export function buildMinutesBeforeEmailHtml(fields: MinutesBeforeEmailFields): string {
  const body = [
    `<p style="margin:0 0 18px;">${minutesBeforeMessage(fields.dueDate, fields.dueTime, fields.minutesBefore)}</p>`,
    `<p style="margin:0 0 18px;">${emailButton(fields.link, reminderNoticeLinkText(fields.remindersShown))}</p>`,
    emailDescriptionBox(`<p style="margin:0;">${escapeHtml(fields.description).replace(/\r?\n/g, '<br>')}</p>`),
    emailSignupFooter(fields.siteUrl, fields.recipientAccountStatus),
  ].join('\n')
  return wrapEmailHtml(fields.siteUrl, body)
}

export function buildMinutesBeforeEmailText(fields: MinutesBeforeEmailFields): string {
  return [
    minutesBeforeMessage(fields.dueDate, fields.dueTime, fields.minutesBefore),
    '',
    `${reminderNoticeLinkText(fields.remindersShown)}:`,
    fields.link,
    '',
    fields.description,
    '',
    ...textSignupFooterLines(fields.siteUrl, fields.recipientAccountStatus),
  ].join('\n')
}

type TodoMinutesBeforeEmailFields = {
  description: string
  dueDate: string
  dueTime: string
  minutesBefore: number
  link: string
  siteUrl: string
  // remindersShown (2026-10-09) — the ToDo-side equivalent, reusing
  // todoReminderLinkText, same reasoning as MinutesBeforeEmailFields above.
  remindersShown: boolean
}

export function buildTodoMinutesBeforeEmailSubject(dueDate: string, dueTime: string): string {
  return `REMINDER: Your Would You Please ToDo, Due: ${formatMDY(dueDate)} ${formatTime12h(dueTime)}`
}

export function buildTodoMinutesBeforeEmailHtml(fields: TodoMinutesBeforeEmailFields): string {
  const body = [
    `<p style="margin:0 0 18px;">${minutesBeforeMessage(fields.dueDate, fields.dueTime, fields.minutesBefore)}</p>`,
    `<p style="margin:0 0 18px;">${emailButton(fields.link, todoReminderLinkText(fields.remindersShown))}</p>`,
    emailDescriptionBox(`<p style="margin:0;">${escapeHtml(fields.description).replace(/\r?\n/g, '<br>')}</p>`),
  ].join('\n')
  return wrapEmailHtml(fields.siteUrl, body)
}

export function buildTodoMinutesBeforeEmailText(fields: TodoMinutesBeforeEmailFields): string {
  return [
    minutesBeforeMessage(fields.dueDate, fields.dueTime, fields.minutesBefore),
    '',
    `${todoReminderLinkText(fields.remindersShown)}:`,
    fields.link,
    '',
    fields.description,
  ].join('\n')
}

// ----------------------------------------------------------------------------
// Requestor-facing digests — one row per Request, each with a "Request
// Detail" link (owner's own specified link title, reused verbatim from the
// Overdue-Recipient template above). Two digests share this one row shape
// and HTML/text list-building logic, differing only in subject line and
// intro sentence:
//   - Reminders-sent digest (opt-in, profiles.reminder_digest_enabled) —
//     owner: "The Email could report the Recipient Name, the Request
//     Description and the Due Time if used."
//   - New-Overdue digest (not gated by any toggle) — owner: "the email
//     should state something along those lines, e.g., 'Requests that just
//     became Overdue'" — new items only, never a repeat of yesterday's list.
// ----------------------------------------------------------------------------
export type DigestItem = {
  recipientName: string
  description: string
  dueTime: string | null
  link: string
  // remindersShown (2026-09-28) — see reminderNoticeLinkText's own comment.
  // Every item in one digest email belongs to the same owner, so this is
  // really one value per digest, denormalized onto each row — same
  // "carries what it needs" shape recipientName/description/dueTime
  // already use, rather than threading a second parameter through the
  // four digest wrapper functions below for what map(digestRowHtml) already
  // handles per-item.
  remindersShown: boolean
}

// Link text — changed 2026-08-19, same reasoning and wording as
// reminderNoticeLinkText above. These digest rows link to the same
// /r/[token] recipient path (see pushDigestItem/mintLink in
// app/api/cron/tick/route.ts) — the Requestor reading the digest is
// clicking through to their own Recipient's response screen, where Done and
// the Reminder checkbox both genuinely live. Made conditional 2026-09-28,
// same reasoning and same day as reminderNoticeLinkText's own change.
function digestRowHtml(item: DigestItem): string {
  const time = item.dueTime ? ` &nbsp; ${formatTime12h(item.dueTime)}` : ''
  return `<li style="margin-bottom:10px;"><b>${escapeHtml(item.recipientName)}</b> — ${escapeHtml(item.description)}${time} — <a href="${item.link}" style="color:${EMAIL_BRAND_BLUE}; font-weight:600;">${reminderNoticeLinkText(item.remindersShown)}</a></li>`
}

function digestRowText(item: DigestItem): string {
  const time = item.dueTime ? `  ${formatTime12h(item.dueTime)}` : ''
  return `${item.recipientName} — ${item.description}${time} — ${reminderNoticeLinkText(item.remindersShown)}: ${item.link}`
}

export function buildReminderDigestEmailSubject(): string {
  return 'Would You Please: Reminders Sent to Recipients'
}

export function buildReminderDigestEmailHtml(items: DigestItem[], siteUrl: string): string {
  const body = [
    '<p style="margin:0 0 16px;">A day-before Reminder email was just sent to the Recipient of each of these Requests:</p>',
    `<ul style="margin:0; padding-left:20px;">${items.map(digestRowHtml).join('\n')}</ul>`,
  ].join('\n')
  return wrapEmailHtml(siteUrl, body)
}

export function buildReminderDigestEmailText(items: DigestItem[]): string {
  return [
    'A day-before Reminder email was just sent to the Recipient of each of these Requests:',
    '',
    ...items.map(digestRowText),
  ].join('\n')
}

export function buildOverdueDigestEmailSubject(): string {
  return 'Would You Please: Requests That Just Became Overdue'
}

export function buildOverdueDigestEmailHtml(items: DigestItem[], siteUrl: string): string {
  const body = [
    '<p style="margin:0 0 16px;">These Requests just became Overdue — their Due Date has passed and they have not been reported as Done:</p>',
    `<ul style="margin:0; padding-left:20px;">${items.map(digestRowHtml).join('\n')}</ul>`,
  ].join('\n')
  return wrapEmailHtml(siteUrl, body)
}

export function buildOverdueDigestEmailText(items: DigestItem[]): string {
  return [
    'These Requests just became Overdue — their Due Date has passed and they have not been reported as Done:',
    '',
    ...items.map(digestRowText),
  ].join('\n')
}

// ----------------------------------------------------------------------------
// Owner-facing change notice (2026-09-02) — the other direction of the
// change-notification feature above: sent to the Requestor/owner when the
// Recipient edits an existing Request (Response Detail's signed-in path, or
// Request Response's anonymous /r/[token] path — Done Date/Time, Dialog, or
// Attachments). Deliberately its own template, not a reuse of
// buildRequestEmailHtml/Text: that template's "from <ownerName>... mark as
// completed" framing is written for the Recipient, and its button links to
// the /r/[token] response screen — neither is right for an email arriving in
// the owner's own inbox about their own Request. This one names the
// Recipient instead ("to <recipientName>"), matching the existing digest
// rows' own convention, and its button links straight to the owner's own
// Request Detail screen (/requests/[id]) — no response-link token needs
// minting for this direction at all, since only the owner can open that
// route (RLS owner-only).
// ----------------------------------------------------------------------------
type OwnerUpdateEmailFields = {
  recipientName: string | null
  description: string
  dueDate: string
  dueTime: string | null
  changedFields: string[]
  link: string
  siteUrl: string
  // Added 2026-09-13 — see REQUEST_DONE_LINK_TEXT above. Whether this email
  // is sent at all (when Done Date is the change being reported) is decided
  // by the caller (send-request-update-to-owner/route.ts, per
  // profiles.notify_owner_on_done and the self-actor exception); this field
  // only ever affects wording.
  doneDate: string | null
}

export function buildOwnerUpdateEmailSubject(
  recipientName: string | null,
  dueDate: string,
  dueTime: string | null
): string {
  const to = recipientName ? ` to ${recipientName}` : ''
  const due = formatMDY(dueDate) + (dueTime && dueTime.trim() !== '' ? ` ${formatTime12h(dueTime)}` : '')
  return `UPDATED: A Would You Please Request${to}, Due: ${due}`
}

const OWNER_UPDATE_LINK_TEXT = 'Open Request to view or modify'

export function buildOwnerUpdateEmailHtml(fields: OwnerUpdateEmailFields): string {
  const buttonHtml = emailButtonRaw(fields.link, fields.doneDate ? REQUEST_DONE_LINK_TEXT : OWNER_UPDATE_LINK_TEXT)
  const body = [
    emailChangedFieldsBox(fields.changedFields, buttonHtml),
    emailDescriptionBox(`<p style="margin:0;">${escapeHtml(fields.description).replace(/\r?\n/g, '<br>')}</p>`),
  ].join('\n')
  return wrapEmailHtml(fields.siteUrl, body)
}

export function buildOwnerUpdateEmailText(fields: OwnerUpdateEmailFields): string {
  const linkText = fields.doneDate ? REQUEST_DONE_LINK_TEXT : OWNER_UPDATE_LINK_TEXT
  return [
    changedFieldsSentence(fields.changedFields, (f) => f),
    '',
    `${linkText}:`,
    fields.link,
    '',
    fields.description,
  ].join('\n')
}

// ----------------------------------------------------------------------------
// SMS consent/verification email (2026-10-13, migration 079) — sent once,
// fire-and-forget (same posture as every other email route), when a
// subscriber selects Text as a Contact's Send Requests by channel and that
// Contact has no existing sms_consent_given_at. Carries the carrier-
// required consent language to the /textmessaging page rather than
// trying to fit it in the email itself — this email's only job is to get
// the recipient to that page. ownerName is required, not optional like
// most other templates' owner-name fields — the consent sentence's "on
// behalf of [User Name]" has no sensible fallback if it's null, unlike a
// Subject line's own "from <name>" clause, which several other templates
// already omit cleanly when null (see buildRequestEmailSubject's own
// comment). The route calling this is expected to refuse to send rather
// than pass an empty string.
// ----------------------------------------------------------------------------
type SmsConsentEmailFields = {
  ownerName: string
  link: string
  siteUrl: string
}

export function buildSmsConsentEmailSubject(ownerName: string): string {
  return `Would You Please: get ${ownerName}'s Requests by text?`
}

export const SMS_CONSENT_LINK_TEXT = 'Approve Text Messaging'

export function buildSmsConsentEmailHtml(fields: SmsConsentEmailFields): string {
  const body = [
    `<p style="margin:0 0 18px;">${escapeHtml(
      fields.ownerName
    )} uses Would You Please to send you Requests. Would You Please can text you about those Requests and their Reminders instead of emailing you.</p>`,
    `<p style="margin:0 0 18px;">${emailButton(fields.link, SMS_CONSENT_LINK_TEXT)}</p>`,
    `<p style="margin:0; font-size:13px; color:${EMAIL_INK};">Approving is optional and only takes a moment. If you'd rather keep receiving email instead, you can simply ignore this message.</p>`,
  ].join('\n')
  return wrapEmailHtml(fields.siteUrl, body)
}

export function buildSmsConsentEmailText(fields: SmsConsentEmailFields): string {
  return [
    `${fields.ownerName} uses Would You Please to send you Requests. Would You Please can text you about those Requests and their Reminders instead of emailing you.`,
    '',
    `${SMS_CONSENT_LINK_TEXT}:`,
    fields.link,
    '',
    `Approving is optional and only takes a moment. If you'd rather keep receiving email instead, you can simply ignore this message.`,
  ].join('\n')
}

// ----------------------------------------------------------------------------
// SMS consent APPROVED notification, to the owner (2026-10-20, migration
// 082). Opt-in — only sent when the owner checked "Notify me when this is
// approved" at the moment they requested consent (sms_consent_notify_owner),
// fired once by app/api/sms/notify-consent-approved/route.ts right after
// the Contact completes the /textmessaging opt-in form. contactName is
// required, not optional — mark_sms_consent_notified() only ever returns
// should_notify: true alongside a real contacts.display_name, so there's
// no null case for the route to pass through here.
// ----------------------------------------------------------------------------
type SmsConsentApprovedEmailFields = {
  contactName: string
  link: string
  siteUrl: string
}

export function buildSmsConsentApprovedEmailSubject(contactName: string): string {
  return `${contactName} approved text messaging`
}

export function buildSmsConsentApprovedEmailHtml(fields: SmsConsentApprovedEmailFields): string {
  const body = [
    `<p style="margin:0 0 18px;">${escapeHtml(
      fields.contactName
    )} just approved receiving Request texts from Would You Please. Their future Requests will now go by text instead of email.</p>`,
    `<p style="margin:0;">${emailButton(fields.link, 'View Contact')}</p>`,
  ].join('\n')
  return wrapEmailHtml(fields.siteUrl, body)
}

export function buildSmsConsentApprovedEmailText(fields: SmsConsentApprovedEmailFields): string {
  return [
    `${fields.contactName} just approved receiving Request texts from Would You Please. Their future Requests will now go by text instead of email.`,
    '',
    'View Contact:',
    fields.link,
  ].join('\n')
}

// ----------------------------------------------------------------------------
// Sign-in email (2026-11-01, Supabase "Send Email" Auth Hook; simplified to
// code-only unconditionally 2026-11-03) — owner request: the magic-link
// sign-in email was offering a clickable link even in contexts where it
// structurally cannot work (the native TestFlight/Capacitor app, and an iOS
// home-screen icon — both have their own isolated storage, so a tapped link
// always opens the device's regular browser instead of signing in where the
// user actually is). The original fix (2026-11-01) made that link
// conditional — omitted only in those known-broken contexts, kept everywhere
// else (a normal browser tab, a Windows PWA) on the reasoning that it
// genuinely worked fine there. That reasoning held until the owner reported,
// 2026-11-03, that the code was just as fast even on a Windows PWA in
// Chrome — a context where the link was never broken — and once the same
// day's paste button (app/login/page.tsx) removed the link's one remaining
// edge (fewer keystrokes), there was no context left where the link was
// worth keeping. So this is now unconditional: every sign-in email, every
// platform, is the code box alone, no link, no button.
//
// app/api/auth/send-email/route.ts is registered in the Supabase Dashboard
// (Authentication -> Hooks -> Send Email, HTTPS) as a *replacement* for
// Supabase's own built-in mailer — once registered, every auth email (in
// this app's case, only ever the sign-in one; there are no password-reset/
// invite/signup-confirmation flows to worry about) routes through this hook
// instead, and this module decides what the email actually contains.
// ----------------------------------------------------------------------------
type SignInEmailFields = {
  code: string
  siteUrl: string
}

export function buildSignInEmailSubject(): string {
  return 'Your Would You Please sign-in code'
}

// "Add a copy/paste icon to both the presentation and use of the code"
// (2026-11-03, owner request). A real clickable copy-to-clipboard button
// needs JS, which virtually every email client strips from the message
// body, so this is a plain-text 📋 icon rather than a button — emoji render
// reliably across clients (Outlook desktop included) where an inline SVG
// icon often doesn't. Deliberately platform-neutral wording ("Copy this
// code," not "Tap and hold to copy") — the owner's own correction: "tap and
// hold" is a mobile-only gesture and doesn't even apply on a desktop email
// client (select-and-Ctrl+C there instead), so naming one specific gesture
// undercuts the reason he asked for an icon in the first place, which was
// exactly to have something that reads the same regardless of device. The
// icon signals "this is meant to be copied"; the code box's own large,
// letter-spaced, bold styling is what actually makes selecting it easy,
// on any input method. The "use" half of the request (a real paste button)
// lives in app/login/page.tsx, next to the code input field, where an
// actual Clipboard API call works.
//
// Reworded 2026-11-07, owner-reported (his wife's Android test): "the
// copy... icon did not work" — the 📋 was never a real button (see above),
// but the wording "📋 Copy this code" reads like an instruction to tap the
// icon itself, which does nothing. Changed to point at the code text, not
// the icon, so the only actionable instruction is "select/copy the digits
// above" — true on every client, with no tap target that silently does
// nothing when pressed.
//
// Grouped display + hint widened, 2026-11-08, same owner-reported test,
// follow-up round — his wife's mail client is Gmail specifically, and
// neither selecting nor copying the code worked there at all ("I could not
// manually select it either"). Nothing in this HTML sets
// user-select/blocks selection — this reads as a Gmail Android app
// rendering quirk outside this codebase's control, not something fixable
// here. Two things actually ARE controllable, so both shipped: (1) the
// code is now grouped into two halves with a visible gap (e.g. "1234
// 5678") purely for display — digits only ever get typed or pasted, and
// both the field's onChange and handlePasteCode in app/login/page.tsx
// already strip every non-digit character, so the grouping space is
// harmless either way — matching the common OTP convention specifically
// because it makes a code that must be memorized and typed by hand (the
// fallback when copy/select both fail) meaningfully easier to hold in
// mind than one unbroken run of digits. (2) the hint now says outright
// that typing it in is a fine fallback, rather than implying copying is
// the only intended path.
//
// x-apple-data-detectors="false" added to the code <span> itself,
// 2026-11-09, same owner-reported issue as wrapEmailHtml's own new
// format-detection <meta> tag above — on his iPhone, holding down on the
// grouped code to copy it offered "Call" (iOS's Data Detectors reading
// "1234 5678" as a phone number) before, after several tries, finally
// surfacing a "Copy" option. The <meta> tag is the one universal fix (and
// should be enough on its own); this attribute is Apple Mail's own
// narrower, element-scoped equivalent, kept as a second layer specifically
// around the code since that's the one place this actually bit. Not
// dropping the grouping space itself (the owner's other suggestion) —
// removing it doesn't reliably avoid phone-number detection either (an
// unspaced run of digits can still match), while the space itself makes
// the code meaningfully easier to memorize/type by hand, the fallback
// this is all for in the first place. If the <meta> tag doesn't fully
// resolve this in practice, the owner's own fallback — drop the copy
// hint/icon outright if email clients keep defeating it — is the next
// thing to try, not a further detector-suppression attempt.
//
// 📋 icon dropped outright, 2026-11-09 — the fallback named just above,
// now actually taken. Owner: "it is preceded by an icon which looks like
// it can be clicked to effect a copy - but since that does not 'copy', it
// should not be shown." The icon was always inert text, never a real
// button (see 2026-11-03 above) — but an icon that visually implies a tap
// target, when none of the data-detector/selection fixes above fully
// solved copying on every real device, reads as broken rather than
// decorative. The hint text itself stays (still accurate advice on any
// client — select the code, or just type it in); only the emoji in front
// of it is gone. The in-app paste button this hint's own comment used to
// point to (app/login/page.tsx) is removed in this same batch, per the
// owner's own matching report that it "does not work" either.
function groupCodeForDisplay(code: string): string {
  const mid = Math.ceil(code.length / 2)
  return `${code.slice(0, mid)} ${code.slice(mid)}`
}

function signInCodeBox(code: string): string {
  return [
    `<div style="background:#FFFFFF; border-radius:8px; padding:18px 16px 10px; margin:0 0 18px; text-align:center;">`,
    `<span x-apple-data-detectors="false" style="font-size:30px; font-weight:700; letter-spacing:4px; color:${EMAIL_INK};">${escapeHtml(groupCodeForDisplay(code))}</span>`,
    `<p style="margin:8px 0 0; font-size:12.5px; color:${EMAIL_INK};">Copy the code above, or just type it in</p>`,
    `</div>`,
  ].join('')
}

export function buildSignInEmailHtml(fields: SignInEmailFields): string {
  const body = [
    `<p style="margin:0 0 18px;">Enter this code on the sign-in screen:</p>`,
    signInCodeBox(fields.code),
  ].join('\n')

  const footer = `<p style="margin:0; font-size:13px; color:${EMAIL_INK};">This code expires in 1 hour and can only be used once.</p>`

  return wrapEmailHtml(fields.siteUrl, [body, footer].join('\n'))
}

export function buildSignInEmailText(fields: SignInEmailFields): string {
  const lines = [
    'Enter this code on the sign-in screen:',
    '',
    groupCodeForDisplay(fields.code),
  ]
  return [...lines, '', 'This code expires in 1 hour and can only be used once.'].join('\n')
}

// ----------------------------------------------------------------------------
// Email-address change (2026-12-07, docs/WYP_Email_Change_Plan.md,
// migration 112). Three messages:
//  - the code sent to the NEW address (via the Send Email hook,
//    app/api/auth/send-email/route.ts, email_action_type 'email_change'),
//  - a notice to the OLD address once the change is done
//    (app/api/account/email-changed/route.ts) — the safeguard that stands in
//    for Supabase's "Secure email change", which is turned off so someone
//    who has lost the old mailbox can still move their account,
//  - an optional note to people who have the person as a Contact
//    (same route, only when the person ticks the box).
// ----------------------------------------------------------------------------
export function buildEmailChangeCodeSubject(): string {
  return 'Confirm your new Would You Please email address'
}

export function buildEmailChangeCodeHtml(fields: SignInEmailFields): string {
  const body = [
    `<p style="margin:0 0 18px;">To move your Would You Please account to this email address, enter this code on your Profile:</p>`,
    signInCodeBox(fields.code),
  ].join('\n')
  const footer = `<p style="margin:0; font-size:13px; color:${EMAIL_INK};">This code expires in 1 hour and can only be used once. If you didn't ask to change your email, you can ignore this message.</p>`
  return wrapEmailHtml(fields.siteUrl, [body, footer].join('\n'))
}

export function buildEmailChangeCodeText(fields: SignInEmailFields): string {
  return [
    'To move your Would You Please account to this email address, enter this code on your Profile:',
    '',
    groupCodeForDisplay(fields.code),
    '',
    "This code expires in 1 hour and can only be used once. If you didn't ask to change your email, you can ignore this message.",
  ].join('\n')
}

type EmailChangedNoticeFields = {
  newEmail: string
  siteUrl: string
}

export function buildEmailChangedNoticeSubject(): string {
  return 'Your Would You Please email address was changed'
}

export function buildEmailChangedNoticeHtml(fields: EmailChangedNoticeFields): string {
  const body = [
    `<p style="margin:0 0 14px;">The Would You Please account that used this address now signs in with <b>${escapeHtml(fields.newEmail)}</b>.</p>`,
    `<p style="margin:0 0 14px;">Requests sent to this address will still appear in that account's Received list.</p>`,
    `<p style="margin:0;">If you didn't make this change, reply to this email right away.</p>`,
  ].join('\n')
  return wrapEmailHtml(fields.siteUrl, body)
}

export function buildEmailChangedNoticeText(fields: EmailChangedNoticeFields): string {
  return [
    `The Would You Please account that used this address now signs in with ${fields.newEmail}.`,
    '',
    "Requests sent to this address will still appear in that account's Received list.",
    '',
    "If you didn't make this change, reply to this email right away.",
  ].join('\n')
}

type ContactNewAddressFields = {
  personName: string
  newEmail: string
  contactUrl: string
  siteUrl: string
}

export function buildContactNewAddressSubject(personName: string): string {
  return `${personName} has a new email address`
}

export function buildContactNewAddressHtml(fields: ContactNewAddressFields): string {
  const body = [
    `<p style="margin:0 0 14px;">${escapeHtml(fields.personName)}, one of your Would You Please Contacts, now uses <b>${escapeHtml(fields.newEmail)}</b>.</p>`,
    `<p style="margin:0 0 18px;">Your Contact still has their old address. Requests you send there will still reach them in the app, but you may want to update it.</p>`,
    emailButton(fields.contactUrl, 'Update the Contact'),
  ].join('\n')
  return wrapEmailHtml(fields.siteUrl, body)
}

export function buildContactNewAddressText(fields: ContactNewAddressFields): string {
  return [
    `${fields.personName}, one of your Would You Please Contacts, now uses ${fields.newEmail}.`,
    '',
    'Your Contact still has their old address. Requests you send there will still reach them in the app, but you may want to update it.',
    '',
    `Update the Contact: ${fields.contactUrl}`,
  ].join('\n')
}

// ----------------------------------------------------------------------------
// Private Testing trial closing notice (2026-11-16, migration 098) — sent
// once by app/api/admin/schedule-trial-close/route.ts, immediately after
// an admin schedules (or reschedules) the trial's close date, to every
// account currently on the free trial (profiles.trial_subscriber_granted_at
// set, no real Stripe subscription). Jim's own committed floor: this email
// always goes out at least 30 days before closeDate — schedule_trial_close()
// itself refuses a closer date, so by construction this is never a
// short-notice email.
// ----------------------------------------------------------------------------
type TrialClosingNoticeFields = {
  closeDate: string // 'YYYY-MM-DD'
  siteUrl: string
}

// A date-only "YYYY-MM-DD" string formatted via a UTC-anchored Date, same
// pattern this app's other date-only (not timestamp) formatters use to
// avoid the local-timezone-shift bug CLAUDE.md's own 2026-09-03 entry
// documents for timestamps — there's no time-of-day component here at all
// to shift, but constructing the Date in UTC and formatting it in UTC
// keeps that true regardless of which timezone this function ever runs in.
function formatLongDate(value: string): string {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

export function buildTrialClosingNoticeSubject(): string {
  return 'Would You Please — your free Pre-Release Testing access is ending soon'
}

export function buildTrialClosingNoticeHtml(fields: TrialClosingNoticeFields): string {
  const closeDate = formatLongDate(fields.closeDate)
  const body = [
    `<p style="margin:0 0 18px;">Thank you for trying Would You Please during Pre-Release Testing. You've had full, free access to every Subscriber feature — this is a heads-up that Pre-Release Testing is ending.</p>`,
    `<p style="margin:0 0 18px; font-weight:700;">Free Subscriber-tier access ends on ${escapeHtml(closeDate)}.</p>`,
    `<p style="margin:0 0 18px;">After that date, your account continues as a Free Account — you keep everything you've already created, with Free-tier limits going forward. If you'd like to keep every Subscriber feature, you can subscribe anytime before or after that date from Account Options.</p>`,
    `<p style="margin:0; font-size:13px; color:${EMAIL_INK};">No action is needed if you're happy with a Free Account.</p>`,
  ].join('\n')
  return wrapEmailHtml(fields.siteUrl, body)
}

export function buildTrialClosingNoticeText(fields: TrialClosingNoticeFields): string {
  const closeDate = formatLongDate(fields.closeDate)
  return [
    `Thank you for trying Would You Please during Pre-Release Testing. You've had full, free access to every Subscriber feature — this is a heads-up that Pre-Release Testing is ending.`,
    '',
    `Free Subscriber-tier access ends on ${closeDate}.`,
    '',
    `After that date, your account continues as a Free Account — you keep everything you've already created, with Free-tier limits going forward. If you'd like to keep every Subscriber feature, you can subscribe anytime before or after that date from Account Options.`,
    '',
    `No action is needed if you're happy with a Free Account.`,
  ].join('\n')
}
