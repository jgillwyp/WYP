# WYP Notifications Plan — push notifications and the Profile screen

Drafted 2026-12-01. Status: **Profile screen built (step 1); push code
written for ToDo Reminders and Overdue (step 2), waiting on Apple/Firebase
setup and migration 108.**

## Push, as built 2026-12-01

- **Native:** `@capacitor/push-notifications` 8.1.3. Android declares
  `POST_NOTIFICATIONS`; the Firebase Gradle plugin turns on automatically
  once `android/app/google-services.json` exists. iPhone: `aps-environment`
  entitlement, AppDelegate forwards the device token, and
  `MainViewController.swift` registers the plugin explicitly (same as the
  Browser plugin); the package is linked in `project.pbxproj`.
  `capacitor.config.ts` shows notifications while the app is open.
- **Migration 108:** `device_tokens` (written through
  `register_device_token()` / `unregister_device_token()`), and
  `profiles.notify_via` / `push_scope`.
- **App:** `app/src/lib/pushNotifications.ts`. Creates the six Android
  categories, registers the device and reports its permission on launch,
  foreground and sign-in, opens the item when a notification is tapped
  (via `PWAProvider.tsx`), and removes the device on Log Out.
- **Profile:** "Send by" Email / Device Notification, "Send Notifications for"
  Reminders / All, and a "This device" line. Installed app only.
- **Server:** `app/src/lib/push.ts` sends to Apple (APNs, HTTP/2, .p8 key)
  and Google (FCM HTTP v1, service account) with no extra packages, deletes
  dead tokens, and only uses devices that reported "allowed" in the last 14
  days. ToDo Day before / Day of / Day after (`cron/tick`) and Minutes before
  (`cron/minutes-before`) try push first, then email.
- **Not yet:** Reminders for Requests sent to you (the Recipient is matched
  to an account by email), the other four categories, the Mark Done button,
  and iPhone's per-category settings check.
- **Env vars:** `APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID`,
  `FCM_SERVICE_ACCOUNT_JSON` (optional `APNS_BUNDLE_ID`).

Builds on item 3 ("Push notifications") of
`docs/WYP_Capacitor_Native_App_Strategy.md`. That document explains why push
goes through the native app (Capacitor), not the browser.

## Goals

1. **Phone notifications from the installed WYP app** on Android and iPhone,
   controlled by each phone's own notification settings.
2. **Notifications that make sense without being opened.** Each Reminder
   shows the Request or ToDo's Description. Tapping it opens that item in the
   app.
3. **A Profile screen** where the account holder manages their name, time
   zone and how they want to be reached.

## Decisions (Jim, 2026-12-01)

- **No Text option for the account holder.** It was considered for ToDo
  Reminders and dropped: App notifications cover Reminders for free, while
  Text would add Twilio fees, a campaign update, phone verification and
  STOP/START handling. Browser-only users stay on email. Request Texting to
  Contacts is unaffected. Revisit if testers without the app ask for it.
- **Push is free** for every account.
- **App notifications come in two flavors:** "Reminders" (Overdue notices
  count as Reminders; everything else by email) or "All."
- **Build order starts with the Profile screen.**

## How the phone's settings are honored

Once WYP sends real push notifications, the phone applies the person's own
settings automatically. We send the notification, and the phone decides
whether and how to show it. We can't override those settings, and we don't
need to code anything to respect them.

- **iPhone:** Settings → Notifications → Would You Please controls every
  option: allow or block, lock screen, banners, sounds, badges, Show
  Previews, scheduled summary, and how Focus modes treat it.
- **Android:** the system has an app-wide on/off, plus one switch for each
  **notification category** the app defines. Each category can have its own
  sound, pop-up and lock-screen behavior. WYP should define the categories
  below so Android users get the same fine-grained control iPhone users have.
- **Permission is asked first on both.** iPhone and Android 13+ both show an
  "Allow notifications?" prompt. Ask when the person chooses App
  notifications on Profile, not on first launch. If they say no, WYP keeps
  using email for them.

## Notification categories

On Android these become the categories listed under the app in Settings.
iPhone has no settings for each category, so they are used there to group
notifications in Notification Center and to choose how urgent each one is.

| Category | What it covers | Sent when | Default importance | iPhone urgency |
|---|---|---|---|---|
| **Reminders** | Day before, Day of and Minutes before, for your own ToDos and for Requests sent to you | "Reminders" or "All" | High (sound + pop-up) | Time Sensitive for Minutes before*, Active otherwise |
| **Overdue** | The one-time Day after notice, for your ToDos and Requests sent to you | "Reminders" or "All" | High (sound + pop-up) | Active |
| **Request Activity** | Your sent Requests: marked Done, Receipt Confirmed, Dialog added, Recipient changes | "All" only | Default (sound, no pop-up) | Active |
| **New Requests** | A new Request sent to you by another WYP user | "All" only | Default | Active |
| **Daily Summaries** | "Your Reminders went out" digest | "All" only | Low (silent) | Passive (no sound) |
| **Account** | Subscription and billing notices, service notices | "All" only | Low (silent) | Passive |

\* "Time Sensitive" lets a notification through most iPhone Focus modes and
needs a separate permission from Apple. It suits only Minutes before (a
call in 10 minutes). Without that permission, Minutes before is sent as
Active like the rest.

Each notification is also tagged with its Request or ToDo id. Repeat
notifications about the same item then stack together instead of piling up
separately.

## Notification content

People shouldn't need to open a notification to understand it. Every Reminder
and Overdue notification carries the Description:

- **Title:** what kind of notice it is and when the item is due.
  - "Due tomorrow — 12/03"
  - "Due today at 2:00 PM"
  - "Due in 10 minutes"
  - "Overdue since 12/01"
- **Subtitle:** whose item it is. On iPhone this is a separate line; on
  Android it's merged into the title.
  - "ToDo · Work"
  - "Request from Brett Jackson"
- **Body:** the Description, cut to about 180 characters with "…" so it fits
  the expanded view on both phones.
- **Tapping it** opens that item directly in the app: ToDo Detail, Response
  Detail (a Request sent to you), or Request Detail (your own sent Request).
  This uses the same link handling already working on both phones since
  2026-11-10.

Example (ToDo, Day of):

> **Due today at 2:00 PM**
> ToDo · Home
> Call the HVAC contractor about the second-floor thermostat and confirm the Thursday appointment.

**Privacy on the lock screen.** A Description can be personal. Both phones
already let people hide notification text until the phone is unlocked:
iPhone's Show Previews defaults to "When Unlocked," and Android has a
lock-screen setting for each category. WYP should mark the Reminders and
Overdue categories "private" on Android. The lock screen then shows "Would
You Please — Reminder" and the Description appears after unlocking.

**Later option: a Mark Done button** on the notification itself (both phones
support action buttons). This would let someone finish a ToDo without opening
the app. It's worth adding once the basics work.

## Who gets push, and the fallbacks

Push only reaches a **WYP account holder who has the installed app, chose App
notifications, and allowed notifications.** Everyone else keeps getting what
they get today:

- **Requests sent to someone without an account:** unchanged, email or text
  as today.
- **Requests sent to a WYP user:** they can get push. We already match a
  Recipient's email to an account (`get_account_status_by_email()`, used for
  the email footer).
- **People using WYP only in a browser:** email.

## Profile screen — built 2026-12-01

**Housekeeping → Profile** (`/account/profile`), also linked from Account
Options. Mockup: `design/screens/WYP_profile_palette1.html`.
Component: `app/components/ProfileForm.tsx`.

Built now:

- **Email** (shown, read-only; the sign-in address)
- **First Name, Last Name, Display Name** (the same fields Create Free
  Account collects)
- **Time Zone** (the same lookup Add Contact uses)

Added with push (the mockup's "Reminders and Notifications" section, shown
only inside the installed app):

- **Send by:** Email / Device Notification, and for Device Notification,
  **Send Notifications for:** Reminders / All. (Renamed from "Reach me by" / "App notifications" / "Notify me about", 2026-12-01.)
- **This device:** whether notifications are allowed on this phone. If the
  person denied it earlier, explain how to turn it on in the phone's
  Settings, since the app can't ask twice.

## Technical outline for push

1. **Native setup:** add `@capacitor/push-notifications`. Turn on the Push
   Notifications capability in Xcode and create an APNs key in the Apple
   Developer account. Create a Firebase project for Android messaging. Add the
   Android notification permission and the category definitions.
2. **Database (one migration):**
   - `device_tokens` table: owner, platform, token, last seen. Owner-only
     access, with explicit grants as required since October 30.
   - On `profiles`: `notify_via` (`email` / `push`) and `push_scope`
     (`reminders` / `all`).
3. **App:** register the device token on launch and when the person signs in,
   and remove it on Log Out. This stops a shared phone from receiving the
   previous person's notifications.
4. **Send path:** one shared "notify the account holder" helper chooses push
   or email from `notify_via` and `push_scope`, falling back to email when no
   device can be reached. The cron job's ToDo Reminder phases call it, and so
   do the Received-Request Reminder phases and Request Activity sends.
5. **Notifications turned off:** Apple and Google accept a notification
   even when the person has turned notifications off on the phone, so the
   server can't tell on its own. Each time the app opens or comes back to
   the foreground, it checks the phone's setting and saves it with the
   device token: allowed or not (both phones), iPhone's finer settings,
   and on Android whether one of our categories is turned off (both need
   a little native code). When every device for a person is off, or the
   category is off, or no device has checked in for about two weeks, the
   send helper uses email instead. Profile's "This device" line shows the
   state and explains how to turn notifications back on in Settings.
6. **Dead tokens:** when Apple or Google reports a token is no longer valid,
   delete it so we stop sending to an uninstalled app.
7. **Privacy Policy:** add Apple and Google push services as sub-processors,
   and mention the notification preference. Update the stores' privacy forms
   to match.

## Suggested order

1. **Profile screen** — done.
2. **Push notifications:** native setup, device tokens, Profile's Send by
   section, the Reminders and Overdue categories first.
3. **Remaining categories**, then the Mark Done action button.
