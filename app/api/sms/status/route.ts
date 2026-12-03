import { createClient } from '@supabase/supabase-js'
import twilio from 'twilio'

import { type FallbackEmail, sendFallbackEmail } from '@/lib/fallbackEmail'

// twilio's signature validation, nodemailer and the service-role client all
// need Node, not Edge.
export const runtime = 'nodejs'

/**
 * POST /api/sms/status — Twilio's StatusCallback for texts the app sends
 * (2026-12-03, migration 110). No console setup needed: delivery.ts's
 * sendByPlan passes this URL on each message that has an email alternative.
 *
 * Twilio accepts a text first and can fail it afterward (found 2026-12-03:
 * error 21704, a Messaging Service with no phone number). The app had
 * already counted those texts as sent, so the recipient got nothing. Now:
 *   - delivered            -> delete the stored fallback email
 *   - failed / undelivered -> claim the stored email (delete ... returning,
 *                             so a repeated callback can't send it twice)
 *                             and send it
 *   - anything else        -> ignore (queued/sending/sent are interim; some
 *                             carriers never report delivered, so those rows
 *                             are swept after 7 days)
 *
 * Signature-verified exactly like app/api/sms/inbound: this endpoint is
 * public, and an unverified request could trigger arbitrary stored emails.
 */

const FAILED = new Set(['failed', 'undelivered'])
const SWEEP_DAYS = 7

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

export async function POST(request: Request) {
  const authToken = process.env.TWILIO_AUTH_TOKEN
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!authToken || !siteUrl || !supabaseUrl || !serviceRoleKey) {
    return new Response('Server misconfigured.', { status: 500 })
  }

  const rawBody = await request.text()
  const params = Object.fromEntries(new URLSearchParams(rawBody))
  const signature = request.headers.get('x-twilio-signature')
  const webhookUrl = `${siteUrl}/api/sms/status`
  if (!signature || !twilio.validateRequest(authToken, signature, webhookUrl, params)) {
    console.error('[sms/status] signature rejected', { webhookUrl, hasSignature: !!signature })
    return new Response('Invalid signature.', { status: 403 })
  }

  const sid = typeof params.MessageSid === 'string' ? params.MessageSid : ''
  const status = typeof params.MessageStatus === 'string' ? params.MessageStatus : ''
  if (!sid) return new Response(null, { status: 204 })

  const sb = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  if (status === 'delivered') {
    await sb.from('sms_fallback_emails').delete().eq('message_sid', sid)
  } else if (FAILED.has(status)) {
    // An immediate failure can report back before sendByPlan has finished
    // storing the email, so look a few times before giving up.
    let email: FallbackEmail | null = null
    for (const wait of [0, 1500, 4000]) {
      if (wait) await sleep(wait)
      const { data } = await sb
        .from('sms_fallback_emails')
        .delete()
        .eq('message_sid', sid)
        .select('email')
        .maybeSingle()
      if (data) {
        email = data.email as FallbackEmail
        break
      }
    }
    const errorCode = typeof params.ErrorCode === 'string' ? params.ErrorCode : ''
    if (email) {
      const result = await sendFallbackEmail(email)
      if (result.sent) {
        console.log(`[sms/status] text ${sid} ${status} (error ${errorCode}); sent the email instead`)
      } else {
        console.error(`[sms/status] text ${sid} ${status} (error ${errorCode}); fallback email failed: ${result.detail}`)
      }
    } else {
      console.warn(`[sms/status] text ${sid} ${status} (error ${errorCode}); no stored email (already sent, or none)`)
    }
  }

  // Sweep rows whose text never reported a final status.
  const cutoff = new Date(Date.now() - SWEEP_DAYS * 24 * 60 * 60 * 1000).toISOString()
  await sb.from('sms_fallback_emails').delete().lt('created_at', cutoff)

  return new Response(null, { status: 204 })
}
