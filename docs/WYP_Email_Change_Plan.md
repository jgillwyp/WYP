# Changing an Account's Email Address: Plan

Status: planned 2026-12-03. Steps 1–3 built 2026-12-07 (migration 112, run by Jim the same day). Step 4 done 2026-12-07: Privacy lists past addresses; Getting Started has an efficiency tip on changing your email.

As built, two simplifications from the plan below:
- A trigger on `auth.users` records the past address, moves the allowlist rows, and releases an address taken by someone else. The server route never relies on the browser to say what the old address was.
- `/api/account/email-changed` therefore only updates the Stripe email, sends the old-address notice, and handles the Done step's two options (update own Contacts, tell Contacts' owners).

## The problem

Someone who leaves a company, marries, or divorces can't move their Would You Please account to a new email address today. They either lose their history or end up running two accounts.

## What already works in our favor

- **Everything a person owns is tied to the account's ID, not its email.** That covers Requests, ToDos, Contacts, Categories, attachments, Dialog, settings, and their Stripe subscription. Changing the email in place keeps all of it, with nothing to copy.
- **Supabase can change an account's email** (`updateUser({ email })`) after the new address is confirmed with a code. The account ID stays the same.
- **Texting consent isn't affected.** It is tied to phone numbers (a Contact's number, or the account holder's own Profile number), not to email.
- **Emails the app sends to the account holder** (ToDo Reminders, digests, Done notices) look up the current address each time, so they follow the change automatically.

## What breaks without more work

These are the places where the email address itself is the link between records.

1. **Requests received.** Received Requests are found by comparing the sign-in email with the email on other people's Contacts (migration 012 onward). After a change, everything sent to the old address drops out of Received, Response Detail, Archive's Received view, Received print, and Calendar View.
2. **Messages sent to them.** Other people's Contacts still hold the old address, so new Requests, Reminders and change notices go to a mailbox they may no longer have. The delivery lookup that applies their own Profile overrides (`get_recipient_delivery`, migration 109) and the "thank you for being a member" email footer (`get_account_status_by_email`, migration 076) also stop recognizing them.
3. **Their own Contacts that point at themselves.** A self-sent Request uses a Contact holding their old address.
4. **Lists keyed by email.** `beta_allowlist` sets the tester price and Admin's Beta group, and `tier_toggle_allowlist` controls the testing-only Subscribed toggle and Test Storage Cap.
5. **The Stripe customer record** keeps the old address, so Stripe receipts go there.
6. **The sign-in email route** (`/api/auth/send-email`, our Supabase Send Email hook) treats every auth email as a sign-in code sent to the current address. An email-change confirmation needs different wording and must go to the new address.

## Design

### A. Remembering past addresses (fixes items 1 and 2)

A new table, `account_past_emails`:

- `user_id`
- `email` (lowercased)
- `changed_at` (when they moved off it)
- `released_at` (null until someone else takes the address)

A row is added at the moment the email change is confirmed.

**Matching rule.** A past address still counts as "you" for Requests sent to it, with one limit. If someone else later signs up with that address (for example, a company gives it to a new employee), it only counts for Requests created *before* that signup. `handle_new_user()` sets `released_at` whenever a new account's email matches a past-address row.

**One helper replaces about 20 copies of the same check.** Every received-side function currently starts with `v_email := lower(trim(auth.jwt() ->> 'email'))` and compares Contact emails to it. A new `my_email_match(contact_email, request_created_at) returns boolean` (security definer, reads the session's own ID) checks two things:

- the current sign-in email, or
- an unreleased past address, or a released one where the Request predates `released_at`.

Each function is redefined to call it. The final list comes from the database, not from memory:

```sql
select proname from pg_proc where prosrc like '%auth.jwt() ->> ''email''%'
```

This finds whichever versions are actually live.

The same rule applies to these lookups by address:

- `get_recipient_delivery(email)`
- `get_account_status_by_email(email)`
- the Admin "Received" counts that join a Contact's email to `auth.users`

A past, unreleased address resolves to the account that used to own it. That way, a sender who still has the old address on file reaches the right person through their Profile delivery choices, including push notifications.

### B. Changing the address (Profile)

**Screen.** Profile's read-only "Email:" row gains a **Change** link. It opens a dialog in three steps:

1. Enter the new address. The app checks it isn't already used by another account; Supabase refuses that anyway, and we show a plain message.
2. "We sent a code to ‹new address›." Enter the code, with a Send-again button. This mirrors `/login`'s code screen.
3. Done:
   - "Your account now uses ‹new address›. Requests sent to your old address will still appear in Received."
   - An opt-in checkbox: "Tell people who have me as a Contact about my new address" (section C).
   - An option to update their own Contacts that use the old address (item 3). This is their own data, so there is no consent question; it simply asks.

**Supabase settings Jim changes in the Dashboard:**

- Authentication → Providers → Email → **"Secure email change" OFF**. When on, Supabase also requires confirming from the *old* address, which someone who has left a company can't do. The tradeoff: anyone holding a signed-in device could move the account. To offset that, the old address gets a notice email ("Your Would You Please email was changed to ‹new›. If this wasn't you, reply to this email."). If the old mailbox is dead, nothing is lost.
- The email-change confirmation goes through our Send Email hook, so no Dashboard template edit is needed.

**`/api/auth/send-email` changes.** It branches on the hook payload's `email_data.email_action_type`:

- `email_change`: send a "Confirm your new email address" code email to `user.new_email`.
- Anything else: today's sign-in email, unchanged.

Supabase's payload for email changes carries two tokens (`token`, `token_new`) whose pairing with the old and new addresses is documented confusingly. With Secure email change off, there is one confirmation to the new address. Which field holds its code gets confirmed with a real test before shipping, not assumed.

**After confirming:** `supabase.auth.verifyOtp({ email: newEmail, token, type: 'email_change' })`, then refresh the session so the new address is in the sign-in token that the matching functions read.

**New server route `/api/account/email-changed`.** Called right after a successful confirmation, it:

- inserts the `account_past_emails` row (service role, keyed to the caller's own ID from the forwarded sign-in token),
- moves their rows in `beta_allowlist` / `tier_toggle_allowlist` to the new address (item 4),
- updates the Stripe customer's email if they have one (item 5),
- sends the notice to the old address,
- logs an `events` row.

Each step is safe to run twice, so a retry after a dropped connection does no harm.

### C. Telling the people who have them as a Contact (optional, opt-in)

If the box in B step 3 is checked:

- Find every other account with a Contact whose email matches the old address.
- Email each owner once: "‹Display name› has a new email address: ‹new›. Update your Contact." with a button to that Contact's detail screen.
- Nothing is changed for them automatically. Each owner decides.

It is opt-in because sharing the new address is a privacy choice. If not checked, nothing is sent, and their Requests still reach the person through past-address matching (section A), in the app if not by email.

## Build order

1. **Database (one migration):**
   - the `account_past_emails` table (RLS: owner can see their own rows; writes only from the server route),
   - the `my_email_match()` helper,
   - every email-matching function redefined to use it,
   - the lookup functions widened,
   - `handle_new_user()` setting `released_at`.

   Nothing user-visible changes yet, since there are no past addresses. Test: Received still works exactly as today.
2. **The change flow:** Profile's Change dialog, the Send Email hook branch, `/api/account/email-changed`, the old-address notice, the allowlist and Stripe updates, and the own-Contacts update. Test with a spare account: change it, confirm Received history stays, and confirm a new Request sent to the old address still appears.
3. **Notify Contacts' owners** (section C), with its email template.
4. **Help, Privacy, and Terms:** a Profile topic in Getting Started, and a Privacy sentence that past addresses are kept to keep received history together.

Steps 1 and 2 ship together; the Change link stays hidden until both are done. Step 3 can follow.

## Decisions (Jim, 2026-12-07)

1. **Secure email change: OFF**, with a notice email to the old address.
2. **Past addresses keep working for new Requests** sent after the change, until someone else signs up with that address.
3. **Merging two existing accounts: out of scope.**
4. **No Admin view** of past addresses yet.
