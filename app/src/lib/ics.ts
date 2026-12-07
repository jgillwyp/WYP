/**
 * RFC 5545 .ics generation for a Request's "Add to Calendar" button.
 *
 * Extracted 2026-08-11 out of RequestResponseForm.tsx (built there 2026-08-10
 * for the anonymous /r/[token] screen) when ResponseDetailForm.tsx needed the
 * identical logic for the signed-in-recipient equivalent. Every other pair of
 * near-duplicate helpers in this app (todayISODate, formatMDY, the Category/
 * Contact/Time-Zone "browsing" lookup pattern, the Add Dialog empty-body
 * guard, ...) stays intentionally duplicated per component, matching this
 * codebase's established convention — those are all short and tied to a
 * specific component's own state or JSX. This one is different: it's ~90
 * lines of stateless, non-trivial RFC logic (TEXT escaping, 75-octet line
 * folding, floating-vs-UTC time handling) with no component state involved
 * at all, and it now has two real call sites. Duplicating it a second time
 * risked exactly the kind of silent-drift bug this app has already hit with
 * copy-pasted logic elsewhere (a future escaping fix applied to one copy and
 * not the other) — worth the one-time exception to the no-shared-lib
 * convention.
 */

import { buildReminderScheduleSentence, SIGNUP_CTA_TEXT, type ReminderSchedule } from './email'

export const ICS_DEFAULT_DUE_TIME = '09:00'
export const ICS_DURATION_MINUTES = 30

// Calendar-app-native reminders (2026-09-17, owner's own idea) — RFC 5545
// VALARM components embedded directly in the VEVENT, so the reminder
// becomes the *calendar app's* own responsibility (Outlook/Apple Calendar/
// Google Calendar's own OS-integrated alarm system) once the event is
// added, rather than depending on WYP's own server, cron, or a browser tab
// being open. Opt-in per add (owner: "The default would be none checked"),
// offered via a small dialog at the moment of Add to Calendar
// (AddToCalendarAlarmsDialog.tsx) — buildIcsContent below just renders
// whichever offsets were chosen. Values are RFC 5545 §3.8.6.3 duration
// TRIGGERs relative to DTSTART; 'attime' is a legal zero-length duration
// (fires exactly at the event's own start).
export type IcsAlarmOffset = '1day' | '1hour' | 'attime'

const ICS_ALARM_TRIGGER: Record<IcsAlarmOffset, string> = {
  '1day': '-P1D',
  '1hour': '-PT1H',
  attime: 'PT0M',
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

// Local calendar date as "YYYY-MM-DD", matching the native date input's own
// value format — built from Y/M/D components (not toISOString(), which is
// UTC and can land on the wrong day near midnight in most US time zones).
export function todayISODate(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = pad2(d.getMonth() + 1)
  const day = pad2(d.getDate())
  return `${y}-${m}-${day}`
}

export function truncate(s: string, n = 60): string {
  return s.length > n ? s.slice(0, n - 3) + '...' : s
}

// DTSTAMP is always UTC per RFC 5545.
export function formatIcsUtc(d: Date): string {
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  )
}

// DTSTART/DTEND use "floating" local time (no trailing Z, no TZID) — a
// Request has no stored time zone of its own, so the calendar app importing
// the file interprets the time in whatever zone the recipient is actually
// in, which is the closest match to "9am, wherever you are" without a real
// TZID to offer.
export function formatIcsLocal(d: Date): string {
  return (
    `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}` +
    `T${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`
  )
}

// RFC 5545 §3.3.11 TEXT escaping — backslash first, so the escapes just
// added for the other characters don't get re-escaped.
export function icsEscapeText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

// RFC 5545 §3.1 line folding — content lines over 75 octets are split with
// a CRLF followed by a single leading space, which un-folding parsers strip
// back out. Approximated on UTF-16 length rather than true octet count,
// which matches for the plain-ASCII text every field here is built from.
export function foldIcsLine(line: string): string {
  const max = 75
  if (line.length <= max) return line
  let out = line.slice(0, max)
  let rest = line.slice(max)
  while (rest.length > 0) {
    out += `\r\n ${rest.slice(0, max - 1)}`
    rest = rest.slice(max - 1)
  }
  return out
}

// Rewritten 2026-08-16 (owner request) — matches
// buildRequestEmailHtml/buildRequestEmailText's new structure in
// app/src/lib/email.ts (call-to-action link first, then the Description,
// then the conditional Reminder note, then one combined attachments/Dialog
// note, then a closing signup link). The old layout put the link at the
// very end, after the full Description — a mobile mail app's own
// calendar-event preview truncates a long DESCRIPTION field with an
// ellipsis, and the link (the whole point of a "click here" invitation)
// could disappear into that truncation before the recipient ever saw it.
// Putting the link first, ahead of the Description, gives it the best
// realistic chance of surviving a short preview (the owner's own
// follow-up correction, after an initial draft that put Description
// first — matches buildRequestEmailHtml/Text's own ordering exactly).
//
// Drops the old "A Would You Please Request from <name>:" opener entirely,
// matching the owner's own literal example (his email template has no name
// attribution in the body — that information already lives in the email's
// own Subject line and From header). RFC 5545 TEXT has no markup, so the
// link renders as a bare URL here, unlike the HTML email's real anchor —
// most calendar/mail clients auto-linkify a bare URL in an event
// description on their own.
//
// options.reminderSchedule defaults to null — the two client-side "Add to
// Calendar" call sites (RequestResponseForm.tsx, ResponseDetailForm.tsx)
// only know a Request's due_date, never the sender's own three Reminder
// settings, so they can't honestly describe a schedule either way; only
// the emailed .ics (built server-side in send-request/route.ts, which has
// already computed the real ReminderSchedule) passes it explicitly.
//
// dueDate/dueTime/ownerName added 2026-08-22, matching
// buildRequestEmailHtml/Text's own same-day changes (email.ts) — this
// DESCRIPTION field is deliberately kept in sync with that email body's
// wording, so both the "Click to respond..." opener and the reminder
// sentence needed the identical extension: the button/link text now names
// the Requestor, and the reminder sentence now names the actual Due
// Date/Time it's promising rather than leaving it unstated.
//
// Replaced 2026-08-22 (second same-day follow-up) — was a single boolean
// (reminderPromised) gating one fixed "day before" sentence; now the same
// ReminderSchedule shape buildRequestEmailHtml/Text take, rendered through
// email.ts's own buildReminderScheduleSentence rather than a second,
// separately-maintained copy of its 8-branch logic. Requires dueDate to be
// non-null when reminderSchedule is supplied — every real caller (send-
// request/route.ts) already guards on that before calling in.
export function buildIcsDescription(
  description: string,
  link: string,
  siteUrl: string,
  options: {
    reminderSchedule?: ReminderSchedule | null
    dueDate?: string | null
    dueTime?: string | null
    ownerName?: string | null
  } = {}
): string {
  const { reminderSchedule = null, dueDate, dueTime, ownerName } = options
  const opener = ownerName
    ? `Click to respond or mark this Request from ${ownerName} as completed: ${link}`
    : `Click to respond or mark this Request as completed: ${link}`
  const parts = [opener, description]

  if (reminderSchedule && dueDate) {
    parts.push(buildReminderScheduleSentence(dueDate, dueTime ?? null, reminderSchedule))
  }

  parts.push(
    'You can also see any attachments and add questions or comments to this Request with the above link.',
    `New to Would You Please? ${SIGNUP_CTA_TEXT.replace(':', '')}: ${siteUrl}`
  )

  return parts.join(' ')
}

// ToDo Add to Calendar (2026-09-16, owner's own request — "e.g. taking
// certain pills"). Same overall shape as buildIcsDescription above (the
// call-to-action link first, then the Description, then the conditional
// Reminder sentence, then a closing attachments/Dialog note), but written
// for the owner's own calendar entry, not a recipient's:
//   - No "click to respond or mark as completed" framing — a ToDo has no
//     recipient to respond, and the owner can just open the app.
//   - No "New to Would You Please?" signup pitch — the owner already has
//     an account; that pitch is written for someone who might not.
// link points at the ToDo's own /todos/[id] Detail screen (owner-only,
// RLS-scoped — there's no separate response screen for a ToDo the way a
// Request has one).
export function buildTodoIcsDescription(
  description: string,
  link: string,
  options: {
    reminderSchedule?: ReminderSchedule | null
    dueDate?: string | null
    dueTime?: string | null
    // 'Request' (2026-12-07) — the owner's own calendar entry for a
    // Request they sent (Request Detail's Add to Calendar): same owner-facing
    // wording as a ToDo's, never the recipient-facing "click to respond"
    // text or signup pitch.
    noun?: 'ToDo' | 'Request'
  } = {}
): string {
  const { reminderSchedule = null, dueDate, dueTime, noun = 'ToDo' } = options
  const parts = [
    noun === 'Request' ? `Open Request to view or change: ${link}` : `Open ToDo to view or mark Done: ${link}`,
    description,
  ]

  if (reminderSchedule && dueDate) {
    parts.push(buildReminderScheduleSentence(dueDate, dueTime ?? null, reminderSchedule))
  }

  parts.push(`You can also see any attachments and add questions or comments to this ${noun} with the above link.`)

  return parts.join(' ')
}

// Minimal shape either ResponsePayload (RequestResponseForm.tsx) or
// ReceivedDetailPayload (ResponseDetailForm.tsx) already satisfies — no
// import cycle between the two components needed.
export type IcsRequestFields = {
  id: string
  description: string
  due_date: string | null
  due_time: string | null
  owner_name: string | null
}

// Local calendar date as "YYYYMMDD" (no time component) — the DATE form
// RFC 5545 §3.3.4 requires for an all-day VEVENT's DTSTART/DTEND;VALUE=DATE.
function formatIcsDateOnly(d: Date): string {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`
}

// Owner's ask, 2026-08-13: hide the Request Response page's own "Add to
// Calendar" button when the visitor arrived by clicking the event's link
// *from inside their calendar app* — they already have it on their
// calendar at that point, so the button is redundant. buildIcsContent
// below stamps every link it embeds (both DESCRIPTION's inline link and
// the VEVENT's own URL property) with this marker; RequestResponseForm.tsx
// and ResponseDetailForm.tsx read it back via cameFromCalendarLink() on
// mount to decide whether to render the button at all.
//
// This is a per-click signal, not a persistent "already added" flag on the
// Request itself — Request links are multi-use (CLAUDE.md, Database
// section), so the same recipient can still reach this page via the
// original email link (no marker, button shows) even after having already
// added the event once via the calendar link. That's judged the right
// trade-off: a false "not yet added" is harmless (the button just
// reappears), where a false "already added" would hide a button someone
// genuinely still needed.
//
// Applied unconditionally inside buildIcsContent, including the client-side
// "Add to Calendar" button's own call (handleAddToCalendar in both forms,
// which passes window.location.href as `link`) — a manually re-downloaded
// .ics also deserves the marker on its own embedded link, so a *future*
// visit via that link hides the button too, same reasoning either way.
export function calendarLinkFor(link: string): string {
  // Idempotent — cameFromCalendarLink already hides the button that's the
  // only path back into buildIcsContent with an already-marked link, but
  // guarding here too costs nothing and avoids a duplicated ?src=calendar
  // query param if that ever changes.
  if (cameFromCalendarLink(link.includes('?') ? link.slice(link.indexOf('?')) : '')) return link
  return `${link}${link.includes('?') ? '&' : '?'}src=calendar`
}

export function cameFromCalendarLink(search: string): boolean {
  return new URLSearchParams(search).get('src') === 'calendar'
}

// options.reminderSchedule is passed through to buildIcsDescription — only
// the server-side send-request route has a real value to give it (it
// already computes the ReminderSchedule for the email body); the two
// client-side "Add to Calendar" call sites (RequestResponseForm.tsx,
// ResponseDetailForm.tsx) omit it and get the function's own null default,
// same reasoning as buildIcsDescription's own doc comment above. siteUrl is
// derived from the response link's own origin rather than threaded through
// as a required parameter, since every caller already has a full link and
// none currently has a separate site-root value handy.
//
// options.kind (2026-09-16) — 'request' (default) or 'todo'. Everything
// about VEVENT construction (DTSTAMP, the timed-vs-all-day DTSTART/DTEND
// logic, line folding) is identical between the two; only the UID prefix,
// SUMMARY label, and which DESCRIPTION builder gets called differ, so this
// stays one function with a small branch rather than a second near-
// duplicate of ~40 lines of shared VEVENT logic — the same "worth an
// exception to duplicate-per-caller" reasoning this file's own header
// comment already gives for existing here at all. payload.owner_name is
// unused on the 'todo' path (a ToDo's own calendar entry has no "from
// <name>" framing — it's the owner's own reminder to themselves).
//
// options.omitMethod (2026-09-16, owner-reported) — 'METHOD:PUBLISH' was
// added 2026-08-13 to fix a real Outlook bug on the *emailed* .ics: Outlook
// checks the MIME attachment's own `Content-Type: text/calendar;
// method=...` parameter against the VCALENDAR body's own METHOD property
// and rejects a mismatch, so the body has to declare something once the
// attachment's content-type does. That constraint is specific to the
// email-attachment delivery path (app/api/email/send-request/route.ts,
// app/api/cron/tick/route.ts's two Reminder sends) — none of those pass
// this option, so they keep METHOD:PUBLISH exactly as before. The
// client-side "Add to Calendar" button/checkbox (RequestResponseForm.tsx,
// ResponseDetailForm.tsx, CreateTodoForm.tsx, TodoDetailForm.tsx) is a
// different delivery path entirely — a plain Blob download with no
// method= content-type parameter at all, so there's nothing for a METHOD
// line to stay consistent with there. Owner-reported, 2026-09-16: opening
// that downloaded file on Android and tapping its "Add" link silently did
// nothing — a documented limitation of METHOD:PUBLISH specifically in
// Android's local-file-open flow. Omitting METHOD entirely for that one
// path (rather than switching to REQUEST, which implies a real meeting
// with an ORGANIZER/ATTENDEE and would reopen the original "Invite
// Others" problem this file already fixed once) matches how most
// standalone "add this one event to your calendar" tools generate a
// plain VEVENT with no iTIP method at all — METHOD only has meaning for
// scheduling messages exchanged between calendar systems, which a local
// single-file download never is.
// Shared date/title/description computation behind both the .ics builder
// below (buildIcsContent) and the native Capacitor calendar plugin's own
// event-creation call (NativeCalendarPlugin.java's addEvent, wired from
// RequestResponseForm.tsx/ResponseDetailForm.tsx when
// Capacitor.isNativePlatform() — 2026-10-16) — one computation, two
// different output shapes: an RFC 5545 VEVENT string for the .ics/web path,
// or plain JS Date/string values an Android Intent extra can carry
// directly for the native path. Extracted out of buildIcsContent verbatim,
// not rewritten — same field derivation either way.
export type CalendarEventFields = {
  title: string
  description: string
  start: Date
  end: Date
  allDay: boolean
}

export function buildCalendarEventFields(
  payload: IcsRequestFields,
  link: string,
  options?: {
    reminderSchedule?: ReminderSchedule | null
    // 'sent' (2026-12-07) — the sender's own entry from Request Detail.
    kind?: 'request' | 'todo' | 'sent'
  }
): CalendarEventFields {
  const kind = options?.kind ?? 'request'
  const [y, m, d] = (payload.due_date ?? todayISODate()).slice(0, 10).split('-').map(Number)
  const hasTime = payload.due_time != null && payload.due_time.trim() !== ''

  // Owner-reported, 2026-08-13, testing the live email: with no Due Time,
  // the old behavior (default to ICS_DEFAULT_DUE_TIME, 9:00 AM, and build a
  // 30-minute timed event) made Google Calendar and Outlook both offer an
  // "Invite Others" control on the resulting event — noise for a WYP
  // Request/ToDo, which was never a scheduled meeting with attendees to
  // begin with. A Due Time the sender actually set is unaffected and still
  // renders as a timed event; only the "no time given" case changes, to an
  // all-day event instead of a fabricated 9:00 AM slot.
  let start: Date
  let end: Date
  if (hasTime) {
    const [hh, mm] = payload.due_time!.split(':').map(Number)
    start = new Date(y, m - 1, d, hh, mm)
    end = new Date(start.getTime() + ICS_DURATION_MINUTES * 60000)
  } else {
    // DTEND is exclusive per RFC 5545 §3.6.1 — a single-day all-day event
    // still needs its end one calendar day past its start, not the same
    // date; Android's own ACTION_INSERT all-day convention matches this
    // same exclusive-end-date rule.
    start = new Date(y, m - 1, d)
    end = new Date(y, m - 1, d + 1)
  }

  const title = `${kind === 'todo' ? 'Would You Please ToDo' : 'Would You Please'}: ${truncate(payload.description, 60)}`
  const description =
    kind === 'todo' || kind === 'sent'
      ? buildTodoIcsDescription(payload.description, calendarLinkFor(link), {
          reminderSchedule: options?.reminderSchedule,
          dueDate: payload.due_date,
          dueTime: payload.due_time,
          noun: kind === 'sent' ? 'Request' : 'ToDo',
        })
      : buildIcsDescription(payload.description, calendarLinkFor(link), new URL(link).origin, {
          reminderSchedule: options?.reminderSchedule,
          dueDate: payload.due_date,
          dueTime: payload.due_time,
          ownerName: payload.owner_name,
        })

  return { title, description, start, end, allDay: !hasTime }
}

export function buildIcsContent(
  payload: IcsRequestFields,
  link: string,
  options?: {
    reminderSchedule?: ReminderSchedule | null
    kind?: 'request' | 'todo' | 'sent'
    omitMethod?: boolean
    alarms?: IcsAlarmOffset[]
  }
): string {
  const kind = options?.kind ?? 'request'
  const fields = buildCalendarEventFields(payload, link, { reminderSchedule: options?.reminderSchedule, kind })

  const dtstartLine = fields.allDay
    ? `DTSTART;VALUE=DATE:${formatIcsDateOnly(fields.start)}`
    : `DTSTART:${formatIcsLocal(fields.start)}`
  const dtendLine = fields.allDay
    ? `DTEND;VALUE=DATE:${formatIcsDateOnly(fields.end)}`
    : `DTEND:${formatIcsLocal(fields.end)}`

  // VALARM (2026-09-17) — see IcsAlarmOffset's own header comment above.
  // ACTION:DISPLAY's DESCRIPTION property is required per RFC 5545
  // §3.8.6.3; reusing the same title the event's own SUMMARY uses keeps
  // whatever the OS notification shows consistent with the event itself,
  // with no separate text to maintain.
  const alarmLines = (options?.alarms ?? []).flatMap((offset) => [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscapeText(fields.title)}`,
    `TRIGGER:${ICS_ALARM_TRIGGER[offset]}`,
    'END:VALARM',
  ])

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Would You Please//Request Response//EN',
    'CALSCALE:GREGORIAN',
    // Owner-reported, 2026-08-13: Outlook (mobile and web) rejected the
    // emailed .ics — "Invalid ICAL element: Inbound Mime method and ICAL
    // method mismatch" — while Google Calendar accepted the identical file
    // without complaint. Root cause: the email route (app/api/email/
    // send-request/route.ts) attached this content as
    // `text/calendar; method=REQUEST`, but the VCALENDAR body itself carried
    // no METHOD property at all — Outlook checks the two against each other
    // and Google apparently doesn't. REQUEST was also the wrong choice on
    // its own terms: it's iTIP's meeting-invitation method, implying an
    // ORGANIZER/ATTENDEE who can accept or decline, neither of which this
    // event has — a WYP Request's due date was never a meeting. PUBLISH is
    // the correct iTIP method for a one-way informational calendar entry
    // like this one; the email route's attachment content-type now declares
    // method=PUBLISH to match. Omitted entirely (options.omitMethod) for the
    // client-side "Add to Calendar" download path — see this function's own
    // header comment for why that path needs no METHOD line at all.
    ...(options?.omitMethod ? [] : ['METHOD:PUBLISH']),
    'BEGIN:VEVENT',
    `UID:${kind}-${payload.id}@wouldyouplease.com`,
    `DTSTAMP:${formatIcsUtc(new Date())}`,
    dtstartLine,
    dtendLine,
    `SUMMARY:${icsEscapeText(fields.title)}`,
    `DESCRIPTION:${icsEscapeText(fields.description)}`,
    `URL:${calendarLinkFor(link)}`,
    ...alarmLines,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(foldIcsLine).join('\r\n') + '\r\n'
}
