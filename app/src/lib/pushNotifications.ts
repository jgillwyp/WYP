'use client'

import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'

import { supabase } from '@/lib/supabaseClient'

/**
 * Push notifications, app side (2026-12-01, migration 108,
 * docs/WYP_Notifications_Plan.md). Everything here is a no-op outside the
 * installed app (Capacitor native) — the browser version of WYP never
 * gets push.
 *
 * The device token and the phone's current notification permission are
 * saved through register_device_token() every time the app opens or comes
 * back to the foreground. That report is how the server knows when someone
 * has turned notifications off in the phone's Settings (Apple and Google
 * accept pushes either way), so it can fall back to email.
 */

export type PushPermission = 'granted' | 'denied' | 'prompt'

const TOKEN_KEY = 'wyp.pushToken'

/** Android channel ids — must match ANDROID_CHANNEL in push.ts. */
const ANDROID_CHANNELS: { id: string; name: string; description: string; importance: 1 | 2 | 3 | 4 | 5; visibility: -1 | 0 | 1 }[] = [
  { id: 'reminders', name: 'Reminders', description: 'Day before, Day of and Minutes before Reminders', importance: 4, visibility: 0 },
  { id: 'overdue', name: 'Overdue', description: 'The one-time Day after notice', importance: 4, visibility: 0 },
  { id: 'request_activity', name: 'Request Activity', description: 'Your sent Requests: Done, Receipt Confirmed, Dialog, changes', importance: 3, visibility: 1 },
  { id: 'new_requests', name: 'New Requests', description: 'A new Request sent to you by another WYP user', importance: 3, visibility: 1 },
  { id: 'daily_summaries', name: 'Daily Summaries', description: 'The "Your Reminders went out" digest', importance: 2, visibility: 1 },
  { id: 'account', name: 'Account', description: 'Subscription, billing and service notices', importance: 2, visibility: 1 },
]

export function isPushCapable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('PushNotifications')
}

/**
 * True inside an installed app built before push was added (iOS TestFlight
 * build 2 and earlier, 2026-12-08). The app loads the live web pages, so the
 * screens know about Device Notifications, but the app itself can't receive
 * them until it's updated.
 */
export function isAppTooOldForPush(): boolean {
  return Capacitor.isNativePlatform() && !Capacitor.isPluginAvailable('PushNotifications')
}

function platform(): 'ios' | 'android' | null {
  const p = Capacitor.getPlatform()
  return p === 'ios' || p === 'android' ? p : null
}

export async function getPushPermission(): Promise<PushPermission> {
  if (!isPushCapable()) return 'denied'
  const { receive } = await PushNotifications.checkPermissions()
  return receive === 'granted' ? 'granted' : receive === 'denied' ? 'denied' : 'prompt'
}

/** Shows the phone's "Allow notifications?" prompt (only ever once). */
export async function requestPushPermission(): Promise<PushPermission> {
  if (!isPushCapable()) return 'denied'
  const { receive } = await PushNotifications.requestPermissions()
  const perm: PushPermission = receive === 'granted' ? 'granted' : receive === 'denied' ? 'denied' : 'prompt'
  await syncPushRegistration()
  return perm
}

async function saveToken(token: string, permission: PushPermission) {
  const p = platform()
  if (!p) return
  const { data } = await supabase.auth.getSession()
  if (!data.session) return
  const { error } = await supabase.rpc('register_device_token', {
    p_platform: p,
    p_token: token,
    p_permission: permission,
  })
  if (error) console.error('[push] register_device_token failed', error.message)
}

/**
 * Registers this device with Apple/Google (when allowed) and reports the
 * current permission. Safe to call often: on launch, on foreground, after
 * sign-in, after a permission prompt.
 */
export async function syncPushRegistration(): Promise<void> {
  if (!isPushCapable()) return
  try {
    const permission = await getPushPermission()
    if (permission === 'granted') {
      // The 'registration' listener (installPushListeners) saves the token.
      await PushNotifications.register()
    } else {
      // Not allowed: still report it for a token we registered earlier, so
      // the server switches this device to email.
      const stored = localStorage.getItem(TOKEN_KEY)
      if (stored) await saveToken(stored, permission)
    }
  } catch (err) {
    console.error('[push] sync failed', err)
  }
}

/** Removes this device from the signed-in account. Call before Log Out. */
export async function unregisterThisDevice(): Promise<void> {
  if (!isPushCapable()) return
  const stored = localStorage.getItem(TOKEN_KEY)
  if (!stored) return
  try {
    await supabase.rpc('unregister_device_token', { p_token: stored })
  } catch {
    // Best effort; a stale row stops receiving once another account claims
    // the token or it goes 14 days without a report.
  }
}

let listenersInstalled = false

/**
 * One-time setup, from PWAProvider: Android channels, token capture, and
 * tap handling (opens the Request/ToDo the notification is about).
 */
export async function installPushListeners(navigate: (path: string) => void): Promise<void> {
  if (!isPushCapable() || listenersInstalled) return
  listenersInstalled = true

  if (platform() === 'android') {
    for (const ch of ANDROID_CHANNELS) {
      try {
        await PushNotifications.createChannel({ ...ch, sound: ch.importance >= 3 ? 'default' : undefined })
      } catch {
        // Older Android without channels — nothing to create.
      }
    }
  }

  await PushNotifications.addListener('registration', async ({ value }) => {
    localStorage.setItem(TOKEN_KEY, value)
    await saveToken(value, await getPushPermission())
  })

  await PushNotifications.addListener('registrationError', (err) => {
    console.error('[push] registration error', err)
  })

  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const path = (notification.data as { path?: unknown } | undefined)?.path
    if (typeof path === 'string' && path.startsWith('/')) navigate(path)
  })
}
