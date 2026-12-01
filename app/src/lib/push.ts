import { connect } from 'node:http2'
import { createSign, sign as cryptoSign } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Push notification sending (2026-12-01, docs/WYP_Notifications_Plan.md).
 * Server-only: reads private keys from env vars.
 *
 * iPhone goes straight to Apple's push service (APNs) over HTTP/2 with a
 * token-based (.p8 key) login; Android goes to Firebase Cloud Messaging's
 * HTTP v1 API with a service-account login. Both logins are signed JWTs,
 * built with Node's own crypto, so no extra npm packages.
 *
 * Env vars (Vercel + .env.local):
 *   APNS_KEY_P8      contents of the AuthKey_XXXX.p8 file (\n escapes OK)
 *   APNS_KEY_ID      the key's 10-character ID
 *   APNS_TEAM_ID     Apple Team ID (4G59NPT4P2)
 *   APNS_BUNDLE_ID   optional, defaults to com.wouldyouplease.app
 *   FCM_SERVICE_ACCOUNT_JSON  the Firebase service-account JSON, raw or
 *                    base64-encoded
 * A platform whose env vars are missing is simply skipped, so the caller
 * falls back to email.
 *
 * An Xcode debug build gets a "sandbox" APNs token and a TestFlight/App
 * Store build a "production" one, and the token itself doesn't say which.
 * We try production first, retry sandbox on BadDeviceToken, and remember
 * the answer per device (device_tokens.apns_environment).
 */

export type PushCategory = 'reminders' | 'overdue' | 'request_activity' | 'new_requests' | 'daily_summaries' | 'account'

export type PushMessage = {
  category: PushCategory
  /** e.g. "Due today at 2:00 PM" */
  title: string
  /** e.g. "ToDo · Home" or "Request from Brett Jackson" */
  subtitle?: string
  /** The Description, shortened. */
  body: string
  /** In-app path opened when tapped, e.g. "/todos/<id>". */
  path: string
  /** Groups repeat notifications about the same item (the item id). */
  threadId: string
}

/** Android notification channel ids — must match pushNotifications.ts. */
const ANDROID_CHANNEL: Record<PushCategory, string> = {
  reminders: 'reminders',
  overdue: 'overdue',
  request_activity: 'request_activity',
  new_requests: 'new_requests',
  daily_summaries: 'daily_summaries',
  account: 'account',
}

const PASSIVE: PushCategory[] = ['daily_summaries', 'account']
const STALE_DAYS = 14

export function shortenForPush(text: string, max = 180): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + '…'
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
}

// ---------------------------------------------------------------- APNs ---

let apnsJwt: { token: string; at: number } | null = null

function apnsConfig() {
  const key = process.env.APNS_KEY_P8?.replace(/\\n/g, '\n')
  const keyId = process.env.APNS_KEY_ID
  const teamId = process.env.APNS_TEAM_ID
  if (!key || !keyId || !teamId) return null
  return { key, keyId, teamId, bundleId: process.env.APNS_BUNDLE_ID || 'com.wouldyouplease.app' }
}

function apnsAuthToken(cfg: NonNullable<ReturnType<typeof apnsConfig>>): string {
  // Apple accepts a token for up to an hour; refresh after 50 minutes.
  if (apnsJwt && Date.now() - apnsJwt.at < 50 * 60 * 1000) return apnsJwt.token
  const header = b64url(JSON.stringify({ alg: 'ES256', kid: cfg.keyId }))
  const claims = b64url(JSON.stringify({ iss: cfg.teamId, iat: Math.floor(Date.now() / 1000) }))
  const signature = cryptoSign('sha256', Buffer.from(`${header}.${claims}`), {
    key: cfg.key,
    dsaEncoding: 'ieee-p1363',
  })
  apnsJwt = { token: `${header}.${claims}.${b64url(signature)}`, at: Date.now() }
  return apnsJwt.token
}

type ApnsResult = { ok: true } | { ok: false; reason: string; status: number }

function apnsSendOnce(
  host: string,
  cfg: NonNullable<ReturnType<typeof apnsConfig>>,
  deviceToken: string,
  payload: string,
  passive: boolean
): Promise<ApnsResult> {
  return new Promise((resolve) => {
    const client = connect(`https://${host}`)
    let settled = false
    const done = (r: ApnsResult) => {
      if (settled) return
      settled = true
      client.close()
      resolve(r)
    }
    client.on('error', (err) => done({ ok: false, reason: String(err?.message ?? err), status: 0 }))
    client.setTimeout(10000, () => done({ ok: false, reason: 'timeout', status: 0 }))

    const req = client.request({
      ':method': 'POST',
      ':path': `/3/device/${deviceToken}`,
      authorization: `bearer ${apnsAuthToken(cfg)}`,
      'apns-topic': cfg.bundleId,
      'apns-push-type': 'alert',
      'apns-priority': passive ? '5' : '10',
      'content-type': 'application/json',
    })
    let status = 0
    let body = ''
    req.setEncoding('utf8')
    req.on('response', (headers) => {
      status = Number(headers[':status'] ?? 0)
    })
    req.on('data', (chunk: string) => {
      body += chunk
    })
    req.on('end', () => {
      if (status === 200) return done({ ok: true })
      let reason = 'unknown'
      try {
        reason = JSON.parse(body).reason ?? reason
      } catch {}
      done({ ok: false, reason, status })
    })
    req.on('error', (err) => done({ ok: false, reason: String(err?.message ?? err), status: 0 }))
    req.end(payload)
  })
}

// ----------------------------------------------------------------- FCM ---

type ServiceAccount = { project_id: string; client_email: string; private_key: string }
let fcmAccess: { token: string; expiresAt: number } | null = null

function fcmServiceAccount(): ServiceAccount | null {
  const raw = process.env.FCM_SERVICE_ACCOUNT_JSON
  if (!raw) return null
  try {
    const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')
    const sa = JSON.parse(text) as ServiceAccount
    return sa.project_id && sa.client_email && sa.private_key ? sa : null
  } catch {
    return null
  }
}

async function fcmAccessToken(sa: ServiceAccount): Promise<string | null> {
  if (fcmAccess && Date.now() < fcmAccess.expiresAt - 60_000) return fcmAccess.token
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  )
  const signer = createSign('RSA-SHA256')
  signer.update(`${header}.${claims}`)
  const assertion = `${header}.${claims}.${b64url(signer.sign(sa.private_key))}`
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  })
  if (!res.ok) {
    console.error('[push] FCM token exchange failed', res.status, await res.text())
    return null
  }
  const json = (await res.json()) as { access_token: string; expires_in: number }
  fcmAccess = { token: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 }
  return fcmAccess.token
}

// ------------------------------------------------------------ sending ---

type DeviceRow = { id: number; platform: 'ios' | 'android'; token: string; apns_environment: string | null }

/**
 * Sends `msg` to every reachable device of `userId` (permission granted,
 * seen in the last 14 days). Returns true if at least one device accepted
 * it, so the caller can fall back to email otherwise. Deletes tokens Apple
 * or Google report as no longer valid (app uninstalled).
 */
export async function sendPushToUser(sb: SupabaseClient, userId: string, msg: PushMessage): Promise<boolean> {
  const since = new Date(Date.now() - STALE_DAYS * 24 * 60 * 60 * 1000).toISOString()
  const { data, error } = await sb
    .from('device_tokens')
    .select('id, platform, token, apns_environment')
    .eq('user_id', userId)
    .eq('permission', 'granted')
    .gte('last_seen_at', since)
  if (error || !data || data.length === 0) return false

  const passive = PASSIVE.includes(msg.category)
  let delivered = false

  for (const device of data as DeviceRow[]) {
    try {
      if (device.platform === 'ios') {
        const cfg = apnsConfig()
        if (!cfg) continue
        const payload = JSON.stringify({
          aps: {
            alert: { title: msg.title, ...(msg.subtitle ? { subtitle: msg.subtitle } : {}), body: msg.body },
            ...(passive ? {} : { sound: 'default' }),
            'thread-id': msg.threadId,
            'interruption-level': passive ? 'passive' : 'active',
          },
          path: msg.path,
          category: msg.category,
        })
        const order =
          device.apns_environment === 'sandbox'
            ? ['sandbox', 'production']
            : ['production', 'sandbox']
        for (const env of order) {
          const host = env === 'production' ? 'api.push.apple.com' : 'api.sandbox.push.apple.com'
          const r = await apnsSendOnce(host, cfg, device.token, payload, passive)
          if (r.ok) {
            delivered = true
            if (device.apns_environment !== env) {
              await sb.from('device_tokens').update({ apns_environment: env }).eq('id', device.id)
            }
            break
          }
          if (r.status === 410 || r.reason === 'Unregistered') {
            await sb.from('device_tokens').delete().eq('id', device.id)
            break
          }
          if (r.reason !== 'BadDeviceToken') {
            console.error('[push] APNs send failed', r.status, r.reason)
            break
          }
          // BadDeviceToken: wrong environment — try the other one.
        }
      } else {
        const sa = fcmServiceAccount()
        if (!sa) continue
        const accessToken = await fcmAccessToken(sa)
        if (!accessToken) continue
        const title = msg.subtitle ? `${msg.title} — ${msg.subtitle}` : msg.title
        const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
          method: 'POST',
          headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            message: {
              token: device.token,
              notification: { title, body: msg.body },
              data: { path: msg.path, category: msg.category },
              android: {
                priority: passive ? 'NORMAL' : 'HIGH',
                notification: {
                  channel_id: ANDROID_CHANNEL[msg.category],
                  tag: msg.threadId,
                  visibility: msg.category === 'reminders' || msg.category === 'overdue' ? 'PRIVATE' : 'PUBLIC',
                },
              },
            },
          }),
        })
        if (res.ok) {
          delivered = true
        } else {
          const text = await res.text()
          if (res.status === 404 || text.includes('UNREGISTERED')) {
            await sb.from('device_tokens').delete().eq('id', device.id)
          } else {
            console.error('[push] FCM send failed', res.status, text)
          }
        }
      }
    } catch (err) {
      console.error('[push] send error', err)
    }
  }

  return delivered
}

/** Whether a person's Profile setting wants this category as a push. */
export function wantsPush(
  profile: { notify_via?: string | null; push_scope?: string | null } | null | undefined,
  category: PushCategory
): boolean {
  if (profile?.notify_via !== 'push') return false
  if (category === 'reminders' || category === 'overdue') return true
  return profile.push_scope === 'all'
}
