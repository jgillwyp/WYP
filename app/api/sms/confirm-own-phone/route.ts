import { createClient } from '@supabase/supabase-js'

import { sendSms } from '@/lib/sms'

export const runtime = 'nodejs'

/**
 * POST /api/sms/confirm-own-phone — the account holder asks to receive
 * Requests/Reminders by text at their own number (Profile, "Overrides for
 * Receiving Messages", 2026-12-02, migration 109). Forwarded-JWT, no
 * service_role: request_my_sms_confirmation() checks the caller is a
 * Subscriber and records the number, then this route texts a single
 * "reply YES" message. The inbound webhook (app/api/sms/inbound) confirms
 * the number when YES comes back; nothing else is texted to it before then.
 *
 * Body: { phone: "+1XXXXXXXXXX" } (the screen normalizes it; the SQL
 * function re-checks the format). Returns { sent, reason? } with status
 * 200 for every outcome after authentication, matching the other
 * notification routes.
 */
export async function POST(request: Request) {
  let body: { phone?: string }
  try {
    body = await request.json()
  } catch {
    return Response.json({ sent: false, reason: 'bad_request' }, { status: 400 })
  }
  const phone = body.phone
  if (!phone) {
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

  const { data: needsText, error: rpcError } = await sb.rpc('request_my_sms_confirmation', { p_phone: phone })
  if (rpcError) {
    return Response.json({ sent: false, reason: 'refused', detail: rpcError.message }, { status: 200 })
  }
  if (needsText === false) {
    return Response.json({ sent: false, reason: 'already_confirmed' }, { status: 200 })
  }

  const result = await sendSms(
    phone,
    // 2026-12-27 (widened disclosure, Jim's own question about the
    // Overrides-for-Receiving-Messages consent scope) — "your" alone
    // read, and the Terms page's own bullet literally said, "your own"
    // Requests/Reminders; this setting also delivers Reminders tied to
    // Requests other Would You Please users send this account holder
    // (Overrides for Receiving Messages, migration 109), so the
    // confirmation text now says so explicitly, matching ProfileForm.tsx's
    // checkbox and the Terms page's own wording (both widened the same
    // day). Not a behavior change — the override already worked this way;
    // only the disclosure is new.
    'Would You Please: reply YES to get Requests and Reminders by text at this number, including ones other WYP users send you. Msg frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help.'
  )
  return Response.json(result, { status: 200 })
}
