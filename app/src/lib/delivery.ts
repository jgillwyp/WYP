// ============================================================================
// delivery.ts — the one place that decides how a Request, a Request
// Reminder or a ToDo Reminder reaches someone (2026-12-02, migration 109,
// docs/WYP_Notifications_Plan.md "Delivery choices — build plan", step 2).
//
// Server-only (reads values only a service-role caller has). Pure decision
// functions plus one lookup; the actual sending stays with each caller
// (sendPushToUser in push.ts, sendSms in sms.ts, the existing email code).
// Whatever channel is chosen, the caller falls back to email when it fails
// (sendPushToUser returns false when no device can be reached; sendSms
// returns sent:false).
//
// Rules (Jim, 2026-12-02):
//   * ToDo Reminders: the owner's own "ToDo Reminders by" override. None
//     (null) means email. Device Notification is free; Text is Subscriber.
//   * Requests / Request Reminders to a Contact whose email belongs to a WYP
//     account: that account's "Requests by" / "Request Reminders by"
//     override wins, judged by the RECIPIENT's tier (how you are reached is
//     your own subscription's benefit). None (null) = no override.
//   * Otherwise the sender's per-Contact choice (send_by = Requests by,
//     reminder_send_by = Reminders by), judged by the SENDER's tier, and
//     only once the Contact approved texting.
//   * Lapsed tiers keep their settings but fall back to email at send time.
// ============================================================================

import { createClient } from '@supabase/supabase-js'

import type { FallbackEmail } from './fallbackEmail'
import { type PushMessage, sendPushToUser } from './push'
import { sendSms } from './sms'

export type DeliveryKind = 'request' | 'request_reminder' | 'todo_reminder'
export type Tier = 'free' | 'subscriber'
type Choice = 'email' | 'text' | 'push'

export type DeliveryPlan =
  | { channel: 'email' }
  | { channel: 'text'; to: string }
  | { channel: 'push'; userId: string }

export type OwnerDeliveryProfile = {
  id: string
  tier: string | null
  receive_todo_reminders_by: Choice | null
  sms_phone: string | null
  sms_consent_given_at: string | null
  sms_opted_out_at: string | null
}

export type ContactDelivery = {
  send_by: 'email' | 'text'
  reminder_send_by?: 'email' | 'text' | null
  sms_consent_phone: string | null
  sms_consent_given_at: string | null
  sms_opted_out_at: string | null
}

export type RecipientDelivery = {
  user_id: string
  tier: string | null
  receive_requests_by: Choice | null
  receive_request_reminders_by: Choice | null
  /** Only set when the recipient confirmed the number and hasn't replied STOP. */
  sms_phone: string | null
}

const EMAIL: DeliveryPlan = { channel: 'email' }

function isSubscriber(tier: string | null | undefined): boolean {
  return tier === 'subscriber'
}

/** Columns a caller must select from profiles for planTodoReminderDelivery. */
export const OWNER_DELIVERY_COLUMNS =
  'receive_todo_reminders_by, sms_phone, sms_consent_given_at, sms_opted_out_at'

/** Columns a caller must select from contacts for planRequestDelivery. */
export const CONTACT_DELIVERY_COLUMNS =
  'send_by, reminder_send_by, sms_consent_phone, sms_consent_given_at, sms_opted_out_at'

export function planTodoReminderDelivery(owner: OwnerDeliveryProfile): DeliveryPlan {
  const choice = owner.receive_todo_reminders_by
  if (choice === 'push') return { channel: 'push', userId: owner.id }
  if (
    choice === 'text' &&
    isSubscriber(owner.tier) &&
    owner.sms_phone &&
    owner.sms_consent_given_at &&
    !owner.sms_opted_out_at
  ) {
    return { channel: 'text', to: owner.sms_phone }
  }
  return EMAIL
}

export function planRequestDelivery(
  kind: 'request' | 'request_reminder',
  contact: ContactDelivery | null | undefined,
  senderTier: string | null | undefined,
  recipient: RecipientDelivery | null | undefined
): DeliveryPlan {
  // 1. The recipient's own override, if they have an account and set one.
  if (recipient) {
    const override =
      kind === 'request' ? recipient.receive_requests_by : recipient.receive_request_reminders_by
    if (override) {
      if (override === 'push' && isSubscriber(recipient.tier)) {
        return { channel: 'push', userId: recipient.user_id }
      }
      if (override === 'text' && isSubscriber(recipient.tier) && recipient.sms_phone) {
        return { channel: 'text', to: recipient.sms_phone }
      }
      return EMAIL
    }
  }

  // 2. The sender's choice for this Contact.
  if (!contact) return EMAIL
  const choice = kind === 'request' ? contact.send_by : contact.reminder_send_by ?? contact.send_by
  if (
    choice === 'text' &&
    isSubscriber(senderTier) &&
    contact.sms_consent_given_at &&
    !contact.sms_opted_out_at &&
    contact.sms_consent_phone
  ) {
    return { channel: 'text', to: contact.sms_consent_phone }
  }
  return EMAIL
}

/**
 * Sends by push or text according to plan. Returns true only if it really
 * went out; false for an email plan or any failure, so the caller sends its
 * usual email. sb must be a service-role client (push reads another
 * account's device tokens). smsBody is only built when actually texting.
 */
export async function sendByPlan(
  sb: Parameters<typeof sendPushToUser>[0],
  plan: DeliveryPlan,
  opts: {
    push: PushMessage
    smsBody: () => Promise<string> | string
    /**
     * The email the caller would send instead (2026-12-03, migration 110).
     * Twilio can fail a text after accepting it; when that happens,
     * app/api/sms/status sends this email. Optional only so a caller with
     * no email alternative can still text.
     */
    fallbackEmail?: FallbackEmail
  }
): Promise<boolean> {
  // One log line per decision (2026-12-03): a fallback to email used to leave
  // no trace anywhere. Only the last 4 digits of a phone number are logged.
  try {
    if (plan.channel === 'push') {
      const ok = await sendPushToUser(sb, plan.userId, opts.push)
      console.log(`[delivery] push ${ok ? 'sent' : 'not delivered, falling back to email'}`)
      return ok
    }
    if (plan.channel === 'text') {
      const statusCallback =
        opts.fallbackEmail && process.env.NEXT_PUBLIC_SITE_URL
          ? `${process.env.NEXT_PUBLIC_SITE_URL}/api/sms/status`
          : undefined
      const result = await sendSms(plan.to, await opts.smsBody(), { statusCallback })
      if (result.sent) {
        console.log(`[delivery] text accepted by Twilio for ...${plan.to.slice(-4)} (${result.sid ?? 'no sid'})`)
        if (statusCallback && result.sid) {
          const { error } = await sb
            .from('sms_fallback_emails')
            .insert({ message_sid: result.sid, email: opts.fallbackEmail })
          if (error) console.warn(`[delivery] could not store fallback email for ${result.sid}: ${error.message}`)
        }
      } else {
        console.warn(
          `[delivery] text to ...${plan.to.slice(-4)} failed (${result.reason}), falling back to email: ${result.detail ?? ''}`
        )
      }
      return result.sent
    }
    console.log('[delivery] plan is email')
  } catch (err) {
    console.warn(`[delivery] ${plan.channel} threw, falling back to email: ${err instanceof Error ? err.message : String(err)}`)
    return false
  }
  return false
}

/**
 * A service-role client for the user-triggered routes (send-request etc.),
 * which otherwise run as the caller. Used only for get_recipient_delivery
 * and push — never to read or write the caller's own Request data. Returns
 * null when the key isn't configured, which just means "email as before."
 */
export function getDeliveryServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

/** "2026-12-03" -> "12/03", for push titles. */
export function pushMonthDay(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${m}/${d}`
}

/** "14:00:00" -> "2:00 PM", for push titles. */
export function pushTime12h(t: string): string {
  const [hStr, mStr] = t.split(':')
  const h = Number(hStr)
  return `${h % 12 === 0 ? 12 : h % 12}:${mStr} ${h < 12 ? 'AM' : 'PM'}`
}

type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
}

/**
 * Looks up whether a Contact's email belongs to a WYP account and how that
 * account wants to receive messages. Needs a service-role client
 * (get_recipient_delivery is granted to service_role only). Pass a Map to
 * cache across one cron run. Returns null on no account or any error, which
 * means "no override" — the sender's choice stands.
 */
export async function lookupRecipientDelivery(
  sb: RpcClient,
  email: string | null | undefined,
  cache?: Map<string, RecipientDelivery | null>
): Promise<RecipientDelivery | null> {
  if (!email) return null
  const key = email.trim().toLowerCase()
  if (cache?.has(key)) return cache.get(key) ?? null
  let result: RecipientDelivery | null = null
  try {
    const { data, error } = await sb.rpc('get_recipient_delivery', { p_email: key })
    if (!error && Array.isArray(data) && data.length > 0) {
      result = data[0] as RecipientDelivery
    }
  } catch {
    result = null
  }
  cache?.set(key, result)
  return result
}
