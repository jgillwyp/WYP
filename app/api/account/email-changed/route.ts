import { createClient } from '@supabase/supabase-js'
import nodemailer from 'nodemailer'

import {
  EMAIL_FROM_ADDRESS,
  buildContactNewAddressHtml,
  buildContactNewAddressSubject,
  buildContactNewAddressText,
  buildEmailChangedNoticeHtml,
  buildEmailChangedNoticeSubject,
  buildEmailChangedNoticeText,
} from '@/lib/email'
import { getStripeClient } from '@/lib/stripe'

export const runtime = 'nodejs'

/**
 * POST /api/account/email-changed — the follow-up after Profile's Change
 * Email dialog confirms a new address (2026-12-07, docs/WYP_Email_Change_
 * Plan.md, migration 112). Requires `Authorization: Bearer <token>` — the
 * caller's own, freshly refreshed session, which already carries the new
 * address.
 *
 * The old address is never taken from the browser. Migration 112's trigger
 * on auth.users records it in account_past_emails the moment Supabase
 * changes the email; this route reads the caller's newest row there. The
 * trigger also moves the two allowlist rows, so nothing here touches them.
 *
 * Two actions:
 *  - 'finalize' (called right after the code is confirmed): updates the
 *    Stripe customer's email (best-effort), sends the notice to the old
 *    address once (notice_sent_at), and reports how many of the caller's own
 *    Contacts still hold the old address. Safe to call twice.
 *  - 'apply' (the Done step's choices): optionally updates the caller's own
 *    Contacts to the new address, and optionally emails each other account
 *    that has a Contact with the old address (opt-in — sharing the new
 *    address is the person's choice). Nothing in anyone else's data is
 *    changed.
 *
 * Both only act on a change made within the last day, so an old past
 * address can't be used to send these emails later.
 */

const RECENT_MS = 24 * 60 * 60 * 1000

// Case-insensitive exact match through ilike: escape its wildcards so an
// address like j_doe@x.com can't also match jxdoe@x.com.
function likeExact(s: string): string {
  return s.replace(/[\\%_]/g, (ch) => '\\' + ch)
}

function must(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`[WYP] Missing environment variable ${name}.`)
  return value
}

function getForwardedClient(authHeader: string) {
  return createClient(must('NEXT_PUBLIC_SUPABASE_URL'), must('NEXT_PUBLIC_SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: authHeader } },
  })
}

function getServiceRoleClient() {
  return createClient(must('NEXT_PUBLIC_SUPABASE_URL'), must('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

function getSmtpTransport() {
  const host = process.env.EMAIL_SMTP_HOST
  const port = Number(process.env.EMAIL_SMTP_PORT ?? '465')
  const user = process.env.EMAIL_SMTP_USER
  const pass = process.env.EMAIL_SMTP_PASSWORD
  if (!host || !user || !pass) return null
  return nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } })
}

export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization')
  if (!authHeader) return Response.json({ error: 'unauthenticated' }, { status: 401 })

  let body: { action?: string; updateOwnContacts?: boolean; notifyContacts?: boolean }
  try {
    body = await request.json()
  } catch {
    body = {}
  }
  const action = body.action === 'apply' ? 'apply' : 'finalize'

  const sb = getForwardedClient(authHeader)
  const { data: userData } = await sb.auth.getUser()
  const user = userData?.user
  if (!user?.email) return Response.json({ error: 'unauthenticated' }, { status: 401 })
  const userId = user.id
  const newEmail = user.email.trim().toLowerCase()

  const admin = getServiceRoleClient()

  const { data: past } = await admin
    .from('account_past_emails')
    .select('email, changed_at, notice_sent_at')
    .eq('user_id', userId)
    .order('changed_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!past || Date.now() - new Date(past.changed_at as string).getTime() > RECENT_MS) {
    return Response.json({ error: 'no_recent_change' }, { status: 409 })
  }
  const oldEmail = past.email as string
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin

  if (action === 'finalize') {
    // Stripe receipts should go to the new address. Best-effort.
    const { data: profile } = await admin
      .from('profiles')
      .select('stripe_customer_id')
      .eq('id', userId)
      .single()
    const customerId = profile?.stripe_customer_id as string | null
    if (customerId) {
      try {
        await getStripeClient().customers.update(customerId, { email: newEmail })
      } catch (err) {
        console.error('[email-changed] Stripe customer email update failed', err)
      }
    }

    // Notice to the old address, once.
    if (!past.notice_sent_at) {
      const transporter = getSmtpTransport()
      if (transporter) {
        try {
          const fields = { newEmail, siteUrl }
          await transporter.sendMail({
            from: `"Would You Please" <${EMAIL_FROM_ADDRESS}>`,
            to: oldEmail,
            subject: buildEmailChangedNoticeSubject(),
            text: buildEmailChangedNoticeText(fields),
            html: buildEmailChangedNoticeHtml(fields),
          })
          await admin
            .from('account_past_emails')
            .update({ notice_sent_at: new Date().toISOString() })
            .eq('user_id', userId)
            .eq('email', oldEmail)
        } catch (err) {
          // The mailbox may be gone (that's often why people move). Not an error.
          console.error('[email-changed] old-address notice failed', err)
        }
      }
    }

    const { data: own } = await admin
      .from('contacts')
      .select('id, email')
      .eq('owner_id', userId)
      .ilike('email', likeExact(oldEmail))

    return Response.json({ ok: true, oldEmail, ownContactCount: (own ?? []).length })
  }

  // action === 'apply'
  let ownContactsUpdated = 0
  if (body.updateOwnContacts) {
    const { data: updated } = await admin
      .from('contacts')
      .update({ email: newEmail })
      .eq('owner_id', userId)
      .ilike('email', likeExact(oldEmail))
      .select('id')
    ownContactsUpdated = (updated ?? []).length
  }

  let ownersNotified = 0
  if (body.notifyContacts) {
    const transporter = getSmtpTransport()
    const { data: others } = await admin
      .from('contacts')
      .select('id, owner_id')
      .neq('owner_id', userId)
      .ilike('email', likeExact(oldEmail))

    const { data: me } = await admin.from('profiles').select('display_name').eq('id', userId).single()
    const personName = (me?.display_name as string | null)?.trim() || newEmail

    const firstContactByOwner = new Map<string, string>()
    for (const c of others ?? []) {
      if (!firstContactByOwner.has(c.owner_id as string)) {
        firstContactByOwner.set(c.owner_id as string, c.id as string)
      }
    }

    if (transporter) {
      for (const [ownerId, contactId] of firstContactByOwner) {
        try {
          const { data: ownerData } = await admin.auth.admin.getUserById(ownerId)
          const to = ownerData?.user?.email
          if (!to) continue
          const fields = {
            personName,
            newEmail,
            // Contact Detail reads newEmail and offers "Update from old to
            // new" under the Email field (2026-12-07, Jim's request).
            contactUrl: `${siteUrl}/contacts/${contactId}?newEmail=${encodeURIComponent(newEmail)}`,
            siteUrl,
          }
          await transporter.sendMail({
            from: `"Would You Please" <${EMAIL_FROM_ADDRESS}>`,
            to,
            subject: buildContactNewAddressSubject(personName),
            text: buildContactNewAddressText(fields),
            html: buildContactNewAddressHtml(fields),
          })
          ownersNotified++
        } catch (err) {
          console.error('[email-changed] contact-owner notice failed', err)
        }
      }
    }
  }

  return Response.json({ ok: true, ownContactsUpdated, ownersNotified })
}
