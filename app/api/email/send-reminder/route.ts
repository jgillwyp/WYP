import { createClient } from '@supabase/supabase-js'
import nodemailer from 'nodemailer'

import {
  EMAIL_FROM_ADDRESS,
  buildRequestEmailFromName,
  buildReminderNoticeSubject,
  buildReminderNoticeHtml,
  buildReminderNoticeText,
  type ReminderUrgency,
} from '@/lib/email'
import { hasLocalDateTimePassed } from '@/lib/cronTime'
import { buildReminderSmsBody, confirmLinkFor, shortenSmsLink } from '@/lib/sms'
import { shortenForPush } from '@/lib/push'
import { getDeliveryServiceClient, lookupRecipientDelivery, planRequestDelivery, pushMonthDay, sendByPlan } from '@/lib/delivery'

// nodemailer needs Node's net/tls — see send-request/route.ts's identical
// comment.
export const runtime = 'nodejs'

/**
 * POST /api/email/send-reminder — the manual "Send Reminder" button on
 * Request Detail (owner request, 2026-08-22, the item raised alongside the
 * "Day after" simplification batch and left open until now): "On Request
 * Detail, if it is overdue, show the Due Date in red and add a 'Send
 * Reminder' button... The reminder would go out either immediately or in
 * the next cron cycle. This would accommodate a Requestor who does not
 * want automated notifications sent out."
 *
 * Real bug, owner-reported 2026-09-25 and fixed here: this route used to
 * always send the Overdue-styled notice (buildOverdueRecipientEmail
 * Subject/Html/Text), regardless of whether the Request was actually
 * overdue — the button is clickable any time (always_show_send_reminder,
 * migration 044, can show it even when not overdue), so a click on a
 * Request due days out and still awaiting Receipt Confirmation wrongly
 * said "OVERDUE... has passed." Now classifies the Request's actual state
 * — still awaiting Receipt Confirmation (regardless of before/after Due
 * Date), before Due Date, or after Due Date — via buildReminderNoticeSubject/
 * Html/Text (app/src/lib/email.ts), the same three-state template the
 * automatic Day-after cron send (Phase B) now also uses, replacing the old
 * single-purpose Overdue builders entirely. hasLocalDateTimePassed
 * (app/src/lib/cronTime.ts) needs a time zone — the Recipient's own
 * (contacts.time_zone, falling back to the owner's own profiles.time_zone),
 * matching every other recipient-facing timing decision in this app.
 *
 * Deliberately does NOT touch requests.overdue_notified_at: that column is
 * the automatic "Day after" checkbox's own one-shot idempotency marker, and
 * a manual send here is independent of it by design — an owner who has all
 * three Reminder checkboxes off, or whose Day-after window already fired or
 * hasn't yet, can still click this button whenever they want, and doing so
 * must never suppress or fast-forward the automatic system's own separate
 * state.
 *
 * Same posture as send-request/route.ts, not cron/tick/route.ts: this is
 * triggered by the signed-in owner from the browser, so it runs as that
 * user (anon key + forwarded Authorization header, under RLS) rather than
 * service_role — CLAUDE.md's Database section is explicit that
 * service_role must never go near the browser, and there's no need for it
 * here either, unlike the cron route, which has no session to scope to at
 * all. `requests` RLS ("owners select own," migration 003) already scopes
 * the select below to the caller's own rows.
 *
 * The response-link token is minted client-side by RequestDetailForm.tsx
 * via the existing owner-only `issue_request_link` RPC (migration 008) —
 * same call CreateRequestForm.tsx's own automatic Initial-email flow
 * already makes — and passed in here as `link`, not re-derived
 * server-side, since only the RPC caller's own session can mint one.
 *
 * Every failure path still returns 200 with `sent: false` and a `reason`,
 * matching send-request/route.ts's own convention — but unlike that
 * route, a failure here IS surfaced to the person who clicked the button
 * (RequestDetailForm.tsx shows it inline), since this is a deliberate,
 * in-the-moment action they're waiting on, not a fire-and-forget
 * background email.
 */

function getSmtpTransport() {
  const host = process.env.EMAIL_SMTP_HOST
  const port = Number(process.env.EMAIL_SMTP_PORT ?? '465')
  const user = process.env.EMAIL_SMTP_USER
  const pass = process.env.EMAIL_SMTP_PASSWORD
  if (!host || !user || !pass) return null

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  })
}

export async function POST(request: Request) {
  let body: { requestId?: string; link?: string }
  try {
    body = await request.json()
  } catch {
    return Response.json({ sent: false, reason: 'bad_request' }, { status: 400 })
  }

  const requestId = body.requestId
  const link = body.link
  if (!requestId || !link) {
    return Response.json({ sent: false, reason: 'bad_request' }, { status: 400 })
  }

  const authHeader = request.headers.get('authorization')
  if (!authHeader) {
    return Response.json({ sent: false, reason: 'unauthenticated' }, { status: 401 })
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!supabaseUrl || !supabaseAnonKey) {
    return Response.json({ sent: false, reason: 'server_misconfigured' }, { status: 500 })
  }

  const sb = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: authHeader } },
  })

  const { data: userData, error: userError } = await sb.auth.getUser()
  if (userError || !userData.user) {
    return Response.json({ sent: false, reason: 'unauthenticated' }, { status: 401 })
  }

  const { data: reqRes, error: reqError } = await sb
    .from('requests')
    .select(
      'id, description, due_date, due_time, done_date, archived_at, receipt_confirmation_requested, receipt_confirmed_at, contacts(email, time_zone, send_by, reminder_send_by, sms_consent_phone, sms_consent_given_at, sms_opted_out_at)'
    )
    .eq('id', requestId)
    .single()

  type Row = {
    id: string
    description: string
    due_date: string | null
    due_time: string | null
    done_date: string | null
    archived_at: string | null
    receipt_confirmation_requested: boolean
    receipt_confirmed_at: string | null
    contacts: {
      email: string
      time_zone: string | null
      send_by: 'email' | 'text'
      reminder_send_by: 'email' | 'text' | null
      sms_consent_phone: string | null
      sms_consent_given_at: string | null
      sms_opted_out_at: string | null
    } | null
  }
  const reqRow = reqRes as unknown as Row | null

  if (reqError || !reqRow || !reqRow.due_date) {
    return Response.json({ sent: false, reason: 'not_found' }, { status: 404 })
  }

  const recipientEmail = reqRow.contacts?.email
  if (!recipientEmail) {
    return Response.json({ sent: false, reason: 'not_found' }, { status: 404 })
  }

  // Guard against a stale button click (e.g. the Request was marked Done
  // or archived in another tab/device between page load and this click) —
  // the button can be clicked any time (always_show_send_reminder,
  // migration 044, can show it even when not overdue), but never once
  // Done or archived; this route re-checks server-side rather than
  // trusting the client's own state, same "don't trust the client"
  // posture every other route in this app takes.
  if (reqRow.done_date || reqRow.archived_at) {
    return Response.json({ sent: false, reason: 'not_overdue' }, { status: 200 })
  }

  const { data: profile } = await sb.from('profiles').select('display_name, time_zone, request_reminders_enabled, tier').single()
  const ownerName = profile?.display_name ?? null
  const ownerEmail = userData.user.email ?? ''
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(link).origin

  // Recipient account status (2026-10-03, migration 076) — see
  // send-request/route.ts's own identical comment.
  const { data: accountStatusData } = await sb.rpc('get_account_status_by_email', {
    p_email: recipientEmail,
  })
  const recipientAccountStatus: 'none' | 'free' | 'subscriber' =
    accountStatusData === 'free' || accountStatusData === 'subscriber' ? accountStatusData : 'none'

  const fields = {
    ownerName,
    description: reqRow.description,
    dueDate: reqRow.due_date,
    dueTime: reqRow.due_time,
    link,
    siteUrl,
    // remindersShown (2026-09-28, owner-reported) — see
    // reminderNoticeLinkText's own comment in app/src/lib/email.ts: the
    // button's "...or to turn off notifications" clause is only true when
    // the owner's own Show Reminders is on.
    remindersShown: profile?.request_reminders_enabled ?? false,
    recipientAccountStatus,
  }

  // Reminder state (2026-09-25, the actual bug fix — see this file's own
  // header comment): awaiting Receipt Confirmation overrides Overdue
  // regardless of Due Date; otherwise before/after Due Date decides
  // REMINDER vs. OVERDUE. Zone: the Recipient's own, falling back to the
  // owner's own — same fallback chain cron/tick/route.ts's Phase A1/B use.
  const zone = reqRow.contacts?.time_zone ?? profile?.time_zone ?? null
  const isPastDue = hasLocalDateTimePassed(zone, reqRow.due_date, reqRow.due_time)
  const urgency: ReminderUrgency =
    reqRow.receipt_confirmation_requested && !reqRow.receipt_confirmed_at
      ? 'awaiting_confirmation'
      : isPastDue
        ? 'after_due'
        : 'before_due'

  // Request Texting (2026-10-19) — same channel-replacement rule as
  // send-request/route.ts. before_due/after_due map onto the same
  // day_before/overdue SMS wording cron/tick's Phase A1/B use, since this
  // button has no day-before-vs-day-of distinction of its own to preserve;
  // isPastDue (not urgency) decides that, so awaiting-confirmation still
  // gets the correct before/after wording via offerReceiptConfirmation's
  // own added clause rather than losing that distinction. A failed SMS
  // send falls through to email instead of just failing, same reasoning
  // as send-request/route.ts.
  // Delivery choices (2026-12-02, migration 109): same as a scheduled
  // Reminder — the Recipient's own "Request Reminders by" override, else
  // this Contact's Reminders by and the sender's tier (delivery.ts).
  const svc = getDeliveryServiceClient()
  if (svc) {
    const recipient = await lookupRecipientDelivery(svc, recipientEmail)
    const plan = planRequestDelivery('request_reminder', reqRow.contacts, profile?.tier, recipient)
    const awaiting = urgency === 'awaiting_confirmation'
    const dueDate = reqRow.due_date
    const sentOther = await sendByPlan(svc, plan, {
      fallbackEmail: {
        to: recipientEmail,
        subject: buildReminderNoticeSubject(urgency, ownerName, reqRow.due_date, reqRow.due_time),
        html: buildReminderNoticeHtml(urgency, fields),
        text: buildReminderNoticeText(urgency, fields),
        fromName: buildRequestEmailFromName(ownerName),
        replyTo: ownerEmail || null,
      },
      push: {
        category: isPastDue ? 'overdue' : 'reminders',
        title: isPastDue ? `Overdue — was due ${pushMonthDay(dueDate)}` : `Reminder — due ${pushMonthDay(dueDate)}`,
        subtitle: ownerName ? `Request from ${ownerName}` : 'Request',
        body: shortenForPush(reqRow.description),
        path: `/requests/${reqRow.id}/respond`,
        threadId: reqRow.id,
      },
      smsBody: async () =>
        buildReminderSmsBody({
          kind: isPastDue ? 'overdue' : 'day_before',
          ownerName,
          dueDate,
          dueTime: reqRow.due_time,
          link: await shortenSmsLink(sb, confirmLinkFor(link, awaiting)),
          offerReceiptConfirmation: awaiting,
        }),
    })
    if (sentOther) {
      return Response.json({ sent: true, channel: plan.channel }, { status: 200 })
    }
  }

  const transporter = getSmtpTransport()
  if (!transporter) {
    return Response.json({ sent: false, reason: 'not_configured' }, { status: 200 })
  }

  try {
    await transporter.sendMail({
      from: `"${buildRequestEmailFromName(ownerName)}" <${EMAIL_FROM_ADDRESS}>`,
      to: recipientEmail,
      replyTo: ownerEmail || undefined,
      subject: buildReminderNoticeSubject(urgency, ownerName, reqRow.due_date, reqRow.due_time),
      text: buildReminderNoticeText(urgency, fields),
      html: buildReminderNoticeHtml(urgency, fields),
    })

    return Response.json({ sent: true }, { status: 200 })
  } catch (err) {
    return Response.json(
      { sent: false, reason: 'send_failed', detail: err instanceof Error ? err.message : String(err) },
      { status: 200 }
    )
  }
}
