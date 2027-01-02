# WYP development history

This is the full, append-only log of every batch of work on this project —
migrations, features, bug fixes, and the reasoning/decisions behind them —
split out of `CLAUDE.md` on 2026-12-27 once that file had grown past 12,000
lines and was being loaded into every single session's context before any
work started. Nothing below was edited, trimmed, or reworded in the move —
it is byte-for-byte what was in `CLAUDE.md` before the split, in the same
order it was originally written.

`CLAUDE.md` itself now holds only the project's current, stable reference
material (stack, commands, repo layout, design system, entitlements, auth,
database, scope discipline, working style) — read that file first. This
file is where you look up *why* something is built the way it is, or
whether a specific migration has been confirmed run.

**The convention, unchanged from before the split — read this before
appending:**

- Every batch of work gets one new bullet, appended at the end of this
  file, never inserted earlier and never alphabetized or reordered.
- Lead with a bolded one-line summary in **bold**, including the date and
  whether a migration/schema change is involved and its confirmed-run
  status.
- Quote the owner's own words verbatim where they gave the instruction or
  a key piece of reasoning, rather than paraphrasing.
- Record the actual reasoning/tradeoffs, not just what was built — future
  readers (including a future AI session) need to know *why*, not only
  *what*.
- Note verification status (`npx tsc --noEmit`/`npm run lint`, or `npm run
  build` when it was actually run) and whether a mockup was updated.
- **Past entries are never rewritten after the fact.** If something
  described in an old entry turns out to be wrong, or gets superseded,
  that correction is its own new entry at the end — the old entry stays
  exactly as written, as a record of what was true/believed at the time.
- A migration's own "confirmed run" status is appended to its *existing*
  entry's own header line once the owner confirms it (e.g. "— migration
  119, confirmed run by Jim, 2026-12-27"), since that's a status update to
  the same fact, not a new fact — this is the one kind of edit this
  convention treats as acceptable, and even then only that one line.

---

- **Feedback dialog gains image attachments, pasted or picked, plus a
  platform-specific screenshot hint — new (2026-11-22), no migration.**
  Jim: "add the ability to paste captured images into the feedback email
  dialog. Perhaps include a short platform-specific explanation for how to
  capture screen images." New shared `app/src/lib/useFeedbackImages.ts` —
  a hook, not a shared component, same precedent as `useSpeechDictation.ts`:
  the logic (file reading, validation, paste handling) is meaty and
  identical by both callers, while each dialog's own surrounding JSX stays
  duplicated per this codebase's usual per-file convention. A desktop
  screenshot tool (Win+Shift+S, Cmd+Shift+4) puts the image straight on the
  clipboard, so pasting (wired via `onPaste` on the message `<textarea>`,
  reading `e.clipboardData.items` for an `image/*` entry) is the natural
  path there; a phone's own screenshot only ever saves to Photos/Gallery,
  never the clipboard, so a new "Attach Screenshot" button (a hidden
  `<input type="file" accept="image/*" multiple>`) is the real path on
  mobile — `screenshotHint()` picks one short, accurate sentence per
  platform via the existing `isIOSDevice()`/`isAndroidDevice()`/
  `isMacOSDevice()` (`platform.ts`), safe to call directly (no mount-effect
  deferral needed) since this hint is only ever rendered once the dialog is
  already open, same reasoning `AddToCalendarAlarmsDialog.tsx`'s own
  guidance text already established. Capped client-side at 3 images / 5 MB
  each, with a thumbnail strip (new `.feedback-img-row`/`.feedback-img-
  thumbs`/`.feedback-img-thumb` CSS) and a small × to remove one before
  sending. **Real lint catch**: the hook's first draft also returned a
  `fileInputRef` alongside the plain `images`/`error` state in one object —
  ESLint's `react-hooks/refs` rule treats a whole returned object as
  ref-tainted once any property on it is a ref, which then flagged every
  other plain-value read off `feedbackImages.*` in render as an illegal ref
  access; fixed by keeping the hidden file input's own ref local to each
  caller (`MainScreen.tsx`, `AboutForm.tsx`) instead of inside the hook's
  returned object. `/api/feedback/send/route.ts` now accepts an `images`
  array and sends them as real `nodemailer` attachments — never stored
  anywhere, matching this route's own existing "no stored record of a
  submission" design — with `parseImageAttachment()` re-enforcing the same
  3-image/5 MB caps server-side, since the client's own limits are only
  ever a courtesy. `npx tsc --noEmit`/`npm run lint` both clean (two
  harmless `@next/next/no-img-element` warnings for the thumbnail
  previews, same as this app's existing attachment-preview usages of plain
  `<img>`). No mockup — this dialog has never had one.
- **Two Feedback-dialog image-attachment follow-ups, same day, both real
  modal-positioning bugs on Android (2026-11-23), no migration.** Jim
  tested on Android/iPhone and confirmed the attach/paste feature itself
  working on both; a reported Windows screenshot-shortcut failure turned
  out to be PowerToys having disabled the Win key on his own machine, not
  a WYP issue. Two real layout bugs surfaced from the same test: (1) the
  Feedback dialog (`MainScreen.tsx`, `AboutForm.tsx`) "opens as cut-off on
  the top" — it uses plain `.modal`, which centers at `top: 34%` via
  `translate(-50%, -50%)`; once the 2026-11-22 image-attachment feature
  made this dialog tall enough to need its own scroll on a short phone,
  centering pushed its top edge above the visible viewport. (2) The
  Advanced Search Filters dialog "could be a little taller to not cut off
  the Cancel and Search buttons" — its existing `.advsearch-modal`
  (2026-11-15) used a flat `max-height: 92vh` with no accounting for a
  device's own bottom gesture-nav safe area, so the last slice of the
  dialog (where Cancel/Search sit) could land under it; separately, plain
  `vh` on a mobile browser with a collapsing address bar doesn't track the
  real visible height the way `dvh` does (same reasoning `.app`'s own
  `100vh`/`100dvh` pair already established, 2026-08-xx). Fixed both with
  the same shape of change: `top` captured once into a CSS custom property
  so `max-height` can subtract it, a `100vh`/`100dvh` pair (dvh wins where
  supported), and an explicit bottom reserve —
  `max(16px, env(safe-area-inset-bottom, 0px) + 10px)` — the same shape
  `.updatebanner`'s own `padding-bottom` already uses for this exact
  gesture-nav zone. New `.feedback-modal` class (`app/globals.css`) mirrors
  `.advsearch-modal`'s own top-anchor/scroll-cap approach; applied via
  `className="modal feedback-modal"` at both Feedback dialog call sites.
  `npx tsc --noEmit`/`npm run lint` both clean.
- **Real-usage tracking — `feature_usage` table, Dialog entries wired up as
  the first tracked feature, new Admin "Feature Usage" report — migration
  103, confirmed run by Jim, 2026-11-23.** Jim: "I am interested
  in automatically keeping track of app usage within Checklist (add a 'Add
  a Dialog entry'). This could potentially be used on an ongoing basis (and
  reported back for product development)." Scoped via `AskUserQuestion` to
  the general, reusable mechanism rather than a one-off hack for Dialog
  alone, since the stated intent is clearly ongoing/extensible. Mirrors
  `ad_events`/`log_ad_event()`/`admin_get_ad_activity()` (migration 097,
  2026-11-15) almost exactly — a dedicated, deny-all table is a better fit
  than overloading `public.events`, which is keyed to Request/ToDo/Dialog/
  Contact/Link *subjects* and has no admin-reporting layer of its own;
  `events` is left completely untouched. New `feature_usage` (`id`, `at`,
  `user_id`, `feature` text with a CHECK constraint — same idiom
  `ad_events.kind` already uses) plus three functions: `log_feature_usage
  (p_feature)` (fire-and-forget from the client, same posture as
  `log_event()`/`log_ad_event()`), `get_my_feature_usage()` (powers the
  Checklist's own auto-check — the caller's own distinct feature list, no
  admin check needed since it's scoped to `auth.uid()`), and
  `admin_get_feature_usage()` (same `p_from`/`p_to`/`p_granularity`/
  `p_cohort`/`p_profile_id` shape and Sunday-week/calendar-month bucketing
  as `admin_get_ad_activity()`, one `bigint` column per tracked feature —
  adding a second feature later needs its own small migration, same
  drop-then-create precedent every other `RETURNS TABLE` addition in this
  schema already uses, same tradeoff `admin_stats_requests()`'s own
  many-column shape already accepted). **Real pre-existing gap closed as
  part of this**: Dialog entries added from the *owner's* own side (Create
  Request, Request Detail, Create ToDo, ToDo Detail — all four are plain
  client-side `dialog` table inserts) had never logged anything anywhere,
  unlike the two RPC-mediated recipient paths (`add_dialog_by_token`,
  `add_dialog_as_recipient`), which already write to `events`. New shared
  `app/src/lib/featureUsage.ts` holds just a `TrackedFeature` type — the
  one place a future feature key gets added, so a typo at any of the now-5
  call sites (the four owner-side inserts, plus `ResponseDetailForm.tsx`'s
  signed-in-recipient `add_dialog_as_recipient` path — the anonymous
  `/r/[token]` path, `RequestResponseForm.tsx`, has no session for
  `auth.uid()` to attribute to, so it's deliberately not wired) fails to
  compile instead of silently never matching. New checklist row, "Add a
  Dialog entry" (`TesterChecklistForm.tsx`), which — unlike every other
  item on that screen — auto-checks itself the moment
  `get_my_feature_usage()` reports it, and can't be manually unchecked
  once it has (merged into the existing `localStorage` checkmarks, not a
  separate state). New Admin > Feature Usage report
  (`AdminFeatureUsageForm.tsx`, `/admin/feature-usage`), a straight port of
  Ad Activity's own shape onto the new RPC, reachable from a new
  Housekeeping row under the Admin tab; the `.xlsx` export route's generic
  `ENTITY_CONFIG` path picks it up with no bespoke branch, same as Ad
  Activity's own entry. `npx tsc --noEmit`/`npm run lint` both clean. No
  mockup — this feature family has none.
- **Tester Checklist marks which activities genuinely require a
  Subscription; two new items added (2026-11-23), no migration.** Jim:
  "There should be an indication of which activities require a
  Subscription." Scoped via `AskUserQuestion` to the Checklist only (not
  the Admin report), and to items that are actually gated on
  `tier === 'subscriber'` — not the free-tier-available-with-caps ones
  (Attachments: 100 MB; Repeat: 3 concurrent), which don't require
  anything, just cap it. New `ChecklistItem.requiresSubscription`, rendered
  as a `" — Subscriber feature"` badge after the title using the existing
  `.checkword` component (the same brand-blue/bold span Account Options'
  own squint-test keyword prefixes already use, 2026-11-02). Three items
  carry it: "Try Voice Dictation" (already existed, confirmed genuinely
  gated — `tier === 'subscriber'` on every Description/Dialog field across
  Create/Detail screens), and two new items Jim asked to be added outright
  since neither existed on this screen before — "Try Receipt Confirmation"
  (Account Options → Requests (sent) → "Show optional Receipt
  Confirmation," Subscriber-only per migration 074, then the per-item
  checkbox on Create Request) and "Try Request Texting" (choosing Text as
  a Contact's send method, unlocked for Subscribers per migration 079 —
  confirmed against `AddContactForm.tsx`'s own `tier === 'subscriber'`
  gate and its exact `gatenote` wording, "Saving will email this Contact a
  link to approve text messaging"). `npx tsc --noEmit`/`npm run lint` both
  clean. No mockup — this screen has never had one.
- **Feature-usage tracking widened to all 13 Checklist features; Admin
  date-filter wrap fix on Android — migration 104 confirmed run by Jim,
  2026-11-23.** Jim: "the only feature I see tracked is Dialog Entry. I
  expected all features to be tracked," plus, on Android, Admin report
  date filters didn't fit and a wrapping To date lost its "To" label.
  `TrackedFeature` (`featureUsage.ts`) now covers dialog_entry,
  request_created, todo_created, request_responded, attachment_added,
  voice_dictation, receipt_confirmation, request_texting, reminder_set,
  repeat_set, calendar_view, archive_used, print_used — each wired at its
  real action site (print once in `platform.ts`'s shared print helper).
  Migration 104 widens the CHECK constraint and `admin_get_feature_usage()`
  (drop-then-create) to one column per feature; `AdminFeatureUsageForm.tsx`
  and the `.xlsx` export's `feature_usage` config list all 13. Filter-bar
  label+input pairs (`AdminStatsShared.tsx`, `globals.css`) are now wrapped
  together so a label always wraps with its own field. The form rewrite was
  accidentally rejected mid-session by a stray click and restored from the
  transcript in a new session. `npx tsc --noEmit`/`npm run lint` clean.
  **Month-picker width follow-up, same batch**: Android Chrome's
  `<input type="month">` reserves internal room for its own dropdown
  indicator, so the existing 16px font (kept to avoid iOS auto-zoom on
  focus) clipped "September 2026" to "September 202" at the original
  162px. New `.statfilterinput[type="month"] { min-width: ... }` rule in
  `globals.css`: 210px fit Android but made the filter bar wrap on
  Windows; **180px** (Jim's own estimate) fits both. Confirmed by Jim on
  Android and Windows (iPhone isn't an Admin login, but it already fit
  like Windows did).
- **Inbound SMS: START now re-opts a Contact in, every outcome is logged —
  migration 105 confirmed run by Jim, 2026-11-24.** Jim: a STOP
  reply to a WYP text didn't update the Contact, and texts still didn't
  arrive after replying START. `app/api/sms/inbound/route.ts` previously
  wrote nothing to the log, so whether Twilio's webhook arrived, failed
  signature validation (403), or matched no Contact was invisible. It now
  logs all three, trusts Twilio's own `OptOutType` param (Advanced Opt-Out)
  ahead of the plain keyword match, and handles START/UNSTOP/YES via new
  `set_sms_opt_in_by_phone()`, which clears `sms_opted_out_at` and restores
  `send_by = 'text'`, but only for a Contact that had real web-opt-in
  consent. `set_sms_opt_out_by_phone()` now returns the matched-row count
  (void → integer, drop-then-create). Root cause of Jim's specific STOP
  failure not yet confirmed. Suspects: the Twilio console webhook URL
  (apex vs. `www`, which changes the signature), or `sms_consent_phone`
  not stored as `+1XXXXXXXXXX`.
  **Root cause found and fixed the same day — a Twilio console setting,
  not code.** The Messaging Service's Settings → Inbound messages was set
  to "Receive the message," which keeps inbound texts in Twilio and never
  calls a webhook, so no STOP/START had ever reached WYP. Jim switched it
  to "Send a webhook" → `https://www.wouldyouplease.com/api/sms/inbound`
  (POST). Confirmed in the new logs: STOP and START each arrived and
  updated all 3 Contacts sharing +19253515407. `sms_consent_phone` was
  already stored correctly. A text Request sent afterward arrived. The
  earlier undelivered Request was most likely blocked by Twilio's own
  opt-out list from the first STOP, which WYP never learned about. Side
  effect to remember: START re-enables texting on every Contact sharing
  the number, including one deliberately set to email.
- **Texting-stopped status now visible to the account holder (2026-11-24),
  no migration.** Jim, with his own mockup: a STOP reply flips the
  Contact's `send_by` to email, and Contact Detail's texting `.gatenote`
  only rendered while Text was selected, so nothing explained why texts
  had stopped. `ContactDetailForm.tsx` now shows "Texting stopped by
  `<Contact name>` on MM-DD-YYYY" (local date, new `formatMDYYYYLocal()`)
  whenever `sms_opted_out_at` is set, regardless of which chip is
  selected; it replaces the old "This Contact has opted out" note.
  `ContactsList.tsx` rows append a red " · texting stopped". Both clear
  automatically once a START reply clears `sms_opted_out_at`. `npx tsc
  --noEmit`/`npm run lint` clean. No mockup beyond Jim's screenshot.

## Known gaps

- **Live Privacy Policy page, `/privacy` (2026-09-01, `app/privacy/page.tsx`
  + `app/privacy/privacy.css`).** Jim asked for a data privacy statement to
  give end users; built directly as a live route (his choice over a
  reviewable .docx/markdown file) rather than mocked up first — plain prose
  content with no Palette-1 form/button components involved, so the
  mockup-first rule doesn't apply. No `RequireAuth`, same as `/` and
  `/login`. Content names real sub-processors (Supabase, Vercel, Hostinger,
  the Microsoft Office Online Viewer, the visitor's own browser's speech
  engine for Voice Dictation) and is careful not to overstate two things
  that aren't live yet — no payment processor is connected (Subscribed? is
  still testing-only) and the PRD's free-tier one-year-retention model has
  no automated deletion job behind it. This was written to be accurate, not
  as legal advice — flagged directly to Jim that a lawyer should review it
  before relying on it for jurisdiction-specific obligations (GDPR, CCPA,
  etc.). Linked from the landing page's footer only; not yet linked from
  `/login` or the authenticated app's own Account screen.

- **Contact deletion, cascading to its Requests (2026-09-01,
  `app/api/contacts/delete-cascade/route.ts`,
  `app/components/ContactDetailForm.tsx`).** Answers `/privacy`'s own
  deletion promise. A genuine hard delete (both `contacts` and `requests`
  already carry owner-only DELETE RLS policies, and `dialog`/`attachments`
  cascade away via their own FKs) — not the `deleted_at` soft-delete
  originally proposed; see the decisions log's 2026-09-01 entry for the
  full reasoning, including the `requests.contact_id on delete set null`
  trap that meant deleting the Contact row alone would have silently
  orphaned its Requests into ToDos instead of removing them. Contact
  Detail gained a live Request Activity Summary (Open/Done/Total, new
  `.actsummary` CSS) and a Delete Contact control (new `.btn-danger`) with
  a confirmation modal — the modal warns about outstanding Open Requests
  ("this link is no longer available" for any recipient who clicks after
  deletion) but the generic dead-link message on `/r/[token]` itself is
  unchanged, per Jim's own instruction. Standalone Request/ToDo deletion
  (outside a Contact cascade) stays out of scope — Jim confirmed
  Archive-only is fine, no Detail-screen entry point needed. No mockup —
  built directly from Jim's own reference screenshot; flagged in
  `design/README.md`. **Same-day follow-up**: Jim then asked for exactly
  that Archive-only entry point after all — a third "Delete" Action chip
  on `/archive` (`app/api/requests/delete-many/route.ts`), alongside
  Archive/UnArchive, operating on the already-Archived Sent Requests/ToDos
  set and hidden for Received (no permission model for a recipient to
  delete a Request they don't own). See the decisions log's second
  2026-09-01 entry for the full write-up, including the same-day
  `.deletewarn` missing-space bug fix on Contact Detail.

- The UI spec is `design/spec/WouldYouPlease_UI_Design_Specification_v2_9.docx`.
  All 27 `§` references in the repo resolve against it. §6 is fully occupied
  through §6.18, so newly proposed components take §6.19 and upward — check the
  spec's table of contents before assigning a number.
- `RequireAuth.tsx` imports `./src/lib/supabaseClient` while everything else
  uses `@/lib/supabaseClient`. Same file, works, inconsistent.
- Your Account is a mockup only. Add Contact is now Converted
  (`app/components/AddContactForm.tsx`, `/contacts/new`) but not yet Live: no
  list view reads `contacts` back, and the no-contact interception dialog
  (`design/screens/WYP_add_contact_no_contact_dialog_palette1.html`) isn't
  built. See the status table in `design/README.md`.
- Add Contact's phone country-code selector (`.ccode`) is visual only — it
  opens no picker. One fixed value, US +1, same as the mockup.
- Add Contact's Email chip has no click handler. It's the only legal `send_by`
  value while Text stays locked, so there's nothing to switch it to yet.
- Add Contact and Create Request's Recipient field were both First/Last Name
  until 2026-08-07; both now collect a single Name and write/read only
  `contacts.display_name`. **Migration 005 has been run** (confirmed by the
  owner 2026-08-07). `first_name`/`last_name` stay in the table but nothing in
  the app populates or reads them going forward — see the decisions log for
  why they were kept rather than dropped.
- Create Request is now Converted (`app/components/CreateRequestForm.tsx`,
  `/requests/new`). Its Recipient and Category fields use a lookup dropdown
  (`.lookup-results`, proposed §6.24 — design/README.md) that neither the
  mockup nor the spec actually draws; built plain (Row Tint/Rule) rather than
  invented from nothing. Recipient and Category lists are fetched once on
  mount and filtered client-side — fine at personal/20-item scale, worth
  revisiting if either list grows. Contacts sort alphabetically by
  `display_name`, categories by `name` — every lookup/pull-down in the app
  sorts alphabetically except the Housekeeping task list's Log Out entry
  (2026-08-07 rule). Clicking Add Contact from this screen just navigates to
  `/contacts/new` and drops whatever was typed — the real §9.9.5 no-contact
  interception dialog still isn't built (same gap noted above for Add Contact
  itself).
- Header wordmark (`.word`) is 23px app-wide as of 2026-08-07 (was 27px) — it
  was wrapping to two lines on narrow Android widths. Four screen titles
  shortened the same day for the same reason: "Create Request" (was "Create a
  Request"), "Create ToDo" (was "Create a ToDo", mockup only), "Create Free
  Account" and "Start Free Account" (both mockup only, "my" dropped).
  "Respond to Request" is unchanged — confirmed it would still wrap either
  way. Dialog and Attachments on Create Request/Create ToDo/Respond to
  Request now put their Add button on its own row above a full-width box
  (§6.26, `.fieldact`/`.panelact`+`.panelfull`) instead of beside it — see
  design/README.md's proposed-components table. Create Request's Recipient,
  Due Date, and Description (and Create ToDo's Description) carry an
  Ink-colored border (`.req`) at rest to read as required against
  optional-but-filled fields, which are also white under §6.25's rule.
- Create Request's Dialog field (2026-08-06) writes to a `dialog` table —
  **migration 004 has been run** (confirmed by the owner 2026-08-06), so Send
  succeeds on the Dialog insert step. As of 2026-08-07, Add Dialog opens a
  modal (§6.27, `design/README.md`) instead of the old always-visible inline
  textarea — Kind chips Question/Comment (Answer is always `.chip.is-locked`
  here; a Request/ToDo's thread is always empty at creation, so there is
  never anything yet to answer), a Dialog Text box, Save appends to the
  staged list below. `kind` is now written explicitly on insert, not left to
  the table's `default 'comment'`. Create ToDo's own Dialog field
  (`design/screens/WYP_create_todo_palette1.html`) is mockup-only and not
  wired to anything yet, but got the identical modal for consistency.
- **Add Dialog modal, which-Question picker, and migration 006
  (`dialog.replies_to_id`) — run, confirmed by the owner 2026-08-09.** On
  Respond to Request (mockup only) and, later, Request Detail, Answer unlocks
  dynamically — enabled only
  when a Question in the thread is still open (no Answer pointing at it via
  `replies_to_id`). Composing an Answer shows a which-Question picker only
  when more than one Question is open (defaults to the most recent); a single
  open Question links silently. Display order is unchanged — still
  newest-first by entry, never re-threaded — but an Answer row now shows a
  small italic "Re: `<question>`" line (`.dlgre`) and a bolded body
  (`.dlgbody`). Respond to Request's mockup demonstrates all of this with
  real (if in-memory) state via inline `<script>`, seeded with two open
  Questions by default so the multi-question picker branch is visible without
  clicking through several Adds first. See `design/README.md` §6.27 and the
  decisions log's 2026-08-07 "Seventh round" entry for the full reasoning,
  including why Answer can never be a Create Request/ToDo first entry and why
  the answer body is bolded rather than given a new text color.
- Due Time and Category on Create Request (and Category on the Create ToDo
  mockup) carry Row Tint while empty and switch to white once they hold
  content (§6.25, `.opt` — 2026-08-07); Dialog no longer has an `.opt` state
  of its own since 2026-08-07 (it's a button + staged list, not a field). The
  Attachments panel is permanently Row-Tinted everywhere it appears, since it
  can never hold real content in the v1 locked state. `.btn-secondary` now
  rests on Strip (`var(--strip)`), not white, so it doesn't visually join the
  white required/filled-field group.
- Four new mockup-only screens (2026-08-08), none wired or routed yet:
  `design/screens/WYP_request_detail_palette1.html` (Request Detail — Create
  Request's layout with Recipient shown as non-modifiable text, an added
  Done Date/Done Time row, and a Strip-background notice band about
  Recipient notification), `WYP_response_detail_palette1.html` (Response
  Detail — Request Response's layout for a signed-in in-app user),
  `WYP_todo_detail_palette1.html` (ToDo Detail — a byte-for-byte duplicate of
  Create ToDo, retitled only), and `WYP_dialog_detail_palette1.html` (Dialog
  Detail — deliberately **read-only**: `dialog` has no UPDATE/DELETE policy,
  so a past entry can be viewed, never edited, from any screen). See
  `design/README.md` §6.28 and the decisions log's two 2026-08-08 entries.
- **Non-modifiable values render as label:value text, never a boxed field**
  (§6.28, 2026-08-08) — retires the `.finput[readonly]`/`--locked`
  dashed-box variant everywhere it had spread (Your Account's and Create
  Free Account's Email, Request Detail's Recipient), all now `.metarow`
  (reused from Request Response's existing Date:/From:/Due: block, not a new
  component). Dialog Detail's Kind display is the same rule applied further:
  no chip row, just the Kind itself as a bold label-as-value ("Answer:")
  over a horizontal rule (`.dlgtype`/`.dlghr`).
- "Respond to Request" is now titled **"Request Response"** (band label and
  `<title>` in `WYP_respond_to_request_palette1.html`; filename unchanged,
  same precedent as "Create a Request" → "Create Request"). This supersedes
  the 2026-08-07 finding that the rename wraps on Android — the owner
  re-requested it on different grounds (naming consistency with the Detail
  screens, "unrelated to word-wrapping"), so it's applied, not overridden
  silently.
- Your Account has a "Change my email address" button next to "Sign out on
  this device" — `.btn-quiet`, not wired to anything. The actual change-email
  flow (verification, confirming from both addresses) is intentionally
  undesigned; see the decisions log.
- `npm run build` cannot be verified in this sandbox — the SWC native binary
  fails to load here (`Failed to load SWC binary for linux/x64`), unrelated to
  any code change. `npx tsc --noEmit` and `npm run lint` both pass clean; run
  `npm run build` locally before pushing, per the Commands section above.
- **Main Screen is now Live** (`app/components/MainScreen.tsx`, `/`, 2026-08-08)
  — `app/page.tsx` renders it inside `RequireAuth`, so signing in now lands on
  a real screen instead of the placeholder "Logged in ✅" div. This was the
  point of the exercise: "I would like to see the WYP app retain the
  device-login validation and be able to test it in a more normal way than
  needing to each time fill-in the URL." Sent and ToDos are real `requests`
  rows with their default sort pills actually driving the query (`due_date`
  descending / `priority` ascending) — RLS already scopes both to the signed-in
  owner, same as every other converted screen, so no client-side owner filter
  was added. **Received is not live and has no path to becoming live without
  a schema change**: `requests` RLS is owner-only (migration 003) and no
  column links a row to its recipient's own account, so there is currently no
  way for a signed-in user to query "Requests sent to me." The Received
  subcard renders a `.subempty` explanatory note (§6.29) instead. Log Out is
  real (`supabase.auth.signOut()`, then redirect to `/login`) — it's what
  actually makes the sign-in loop testable, which is the whole reason this
  screen got built now. **Superseded by the entry below**: search bar and
  filter chips are now functional, and Sent/ToDo rows navigate to their
  Detail screens, so the "visual-only" and "inert placeholder" notes that
  used to be here no longer apply to those pieces.
- **Seed script for the Main Screen's demo data** — `docs/Week2 - SQL
  history.txt`, appended 2026-08-08, confirmed run by the owner 2026-08-11.
  Not a numbered migration (nothing in it alters a table); inserts Contacts,
  Sent Requests, and ToDos under `jimgillon@gmail.com` specifically (looked
  up by email inside the script, never a hardcoded uuid), with
  CURRENT_DATE-relative due dates so the Open/Overdue/Done mix stays
  believable. Every insert is existence-checked first, so re-running the
  whole block is safe.
- **Create ToDo is now Live** (`app/components/CreateTodoForm.tsx`,
  `/todos/new`, 2026-08-09) — Main Screen's Create ToDo button now goes
  somewhere. Same Category lookup / Add Category / Add Dialog modal pattern
  as Create Request, no Recipient, plus the Priority chip row. **Due Date
  gap closed 2026-08-10** — closing out Week 3's last open item. Optional
  (`.opt`, not Create Request's required `.req` border), written as `null`
  when empty; `requests.due_date` was already a plain nullable column (no
  `not null`), so no schema change or sentinel-date workaround was needed —
  every screen already reading it (Main Screen, Request Detail) already
  handles `null` correctly. Also added to ToDo Detail beyond the literal
  ask, so a Due Date set at creation isn't a dead end once saved. Ported to
  both mockups (`WYP_create_todo_palette1.html`,
  `WYP_todo_detail_palette1.html`). **Extended same day, owner's own rough
  draft**: Due Date and Done Date combined into one side-by-side row on
  both screens, Done Time removed from ToDo Detail entirely ("the ToDos do
  not need Done Time" — unlike a Request's Done Date/Time pair, which keeps
  its Time field; `requests.done_time` stays in the schema, ToDo screens
  just stop touching it), and Done Date added to Create ToDo ("to allow
  completed ToDos to be entered if desired").
- **Request Detail and ToDo Detail are now Live**
  (`app/components/RequestDetailForm.tsx` / `TodoDetailForm.tsx`,
  `/requests/[id]` / `/todos/[id]`, 2026-08-09) — Main Screen's Sent and
  ToDo rows now navigate somewhere instead of doing nothing. Both fetch the
  existing row, both update it on Save/Send, both show their Dialog panel as
  the real existing thread (not a staged list) with dynamic Answer
  unlocking and a which-Question picker. Both select `dialog.replies_to_id`
  (migration 006, confirmed run by the owner 2026-08-09) — the earlier
  "hard dependency, unconfirmed" flag on this is resolved. ToDo Detail
  gained a Done Date/Time row that wasn't part of the original "byte-for-
  byte duplicate of Create ToDo" instruction — owner-confirmed via
  AskUserQuestion once it became clear a live ToDo Detail with no Done
  fields would leave ToDos permanently uncompletable through the UI.
- **Contact Detail and My Contacts are now Live**
  (`app/components/ContactDetailForm.tsx` / `ContactsList.tsx`,
  `/contacts/[id]` / `/contacts`, 2026-08-09), both new screens. My Contacts
  lists every contact (name, notify method, and the matching email/phone)
  and is reached from Main Screen's Housekeeping "My Contacts" row; clicking
  a row opens Contact Detail, which is Create Contact's fields (Name/Email/
  Phone/Notes/Time Zone) with Save + Close instead of Save + Cancel. Add
  Contact from My Contacts routes through the existing `/contacts/new`.
- **Time Zone gap closed (2026-08-09, migration 007 — confirmed run by the
  owner 2026-08-11; see `docs/Week3 - SQL history.txt`).** `profiles.time_zone`
  and `contacts.time_zone` are real columns now, and
  the Time Zone field on Add Contact and Contact Detail is a working required
  §6.16 lookup (`app/src/lib/timeZones.ts`, every IANA zone name via
  `Intl.supportedValuesOf('timeZone')`), not a decorative mockup field. It
  defaults to the contact's own stored zone if editing one that has it, else
  the owner's own `profiles.time_zone`, else the browser's detected zone —
  and if it had to fall all the way to browser detection, that value is also
  written back to `profiles.time_zone` (a deliberate side effect, not an
  accident — see the next bullet for why). Create Free Account's and the
  no-contact-dialog's own Time Zone fields got the matching demo-JS pull-down
  for consistency, even though neither has a live React component yet.
  **Browse-on-focus bug fixed same day** (owner-reported: "there are no
  other values shown in the pull-down except the selected one") — the field
  always starts pre-filled, so the old "show everything only when the query
  is empty" rule never triggered; a `timeZoneBrowsing` flag now shows the
  full list on focus regardless of the current value, dropping to normal
  filtering the moment the user types. Fixed in `AddContactForm.tsx`,
  `ContactDetailForm.tsx`, and Create Free Account's demo script.
- **Create Free Account is now live and wired as the mandatory first-run
  step (2026-08-11, `app/components/CreateFreeAccountForm.tsx`,
  `/account/new`) — superseding every earlier "no live path" flag on
  `profiles.display_name`/`profiles.time_zone` below and above.** Owner
  asked to build it for limited testing. `app/auth/callback/page.tsx` now
  checks `profiles.display_name` after a successful sign-in and routes to
  `/account/new` when it's null, exactly the behavior the original Week 1
  schema comment on that column already described as the plan. Not a
  sign-up screen — Email is read-only from the session, and the account/
  stub `profiles` row (via `handle_new_user`) already exist by the time this
  screen is reached; no conflict with the magic-link-only Auth section.
  **Depended on migration 013** (grant `UPDATE(time_zone)` on `profiles` to
  `authenticated`, `docs/Week4 - SQL history.txt`) — **confirmed run by the
  owner, verified 2026-08-12** via a direct `information_schema.
  column_privileges` query (`authenticated` holds `UPDATE` on
  `profiles.time_zone`), after the Supabase SQL editor's own History view
  was reported showing entries only through migration 011 and couldn't be
  trusted on its own. A real bug had been found while scoping this screen:
  the Week 1 column-specific UPDATE grant predates `time_zone` (added
  later, migration 007) and was never extended to include it, so every
  write to `profiles.time_zone` — including Add Contact/Contact Detail's
  own browser-detected fallback write-back — had been silently failing
  since migration 007 (SELECT was unaffected, which is what masked it).
  Save on Create Free Account now writes Time Zone successfully. See
  decisions log for the full write-up.
- **PRD §7.3 "Notification Email Templates" (2026-08-11, `docs/
  WouldYouPlease_PRD_v12_9.docx`) — spec only, nothing built.** Owner gave
  literal to:/from:/subject:/body: templates for an Initial Request email and
  a day-before Reminder email, wanting to test the Request process further.
  No mail infrastructure exists yet to send either — no Resend/SMTP package,
  no `RESEND_API_KEY`, no scheduled job — so, offered a choice, the owner
  scoped this batch to documentation only. See the decisions log for the full
  write-up, including three flagged-and-resolved conflicts with existing PRD
  content (From address deliverability, keeping the .ics attachment rather
  than a link-only alternative, leaving the Push "approaching due date" row
  unchanged) and a new "Tight-window rule" (a Request due in under 24 hours
  gets no Reminder email; the sender is advised at Send time instead, and the
  Initial Request email's own wording drops the reminder promise) — 24 hours
  is a proposed default, unconfirmed. Priority/sequencing for actually
  building this (Resend integration, send-on-create, the reminder's
  scheduled job, the Send-time advisory UI) has not been discussed. **The
  Create Free Account dependency this entry originally flagged is resolved**
  — see the entry above; `profiles.display_name` now has a live path, and
  migration 013 is confirmed run, so Create Free Account's Save works
  end to end.
- **Main Screen's filter chips and search are now functional** (2026-08-09):
  All/Open/Overdue/Done on Sent and All/Open/Done on ToDos filter the
  already-fetched rows client-side; search matches description/contact-name/
  category, case-insensitive substring, across both sections at once. The
  scope button ("All ▼") stays visual-only — it has never had a designed
  picker and there's nothing yet for a scope to narrow.
- **Housekeeping's "Your Account" row is now "My Account"** (2026-08-09,
  Main Screen mockup + `MainScreen.tsx`) — wording consistency with "My
  Contacts" ("'Account' seems a bit impersonal for this app," owner's words).
  Still inert: the actual Account screen is intentionally undesigned,
  awaiting further product evolution per the owner's explicit instruction —
  do not design it unprompted. **Superseded same day, see below** — both
  Housekeeping rows dropped "My" entirely a few hours later.
- **My Contacts retitled "Contacts"; gained a Close button** (2026-08-09,
  same day as the row above) — the owner's ask was a Close button next to
  Add Contact; adding it would wrap "My Contacts" on Android, and separately
  the owner's rule is that a Housekeeping row's label must repeat its
  destination screen's own title exactly once selected. Both point the same
  direction, so the Housekeeping row (and "My Account" alongside it, for
  consistency) also dropped "My": **"Contacts"** and **"Account"** are the
  final wording, in `WYP_main_screen_palette1.html`, `MainScreen.tsx`,
  `WYP_contacts_list_palette1.html`, and `ContactsList.tsx`. "Account" is
  still inert — the screen itself remains undesigned. The list's band is now
  `.bandcluster`-wrapped (Add Contact + Close) rather than a single
  right-margined `.btn`.
- **Add Contact returns to the Contacts list, not the Main Screen**
  (`AddContactForm.tsx`, 2026-08-09) — both Save and Cancel now call
  `router.back()`. The only route that currently links to `/contacts/new`
  is the Contacts list's own Add Contact button, so this returns to wherever
  the person actually came from and restores that screen's scroll position.
  Revisit if a second entry point (e.g. Create Request's no-contact
  interception, §6.24, not yet built) starts reaching this screen — that
  path will want its own return destination, not a blanket `back()`.
- **Request Detail, ToDo Detail, and Contact Detail all use `router.back()`
  instead of `router.push('/...')`** (2026-08-09) — owner-reported: "When I
  edited a ToDo I was returned to the top of the main screen instead of to
  where I have edited the ToDo." Each of these screens is only ever reached
  by clicking a row on its parent list (Main Screen's Sent/ToDo rows, or the
  Contacts list), so `back()` returns to that exact history entry and Next
  restores its scroll position automatically — no Cache Components/Activity
  needed (that Next 16 feature is opt-in, off in this app; see
  `next.config.ts`), and in fact not wanted here: the parent screen still
  fully remounts and refetches on the way back, which is what makes the
  just-edited row show its new data rather than a stale cached one. The
  trade-off: Main Screen's filter-chip and search selections reset to their
  defaults on the way back too, since they're plain `useState` and the
  component does remount — only scroll position is preserved. **Chip state
  fixed same day, see below; search box trade-off still stands.**
- **Main Screen's filter chips now survive the round trip too**
  (2026-08-09 — "It would be appropriate to return to the same chip state on
  the main screen") — Sent filter, ToDos filter, and Housekeeping's
  Tasks/How-to Videos tab are persisted to `sessionStorage`
  (`wyp.mainSentFilter` / `wyp.mainTodoFilter` / `wyp.mainHkTab`), read back
  via lazy `useState` initializers on mount. `sessionStorage`, not
  `localStorage` (`supabaseClient.ts`'s `REMEMBER_KEY` pattern uses the
  latter for "Keep me signed in," a durable account setting; this is a
  within-session view preference, fine to reset once the tab closes).
  **Scoped to the chips only — the search text box is deliberately not
  persisted**, matching the owner's own wording ("chip state"); flagged as a
  scoping call rather than a confirmed instruction, easy to extend if it
  turns out to matter.
- **Migration 008 — secure recipient link token infrastructure, confirmed
  run by the owner 2026-08-10** (`docs/Week3 - SQL history.txt`, drafted
  2026-08-09). `requests` gains
  `link_token_hash`/`link_expires_at`/`link_revoked_at`; `events` finally
  gets the read policy migration 002 deferred (plus the table-level `GRANT`
  that policy alone doesn't supply, since migration 002 revoked all client
  privileges on it). Three `SECURITY DEFINER` functions: `issue_request_link`
  and `revoke_request_link` (owner-only), and `get_request_by_token` (anon +
  authenticated) — the pattern the Database section above already described
  in prose, now actually written: hashed token, generic error for every
  failure, multi-use and logged rather than consumed. `revoke_request_link`
  is one function more than `WYP_Week3_Plan.md`'s Day 1 originally scoped,
  added so `link_revoked_at` isn't a column with no way to ever get a value.
  **Flagged for confirmation, not assumed**: the 30-day link expiry has no
  source in the PRD — see the migration's own header comment for the
  reasoning behind that specific number.
- **`/r/[token]` is now Live** (`app/components/RequestResponseForm.tsx`,
  `app/r/[token]/page.tsx`, 2026-08-10, Week 3 Days 2–3) — **superseding the
  "no screen reads or writes yet" note above.** No `RequireAuth`: this is the
  one route in the app an anonymous, unauthenticated visitor reaches. All
  data access goes through migration 008/009's `SECURITY DEFINER` functions,
  never a raw table query. **Migration 009, drafted the same day**, corrects
  a real bug in migration 008's `get_request_by_token` — an early draft
  selected and returned `category_name`, violating PRD §2.3 (Category is
  sender-side-only, never shown to the recipient); caught before migration
  008 was ever run, fixed via `create or replace function` rather than
  editing 008's already-presented text. Migration 009 also adds
  `set_response_done_by_token` and `add_dialog_by_token` — the two write
  functions the plan had originally sketched as one, `submit_request_response`
  (see `WYP_Week3_Plan.md`'s Days 2–3 section for the naming correction).
  **Diverges from the mockup, both flagged**: Done Date/Done Time are real
  `.fgroup.frow`+`.ffloat.picker.native` editable pickers (Request Detail's
  pattern), not the mockup's boxed `.duo`/`.fieldval` static-text preview,
  and drop `.panel.req` entirely — the mockup's own comment already flagged
  that border rule as unresolved; both fields are ordinary optional `.opt`
  fields instead. Add to Calendar is present but inert (`.ics` generation is
  out of scope this batch). Send shows an inline `.noticeband` confirmation
  rather than navigating anywhere; Cancel resets the two editable fields to
  their last-saved values rather than `router.back()` — an anonymous visitor
  has no prior in-app history entry to return to, unlike every other
  Detail-type screen's Cancel/Close. **Still unbuilt**: the
  signed-in-subscriber reuse of this same screen from a Received row (raised
  by the owner alongside this task, explicitly deferred — Received has no
  live data path yet, see the Main Screen entry above).
- **Request Detail's Response Link band is now Live** (2026-08-10, Week 3
  Day 4) — a "Get Response Link" button under the existing notice band,
  calling `issue_request_link` and showing the resulting `/r/[token]` URL
  with Copy/Regenerate (`.linkband`/`.linkval`, §6.30 PROPOSED, not drawn in
  any mockup). **Migrations 008 and 009 confirmed run by the owner
  2026-08-10** — the feature is now actually testable: open any existing
  Sent Request (`/requests/[id]`) and click "Get Response Link." No one but
  the signed-in owner can ever produce a real token, by design — the
  function is owner-only (`auth.uid()` checked against the Request's
  `owner_id`) and the raw token is returned exactly once, never stored
  anywhere; only its salted hash is persisted.
- **Migration 010 — fixes a real bug in `add_dialog_by_token`, confirmed run
  by the owner 2026-08-10** (`docs/Week3 - SQL history.txt`, drafted
  2026-08-10). Owner-reported: an Add Dialog Question on `/r/[token]` failed
  with `column "subject_id" is of type uuid but expression is of type
  bigint`. Migration 009's `add_dialog_by_token` logged its `events` row
  using the new dialog entry's own `bigint` id as `subject_id`, which has
  been `uuid`-typed since migration 002 — a real bug, not a data issue; the
  other two migration 009 functions both happened to log with the Request's
  own `uuid` already, so this path had never actually run before the
  owner's test. Fix: log with `subject_id = v_request_id` (the Request's
  own uuid, same pattern as the other functions and as `subject_type =
  'link'`'s existing precedent), moving the dialog entry's own id into
  `detail->>'dialog_id'` instead.
- **Which-Question picker: show who asked, default to Answer, show for any
  open Question** (2026-08-10, `RequestResponseForm.tsx`,
  `RequestDetailForm.tsx`, `TodoDetailForm.tsx`, and their three mockups).
  Owner testing Request Response live found three related gaps: (1) picker
  rows didn't say who asked each Question — added, using `.dlgwho`'s
  existing `(name)` convention (first shipped as a bold `Name:` prefix,
  corrected same day per the owner's direct follow-up for consistency with
  the main Dialog list). (2) Add Dialog always defaulted to the Question
  chip even when every existing entry was itself an unanswered Question —
  now defaults to Answer whenever one is open. (3) The picker only rendered
  for more than one open Question, so answering the last remaining one
  linked it silently with no visual confirmation — **supersedes the
  2026-08-07 scoping decision** ("it only needs to be presented if there is
  more than one question"); now shows for any open Question. See the
  decisions log's two 2026-08-10 entries for full reasoning.
- **Migration 011 — adds `owner_tier` to `get_request_by_token`, confirmed
  run by the owner 2026-08-11** (`docs/Week3 - SQL history.txt`, 2026-08-10). Lets Request
  Response gate its Attachments segment by the issuer's tier rather than
  always showing it. Not a privacy concern the way `category_name` was
  (migration 009) — tier is exactly what this screen's own free/subscriber
  upsell is already about.
- **Request Response: Attachments gated by issuer tier; new quick-Done
  band** (2026-08-10, `RequestResponseForm.tsx`). Owner: showing a locked,
  non-actionable Attachments segment for every Request was pointless friction
  when the issuer is free-tier (the Free Account Features block already
  covers that pitch); gated on `owner_tier === 'subscriber'` (migration
  011). **Even when shown, Add Attachment stays inert** — real attachment
  storage/upload doesn't exist anywhere in this app yet, on any screen, so
  the copy changed from "A subscription feature" (wrong once the issuer
  already is one) to a plain "No attachments yet," rather than presenting a
  button that would do nothing if clicked. Separately, added a **quick-Done
  band** (§6.31 PROPOSED, `.donerow`/`.donenote`) above the Done Date/Done
  Time row — a "Done" button that fills Done Date with today only (Done
  Time untouched); the band's text and the button's disabled state both
  react purely to whether Done Date currently holds a value, regardless of
  whether that happened via the button or manual entry — the owner's own
  proposed resolution to an ambiguity he raised, implemented as suggested.
  **Neither change has been ported into the mockup yet** — flagged in
  `design/README.md`, not silently skipped.
- **`profiles.display_name` has no live path to a value — now visibly
  affecting real usage, not just Time Zone's old fallback chain.**
  Owner-observed: Request Response's `From:` row showed "—", and Dialog
  entries composed by the signed-in owner showed a raw email address
  instead of a name. Same root cause as the Time Zone gap already noted
  above — Create Free Account isn't wired into the live app and Account is
  intentionally undesigned, so nothing ever writes `profiles.display_name`.
  One-time SQL fix (not a migration) recorded in `docs/Week3 - SQL
  history.txt`.
- **Add to Calendar is now real** (`RequestResponseForm.tsx`, 2026-08-10) —
  `handleAddToCalendar()`/`buildIcsContent()` generate an RFC 5545 `.ics`
  entirely client-side (no new migration or endpoint — every field it needs
  is already loaded by `get_request_by_token`) and trigger a `Blob`
  download. Two pieces are deliberately hardcoded and flagged as "will be
  done" rather than built: the description's boilerplate wrapper text ("A
  Would You Please Request from `<name>`:" / "To mark it completed,
  click:") has no admin surface yet to edit it from, and a Request with no
  Due Time defaults to 9:00 AM (`ICS_DEFAULT_DUE_TIME`) rather than a real
  per-account default — `profiles` has no such column, and Account is still
  intentionally undesigned (see the `display_name` gap above). Ported into
  `WYP_respond_to_request_palette1.html`'s and `WYP_response_detail_palette1.html`'s
  own demo JS. Response Detail itself stays mockup-only — the owner
  confirmed via AskUserQuestion that porting the feature into the mockup's
  demo, not building the screen live, was the intent; going live would
  reopen the deferred "Received Requests have no live data path" gap.
  **Two small fixes same day, from live testing**: the "from `<name>`:"
  clause is now omitted entirely when `owner_name` is null, rather than
  falling back to the app's own name ("A Would You Please Request from
  Would You Please" — a test-data artifact, not reproducible once
  `profiles.display_name` has a real value); and Add Dialog's empty-body
  validation now refocuses Dialog Text (same gap as the chip-switch focus
  fix, different trigger) and reads "Enter Dialog Text or Cancel." instead
  of "Enter Dialog Text." everywhere it appears.
- **Type-ahead lookups: exact-match click now shows the full list, not just
  the match** (2026-08-10). Owner-reported: clicking a filled lookup field
  re-filtered to the one row already in it, so picking a different value
  required erasing the field first. Fixed by generalizing Time Zone's
  existing `browsing`-on-focus flag (2026-08-09) to Category
  (`CreateRequestForm.tsx`, `CreateTodoForm.tsx`, `TodoDetailForm.tsx`,
  `RequestDetailForm.tsx`) and Contact/Recipient (`CreateRequestForm.tsx`):
  focus shows the full list regardless of the field's current content, any
  keystroke narrows it as before. Also added the `.lookup-item.selected`
  visual highlight the owner asked for ("preferably with the exact match
  displayed as selected") everywhere a lookup dropdown renders, including
  Time Zone's own (`AddContactForm.tsx`, `ContactDetailForm.tsx`), which had
  the browsing fix already but no visual highlight. The `LOOKUP_BROWSE_THRESHOLD`
  gate is unchanged and still governs only the empty-field case. **Mockup
  scope checked file-by-file**: Create Request/Create ToDo/Request
  Detail/ToDo Detail's mockups have no interactive Category/Recipient JS at
  all (static demo fields), so none needed changes; of the two mockups with
  real Time Zone lookup JS, both (`WYP_create_free_account_palette1.html`,
  `WYP_add_contact_no_contact_dialog_palette1.html`) got the `.selected`
  treatment — `WYP_add_contact_palette1_floating.html` has no `<script>` at
  all, and `WYP_contact_detail_palette1.html`'s Time Zone field is flagged
  in its own header comment as never wired. See decisions log for full
  reasoning.
- **Create ToDo gets its own quick-Done band** (2026-08-10,
  `CreateTodoForm.tsx`, `WYP_create_todo_palette1.html`). Owner, with a
  pasted rough draft: "we can save the end-user a keystroke for completing
  a ToDo by adding a Done button and message similar to the Request
  Response." Mirrors Request Response's `.donerow`/`.donenote` (§6.31)
  exactly — fills Done Date with today, no Done Time to touch (ToDos don't
  have one). Owner's exact wording used verbatim for both states. Notably
  ported into this mockup's own demo JS (`quickDone()`), even though
  Request Response's own mockup still hasn't gotten the feature (flagged
  above) — Create ToDo's Due Date/Done Date fields already exist as visible
  targets for the demo to fill.
- **Received Requests is now live (2026-08-11, migration 012, confirmed run
  by the owner 2026-08-11)** —
  the deferred piece flagged repeatedly since Main Screen went live. No new
  columns: `contacts.email` (already required) is the match key against the
  signed-in caller's own session email (`auth.jwt() ->> 'email'`). A
  `recipient_user_id` column resolved at send time was considered and
  rejected — a recipient almost never has an account yet when a Request is
  sent, so it would sit null for nearly every real case, reopening the
  snapshot-vs-live argument this file's own Entitlements section already
  settled once for `tier`. Four new `SECURITY DEFINER` functions, parallel to
  the `/r/[token]` set (migrations 008/009/010) but keyed by session identity:
  `get_received_requests()` (Main Screen's list), `get_received_request`,
  `set_response_done_as_recipient`, `add_dialog_as_recipient` — functions
  rather than RLS policies, since RLS can't hide Category (PRD §2.3) from an
  otherwise-visible row, the same reasoning this section already gives above
  for the anonymous link case. Self-sent Requests are NOT excluded — owner:
  "I would not exclude it... I can imagine circumstances where a person might
  choose to send themselves requests instead of using ToDos." `MainScreen.tsx`
  fetches and renders real Received rows (replacing the old placeholder),
  routing to the new `/requests/[id]/respond` (`ResponseDetailForm.tsx`, new,
  wrapped in `RequireAuth`) rather than `/requests/[id]`. The `.ics` builder
  moved to `app/src/lib/ics.ts` so this new screen could reuse
  `RequestResponseForm.tsx`'s existing logic verbatim rather than duplicate
  it. See decisions log and `docs/WYP_Week4_Plan.md` for full reasoning.
- **Main Screen column-header sorting is now live (2026-08-11,
  `MainScreen.tsx`).** Every `.colbar` header (To/From, Date, Due, Done on
  Sent/Received; Priority, Category — Description on ToDos) is a real
  `<button>` — click to sort by that column in its own default direction,
  click again to reverse. The active column renders the `.pill` (`--sort`
  yellow token) with its label plus a ▲/▼ arrow; previously only Due
  (Sent/Received) and Priority (ToDos) ever showed the pill, and it was a
  static default, not interactive. Sort state persists per-section to
  `sessionStorage`, same pattern as the filter chips (2026-08-09). `aria-sort`
  isn't valid on a plain `<button>` (implicit `role="button"`, not
  `columnheader`) — used `aria-label` instead. See decisions log,
  2026-08-11, for the full write-up. Mockup unchanged (static `<span>`s, no
  click handlers).
- **Simplified empty-state Dialog/Attachments row (§6.32, 2026-08-11).**
  Owner, with a pasted-in reference mockup: Create Request, Request Detail,
  Request Response, Response Detail, Create ToDo, and ToDo Detail each showed
  a different empty-state treatment for Dialog and Attachments, and the
  descriptive text next to Add Dialog/Add Attachment was only needed while
  there were no entries yet. New CSS component `.actlabel`/`.actlabel.locked`
  in `app/globals.css`: a single `.frow` pairing a label with the Add button
  at zero entries — `.actlabel` (bordered box, "Questions, Answers,
  Comments") for Dialog, `.actlabel.locked` (plain muted text, "Subscription
  feature") for Attachments — replacing whatever heavier empty-state markup
  each screen used before (staged-entry screens' bare button, or
  existing-thread screens' always-rendered `.panel`+`.panelhead` with a "No
  Dialog entries yet." placeholder). Reverts to each screen's existing
  populated-state markup once entries exist; Attachments has no populated
  state anywhere in the app yet, so it stays the compact row unconditionally
  (Request Response/Response Detail's `owner_tier === 'subscriber'` gate is
  unchanged around it). Applied to `CreateRequestForm.tsx`,
  `RequestDetailForm.tsx`, `RequestResponseForm.tsx`, `ResponseDetailForm.tsx`,
  `CreateTodoForm.tsx`, `TodoDetailForm.tsx`, and all six mockups — Create
  Request/Create ToDo's mockups got a real functional empty/populated JS
  toggle (their Dialog demos actually go from empty to populated); the other
  four mockups' Dialog threads are permanently seeded with demo data, so
  their empty state is documented in a comment rather than built as
  unreachable toggle JS. See `design/README.md` §6.32 and the decisions log's
  2026-08-11 entry.
- **ToDo Detail's missing quick-Done band; date/time click-anywhere-opens-
  picker on desktop (2026-08-11).** Two owner-reported bugs testing the live
  app. (1) `TodoDetailForm.tsx` never got the §6.31 quick-Done band Create
  ToDo gained 2026-08-10 — that batch was scoped to Create ToDo only, unlike
  Response Detail, which did get Request Response's quick-Done band carried
  over the same day it went live. Fixed by porting `todayISODate`/
  `handleQuickDone`/`doneDateRef`/the `.donerow` JSX in verbatim; not yet
  ported into the ToDo Detail mockup (same as Response Detail's own still-
  unported band). (2) On desktop, clicking a `type="date"`/`type="time"`
  input only opened its native picker via the calendar/clock icon — the rest
  of the field did nothing, unlike mobile, where tapping anywhere opens it.
  Since hand-typing a date or time was never a supported input method here
  (§6.16's label-affordance glyph means "focus opens a picker," not "type
  here"), a click anywhere in the field should open the picker on desktop
  too. Fixed with a small `openPicker` handler (`el.showPicker()`, feature-
  detected and try/caught — pre-16.4 Safari has no `showPicker()`) wired to
  `onClick` on all 14 native date/time `.finput`s across `CreateRequestForm.tsx`,
  `RequestDetailForm.tsx`, `RequestResponseForm.tsx`, `ResponseDetailForm.tsx`,
  `CreateTodoForm.tsx`, and `TodoDetailForm.tsx` — duplicated per component,
  not extracted to a shared lib file, matching the `todayISODate`/`formatMDY`
  convention for short stateless helpers. No mockup changes needed: none of
  the six Dialog/Attachments-batch screens use real `type="date"`/`type="time"`
  inputs (Create Request/Request Detail/Create ToDo/ToDo Detail render these
  as CSS-styled `type="text"`; Request Response/Response Detail have no
  `<input>` for them at all, only static `.fieldval` text), so `showPicker()`
  has nothing to attach to in the mockups. See the decisions log's 2026-08-11
  entry.
- **Due/Done Date-Time row width imbalance; Clear affordance for Time
  fields (§6.33, 2026-08-11).** Two more owner-reported bugs. (1) On Request
  Detail/ToDo Detail, Due Date rendered wider than the field beside it and
  squeezed its label text off the edge on a phone; Create Request/Create
  ToDo's identical rows scaled evenly. Root cause: `.frow .ffloat` was
  `flex: 1 1 auto` — with a percentage-width `.finput` child, the flex-basis
  falls back to the input's own intrinsic content width when it can't
  resolve the percentage, and a native `type="date"`/`type="time"` control's
  intrinsic width can vary with whether it holds a value (most visibly on
  mobile). Request/ToDo Detail load an existing record with one field
  typically pre-filled and the other still empty; Create Request/Create ToDo
  start every field empty, so both sides match and the imbalance never
  showed. Fixed by changing `.frow .ffloat` to `flex: 1 1 0%` — a zero basis
  makes both fields grow equally regardless of content, the standard fix for
  equal-width flex columns. One CSS rule in `app/globals.css`, fixes every
  two-`.ffloat` `.frow` in the app at once (Due Date/Due Time, Done
  Date/Done Time, Due Date/Done Date across all six affected screens); rows
  with a single `.ffloat` beside a `.btn` (Recipient, Category) are
  unaffected. (2) Due/Done Time fields had no way to clear a set value,
  unlike Due/Done Date, which do (a platform affordance some browsers give
  `type="date"` but not `type="time"` — not something WYP controls). New
  component `.fclear` (§6.33 PROPOSED): a small "×" styled like the existing
  `.attremove`, shown only once the field holds a value, positioned after
  `.flabel` in markup (never between `.finput` and `.flabel`, which would
  break the load-bearing floating-label adjacent-sibling selector). Wired to
  every Due Time/Done Time field: `CreateRequestForm.tsx`,
  `RequestDetailForm.tsx` (both), `RequestResponseForm.tsx`,
  `ResponseDetailForm.tsx` — 5 fields, 4 files. Date fields untouched by
  design — the owner's own report frames Date as already working. No mockup
  changes needed for either fix, same reasoning as `openPicker`: none of the
  affected screens have real `type="date"`/`type="time"` inputs in their
  static HTML. See the decisions log's 2026-08-11 entry.
- **Main Screen To/From column-gap tightened; Add Contact's return path
  from Create Request fixed (2026-08-11).** Two more owner-reported items.
  (1) A long contact first name ("Maximillan") truncated to "Maximilla…" in
  the To/From column on a phone. Not a font problem — `.dt`/`.due`/`.dn`
  already use Inter, proportional, same as everywhere else; no monospace
  declaration existed to remove. The real constraint was `.r1`/`.colbar.sr`'s
  `grid-template-columns: 1fr 58px 58px 58px` spending 48px across three
  16px gaps. Cut `column-gap` to `10px` in both (they have to move
  together, since the header row's labels sit directly above the data
  columns) — CSS Grid hands the freed 18px straight to the name column's
  `1fr` track. The 58px date-column widths themselves are untouched;
  "MM-DD-YY" already fits them tightly at 11px. (2) Add Contact, opened
  from Create Request's own Add Contact button, always returned to the
  Contacts list rather than back to the Request with the new contact
  selected — a gap `AddContactForm.tsx`'s own 2026-08-09 comment had
  already flagged as coming ("revisit if a second entry point... starts
  reaching this screen"). Fixed with a `?from=create-request` query param
  on Create Request's Add Contact link: `AddContactForm.tsx` now redirects
  Save to `/requests/new?newContactId=<id>` in that case (the insert
  gained a `.select('id').single()` to produce that id) and Cancel to
  `/requests/new` empty-handed, instead of `/contacts` either way.
  `CreateRequestForm.tsx`'s mount effect selects the matching contact once
  its own contacts fetch resolves, then `router.replace('/requests/new')`
  strips the query string. Read via `window.location.search`, not
  `useSearchParams()` — every read happens inside a click handler or a
  mount effect, already client-side only, so the hook's Suspense-boundary
  requirement had nothing to protect against here and would only have
  forced an unrelated change to the page shell. **Not fixed**: every other
  field on Create Request (Due Date, Description, staged Dialog, Category)
  is still lost on this round trip — the full fix is the real §6.24/§9.9.5
  in-place interception dialog, still not built; this change only corrects
  the return destination and restores the one field (Recipient) the
  complaint was actually about. Neither fix touches any mockup — Create
  Request's own Add Contact button has no interactive JS to update, and
  Main Screen's gap values were ported into `WYP_main_screen_palette1.html`
  directly. See the decisions log's 2026-08-11 entry.
- **Done-band wording after Send (2026-08-11).** Request Response and
  Response Detail's quick-Done band already had two reactive states (empty
  Done Date, or filled-but-not-sent); owner asked for a third once Send
  actually succeeds, since the only existing confirmation was the
  `.noticeband` banner at the top of the screen, not anything next to the
  Done button itself. Added, reactive to the same `sendConfirmed` state that
  already drives the banner: "This Request is now marked as Done and has
  been Sent." Applied to both `RequestResponseForm.tsx` and
  `ResponseDetailForm.tsx` — identical donerow, identical fix. No mockup
  change: the quick-Done band has never been ported into either screen's
  static HTML.
- **Stylesheets organized and realigned (2026-08-12) — corrects an earlier
  wrong claim in this same file's history.** Owner: "please organize and
  realign the style sheets as needed." A prior answer in this session had
  told the owner the mockups "link a shared `components.css`... read-only
  from this session," so that day's `.actlabel`/`.donerow` fix couldn't be
  ported into any mockup. **That was wrong** — re-verified while scoping
  this task and found none of the 17 `design/screens/*.html` files has a
  real `<link rel="stylesheet">` to `tokens.css`/`components.css`; every
  apparent match was a docstring pasted inside a mockup's own `<style>`
  comment, not an active tag. All 17 mockups are, and always have been,
  fully self-contained. Regenerated `design/screens/tokens.css` (49 lines)
  and `design/screens/components.css` (2,100+ lines) from `app/globals.css`
  — the file that's actually been kept current every session — as the
  reference for keeping each mockup's embedded `<style>` in sync by hand;
  no mockup was converted to link them (a separate, bigger architectural
  change, not requested). Audited class coverage across all 17 mockups
  against the regenerated copy and found five with real pre-existing gaps:
  `WYP_create_request_palette1.html` was missing `.actlabel`/`.dlgstaged`/
  `.ferror`, and separately (missed by the first coverage pass) `.chip`/
  `.chip.selected` entirely — its Add Dialog Kind chips have been rendering
  as unstyled native buttons; `WYP_create_todo_palette1.html` was missing
  `.actlabel`/`.ferror` and, more notably, `.donerow`/`.donenote` — the
  quick-Done band shipped 2026-08-10 has been rendering unstyled ever
  since; `WYP_request_detail_palette1.html` and `WYP_todo_detail_palette1.html`
  needed `.donerow`/`.donenote` for the Attachments conversion below;
  `WYP_respond_to_request_palette1.html` was missing `.subnote`. Added each
  rule verbatim from the new canonical `components.css`. Ported the same
  day's Dialog `(optional)`/Row-Tint fix and Attachments `.donerow`/
  `.donenote` conversion into the four mockups using the current `.actlabel`
  pattern (the two just named above, plus Create Request and Create ToDo)
  — deliberately not into Request Response/Response Detail's mockups, which
  still use the older `.panel`-based Dialog/Attachments markup, a separate
  and already-flagged conversion gap. Checked, and confirmed not a bug:
  Main Screen mockup's `c-cat`/`c-nm`/`c-pri` column classes have no CSS
  rule of their own in the live app either — only the date columns
  (`.c-dt`/`.c-due`/`.c-dn`) ever needed one. See the decisions log's
  2026-08-12 entry for the full write-up.
- **ToDos gain an Overdue chip; Expand icon dropped app-wide (2026-08-12).**
  Owner: "Now that ToDos have Due and Done Dates, we need to add the
  Overdue chip for ToDos to match the chips order for Requests Sent and
  Received... ToDos without a Due Date would be ignored for the Overdue
  chip." `todoFilter` is now All/Open/Overdue/Done, same order and same
  `statusFor(due_date, done_date)` helper Sent/Received already used — a
  null `due_date` already read as never-overdue there, exactly the owner's
  own rule, so no new logic was needed beyond fetching `due_date` for ToDos
  at all (Main Screen's ToDos query never had before). Row-level red text
  needed its own CSS pass, added after the owner's direct follow-up ("The
  overdue items in the ToDo list should follow the red-display of text to
  match the Requests"): `.row.overdue`/`.row.done` previously only targeted
  Sent/Received's own child classes (`.nm`/`.dt`/`.due`/`.dn`/`.desc`); new
  rules target ToDo's own (`.pri`/`.cat`/`.tdd`) the same way. **Same
  message, separate reasoning: the Expand icon is gone, app-wide.** Owner's
  stated premise for it — each section has a limited "elevator" view, Expand
  opens the rest full-screen — doesn't match how Sent/Received/ToDos
  actually shipped (every selected item already shows under its own
  section, judged the practically correct behavior, not a shortfall), and
  an expanded view's only remaining value (more Description lines) was
  judged minimal utility on its own. Removed from `MainScreen.tsx` (three
  `.subicons` clusters, plus the now-dead `ExpandIcon()`) and from
  `WYP_main_screen_palette1.html` (three icon `<span>`s plus a stale
  header comment). Contract was never built anywhere, so nothing to remove
  for it. This drops the "Priority 3: Expanded screens" phase
  `docs/WYP_Week4_Plan.md` had reserved — that doc's own entry updated to
  record the reversal. **Both changes leave PRD/UI spec content stale,
  flagged together rather than silently diverged from**: PRD §3.7 and UI
  spec §8.7/§9.7/§5.1/§11.1 still document the Expand/Contract feature in
  detail; PRD and UI spec §6.2 both still say Overdue doesn't apply to
  ToDos "since due date is optional" (true before ToDos had a due_date
  column at all — the owner's own request already reasons past this).
  Neither doc edited here — open question for the owner on whether/when to
  do the formal revision. See the decisions log's 2026-08-12 entry.
- **Week 5 Priority 1 (email sending) started — template module, send
  route, and the Tight-window advisory built; the actual send path is not
  yet live (2026-08-12).** Owner confirmed wouldyouplease.com is his real
  domain and will set up Resend/DNS himself: "Please start on the part you
  suggested and await my real MX information to proceed." New
  `app/src/lib/email.ts` — pure, no env var access — renders PRD §7.3's
  Initial Request and Reminder email subject/body from a Request's own
  data, matching the PRD's literal wording (extracted verbatim from
  `docs/WouldYouPlease_PRD_v12_9.docx`, same zipfile+regex technique used
  elsewhere in this file's history), plus `isTightWindow` (24-hour
  threshold, missing Due Time falls back to `ics.ts`'s own
  `ICS_DEFAULT_DUE_TIME` rather than a second convention for the same
  ambiguity). New `app/api/email/send-request/route.ts` is the only place
  `RESEND_API_KEY` is read — **re-derives the Request's description, Due
  Date/Time, and the recipient's stored email from Supabase itself, scoped
  by the caller's own forwarded JWT** (anon key + `Authorization` header
  passthrough, no `service_role` anywhere in this file — same posture
  CLAUDE.md's Database section already takes), rather than trusting
  whatever the client posts; only the Request id and an already-minted
  `issue_request_link` token/link come from the client. Every failure
  path, including the no-SMTP-configured case (`reason: 'not_configured'`),
  returns 200 with `sent: false` — this must never surface as an error
  against a Request that already saved successfully. Wired into
  `CreateRequestForm.tsx`'s `handleSubmit`: after Send succeeds, mints a
  response-link token (the same owner-only `issue_request_link` RPC,
  migration 008, that `RequestDetailForm.tsx`'s "Get Response Link" band
  already calls manually) and POSTs to the new route, fire-and-forget,
  wrapped so nothing in that block can undo or block the already-saved
  Request. A Tight-window advisory note (reusing `isTightWindow`) shows
  near Due Date/Time on Create Request only — **not** ported to Request
  Detail, since whether re-editing an existing Request's Due Date there
  should re-trigger the Initial email at all is a genuinely open question,
  flagged rather than silently decided.
  **Send path switched from Resend to Hostinger SMTP, same day** — the
  owner signed up for Hostinger's mailbox hosting (`notifications@would
  youplease.com`, his own choice after being asked what local-part to
  use) rather than Resend, the placeholder provider `docs/WYP_Week5_Plan.md`
  had assumed. `app/api/email/send-request/route.ts` now sends via
  `nodemailer` over SMTP (`smtp.hostinger.com:465`) instead of a Resend
  `fetch` call; `export const runtime = 'nodejs'` added explicitly since
  `nodemailer` needs Node's `net`/`tls`, unavailable on Edge. Env vars are
  now `EMAIL_SMTP_HOST`/`EMAIL_SMTP_PORT`/`EMAIL_SMTP_USER`/
  `EMAIL_SMTP_PASSWORD` (replacing `RESEND_API_KEY`) — the real mailbox
  password lives only in `.env.local` (git-ignored) and, once the owner
  adds it there himself, Vercel's own Environment Variables; never in a
  committed file. **Verification blocked by this session's own sandbox
  network allowlist, not a credentials problem** — `transporter.verify()`
  failed with a DNS resolution error (`EAI_AGAIN`) before authentication
  was ever attempted; `.env.local` was written into the owner's own real
  project folder, so `npm run dev` on his machine (or the deployed Vercel
  app, once configured there) should be able to verify this for real. See
  the decisions log's two 2026-08-12 entries for the full write-up.
  **Still open, from `docs/WYP_Week5_Plan.md`**: the Reminder email's own
  day-before scheduled job (Vercel Cron vs. `pg_cron`, undecided).
  **Live test, 2026-08-13**: `.ics` events with no Due Time now render as
  RFC 5545 all-day (`VALUE=DATE`) events instead of defaulting to a
  fabricated 9:00 AM slot — the old default made Gmail/Outlook offer
  "Invite Others" on what was never a meeting (`buildIcsContent`,
  `app/src/lib/ics.ts`; a Due Time the sender actually sets is unaffected).
  The same test's email Subject was missing "from `<name>`" — traced to
  `profiles.display_name` likely being empty for the test account, not a
  route bug (the omit-when-null behavior is exactly what PRD §7.3
  specifies); flagged for the owner to confirm via a direct query rather
  than changed blind. **`.ics` fixed for Outlook, same day, live test on
  Vercel**: Outlook (mobile and web) rejected the emailed .ics —
  "Inbound Mime method and ICAL method mismatch" — because the email route
  declared `method=REQUEST` while `buildIcsContent` wrote no `METHOD` into
  the VCALENDAR body at all; Gmail didn't care, Outlook does. `ics.ts` now
  writes `METHOD:PUBLISH` (the correct iTIP method for a one-way
  informational entry, not a meeting invite) and the route's attachment
  `contentType` matches. **That investigation's tentative conclusion was
  wrong — see the decisions log's next 2026-08-13 entry.** `profiles` was
  found completely empty (zero rows, not just missing the owner's own),
  because `CreateFreeAccountForm.tsx`'s `handleSubmit` only ever ran a
  plain `UPDATE ... WHERE id = X`, and Postgrest doesn't treat "matched
  zero rows" as an error — every prior Save had silently done nothing while
  reporting success. Fixed: the UPDATE now chains `.select('id')` to detect
  a zero-row result, and falls back to a plain `INSERT` (same field set,
  safe under the existing `"profiles: insert own"` RLS policy) when it
  finds one. Self-healing regardless of whether `handle_new_user`'s trigger
  (Week 1 SQL history) is ever confirmed working — not yet verified either
  way; the owner has a direct verification query and a one-time backfill
  for his own row. **Confirmed fixed, live** — the owner redid Create Free
  Account (not the manual backfill) and his name now shows correctly on
  Received Requests, exercising the new INSERT-fallback path for real.
  Trigger status was genuinely unconfirmed (only `handle_new_user`'s own
  existence had been verified, not the trigger itself), so **migration 014**
  (`docs/Week5 - SQL history.txt`, confirmed run by the owner 2026-08-13)
  recreated `on_auth_user_created` idempotently rather than leave it open —
  protects future sign-ups regardless of whether the trigger really was
  missing before.
- **Marketing landing page drafted, mobile-first — `design/marketing/WYP_landing_page.html`, new 2026-08-12.** A new
  category in `design/` (see that folder's own README), separate from the
  480px app-screen mockups — this is a full-width, responsive sales page
  for an unauthenticated, no-parameter visit to wouldyouplease.com, not an
  app screen. Owner: "a landing page... as a sales pitch to set up a Free
  Account... The action item from the page would be the login/create
  account screen" — both CTAs point to `/login`. Copy reused from the
  owner's own sales one-pager; hero illustration is a hand-built SVG of the
  app's own real Main Screen rather than the owner's AI-generated reference
  photo, which had garbled placeholder text and no way to regenerate in
  this session — see the decisions log for the full reasoning, including
  why the palette stays strictly on-token. **Mobile-first**, per the
  owner's own follow-up correction — every rule outside two `@media`
  breakpoints (600px/900px) targets a phone by default; not yet wired to a
  route or reviewed in an actual browser (no headless browser reachable in
  this session's sandbox to screenshot it — verified structurally instead,
  see the decisions log). **Two badge fixes, 2026-08-13**: the "Get it
  Done!" badge's second line overflowed its rect (widened 128px -> 200px);
  both it and the Track It badge gained a 2px `#123B7A` border (matching
  the Send It badge's own fill) after the owner reported both blending
  into the background/dashboard art behind them.
- **Add to Calendar hides itself when reached via the calendar's own link
  (2026-08-13, `app/src/lib/ics.ts`, `RequestResponseForm.tsx`,
  `ResponseDetailForm.tsx`).** `buildIcsContent` stamps every link it
  embeds in the `.ics` (both `URL` and the inline link in `DESCRIPTION`)
  with `?src=calendar`; both response forms read it back via
  `cameFromCalendarLink()` on mount and hide their own "Add to Calendar"
  row when present, on the reasoning that a recipient who got there by
  clicking the event already has it on their calendar. Per-click, not
  persistent — Request links are multi-use, so the same recipient reaching
  the page via the original, unmarked email link still sees the button.
  See the decisions log for the full write-up.
- **Print Reports rebuilt with full Dialog/Attachments content, Category
  prefix, single-item print, and Archive print (2026-08-15) — migration 029
  DRAFTED, NOT YET CONFIRMED RUN.** Owner supplied three xlsx print mockups
  (Sent/Received/ToDos). Supersedes the 2026-08-13 icon-only Print Reports:
  each printed record now shows its full Dialog thread and full
  Attachments/Locations list, not just a count icon, fetched fresh at print
  time (`loadOwnedPrintDetail()`/`loadReceivedPrintDetail()`) rather than
  added to the always-loaded Main Screen queries — Received's fetch depends
  on **migration 029** (`get_received_print_detail()`,
  `docs/Week6 - SQL history.txt`), **not yet run**, so Received print will
  fail until the owner confirms it. Sent print gains a Category prefix
  (new `categories(name)` embed) per the owner's instruction, even though
  Sent has never shown Category on screen; Received print deliberately does
  not, since PRD §2.3 withholds Category from the recipient (already
  enforced by `get_received_requests()`/`get_received_print_detail()`
  returning no category field) — flagged as a literal-instruction-vs-PRD
  conflict, resolved in the PRD's favor. ToDos' print now drops both Due
  and Done columns together when `todo_dates_enabled` is off (previously
  only Due). Request Detail's and ToDo Detail's own Print icons now render
  the same detailed single-item report instead of `window.print()` on the
  live screen, with no sort-arrow header row (owner: "the up/down arrow for
  a selected sort would not be shown for a detail print of a single item").
  Archive gained its own Print icon, reusing the `.archcheck` checkbox in a
  new print-only column (`.archprow`) — **deliberately excludes selection
  criteria** (Recipient/Requestor, Before Done Date) from the printed
  header, since the owner flagged that as his own follow-up design task
  ("I will work on that next"), not built here. `npx tsc --noEmit`/`npm run
  lint` clean. No mockups updated. See the decisions log's 2026-08-15 entry
  for the full write-up, including a React Compiler
  memoization-preservation lint fix (`startPrint` had to move after the
  `sortedSent`/`sortedReceived`/`sortedTodos` `useMemo` calls in
  `MainScreen.tsx`).
- **Landing page is now the live, unauthenticated `/` route (2026-08-13,
  `app/components/LandingPage.tsx`, `app/components/landing.css`,
  `app/page.tsx`).** Owner: a new/signed-out visitor was being bounced
  straight to `/login`; wanted `design/marketing/WYP_landing_page.html`
  shown instead, same as any normal sales-first landing page — "my
  understanding is that a login is only needed on a per-device basis,"
  which is correct ("Keep Me Signed In" persists via `localStorage`, so a
  returning signed-in visitor is unaffected). `page.tsx` no longer wraps
  `/` in `RequireAuth` (whose no-session redirect is unconditional); it
  checks `supabase.auth.getUser()` itself and renders `MainScreen` or
  `LandingPage` accordingly — every other route still uses `RequireAuth`
  unchanged, this carve-out is `/`-only. `LandingPage.tsx` is a close
  mechanical port of the mockup (class->className, kebab-case SVG attrs->
  camelCase, `<a>`->`next/link`'s `Link`, no re-added Google Fonts link
  since Inter's already self-hosted app-wide via `next/font`). Styles live
  in `landing.css`, scoped under a `.wyp-landing` root class to avoid
  leaking into `globals.css`'s site-wide rules — the one real collision
  found (`.panel`, already the app's own Dialog/Attachments panel) is
  renamed `.lpanel` here rather than relying on scoping specificity alone;
  `:root` tokens are not redeclared, `landing.css` reads the same custom
  properties `globals.css` already defines. `npx tsc --noEmit`/`npm run
  lint` clean; not yet visually verified in a real browser (no headless
  browser reachable in this sandbox). See the decisions log for the full
  write-up, including the apostrophe/curly-quote JSX-escaping decision.
- **Landing page header/hero redesigned for phone; `/login?intent=signup`
  title variant (2026-08-13).** Owner testing on a phone: the header's one
  row (logo + wordmark + both CTA buttons) broke down narrow — logo didn't
  render, "Start Free Account" truncated mid-word, "Sign In" read as plain
  text easily mistaken for a caption. Fix: header now shows logo + wordmark
  + a "Tracking Requests and ToDos" tagline only (same tagline
  `WypHeader.tsx` already uses), no buttons; `Start Free Account`/`Sign In`
  moved into the hero, stacked (`.hero-btns`) beside three explicit
  headline lines ("Send it." / "Track it." / "Get it Done.", each its own
  line) rather than below the lede. `Start Free Account` here is light-blue
  (`.btn-tint`) and `Sign In` white (`.btn-white`, smaller) — owner's own
  reasoning: the light-blue version "looks better when on the same page as
  the larger white background version deeper in the text" (the final CTA
  band's own, larger, white Start Free Account button). `.brandmark svg`
  gained explicit `width`/`height` attributes as a defensive fix; header
  and hero-line sizes now scale up at the existing 600px/900px breakpoints
  instead of staying fixed at the original small mobile-only values.
  Landing page's Start Free Account links (hero-top and final CTA band) and
  Request Response's "Create your own Free Account" link now carry
  `?intent=signup`; `app/login/page.tsx` reads it via
  `window.location.search` (same precedent as `AddContactForm.tsx`'s
  `?from=create-request`, avoiding a `useSearchParams()` Suspense boundary)
  and shows "Sign In for Free Account" instead of "Sign In" when present —
  owner: clicking Start Free Account and landing on a plain "Sign In"
  screen was "a little jarring," though it's still the same one screen
  either way (no separate sign-up form exists). Ported into
  `design/marketing/WYP_landing_page.html` to stay in sync with the live
  component. `npx tsc --noEmit`/`npm run lint` clean; not yet visually
  verified on a real phone. See the decisions log for the full write-up.
  **Owner-reported not showing, same day, unresolved as of this writing**:
  testing after logging out and clicking Start Free Account from the
  landing page still showed plain "Sign In," not "Sign In for Free
  Account." The code read correctly on inspection (both landing-page links
  carry `?intent=signup`; `isSignupIntent`'s lazy `useState` initializer
  reads `window.location.search` correctly) — likely not yet deployed at
  the point he tested, since this shipped in the same batch as the
  header/hero redesign above; flagged rather than silently assumed fixed,
  pending the owner confirming he's on the latest deploy.
- **Open chip was excluding Overdue rows on Sent/Received/ToDos
  (2026-08-13, `MainScreen.tsx`).** Owner: "Open chip displayed items do
  not include Overdue items - which should be shown - because they are
  open." `statusFor()`'s three-way exclusive status (open/overdue/done)
  was compared to the Open filter with plain equality, so an Overdue row
  never matched. New shared `matchesStatusFilter()` helper: the Open chip
  now matches both `open` and `overdue`; the Overdue chip is unchanged
  (still narrows to just `overdue`). `npx tsc --noEmit`/`npm run lint`
  clean.
- **Private-testing signup gate — migration 015, drafted, NOT yet
  confirmed run** (`docs/Week5 - SQL history.txt`, `app/login/page.tsx`,
  2026-08-13). Owner: wants a small testing group without "an unexpected
  expansion" of self-serve signups. New `app_settings` (key/value control
  table — `update app_settings set value = false where key =
  'signup_gate_enabled';` turns the gate off, no redeploy) and
  `beta_allowlist` (one row per invited email, plain `insert`) tables, plus
  a `SECURITY DEFINER` function `can_create_account(p_email)` that anon can
  call. Always returns `true` for an email already in `auth.users` — a
  returning user, including the owner's own account, is never gated,
  matching his explicit scoping ("This should only apply to brand new
  signups") — otherwise `true` only if the gate is off or the email is
  allowlisted. `app/login/page.tsx`'s `handleSubmit` calls it before
  `signInWithOtp` (has to be before, since that call is what actually
  creates the account and sends a real email); a blocked email shows a new
  `gated` screen state with the owner's exact wording and a
  `mailto:notifications@wouldyouplease.com` link. See the decisions log for
  the full write-up, including the rejected Auth-Hook alternative.
  **Migration 015 confirmed run by the owner 2026-08-13** — the gate is
  live: any brand-new email not on `beta_allowlist` now sees the Private
  Testing screen instead of getting a magic link. `npx tsc --noEmit`/`npm
  run lint` clean.
- **Three small live-testing fixes (2026-08-13): dead Main Screen print
  icons, session-check flakiness, per-account chip persistence.** (1)
  Main Screen's Print Sent/Received/ToDos were `<span role="button">`s
  with no `onClick` at all — never actually wired, unlike Create Request's
  own working Print icon (`onClick={() => window.print()}`), which the
  owner correctly remembered working elsewhere. Fixed to match that
  pattern (`MainScreen.tsx`). (2) Owner-reported: closing the browser
  signed in, then reopening it later, sometimes showed the landing page
  instead of Main Screen, then correctly showed Main Screen again on a
  later visit with no action taken. `app/page.tsx` and `RequireAuth.tsx`
  both used `supabase.auth.getUser()` — a live round-trip to Supabase's
  Auth server — and treated any failure, including a transient network
  hiccup right after reopening, as "not signed in." Both switched to
  `supabase.auth.getSession()` (reads the already-initialized local
  session, no network call of its own), matching the pattern
  `app/login/page.tsx`'s own already-signed-in check already used — a
  UI-routing decision only, not a security change; real access control is
  still Supabase's RLS/JWT verification on every actual data call. (3)
  Owner: "keep track of the chip settings last-used for an account user...
  these defaults should only be used the first time an account user sees
  the main screen" — new scope, not a correction of the 2026-08-09
  sessionStorage decision. **Migration 016** (`docs/Week5 - SQL
  history.txt`, drafted, NOT yet confirmed run) adds
  `profiles.main_chip_prefs jsonb not null default '{}'::jsonb` plus a
  column-level `grant update (main_chip_prefs)` to `authenticated`, same
  pattern as migration 013's `time_zone` grant. `MainScreen.tsx` keeps its
  existing `sessionStorage` fast path unchanged (avoids a flash of default
  state on a quick Detail-screen round trip) and adds a one-time load of
  `main_chip_prefs` on mount, applied on top of whatever already rendered,
  plus a save-on-change effect gated so it can never fire before that
  initial load resolves. An empty `{}` (a brand-new account) is the only
  condition where the hardcoded defaults apply; any saved value is used
  from then on, on any device. `npx tsc --noEmit`/`npm run lint` clean.
- **Supabase Auth's own Custom SMTP is now configured (2026-08-13),
  separately from WYP's own Hostinger integration.** Owner was hitting
  Supabase's built-in mailer limits testing sign-up/login — 2 magic-link
  emails/hour, and more restrictively, delivery refused entirely to any
  address outside the Supabase project's own team. Fixed in the Supabase
  dashboard (Authentication → SMTP Settings) using the same Hostinger
  mailbox `app/api/email/send-request/route.ts` already sends from — a
  separate configuration, not the same setting, since Supabase Auth's own
  mailer and this repo's `nodemailer` transport are independent systems
  that happen to share a mailbox. Confirmed working (a sender-name typo the
  owner made while entering it showed up verbatim in a received magic-link
  email, then was corrected). No code or env var in this repo controls
  this — it's entirely a Supabase project setting.
- **`/login`'s `?intent=signup` fix from earlier the same day had a real
  bug — fixed with `useSearchParams()` (2026-08-13).** Owner-reported,
  screenshot: address bar showed `?intent=signup`, band still read plain
  "Sign In." The lazy-`useState`-on-`window.location.search` approach only
  reads once, on that component instance's original mount — stale once
  Next's client router reuses an already-mounted `/login` instance across a
  params-only navigation instead of remounting fresh. Fixed with
  `useSearchParams()` (`next/navigation`), which re-renders on every
  search-param change regardless of mount history; requires a `Suspense`
  boundary, so `app/login/page.tsx` now default-exports a thin
  `<Suspense>` wrapper around the real screen (`LoginScreen`).
  `AddContactForm.tsx`'s own `?from=create-request` read is unaffected —
  it's read live inside a click handler, never cached across renders.
  Private Testing's copy was also revised twice, both times to the owner's
  own wording verbatim — see the decisions log for both changes in full.
  `npx tsc --noEmit`/`npm run lint` clean.
- **Main Screen scroll position now survives Add/Edit ToDo (2026-08-13).**
  Owner: "back does not work as expected... returns to the top of the screen
  and shows Requests Sent." Real root cause: `.scroll` is an internally-
  scrolling `overflow-y: auto` div, not the window — the 2026-08-09
  `router.back()` convention only ever restores `window.scrollY`, which this
  screen never uses, so the div's own `scrollTop` was silently reset to 0 on
  every remount regardless of `back()` vs `push()`. Fixed with explicit
  `sessionStorage` persistence in `MainScreen.tsx` (`wyp.mainScrollTop`):
  saved on every scroll, restored once after `loading` first turns false on
  a fresh mount (so it lands against real row heights, not the "Loading…"
  placeholder). Separately, `CreateTodoForm.tsx`'s Save/Cancel were still
  `router.push('/')` — the one create-new-item screen that never got the
  2026-08-09 Detail-screen `back()` convention (that batch only touched
  *edit* screens, reached from an existing row; Create ToDo is reached from
  a button and was written on its own). Fixed to `router.back()` to match.
  `npx tsc --noEmit`/`npm run lint` clean.
- **Main Screen Print Reports (2026-08-13, §6.34 PROPOSED, not drawn in any
  mockup).** Owner: the existing Print buttons printed the live,
  internally-scrolling on-screen layout as-is — "only shows what can fit
  onto a page." Built from the owner's own uploaded xlsx mockup: a
  dedicated print-only layout per section (`.print-report`, shown via
  `@media print`, mutually exclusive with the live UI's new `.no-print`
  wrapper), driven by a `printSection`/`printGeneratedAt` state pair and an
  effect that calls `window.print()` once the report JSX has committed,
  resetting on the browser's `afterprint` event. Sourced from
  `sortedSent`/`sortedReceived`/`sortedTodos` — already filtered/sorted —
  per the owner's own confirmation: "The print should follow the chip and
  sort set for the section by the user." Full untruncated descriptions (no
  2-line clamp), the existing Dialog icon reused (Attachments has no data
  model yet, so no icon slot for it), red text for Overdue rows, and a Due
  Time sub-line when set. ToDos' print columns (Description/Due/Done)
  deliberately don't match its on-screen row (Priority/Category, no dates)
  — followed from the owner's own mockup rather than reconciled with the
  live layout. Due Time required adding `due_time` to `SentRow`/
  `ReceivedRow` (not `TodoRow`) and to the Sent query's `.select()`
  directly; Received needed **migration 017** (`get_received_requests()`
  extended to return `due_time`). **First draft failed when the owner ran
  it**: `create or replace function` cannot change a `RETURNS TABLE`
  function's OUT-parameter row shape at all (migration 011's `owner_tier`
  precedent only worked because it was appended last; `due_time` was
  inserted mid-list here) — Postgres's own error names the fix: `drop
  function` first, then `create function` fresh, re-granting `execute`
  afterward since the drop clears it too. Corrected in the migration file
  and **confirmed run by the owner 2026-08-13** — Print Received and the
  Received subcard can now show a Due Time sub-line. `npx tsc --noEmit`/`npm
  run lint` clean.
- **Private Category becomes an opt-in account preference (2026-08-13,
  migration 018, `profiles.private_category_enabled boolean not null
  default false`) — confirmed run by the owner 2026-08-13.** Owner: "I think the
  Private Category should be an account option, not a standard presented
  data element... available for Free Accounts, but only if they turn it
  on... A single option could control its availability for both Requests
  and ToDos." Not tier-gated — any account may turn it on. **Account is
  now live for the first time**, superseding every earlier "intentionally
  undesigned" note on it — offered a choice between building a minimal
  Account screen now vs. adding the toggle to Housekeeping instead, the
  owner picked Account. New `app/components/AccountForm.tsx` + `/account`
  route: one `.checkrow` toggle, auto-saves on change (optimistic, reverted
  on a failed write), nothing else from the `WYP_your_account_palette1_
  floating.html` mockup is built. Main Screen's Housekeeping "Account" row
  now navigates there instead of doing nothing. Gated everywhere Category
  appears — the entire `.fgroup` (lookup + Add Category) is unrendered, not
  locked, on Create Request/Create ToDo/Request Detail/ToDo Detail when
  off; Main Screen's ToDos colbar drops to plain "Description" (no longer
  clickable) and each row drops its `.cat` span, keeping the dash for
  readability. Sent/Received never showed Category on Main Screen or
  either print report, so nothing needed gating there. Each screen reads
  the flag off the same `profiles` round trip it already made for
  `display_name`/`main_chip_prefs`, no extra query. **Two edge cases
  flagged, not specially handled**: an existing `category_id` from before
  the toggle was turned off stays in the database, just hidden until
  turned back on; and a persisted ToDos sort state of `category` from
  before toggling off still technically sorts by the now-hidden name.
  **No mockups updated** — all five source mockups still draw Category as
  always-present; flagged in `design/README.md`, not silently skipped.
  `npx tsc --noEmit`/`npm run lint` clean.
- **Due/Done Time becomes an opt-in account preference on Requests
  (2026-08-13) — migrations 019/020/021 confirmed run by the owner
  2026-08-13.**
  Owner: "As another account option, when turned off the four-value
  two-line presentation of Due Date Due Time Done Date Done Time on
  Requests would become like a ToDo one-line two-value presentation of Due
  Date and Done Date." Broader than the owner's own estimate ("without much
  of a complication (I think)") — Due/Done Time also shows on
  recipient-facing screens (Request Response, Response Detail), and this
  file's own Entitlements rule ("rights on a request come from its issuer,
  never from whoever is reading it") means a consistent implementation has
  to gate those too, off the *sender's* setting. Offered owner-only vs.
  recipient-inclusive scope via AskUserQuestion; owner picked
  recipient-inclusive. **Migration 019** —
  `profiles.request_time_enabled boolean not null default true` (true, not
  false like Category's `private_category_enabled` — this is pre-existing,
  already-relied-upon behavior, e.g. Print Reports' Due Time sub-line and
  the `.ics` builder, so defaulting off would silently hide already-set
  data for every existing account). **Migration 020** adds
  `owner_request_time_enabled` to `get_request_by_token` and
  `get_received_request` — both `returns jsonb`, so a plain
  `create or replace function` is safe (no OUT-parameter constraint; see
  that migration's own header comment, which also corrects an earlier
  overstated claim about why migration 011's `owner_tier` addition worked —
  it was the `jsonb` return type all along, not "being appended last").
  **Migration 021** adds the same field to `get_received_requests()`, which
  *is* `RETURNS TABLE` — applying the migration-017 lesson proactively,
  this one is `drop function if exists` then a fresh `create function`.
  Second `.checkrow` toggle added to `AccountForm.tsx` ("Show Due/Done Time
  (Requests)"), sharing one generalized `handleToggle(field, next, setLocal)`
  helper with the existing Category toggle. Gated everywhere Due/Done Time
  appears: Create Request's Due Time field is simply unrendered when off;
  Request Detail's two two-value rows (Due Date/Due Time, Done Date/Done
  Time) collapse into one combined Due Date + Done Date row, reusing ToDo
  Detail's own combined-row markup; Request Response and Response Detail
  read `owner_request_time_enabled` from their RPC payload (not the
  viewer's own account) to drop the Due: metarow's time suffix and collapse
  the editable Done Date/Done Time row to Done Date alone; Print Reports
  gates Sent by the signed-in owner's own flag and Received per-row by each
  row's own `owner_request_time_enabled`, since different Received rows can
  have different senders. Same "existing value stays in the database, just
  hidden" convention as Category — a Request's `due_time`/`done_time`
  already set is never cleared, just not shown/edited until turned back on.
  **No mockups updated** — none of the affected screens' static HTML has a
  toggle-driven collapsed state to demonstrate; flagged in
  `design/README.md`, not silently skipped. `npx tsc --noEmit`/`npm run
  lint` clean.
- **Fixed, same day: a lone native date field (Create Request's Due Date
  with Due Time off; Request Response's/Response Detail's Done Date with
  the issuer's Due/Done Time off) rendered Safari's spelled-out date format
  ("Wednesday, September 30, 2026") instead of the app's usual short one.**
  Root cause: `.frow .ffloat`'s `flex: 1 1 0%` (2026-08-11) grows a
  field with no row sibling to ~400px+; Safari's native date control
  switches to a wider, verbose format past a certain width, matching mm/
  dd/yyyy at the ~200px two paired fields split evenly. Fixed with
  `.frow > .ffloat.picker.native:only-child { flex: 0 1 220px; }` in
  `app/globals.css` — caps a lone field to roughly what a paired field
  already gets, leaving the two-field case untouched. No mockup changes —
  none of the three affected screens' static HTML has a real
  `type="date"` input to trigger the same browser behavior.
- **Get Response Link removed from Request Detail (2026-08-14)** — the
  manual `.linkband` UI/state/handlers are gone from
  `RequestDetailForm.tsx` ("no longer needed for testing"); migration 008's
  `issue_request_link` function and its use inside `CreateRequestForm.tsx`'s
  automatic Initial Request email flow are unaffected.
- **"Keep It as Simple as Possible," round three (2026-08-14) — migrations
  022/023 DRAFTED, NOT YET CONFIRMED RUN; migration 024 CONFIRMED RUN by
  the owner 2026-08-14.** Migration 022 —
  `profiles.todo_dates_enabled boolean not null default false` — off
  collapses Create ToDo/ToDo Detail's Due Date/Done Date fields and
  quick-Done band into a single Open/Done Status chip pair (§6.35
  PROPOSED, reusing `.sendrow`+`.chippair`+`.gatenote`), reinterpreting the
  existing `done_date` column rather than storing anything new — Done sets
  it to today on Save only if unset, Open clears it, `due_date` stays
  hidden and untouched either way. Migration 023 —
  `alter column request_time_enabled set default false` — reverses
  migration 019's own true default, deliberately, now that this app has no
  real users besides the owner to worry about hiding existing data from;
  existing rows are unaffected, only future signups. Migration 024 —
  `grant update (tier) on profiles to authenticated`, **TESTING ONLY,
  FLAGGED CONFLICT**: migration 002 deliberately withheld this exact grant
  so no free user could self-upgrade ("writable only by service_role, the
  billing webhook, later"). Reopened here because the owner's own request
  explicitly frames it as temporary ("For the development and Attachments
  testing, perhaps an Account 'Subscribed?' option is appropriate...
  Later... only able to be set by opening a subscription page... a
  'Subscription Details' Task could replace the Account option") and he is
  the only account that exists to use it. **Must be revoked (or replaced
  by the real billing-webhook path) before any real second user or actual
  payment processing exists** — do not let this grant survive into a
  multi-user launch unexamined. `AccountForm.tsx` gained two more
  `.checkrow`s ("Show Due/Done Dates (ToDos)," "Subscribed? (testing
  only)") — the tier one uses its own `handleTierToggle`, since the
  underlying column is text-valued, not boolean, and doesn't share the
  other three toggles' `handleToggle` helper. **No mockups updated** — the
  Status chip pattern has no drawn precedent in any of the five ToDo/
  Request mockups; flagged in `design/README.md`. Deferred/logged only,
  not built this batch: incremental report printing (owner wants a wider,
  larger-font redesign first), Attachments delete-permission/duplicate-
  name/type-limit notes (Attachments itself still hasn't been started —
  task Priority 3), and an Archive UI the owner has designed and will
  present after Attachments ships. See the decisions log's three
  2026-08-14 entries for the full write-up.
- **Attachments plan doc (`docs/WYP_Attachments_Plan.md`) and its seven open
  questions, all resolved (2026-08-14).** Owner answered every question in
  one message plus a follow-up on the ToDo Locations UI; see the decisions
  log's own entry for the full write-up. Key resolutions: the Request/ToDo
  owner can always delete any attachment on their own item, a non-owner
  uploader only their own; a 10 MB per-file size recommendation (not an
  owner-specified number) and a blocklist of executable/installer/script
  extensions rather than an allowlist; no virus scanning in v1 (Supabase
  Storage has none built in, and a real scanner is out of scope); a 10-item
  cap per Request/ToDo; the lapse-and-auto-delete job deferred to its own
  later priority; ToDos get "Locations" (`kind = 'reference'` — a typed
  Description + path/URL, no real storage) instead of real file uploads,
  since a ToDo has no recipient; the Print Reports icon added immediately
  rather than deferred.
- **Real Attachments, built (2026-08-14, Week 5 Priority 3) — migrations
  025/026/027 all CONFIRMED RUN by the owner 2026-08-14.** Migration 025 adds
  `public.attachments` (one table for both a Request's real `kind = 'file'`
  uploads and a ToDo's `kind = 'reference'` Locations — a check constraint
  keeps the two shapes from crossing), with RLS narrow on purpose: SELECT is
  owner-only; INSERT only ever allows `kind = 'reference'` directly (a
  `kind = 'file'` row can only be created by the new
  `app/api/attachments/upload` route); DELETE matches the resolved rule
  (owner always, non-owner uploader only their own). `uploaded_by` is
  nullable — an anonymous Request Response visitor has no `auth.users` row,
  same shape of problem `dialog.author_user_id` already solved the same
  way — with a parallel `uploaded_by_label` display snapshot, always set.
  Migration 026 creates a private Storage bucket with **no**
  `storage.objects` RLS grants for `anon`/`authenticated` at all — every
  upload/list/delete of a real file goes through
  `app/api/attachments/{upload,list,delete}/route.ts` (Node runtime,
  server-only), which use `SUPABASE_SERVICE_ROLE_KEY` to talk to Storage
  directly, but only after independently verifying the caller's permission
  through the same RLS-scoped/RPC-scoped paths the rest of the app already
  uses (a forwarded-JWT client for the owner and a signed-in recipient, the
  existing `get_request_by_token`/`get_received_request` functions for the
  anonymous and signed-in recipient cases) — a deliberate, narrow, flagged
  exception to this file's own "service_role never goes near the browser"
  rule, justified the same way the SECURITY DEFINER functions already are:
  an anonymous visitor has no session for RLS to scope to, and this problem
  can't be solved with a SQL function since Storage's own API isn't
  reachable from one. Migration 027 adds `attachment_count` to
  `get_received_requests()` (drop-then-recreate, the migration
  017/021-established fix for a `RETURNS TABLE` function) for the new Print
  Reports icon. **`SUPABASE_SERVICE_ROLE_KEY` — confirmed set by the owner
  in both `.env.local` and Vercel, 2026-08-14** (a Supabase `sb_secret_...`
  key from the newer secret-key system, not the legacy `service_role` JWT —
  functionally equivalent as the second argument to `createClient()`, which
  is all these routes ever do with it); this key must never reach the
  browser (see the migration 026 header comment) and lives only in the
  three route files above.
  New shared `app/components/AttachmentsPanel.tsx` (existing-item screens:
  Request Detail, ToDo Detail, Request Response, Response Detail) and
  `app/src/lib/attachments.ts`/`attachmentsClient.ts` (constants/helpers,
  the direct-client `kind = 'reference'` insert/delete used only for
  ToDos). Create Request/Create ToDo don't use the panel — neither has a
  real id yet, so files/Locations are staged client-side (same pattern as
  staged Dialog entries) and only written once Save/Send succeeds. Gating:
  sender-side screens read the signed-in user's own `profiles.tier`;
  recipient-side screens read the issuer's `owner_tier` (already-existing
  plumbing, migrations 011/012) — never the recipient's own tier, per this
  file's own Entitlements section. Viewing an already-added attachment is
  never gated, only adding a new one (same section). No delete UI exists on
  the anonymous Request Response screen — there's no session to attribute a
  delete to, and `delete/route.ts` refuses without an `Authorization`
  header regardless of what the UI shows. **A build-time design call, not
  an explicit owner instruction, flagged here rather than silently
  assumed**: ToDo Locations are gated on the same subscriber `tier` as a
  Request's real Attachments, for one consistent "Attachments is a paid
  feature" mental model — revisit if the owner wants Locations free instead
  (it has no real storage cost, so the reasoning for gating it is weaker
  than for real file uploads). A manual Delete hard-deletes (removes the
  Storage object and the row) rather than setting `deleted_at` — that
  column is reserved for the future lapse-and-auto-delete job, which needs
  to tell "reclaimed by a tier lapse" apart from "the user removed it,"
  something a hard delete already achieves on its own. Print Reports gained
  a paperclip icon (`AttachmentIcon`) beside the existing Dialog icon on
  Sent/Received rows and print rows; ToDos' own Locations have no such icon
  yet. **No mockups updated** — none of the six affected screens' static
  HTML has real upload/list JS to convert; flagged in `design/README.md`.
  `npx tsc --noEmit`/`npm run lint` clean.
- **Locations UX refined, 2026-08-14** — a persistent `.donerow`/`.donenote`
  note ("Locations are URLs or File paths.") sits next to Add Location
  whether or not any exist yet; a saved URL renders as a real underlined
  link (`.attname a`, explicit color/underline since Tailwind's preflight
  strips the anchor default); a non-URL entry gets a "Copy" button instead
  of an attempted `file://` link, since a browser has no filesystem access
  to open one. **URL detection widened same day**: `urlLocationHref()` in
  `app/src/lib/attachments.ts` now recognizes a bare domain (`ft.com`,
  `www.ft.com`), not just a full `https://` URL, while excluding file-path
  shapes and common file extensions (`report.pdf` stays plain text). A
  live HEAD/ranged-GET/DNS-lookup reachability check was considered and
  rejected — a browser can't run one against an arbitrary third-party
  origin (CORS), proxying it through our own server opens an SSRF surface
  for user-typed text, and it answers a liveness question, not the syntax
  question this UI actually needs. See the decisions log for the full
  write-up of both batches.
- **Archive screen designed, mockup only — 2026-08-14
  (`design/screens/WYP_archive_palette1.html`).** Owner's own drafted UI
  strategy for PRD §9.5, with pasted-in reference screenshots. One file,
  three Record-Type states (Sent Requests/Received Requests/ToDos) switched
  by a chip row; starts empty until a Recipient/Requestor and/or Before
  Done Date filter is entered; a matching record's checkbox defaults
  checked, and unchecking it persists through further filter changes
  (per-Record-Type, real working demo JS, not just static markup — this
  was the one behavior worth actually proving out). New Housekeeping
  "Archive" row added to the Main Screen mockup only — **not** wired into
  `MainScreen.tsx`, and no `archives`/Archive-Status schema work has been
  done; this pass is the design step only, matching this project's own
  mockup-first convention. **Diverges from PRD §9.5 (v12.9) in three
  flagged ways** — no Archive Now/Remove Archive Status mode-chip pair (the
  owner deferred Un-Archive explicitly, "that can be done later"), a new
  Recipient/Requestor filter §9.5's text never mentioned, and an
  empty-until-filtered list rather than one pre-populated on Record Type
  selection alone. Exact proposed replacement §9.5 wording is in the
  decisions log, drafted for the owner's approval before it's merged into
  the actual `.docx` — not done in this pass. One row in the owner's own
  reference screenshot rendered in the app's red Overdue treatment; built
  instead as the existing grey Done treatment everywhere, since every row
  here is already Done and Overdue/Done are mutually exclusive — flagged as
  a likely copy-paste artifact in the reference, not reproduced as-is. New
  `.archrow`/`.archcheck`/`.archspacer`/`.archbody` (§6.36 PROPOSED).
- **Archive is now Live** (`app/components/ArchiveForm.tsx`, `/archive`,
  2026-08-14, migration 028 confirmed run by the owner 2026-08-14) — supersedes "mockup only"
  above. Per-viewer archive scope (owner-confirmed via AskUserQuestion):
  `requests.archived_at` (the row's own owner, plain-RLS-writable) and
  `requests.received_archived_at` (the recipient, via new SECURITY DEFINER
  `archive_received_request()`) are independent — archiving a Received item
  never touches the sender's own Sent view of the same row, and vice versa.
  Neither column is ever excluded from a query — `MainScreen.tsx` hides an
  archived row only while its search box is empty, matching the owner's own
  drafted §9.5 text ("no longer displayed... while remaining available
  through Search"). Un-Archive stays deferred, as before. Housekeeping's
  Archive row is now wired into `MainScreen.tsx` for real. **PRD §9.5's
  drafted replacement text (decisions log) is still not merged into the
  actual `.docx`** — attempted this batch, deferred: the title-page/footer
  version-number text in `WouldYouPlease_PRD_v12_9.docx` is split across XML
  runs in a way `merge_runs.py` doesn't fully coalesce, making a safe edit
  slower than the rest of the batch. Do on explicit owner go-ahead. See the
  decisions log's 2026-08-14 entry for the full write-up.
- **Print reports: three more iterations the same day (2026-08-15), each
  from the owner testing a real printout.** (1) Duplicate masthead removed
  — Chrome's own default print header already shows a date/time and page
  title, so `.pmast` (this app's own copy) was a literal duplicate; deleted
  from all four print reports along with the now-dead `printGeneratedAt`
  state and `formatPrintTimestamp` helper in each. (2) Font size went
  through three px-based passes (14/11 → 18/13 → 19/15, the last matching
  the owner's own Excel-pt-to-px conversion table) before switching to
  **`pt` units outright** — `.ptitle` 14pt, every other print class 11pt,
  the same physical unit Excel's own font picker uses, removing any
  px/DPI/rounding step entirely. A `replace_all` mid-sequence briefly
  corrupted 14 unrelated live-app rules to 13px — caught before shipping by
  grep-verifying occurrence counts; see the decisions log for the full
  incident writeup and the safer pattern used afterward. (3) Page
  background forced white in print (`html, body { background: #fff
  !important }`) — the on-screen desktop-frame letterboxing color was never
  scoped away from `@media print`, so a wide-enough printed page could tint
  grey. (4) Due/Done Time now renders **inline on the same line as the
  date** ("7/15/26  8:30 AM", new `formatMDYSlash` helper, print-only)
  instead of stacked beneath it — scoped to just the Due/Done columns that
  can carry a Time; the plain Date column and Archive/ToDo Detail's
  date-only columns keep the existing dash `MM-DD-YY` format, a flagged
  asymmetry, not resolved. Due/Done columns widened 92px → 150px to fit.
  **Deferred, per the owner's own explicit sequencing request**: Brand Blue
  title/column-header color, alternating Row Tint record shading, and rule
  lines above/below the column header — `--brand-blue`/`--row-tint`/
  `--strip` already match his Excel colors exactly, so this should be
  mechanical once the font-size fix is confirmed against a real printout.
  See the decisions log's three 2026-08-15 entries for the full sequence.
- **Print reports, round two: a real Archive blank-page bug, a stuck-print-
  state bug everywhere, missing column headers on Request Detail/ToDo
  Detail (2026-08-15).** `ArchiveForm.tsx` had a second, never-wired-up
  Print icon in its record-type band calling bare `window.print()` — the
  actual cause of the owner's original "blank page" report, not the
  empty-until-filtered explanation offered at the time; removed. All four
  print reports (`MainScreen.tsx`, `ArchiveForm.tsx`,
  `RequestDetailForm.tsx`, `TodoDetailForm.tsx`) had a second bug: clicking
  the same Print icon twice in a row did nothing, since the effect
  triggering `window.print()` was keyed on a value (`showPrint`/
  `printSection`) that doesn't change on a repeat click, and `afterprint`
  doesn't reliably fire to reset it — fixed with a strictly-incrementing
  `printTick` counter as the actual effect dependency everywhere. Request
  Detail and ToDo Detail's single-item prints gained the column-header row
  they'd been missing since the original redesign (that batch's "no
  sort-arrow" design call had been implemented as "no header row at all");
  fixing Request Detail's surfaced a real, separate layout bug — its
  3-field print row (To/Due/Done, no Date column) was silently misaligned
  in the shared 4-column `.pr1` grid, new `.pcolbar.detail3`/`.pr1.detail3`
  fixes it. **Font size remains unresolved** — confirmed via the Vercel MCP
  that the `pt`-unit fix was live in production ~13 minutes before the
  owner's "still unchanged" report, ruling out a stale deploy; current
  leading suspect is the print dialog's own Scale setting (not yet
  confirmed by the owner), since Chrome's Print Preview auto-fits the whole
  page to its pane regardless of point size, so a screenshot-to-screenshot
  comparison can't actually confirm or rule out a real change. See the
  decisions log's newest 2026-08-15 entry for the full write-up.
  **Resolved, same day**: not a WYP bug at all — the owner's Chrome print
  dialog had Scale stuck at "Custom, 75%" (confirmed by his own screenshot),
  unrelated to any code here. Setting it to 100% fixed both the preview and
  the actual printout immediately. All three font-size CSS passes above were
  real, correct fixes — they were simply invisible against a 75%-scaled
  page. See the decisions log's resolution note on its "stuck-print-state"
  entry.
- **Contacts print report + migration 030, both confirmed, 2026-08-15.** A
  Print icon on `ContactsList.tsx` (`/contacts`), built from the owner's own
  "Contacts list.xlsx": Name/Email/Phone/Time Zone plus italicized Sent/Rec'd
  counts, new `.pcon-` CSS namespace (six columns — doesn't reuse `.pr1`).
  Sent/Rec'd come from new `get_contact_request_counts()` — **migration 030,
  confirmed run by the owner 2026-08-15**. Sent is a plain owner-scoped
  count; Rec'd required joining `auth.users` inside the `SECURITY DEFINER`
  function to match a sender's real login email against the caller's own
  `contacts.email` (same `auth.users`-reading precedent as
  `can_create_account()`, migration 015) — `get_received_requests()`'s own
  email-match pattern had never needed the sender's actual account email
  before, only their display name. "Sent"/"Rec'd" meaning confirmed via
  `AskUserQuestion`: same vocabulary as Main Screen's own Sent/Received.
  Built with the `printTick` fix from the start, so this report never had
  the stuck-print-state bug above. No mockup change. See the decisions
  log's 2026-08-15 entry for the full write-up.
- **Request Response / Response Detail: donerow now distinguishes "already
  Done before this visit" from "just marked Done this session," 2026-08-15.**
  Owner-reported: opening a Request that was already Done showed "This
  Request is now marked as Done, just click Send." — worded as if the
  visitor had just taken an action. New `alreadyDoneOnLoad` flag, captured
  once from the RPC payload's `done_date` at load time, adds a fourth
  donerow branch: "This Request is reported as completed." when filled,
  not sent this session, and already Done on load. The existing "just click
  Send" wording is now reserved for quick-Done/manual edits made *during*
  the current visit. Applied identically to both screens. See the decisions
  log's 2026-08-15 entry.
- **Reminder checkbox on Create Request/Request Detail — migration 031
  confirmed run by the owner 2026-08-15.** Owner's own design,
  reviewed in chat before building: a `.checkrow` ("Reminder - send on the
  morning before unless it is marked Done.") persisting a new
  `requests.reminder_enabled` column, replacing the old passive Tight-window
  advisory paragraph outright. Supersedes `isTightWindow`/
  `TIGHT_WINDOW_HOURS` (clock-precise, PRD's own "proposed default, not yet
  confirmed" 24-hour figure) with `isReminderEligible()`/
  `MIN_DAYS_FOR_REMINDER` (`app/src/lib/email.ts`) — pure calendar-day
  arithmetic, Due Date must be more than two days out. Not a subscription
  gate — plain disabled `.checkrow-disabled`, never `.is-locked`; default
  checked. Disabled with a native title tooltip in one of two states: no
  Contact/Due Date yet ("Please select Contact and Due Date before
  modifying the Reminder." — Create Request only, Request Detail's
  Recipient is already fixed), or Due Date too soon ("A Reminder is not
  available due to the short lead time."). Placement diverges: Create
  Request puts it beside a lone Due Date field when Due Time is off
  (`.checkrow-inline`, `.due-with-reminder` reproducing the §6.33 220px
  Safari cap `:only-child` can no longer supply once the checkbox joins as
  a sibling) or standalone after Attachments when Due Time is on; Request
  Detail always uses the standalone placement, since its Due Date row is
  never alone (Done Date is always paired with it). **Nothing reads
  `reminder_enabled` to gate an actual send yet** — the day-before Reminder
  job itself remains the unbuilt piece flagged elsewhere in this section;
  `app/api/email/send-request/route.ts`'s own `reminderPromised` only
  governs whether the Initial email's "a reminder will arrive" sentence is
  honest. New §6.37 PROPOSED component, not drawn in any mockup. `npx tsc
  --noEmit`/`npm run lint` clean. See the decisions log's 2026-08-15 entry
  for the full write-up, including the five review questions the owner
  resolved before this was built.
- **Sign-in session persistence investigated, 2026-08-15 — no app bug
  found; remembered-email fallback shipped instead.** Owner-reported:
  closing the browser after signing in, then reopening it later, sometimes
  lands on the landing page rather than Main Screen, requiring a fresh
  magic-link click. Re-verified the entire chain — `supabaseClient.ts`'s
  `hybridStorage` (session persisted to `localStorage` whenever "Keep me
  signed in," checked by default, is on), `app/page.tsx` and
  `RequireAuth.tsx` (both already on `getSession()`, the 2026-08-13 fix for
  a related-but-different bug), `/auth/callback/page.tsx` — all correct as
  written. The likely causes are both outside this codebase and not
  fixable from here: a browser/extension setting that clears cookies and
  site data (which includes `localStorage`) on close, or a Supabase
  project-level Auth session setting (dashboard → Authentication →
  Sessions) time-boxing sessions independent of this app's own code.
  Flagged for the owner to check both directly. Shipped the fallback he
  asked for regardless: `/login`'s Email field now remembers the last-used
  address (`wyp.lastEmail`, `localStorage`), tied to the same "Keep me
  signed in" checkbox rather than a separate toggle, so an unchecked box
  still means "leave no trace." `npx tsc --noEmit`/`npm run lint` clean.
  **Follow-up, same day**: the owner's own screenshot of Supabase's
  Authentication → Sessions page narrows cause #2 to a specific setting —
  "Detect and revoke potentially compromised refresh tokens" (refresh
  token rotation/reuse detection) is ON with only a 10-second reuse
  interval, which is known to false-positive and kill the whole session
  when a browser reopens more than one previously-open tab at once (a
  common browser "restore tabs" default) and two tabs race their own
  token-refresh timers. Not a code fix — a Supabase dashboard setting;
  recommended the owner raise the reuse interval (e.g. 30–60s) and/or
  check his browser's tab-restore setting. **Owner raised it to 60s and
  confirmed it fixed his laptop** (closed the browser, reopened two
  minutes later, landed straight on Main Screen); his phone still bounced
  to login after two minutes on the same test, unconfirmed root cause,
  owner separately testing a full hour of laptop-closed time. See the
  decisions log's 2026-08-15 entry.
- **Main Screen: Done column header no longer sortable/colorized on Sent/Received
  unless All or Done chip is selected (2026-08-17).** Owner-reported: Open/Overdue
  never show a Done row, so the Done column's `.pill`/▲▼ indicator and click-to-
  toggle were describing an ordering nothing in the visible list could show.
  `ColSort` gained a `disabled` prop — renders inert plain text, native
  `disabled` button, no active-pill — passed as
  `disabled={<sentFilter|receivedFilter> !== 'all' && !== 'done'}`. The stored
  sort key itself is untouched (resumes when All/Done is reselected); new
  `.colbar button:disabled { opacity: .55 }` CSS.
- **Landing page final CTA band revised; new "Who benefits" section added to
  landing page and sales one-pager (2026-08-17).** Owner-supplied reference image
  and Word doc. `.ctaband`'s old "Start free today at wouldyouplease.com" headline
  dropped (redundant on the page that already is wouldyouplease.com) for two bold
  `.lead` lines ("No credit card. No download. No setup." / "Send your first
  request in under a minute."); price line reworded to match. New "Who benefits
  from Would You Please?" section added directly before Subscription/Coming soon
  on both the live landing page (`.benefits`, 14.5px) and `docs/WYP onepager.html`
  (`.who`, 11.5px — a fixed one-page print layout, sized compact on purpose). The
  one-pager's own CTA band is unchanged — the owner's "read at the site" reasoning
  doesn't apply to a printed piece. **Not visually re-verified** — no headless
  browser or Chrome extension reachable in this sandbox; flagged for the owner to
  confirm the one-pager still fits one printed page.
- **Archive: filters and checkbox selection reset on a fresh visit, but survive the
  Detail round trip (2026-08-16).** Owner-reported: after filtering to a Recipient +
  Before Done Date, hand-deselecting a few rows, closing back to Main Screen, and
  reopening Archive later in the same login session, the same filtered rows reappeared
  but none were checked — his stated preference was that Archive's filters/selection
  reset on a fresh visit, surviving only the single round trip into a row's own Detail
  screen and back. `ArchiveForm.tsx` gained `ARCHIVE_ROUNDTRIP_KEY`, set by `openDetail()`
  right before `router.push`, checked by the `recipientQuery`/`beforeDone`/`deselected`
  `useState` lazy initializers (present → restore from `sessionStorage`, absent → start
  blank) and cleared by a mount effect afterward. Record Type and sort order are
  untouched — the report was about the filter fields and selection only. `npx tsc
  --noEmit`/`npm run lint` clean.
- **Request Detail Date: line; `.ftextarea` fields drop floating labels app-wide; Dialog
  cap lowered to 500 with live `.charcount` feedback; Initial Request email and `.ics`
  redesigned (2026-08-16).** Request Detail now shows "Date: `<long date>`" above Recipient,
  matching Request Response/Response Detail — pulled from a new `created_at` select and the
  same `formatLongDateTime()` helper those two already had. Every `.ftextarea` field (12
  usages, 8 files — Description, Dialog Text, Notes) dropped its `.ffloat` wrapper/`<label>`
  for a plain `placeholder`+`aria-label` — the owner's own fix for a real bug: a floated
  label can't track a `<textarea>`'s internal scroll region, so long text scrolled up under
  and overlapped it. New `.ftextarea-plain` CSS class (10px top padding, no longer needs room
  for a label) and `.charcount` (persistent "N / MAX" under every capped textarea, red+bold at
  the cap) — the latter answers the owner's separate report that a paste past the limit
  silently truncated and typing at the limit silently stopped, neither with any feedback.
  Dialog Text's cap dropped from 999 to 500 everywhere it appears. `app/src/lib/email.ts`'s
  `buildRequestEmailBody` (plain-text, link-last) replaced by `buildRequestEmailHtml`/
  `buildRequestEmailText`, both call-to-action-link-first (a same-day owner correction — the
  first draft had Description first) then Description then conditional Reminder note then
  attachments/Dialog note then a closing signup link now pointing at the bare site root, not
  `/login`. `app/src/lib/ics.ts`'s `buildIcsDescription` mirrors the same order/content in
  plain TEXT; `buildIcsContent` gained an optional `{ reminderPromised }` param (only the
  server-side email route has a real value; the two client-side Add-to-Calendar call sites
  default to `false`) and now derives `siteUrl` from the link's own origin. `npx tsc --noEmit`/
  `npm run lint` clean.
- **PRD v12.10 — §9.6 My Phrases added to the Future Features Roadmap
  (owner request, 2026-08-15). Spec only; nothing built.** Up to 12
  reusable text-snippet phrases (optional Description + up to
  150-character Phrase Text, same two-field pattern as a ToDo's own
  Locations); a Housekeeping Phrases Task manages the list (same pattern
  as the Contacts Task); an optional per-phrase button above and to the
  right of Create Request's Description field copies the phrase's text to
  the clipboard — deliberately Copy, not auto-insert, after the owner
  simplified his own original cursor-position-insertion idea mid-thread —
  rather than the app guessing where to place it. "Not yet phased," same
  precedent as §9.5 Archive; base-subscription-vs-add-on packaging left
  open in the PRD text, though added to the Monetization-direction
  paragraph's own business-style-feature examples. `docs/
  WouldYouPlease_PRD_v12_9.docx` → `docs/WouldYouPlease_PRD_v12_10.docx`
  (old file kept alongside, same as v12.8/v12.9). **The Project's own
  Canonical-sources setting is confirmed updated to v12.10 by the owner,
  2026-08-15.** See the decisions log's 2026-08-15 entry for the full
  write-up.
- **Chron notification system built (2026-08-17) — migrations 032/033
  DRAFTED, NOT YET CONFIRMED RUN; un-archive-on-clear built first as a
  prerequisite (see that entry above).** Owner's original ask: a
  day-before Reminder email (Received-Request account holder or ToDo
  owner, and a Sent Request's Recipient), a free opt-in "your Reminders
  went out" daily digest to the Requestor, a daily "just became Overdue"
  digest to the Requestor, individual Overdue emails to Recipients, and an
  hourly first-nudge for Due-Time Overdue Requests followed by a daily
  cadence thereafter (Due-Date-only Overdue Requests go straight to
  daily). Every open design question was answered directly and is
  reflected in the build: digests report only newly-affected items, never
  a repeating stale list; the nudge cadence is exactly as above; ToDo
  Reminders gate on `todo_dates_enabled` only, no separate checkbox; the
  Reminders-sent digest is a free feature; "morning" and the
  Overdue-transition pass both run at the *owner's own* local hour (the
  Sent Request Reminder alone uses the *Recipient's* own zone instead —
  see below); archived items are exempt from every notification, which
  only holds together because un-archive-on-clear (above) now exists.
  **Discovered mid-build and raised with the owner via AskUserQuestion**:
  Vercel's Hobby plan caps Cron Jobs at once-per-day, conflicting with the
  hourly design — **the owner upgraded to Vercel Pro the same day**,
  unblocking the design as originally specified.
  **Built as one hourly route, not three** —
  `app/api/cron/tick/route.ts`, invoked by a single `vercel.json` entry
  (`0 * * * *`), runs all four phases (day-before Reminders, Overdue
  transition, recurring nudges, two Requestor digests) every hour,
  gating each candidate row's own action on that row's own local hour
  via new `app/src/lib/cronTime.ts` (pure `Intl.DateTimeFormat` helpers,
  no date library) — a fixed-UTC-time Vercel Cron schedule can't itself
  express "each owner's own morning," so the route re-derives local time
  per row instead. Recipient-facing Reminder timing uses the Recipient's
  own zone (`contacts.time_zone`, falling back to the owner's
  `profiles.time_zone`); every other phase uses the owner's own zone.
  service_role (`SUPABASE_SERVICE_ROLE_KEY`) is used throughout — the
  same justified, narrow exception already carved out for the
  attachments API routes, extended here since a cron run has no session
  for RLS to scope to at all; owner account emails are read via
  `auth.admin.getUserById()`, cached per run.
  **Migration 032** (`docs/Week6 - SQL history.txt`) adds
  `requests.reminder_sent_at`/`overdue_notified_at`/`last_overdue_nudge_at`
  (idempotency columns, the app's own established convention over
  reconstructing state from `events`) and
  `profiles.reminder_digest_enabled`, plus the `get_received_request`/
  `set_response_done_as_recipient` changes the un-archive feature needed.
  **Migration 033** adds `cron_issue_request_link()` — a service_role-only
  sibling of the owner-only `issue_request_link` (migration 008), since a
  cron run has no `auth.uid()` for that function's own check to pass;
  always mints a fresh token rather than attempting to reuse an
  already-valid one, since only the token's hash is ever persisted and
  the raw value can't be recovered — the same behavior `issue_request_link`
  itself already has on every call. **Migrations 032 and 033 confirmed run
  by the owner, 2026-08-17.** New Account toggle: "Notify Me When
  Reminders Are Sent" (`AccountForm.tsx`, free, off by default). New
  `CRON_SECRET` env var (`.env.local`, git-ignored) checked as a bearer
  token against every request to the route — **still needs adding to
  Vercel's own Environment Variables** before the real schedule can
  authenticate; this sandbox has no network route to either Supabase or
  the deployed Vercel app, so that step and the live end-to-end test
  (`curl -X POST .../api/cron/tick -H "Authorization: Bearer
  $CRON_SECRET"`) both have to happen on the owner's own machine. `npx tsc
  --noEmit`/`npm run lint` clean.
  **Live, confirmed working, 2026-08-17** — supersedes the paragraph
  above. The push carrying this batch never actually deployed on Vercel
  at first: `vercel.json`'s hourly schedule is rejected outright on the
  Hobby plan, which silently failed the deployment (visible only as a
  1/2 GitHub commit-status check, no entry in the Deployments list even
  with every status filter on) — not a code bug. **Owner upgraded to
  Vercel Pro**, then an empty-commit push triggered a clean
  Ready/Production build. `CRON_SECRET` was added to Vercel's
  Environment Variables, and a manual `Invoke-WebRequest ... -Method
  POST -Headers @{Authorization="Bearer $CRON_SECRET"} -UseBasicParsing`
  from the owner's own PowerShell returned `{"ok":true,"counts":{...all
  zero...}}` — a clean run confirming auth, the service-role DB queries,
  and SMTP are all correctly wired in production (all-zero counts are
  expected outside the exact local hour a row is actually due). The
  hourly `vercel.json` schedule is now live and unattended.
  **No bounce handling or suppression list anywhere in this system** —
  flagged, not built. `nodemailer.sendMail()` only confirms the SMTP
  server accepted a message for relay, not that it was actually
  delivered, so a send to an invalid address (most of the owner's own
  test Contacts are made-up, per his own 2026-08-17 note) still marks
  `reminder_sent_at`/`overdue_notified_at` as sent and counts as success
  — harmless during personal testing, but repeated hard bounces from a
  real send volume can damage a sending domain's reputation with its own
  mailbox provider (Hostinger here) over time. Revisit before any real
  second user exists — same "flag, don't silently build" posture as
  migration 024's testing-only tier toggle above.
- **Main Screen: greyed "Description" column heading + ToDos Date/Due/Done
  columns aligned with Requests (2026-08-17).** Two-part owner request with
  pasted mockups. All three colbars (Sent/Received/ToDos) now show a plain,
  non-interactive "Description" label — 55%-opacity, matching the existing
  disabled-Done-column look — right-aligned against the sortable To/From/
  Priority label on the left (`.namecell`/`.c-desc`, `app/globals.css`).
  ToDos' colbar and rows were reworked to mirror Sent/Received's own column
  grid exactly: Priority + Date(created) + Done always show; Due shows
  additionally when the Account screen's "Show Due/Done Dates (ToDos)"
  toggle is on (`.colbar.dcols`/`.colbar.dcols.wide`, `.trd`/`.trd.wide`, same
  `1fr 58px 58px(.58px)`/`10px`-gap grid as Sent/Received, so the columns
  line up pixel-for-pixel across sections). ToDo rows changed from the old
  single-flowing-line shape to a two-line shape (a `.trd` date-value row
  above a `.r2` description line), reusing Sent/Received's existing
  `.pri`/`.dt`/`.due`/`.dn`/`.r2`/`.desc`/`.cat` classes verbatim — the
  existing overdue/done red/grey row-state CSS already applies with no new
  rules needed. The Done column header greys out (via the existing
  `ColSort` `disabled` prop) unless All or Done is selected, matching
  Sent/Received. `TodoSortKey` dropped `'category'` (no longer a header
  column — Category still shows inline on the description line when the
  Private Category toggle is on) and gained `'date'`/`'due'`/`'done'`;
  `TodoRow`/the Supabase query gained `created_at`, since the Date-created
  column is now always shown regardless of the ToDo-Dates toggle. **`.colbar.
  td`/`.t1`/`.tdc`/`.pri`/`.cat` were deliberately left untouched** in this
  batch — `ArchiveForm.tsx` independently reused these exact class names for
  its own differently-shaped ToDos display at the time; all new CSS used
  non-colliding names instead. **Superseded the same day, see the entry
  below** — Archive's ToDos view was itself rebuilt onto the new pattern a
  few hours later, once the owner asked for the two screens to match; those
  old classes are now unused by any live screen (kept in `globals.css`
  rather than deleted, in case a future screen wants the plain flowing-line
  shape). Account screen's "Show Due/Done Dates (ToDos)" checknote updated
  to the owner's own new wording, ending with "Date created and Date Done
  are always captured and shown in the ToDos list view." **No mockups
  updated** — flagged in `design/README.md`, not silently skipped. `npx tsc
  --noEmit`/`npm run lint` clean.
- **ToDos colbar black-text bug; Archive matched to Main Screen's new ToDos
  layout; both print reports redesigned; Done-band wording (2026-08-17,
  same-day follow-up to the batch above).** The new colbar modifier class
  was accidentally named `.tdd`, colliding with a pre-existing, unrelated
  `.tdd` class (`color: var(--ink)`, ToDo row description text) — equal
  specificity, later source order won, silently painting the ToDos header
  black instead of white. Renamed to `.dcols` everywhere (code and docs).
  `ArchiveForm.tsx`'s ToDos view — colbar, rows, and print — was rebuilt
  onto this same `.colbar.dcols`/`.namecell`/`.c-desc`/`.trd` pattern,
  reading `profiles.todo_dates_enabled` for the first time (added a
  `loadPrefs()` effect, matching `MainScreen.tsx`'s own), so Archive's
  ToDos header/rows are now the literal same classes as Main Screen's, not
  just visually similar. `TodoSortKey` in `ArchiveForm.tsx` extended from
  `'priority'` alone to the same four keys Main Screen uses. Both ToDos
  print reports (Main Screen and Archive) gained a Priority column on their
  own first print line (`.pcolbar.pdcols`/`.pr1.pdcols`, new `.ppri` class),
  superseding the old `.pcolbar.ptdc`/`.ptdc-nodates` shape, which never
  showed Priority at all. `TodoDetailForm.tsx`'s own single-item ToDo print
  originally kept the old, Priority-less `.ptdc`/`.ptdc-nodates` shape —
  flagged as a known gap, then closed the same day on the owner's own
  follow-up ("apply the same fix... for consistency"): its query gained
  `created_at` (a new `createdAt` state, separate from `form` since it's
  never editable — same pattern as `ownerName`/`tier`), a local
  `PRIORITY_LABEL` map was added (no shared constant existed in this file
  before), and the print block now uses the identical `.pcolbar.pdcols`/
  `.pr1.pdcols` shape the list reports use, just without a sort arrow —
  nothing to sort with one record, same reasoning `RequestDetailForm.tsx`'s
  own single-item header already established. Done-band wording ("...just
  click Save.") changed to "This ToDo is now marked as Done." in both
  `TodoDetailForm.tsx` and `CreateTodoForm.tsx` — owner: the old wording
  read like Save was still needed for the Done status itself. `npx tsc
  --noEmit`/`npm run lint` clean.
- **Response Detail and Create Request converted off raw `window.print()`
  onto the detailed print-report format (2026-08-18)** — closes the last
  three screens still doing a plain screen print instead of the
  `.print-report`/`PrintDialogList`/`PrintAttachmentList` shape every other
  print button in the app now uses. `RequestDetailForm.tsx` is the
  confirmed reference template (owner: "Request Detail uses the new
  format"). `ResponseDetailForm.tsx` — added the same print infra
  (`formatMDYSlash`, `PrintAttachmentEntry`, `PrintDialogList`/
  `PrintAttachmentList`, `printAttachments`/`showPrint`/`printTick`,
  `startPrint()`) but, unlike the owner-side screens, can't select straight
  from `attachments` (RLS is owner-only, migration 025) — uses
  `get_received_print_detail` (migration 029, already granted to
  `authenticated`, already used by `ArchiveForm.tsx`) instead, fetched
  eagerly in the existing `load()` effect; `dialogList` needed no new fetch,
  already populated from `get_received_request`'s own payload. Print uses
  `.pcolbar.detail3`/`.pr1.detail3` with "From" instead of "To"; Due/Done
  Time gated by `data.owner_request_time_enabled` (the issuer's setting,
  never this viewer's — Entitlements section above). Archive's own
  Received-type print needed **no change** — its list-level report already
  used the full detailed format (2026-08-15 redesign), and its `openDetail()`
  already routes a clicked Received row to this same `ResponseDetailForm.tsx`
  component, so both of the owner's first two list items are now covered by
  one fix. `CreateRequestForm.tsx` is a different shape of problem — nothing
  is saved yet, so `startPrint()` is synchronous (no RPC/fetch) and
  `PrintDialogList`/`PrintAttachmentList` were rebuilt locally against this
  screen's own staged `dialogEntries`/`stagedFiles` shapes, keyed by array
  index. New `.pcolbar.detail2`/`.pr1.detail2` CSS (`1fr 150px`, To/Due
  only) — an unsaved Request has no `created_at` and no Done state for
  Request Detail's Date/Done columns to show. Titled "Request Preview," not
  "Request Detail" — a naming call, not an owner instruction, flagged in the
  decisions log rather than assumed uncontroversial. `npx tsc --noEmit`/`npm
  run lint` clean.
  **Bug in this same batch, caught by the owner from real printouts, fixed
  same day**: both files' outer `<div className="app">` was missing the
  `no-print` class every other working print screen carries — without it,
  `@media print`'s `.no-print { display: none }` rule had nothing to hide,
  so the live on-screen form printed directly above the new `.print-report`
  block instead of being replaced by it. Added `no-print` to the one
  live-render `.app` in each file.
- **Real web app manifest, service worker, and a cross-window auth-sync fix
  (2026-08-18)** — traced from Android Chrome showing an "open external app
  'Would You Please'" dialog on the magic-link click, which turned out to be
  Chrome's own ad hoc install of the site (using just the page `<title>`,
  no manifest existed) rather than anything this codebase built. New
  `app/manifest.ts` (Next.js's native manifest-route convention — no manual
  `<head>` edit needed) with a real name/icon/`display: "standalone"`;
  icons (`public/icons/icon-192.png`/`icon-512.png`, rasterized from
  `public/icons/icon-source.svg`) are a recolored, recentered version of
  the existing "checked request" brandmark already used in
  `LandingPage.tsx`'s header, not a new design. New minimal
  `public/sw.js` (no offline caching — deliberately just satisfies Android's
  install-prompt criterion), registered from new
  `app/components/ServiceWorkerRegister.tsx`, mounted once in
  `app/layout.tsx`. **The actual bug**, found via live testing (tapping the
  home-screen icon showed the landing page; the magic link completed
  correctly in a regular tab): `app/page.tsx` and `RequireAuth.tsx` both
  only ever checked `getSession()`/`getUser()` once, at mount — an
  already-open standalone window sitting on the landing page had nothing
  telling it a sign-in had completed elsewhere, even though supabase-js
  already broadcasts `SIGNED_IN`/`SIGNED_OUT` across same-origin tabs/windows
  internally (confirmed against Supabase's own GitHub issues, not assumed).
  Both files gained a `supabase.auth.onAuthStateChange` subscription
  alongside their existing one-time checks. **Explicitly rejected**:
  switching from magic link to a 6-digit email OTP (raised by an AI tool the
  owner consulted) — sidesteps the symptom but is a real architecture change
  against CLAUDE.md's own magic-link-only decision, not warranted once the
  actual gap turned out to be a missing subscription, not a storage
  architecture problem. `npx tsc --noEmit`/`npm run lint` clean.
- **Findable Install control; Archive wording fix; expired magic-link
  error surfaced (2026-08-18, same-day follow-up).** `PWAProvider.tsx`
  supersedes `ServiceWorkerRegister.tsx` (renamed, never pushed) — still
  registers `public/sw.js`, and now also captures `beforeinstallprompt`
  and exposes `usePWAInstall()` (`canInstall`/`promptInstall`) to any
  descendant via context, since the owner accepted the browser's own
  one-shot install offer and then couldn't find the resulting icon
  (Android's "Install" adds to the app drawer, not the home screen — easy
  to conflate, and the browser's own prompt can't be brought back once
  used). `MainScreen.tsx`'s Housekeeping now has an "Install" row, shown
  only when `canInstall` is true. Archive's own Housekeeping row wording
  fixed to "remove completed items from the above lists" (restored a
  dropped "from"). Separately, `app/page.tsx` now parses `#error=/
  error_code=/error_description=` out of the URL hash on mount (Supabase's
  own OTP-failure redirect target — used/expired/invalid magic links land
  here, not `app/auth/callback`, with the failure silently sitting in the
  hash) and surfaces it via a new `errorMessage` prop on `LandingPage.tsx`
  (rendered as a `.noticeband`), clearing the hash afterward. Computed via
  a lazy `useState` initializer, not inside a `useEffect` that calls
  `setState` — the latter tripped `react-hooks/set-state-in-effect` on
  first pass. `npx tsc --noEmit`/`npm run lint` clean.
- **Description column heading added to every print report, centered
  (2026-08-18).** Owner: several print reports had no "Description"
  heading at all, and where present it read right-aligned against the
  Date column rather than centered between the To/From and Date columns.
  `.namecell`/`.c-desc` (2026-08-17) had only reached 3 of the app's 8
  print colbars; added to the other 5 (`MainScreen.tsx` Sent/Received,
  `ArchiveForm.tsx`'s combined Sent/Received, `CreateRequestForm.tsx`'s
  `.detail2`, `RequestDetailForm.tsx`'s `.detail3`,
  `ResponseDetailForm.tsx`'s `.detail3`), preserving each colbar's own
  sort-arrow logic where present. New print-scoped CSS,
  `.pcolbar .namecell`/`.pcolbar .c-desc` (`app/globals.css`), overrides
  the on-screen `space-between` alignment with an absolutely-centered
  label instead — scoped under `.pcolbar` so the on-screen Main Screen
  colbars this component was originally built for are unaffected. `npx
  tsc --noEmit`/`npm run lint` clean.
- **`contacts.phone_ext` — migration 034, DRAFTED, NOT YET CONFIRMED RUN**
  (2026-08-18, `docs/Week6 - SQL history.txt`). E.164 (required by any SMS
  provider, raised while scoping Request Texting) has no room for a
  post-connect extension, so it was never possible to store one inside
  `contacts.phone`. New narrow Ext. field on `AddContactForm.tsx`/
  `ContactDetailForm.tsx`, immediately after Phone in the existing
  `.phone-row`. `ContactsList.tsx`'s new `phoneWithExt()` helper appends it
  to the phone number with a single space (owner's own wording — no "ext"/
  "x" label) in both the on-screen row note and the print report's Phone
  column, per the owner's explicit instruction that this needs a database
  column but not a separate printed column. `npx tsc --noEmit`/`npm run
  lint` clean.
- **Default standalone-window size on desktop PWA launch (2026-08-18).**
  No manifest field controls a PWA's preferred launch size (confirmed via
  web.dev's own docs) — Chrome's own default opens a freshly-installed
  desktop app very wide, mostly grey letterboxing around this app's
  480px-capped content. `PWAProvider.tsx` now calls `window.resizeTo(552,
  968)` once on launch, gated on `display-mode: standalone` (no-ops on a
  normal tab and on mobile). 552×968 matches the pulled-in size the owner
  demonstrated as comfortable, not a guess. Chrome remembers the size a
  window is left at afterward, so this just does automatically what manual
  resizing already achieved. `npx tsc --noEmit`/`npm run lint` clean.
- **Fixed: raw "JWT issued at future" Supabase error rendered as Main
  Screen list content (2026-08-18).** A known, previously-documented
  Supabase-infra clock-skew symptom (an access token's `iat` validated
  against a Postgrest edge node's own clock, self-correcting on retry —
  not an app-code or device-clock issue) was surfacing as the literal
  content of all three Main Screen sections, indefinitely, since the
  one-shot load effect had no retry and nothing else in the app ever
  re-triggered it. Now retries twice (600ms/1600ms) before giving up;
  persistent failure shows a generic message plus a Try Again button
  (`reloadTick` state) instead of the raw error text. `npx tsc --noEmit`/
  `npm run lint` clean.
- **Auto-growing Description on Request Detail / ToDo Detail (2026-08-19).**
  Owner: Create Request/Create ToDo's own Description "is scrolling as
  typed, so that is not an issue," but an existing (possibly long)
  Description loaded on the two Detail/edit screens should show in full.
  Both `RequestDetailForm.tsx`/`TodoDetailForm.tsx` gained a `descRef` +
  `useEffect` keyed on `form.description` that resets the textarea's
  `.style.height` to its `scrollHeight` on every change, including the
  initial async load. New `.ftextarea-autosize` CSS (`app/globals.css`)
  disables the fixed height/scrollbar/manual resize handle that would
  otherwise fight it — applied only to these two screens' Description
  field, not the shared `.ftextarea` base rule, so Create Request/Create
  ToDo and every other textarea (Dialog Text, Notes) are unaffected. `npx
  tsc --noEmit`/`npm run lint` clean.
- **"Subscribed?" toggle locked down, private-testing style — migration 035
  DRAFTED, NOT YET CONFIRMED RUN (2026-08-19).** Owner: "We should lock
  down the subscribe., but can we do it in a way which is similar to the
  Private Testing method in place for opening a Free Account?" — followed
  by "let the user know that the status will only be in effect during the
  testing - afterward, they can 'actually' subscribe." Mirrors migration
  015's shape: `app_settings.tier_toggle_gate_enabled` +
  `tier_toggle_allowlist` (a separate table from `beta_allowlist` — signup
  eligibility and self-grant-Subscriber-for-testing are different
  permissions), seeded with the owner's own email so this doesn't lock him
  out of Attachments testing. `can_toggle_tier()`/`set_tier_for_testing
  (p_tier)` are the only permitted read/write path; migration 024's
  blanket `grant update (tier) on profiles to authenticated` — the real
  security hole — is revoked in the same migration, not left alongside the
  new gated one. `AccountForm.tsx`'s Subscribed row is now wrapped in
  `{canToggleTier && (...)}` (hidden entirely for anyone not allowed,
  rather than shown and failing on click) and `handleTierToggle` calls the
  RPC instead of a raw table update; the `checknote` copy now says the
  status "only lasts for the testing period" and real subscription comes
  later through an actual Subscription Details/eCommerce page. `npx tsc
  --noEmit`/`npm run lint` clean. **Migration 035 confirmed run by the
  owner, 2026-08-19.**
- **Archive rows gain the Dialog/Attachments icons Main Screen's own rows
  already have (2026-08-19).** Owner: "the description does not have the
  Dialog and Attachments icons shown." `ArchiveForm.tsx`'s own Sent/
  Received/ToDos queries never selected the counts those icons key off of.
  Fixed by adding `dialog(count)`/`attachments(count)` to the Sent/ToDos
  queries (Received's `get_received_requests()` RPC already returns
  `dialog_count`/`attachment_count`, migration 027 — just needed adding to
  the type) and threading them through the shared `Row` type into both row-
  JSX branches, same icon-if-count-greater-than-zero pattern as
  `MainScreen.tsx`. ToDos get Dialog only, matching Main Screen's own
  TodoRow (no attachment/Locations icon exists anywhere yet).
  `DialogIcon`/`AttachmentIcon` duplicated verbatim into `ArchiveForm.tsx`,
  per this codebase's per-file-duplication convention. `npx tsc --noEmit`/
  `npm run lint` clean.
- **Search Mode redesign — results shown within Main Screen, Date Range
  scope, Archived badge, "Search Results" notice (2026-08-19, §6.39
  PROPOSED).** Owner had been designing a separate Search Results screen and
  reconsidered: "showing results within the main screen would be more
  logical." Confirmed via design discussion (recommendation → rejected
  alternatives → open questions): Sent and Received stay in their own
  separate sections during search (they always did — search was never
  blending them); Archived items are automatically included and badged, not
  opt-in ("at this point... maybe an 'Advanced' search option can be
  offered later"); status chips are replaced by a plain "Search Results"
  notice; and the text field auto-exits search mode the instant it's
  cleared by hand. `.scope` is now a real `<select>` (All / Date Range),
  replacing the old visual-only button — Date Range swaps the text field
  for paired From/To Due Date fields (`matchesDateRange`, either side alone
  valid). `isSearching` is derived from `searchText`/`fromDate`/`toDate`,
  never a stored mode flag — this is what makes the auto-exit instruction
  fall out for free. While searching: `matchesStatusFilter` is bypassed
  entirely in `filteredSent`/`filteredReceived`/`filteredTodos` rather than
  still narrowing results; the archived-row-hidden-at-rest check now keys
  off `!isSearching` instead of `query === ''`, so Date Range searches
  surface Archived rows too; each section's `.chips` row swaps to a plain
  `.searchnotice` span; a small `.archtag` badge marks matched Archived rows
  in `.r2`, keeping them inside their normal section rather than a separate
  list; and a `.clearsearch` "Clear Search ×" control appears next to the
  field(s) as one reliable exit regardless of scope, alongside the text
  field's own inline `.fclear` × in a new `.fieldwrap` wrapper. Both call
  `clearSearch()`, resetting text/dates/scope together. `npx tsc --noEmit`/
  `npm run lint` clean. No mockup updated — none of the existing mockups
  model Search at all; flagged in `design/README.md`.
- **Search bar relocated under Housekeeping; Housekeeping hidden while
  searching; voice-search icon dropped (2026-08-19).** Owner, testing the
  above on a phone: two/three-line search bar was eating too much scroll
  space. Moved the whole `.searchbar` block (scope select, fields, Clear
  Search, Search icon) from its old fixed position beside
  `.subbanner`/`.adslot` (outside `.scroll`) into a new Search band inside
  `.scroll`, right after Housekeeping — `.subbanner`/`.adslot` stay pinned
  outside `.scroll`, per the owner's explicit instruction only Search
  itself relocates. Housekeeping is now wrapped in `{!isSearching && (...)}`
  — hidden entirely while searching. `VoiceSearchIcon()` deleted outright
  (always decorative, never wired). Each section's `isSearching` chip row
  gained a `.searchresultsrow` modifier so a second `.clearsearch` sits
  opposite "Search Results" — owner: "having Clear Search in both places is
  useful." Floating labels on the Date Range fields held off, per the
  owner's own instruction. `npx tsc --noEmit`/`npm run lint` clean. No
  mockup updated.
- **Voice dictation for Description — subscriber-gated, Create Request +
  Create ToDo (2026-08-19, §6.4x PROPOSED).** Owner: "I see it as a good
  option for entry of the Description during a Create... it could be a
  subscription option." Browser-native Web Speech API
  (`SpeechRecognition`/`webkitSpeechRecognition`) — no vendor, no per-use
  cost, unlike Request Texting's Twilio dependency — gated off the signed-in
  owner's own live `profiles.tier`, same convention as Attachments/
  Locations. Minimal local structural types stand in for the API rather than
  `any` (duplicated per component: `CreateRequestForm.tsx`,
  `CreateTodoForm.tsx` — this codebase's established per-file convention).
  `voiceSupported` is set once in a mount effect (`getSpeechRecognition()
  !== null`), deferred one microtask before calling `setState` to satisfy
  `react-hooks/set-state-in-effect` — same shape `PWAProvider.tsx`'s
  `beforeinstallprompt` listener already satisfies via a real event, just
  with a microtask standing in since there's no event here. Starts `false`
  on both server and first client render (no hydration mismatch), flips
  true after mount if the browser actually supports it — lets the feature
  be described as "available if your browser supports it (and most do)"
  rather than assumed universal (owner's own framing). `toggleDictation()`
  starts/stops a `SpeechRecognition` instance and appends finalized results
  to `form.description` via the existing `set()` helper. Mic button
  (`.descwrap`/`.micbtn`, new CSS) sits in the Description textarea's own
  bottom-right corner, shown only when `tier === 'subscriber' &&
  voiceSupported`; `--alert-red` while listening, `--ink-soft` at rest.
  Scoped to Create Request/Create ToDo only (owner's own framing, "during a
  Create") — not on Request Detail/ToDo Detail or any recipient-facing
  screen. Cross-browser QA explicitly deferred to post-Private-Testing, per
  the owner ("Let's test for browser-support later"). `npx tsc --noEmit`/
  `npm run lint` clean. No mockup updated — neither source mockup has
  interactive Description JS to add a mic button to.
- **Reminder checkbox extended to Request Detail (relocated), Response
  Detail, and Request Response — migration 036 confirmed run by the owner
  2026-08-19.** Owner's own new design (three pasted screenshots),
  resolved via two AskUserQuestion calls before building: Request Detail's
  new top-band Reminder control **replaces** its old standalone
  bottom-of-form one (built 2026-08-15) rather than both coexisting, and
  every new control uses the existing **plain checked = on**
  `.checkrow`/`.checktext`/`.checknote` component and wording, not the
  mockup's own inverted "Turn off Reminders (Check and Send)" semantics.
  Migration 036 adds `reminder_enabled` to the two jsonb-returning read
  functions (`get_request_by_token`, `get_received_request`) and a new
  trailing `p_reminder_enabled boolean default null` parameter to both
  write functions (`set_response_done_by_token`,
  `set_response_done_as_recipient`), coalesced against the existing column
  so an unpassed value leaves it untouched. `RequestDetailForm.tsx`'s
  checkbox moved to right after its Date/Recipient `.metarow`;
  `ResponseDetailForm.tsx` and `RequestResponseForm.tsx` (the anonymous
  `/r/[token]` path) both gained the identical control for the first time,
  right after their own `.meta` block — every placement is its own
  full-width row below the metarow/meta block, never beside it, per the
  2026-08-10 `.metatop`/`.metacol` word-wrap precedent. `npx tsc --noEmit`/
  `npm run lint` clean. No mockup updated — none of the three source
  mockups (Request Detail, Response Detail, Respond to Request) draw this
  control.
- **Reminder-related email link text changed from generic "Request
  Detail"/"ToDo Detail" to action-oriented wording (2026-08-19)** — owner's
  own spam-risk concern. `buildOverdueRecipientEmailHtml`/`Text` and the
  two Requestor-facing digest row builders (`digestRowHtml`/`Text`), all of
  which link to the recipient's own `/r/[token]` response screen, now use
  "Open Request to mark Done or to turn off notifications" (owner's
  suggested wording, used verbatim). `buildTodoReminderEmailHtml`/`Text`,
  which links to the owner's own ToDo Detail (no per-ToDo Reminder toggle
  exists), uses the narrower "Open ToDo to mark Done" instead. The Sent
  Request's own day-before Reminder to its Recipient was already excluded
  — it reuses the Initial Request template's own link text ("Click to
  respond or mark as completed"), redesigned separately 2026-08-16. `npx
  tsc --noEmit`/`npm run lint` clean.
- **Reminder checkbox greyed out for archived Requests (2026-08-19)** —
  `RequestDetailForm.tsx`/`ResponseDetailForm.tsx` now disable the Reminder
  checkbox (and grey its text via the existing `.checkrow-disabled`) when
  the request is archived, gated on the already-fetched `archivedAt`/
  `receivedArchivedAt` columns rather than a new "came from Archive"
  navigation flag — covers every path that reaches an archived Request's
  Detail screen, not just a literal click from Archive's own list. `npx tsc
  --noEmit`/`npm run lint` clean.
- **Description auto-grow fixed with `field-sizing: content` (2026-08-19)**
  — owner reported Request Detail's Description was still a fixed-height
  scrolling box despite the auto-grow feature already being shipped;
  confirmed via git + the Vercel MCP that production was serving the exact
  latest commit, ruling out a stale deploy. Added `field-sizing: content` to
  `.ftextarea.ftextarea-autosize` (`app/globals.css`) as a belt-and-suspenders
  fix — this CSS property overrides any specified height, including one set
  via JS (`.style.height`), so it wins regardless of whatever was wrong with
  the existing `descRef` effect. Covers both Request Detail and ToDo Detail
  in one shot, since both already share the class.
- **Request Response Cancel removed + banner wording; Close/Cancel dynamic
  label on Detail screens; voice dictation extended to Detail Descriptions
  and all Dialog Text; Archived badge/search-text visibility bump
  (2026-08-20)** — see the decisions log's 2026-08-20 entry for the full
  write-up. Summary: `RequestResponseForm.tsx` no longer has a Cancel
  button (owner: it had no useful purpose, and he kept clicking it trying
  to close the tab); its post-Send banner now reads "Response sent." not
  "Response saved." `RequestDetailForm.tsx`/`ResponseDetailForm.tsx`/
  `TodoDetailForm.tsx` now show **Close** at rest and only switch to
  **Cancel** once real form-data changes have been made (a `useRef`
  snapshot taken at load time, deliberately excluding Dialog/Attachments/
  Locations, which already save independently of Cancel). Voice dictation
  (Web Speech API, same pattern as the Create screens' own 2026-08-19
  build) is now on Request Detail's and ToDo Detail's own Description
  field, and on Dialog Text everywhere it appears across all six
  Request/ToDo screens — gated on the signed-in owner's own `tier` on the
  four owner-side screens, and on `data.owner_tier === 'subscriber'` (the
  Request's own issuer, never the viewer) on the two recipient-facing
  screens, per the Entitlements rule above. `.archtag`/`.clearsearch`/
  `.searchnotice` got a pure font-size/contrast bump — the underlying
  Search-mode logic was already correct, just too subtle to notice. `npx
  tsc --noEmit`/`npm run lint` clean across the whole batch.
- **"Reminders until Done" banner — single Reminder checkbox replaced by
  two, plus a new Overdue-notification opt-out — migration 037 confirmed
  run by the owner 2026-08-20.** Owner's own mockups (Create Request,
  Response Detail): a "Reminders until Done" box holding "Morning before"
  (the existing day-before Reminder, `reminder_enabled`, migration 031/036,
  unchanged rules) and a new "Daily thereafter" (`overdue_reminder_enabled`,
  default `true` — behavior-preserving, since the automatic Overdue cron
  system built 2026-08-17 has been unconditional since then). Confirmed via
  `AskUserQuestion`: unchecking "Daily thereafter" stops the Recipient's
  Overdue emails **entirely**, including the first transition notice, not
  just the recurring nudges after it — `app/api/cron/tick/route.ts`'s Phase
  B and Phase C both gate on the new column, still advancing the state
  machine (`overdue_notified_at`/`last_overdue_nudge_at`) so the row doesn't
  get retried, just skipping the actual send. The owner's own described
  Overdue cadence (hour-after-Due-Time first nudge, not hourly all day —
  spam-risk concern; daily thereafter; no notice during a Due-Date-only
  Request's own Due Date) turned out to already match the shipped cron
  logic exactly — no cadence code changed, only the new opt-out. New
  `.reminderbanner`/`.reminderitem` CSS (§6.41 PROPOSED) — one flex-wrap
  container holding two `inline-flex`/`white-space:nowrap` items, satisfying
  the owner's explicit "wrap the checkbox and its label together" rule
  through CSS alone, no separate narrow/wide markup variants. "Morning
  before" gained a second, independent grey-out condition — `reminder_
  sent_at` (newly exposed by migration 037 on the two recipient-facing read
  functions) is not null — layered on the existing eligibility/archived
  checks; "Daily thereafter" has no eligibility gate of its own anywhere.
  Built on all four Request-facing screens (Create Request, Request Detail,
  Response Detail, Request Response); Request Detail's and Response
  Detail's existing Close/Cancel dirty-check snapshots extended to include
  the new field. See the decisions log's 2026-08-20 entry for the full
  write-up. `npx tsc --noEmit` clean; `npm run lint` not yet re-run for this
  specific batch.
- **Repeat (recurrence) for Requests and ToDos, built end to end
  (2026-08-21) — migrations 038/039/040 (`docs/Week6 - SQL history.txt`:
  `requests.repeat_rule jsonb`, `requests.repeat_next_generated_at`,
  `attachments.carry_into_repeats`, plus the read-function updates) all
  CONFIRMED RUN by the owner 2026-08-21.**
  Owner's own design doc (`WYP Repeat design.docx`), refined through a
  round of clarifying questions before any code was written; see the
  decisions log's 2026-08-21 entry for the full write-up, this is a
  summary. **Due Date, never Done Date, determines generation** — an
  incomplete Request/ToDo still spawns its next occurrence on schedule,
  per the owner's own explicit correction. Generation happens in a new
  cron Phase E (`app/api/cron/tick/route.ts`), firing once at the owner's
  own local midnight on the calendar day matching the row's `due_date`,
  distinct from Phase B/C's day-after Overdue trigger. No series table —
  each generated row is an ordinary `requests` row linked only by
  `repeat_occurrence_index` (1-based, original = 1); `describeRepeat(rule,
  dueDate)` in `app/src/lib/repeatRule.ts` is the one function every
  consumer (band, recipient footnote, print line) calls, joining clauses
  with a comma + non-breaking space so word-wrap can only happen between
  phrases, never mid-phrase — the owner's own explicit rule. Shared
  `RepeatControl` component (`app/components/RepeatControl.tsx`) wired
  into Create Request, Request Detail, Create ToDo, and ToDo Detail —
  gated `tier === 'subscriber'` and **hidden entirely** when not (not
  `.is-locked`, unlike Attachments — owner's explicit distinction), and on
  ToDo screens additionally gated on `todo_dates_enabled`. Mid-series edits
  are forward-only by construction — each row's `repeat_rule` is its own
  independent copy, not a pointer to a shared definition — and Request
  Detail/ToDo Detail both gained a Remove option. A carry-forward prompt
  ("Dialogs are not included with Request Repeats, Attachments can be.
  Please select any Attachments to use for Repeated Requests." — owner's
  wording verbatim) appears at Send/Save on Create Request/Create ToDo
  when a Repeat is set and staged Attachments/Locations exist; a real
  `kind='file'` attachment carried forward gets a **duplicated** Storage
  object per generated occurrence, not a shared reference. Recipient-facing
  display (Request Response, Response Detail) is read-only: a `.repeatmark`
  asterisk beside the Due Date/Time value, with the actual descriptive text
  moved to a footnote at the very bottom of the form — **owner's own
  mid-build correction**, originally placed above Dialog. Print Reports
  gained a "Repeats: ..." line preceding Dialog on every screen that prints
  Sent/Received/ToDo detail (Create Request's preview, Request Detail,
  Response Detail, Main Screen's three sections, Archive's three sections)
  — the Received-side report needed its own migration (040) since
  `get_received_requests()` is `RETURNS TABLE` and required the established
  drop-then-recreate pattern (migrations 017/021/027 precedent), unlike the
  two jsonb-returning functions migration 039 touches with a plain
  create-or-replace. **No mockup reflects any of this** — every screen
  above was built directly in its live component; see `design/README.md`
  §6.42/§6.43 for the flagged gap. `npx tsc --noEmit` clean through every
  file in this batch; `npm run lint` not yet run for this batch as of this
  entry.
- **Branded HTML emails (2026-08-22)** — `app/src/lib/email.ts` gained a
  shared `wrapEmailHtml()`/`emailButton()` pair; all six HTML email builders
  now render inside a brand-blue-header/white-body branded shell instead of
  bare `<p>` tags, with their one primary link styled as a filled button.
  New `public/email/wyp-logo-horizontal-dark.png` (+ `.svg` source),
  rasterized from the canonical `wyp_logo_horizontal_dark_bg.svg` markup
  already on file in the Project's own asset docs. The existing
  `multipart/alternative` text fallback (every builder already had a paired
  HTML/text version) is unchanged — confirmed with the owner it's still
  worth keeping for deliverability, not something the new branding replaces.
  See the decisions log's 2026-08-22 entry for the full write-up, including
  the header-style choice confirmed via `AskUserQuestion`. `npx tsc
  --noEmit`/`npm run lint` clean.
- **Branded emails, same-day redesign (2026-08-22)** — from Jim's own
  screenshots of the deployed result. Root-caused the broken logo: the bare
  apex `wouldyouplease.com` 308-redirects to `www.wouldyouplease.com` at
  the Vercel domain level (confirmed via the Vercel MCP's
  `web_fetch_vercel_url`, not guessed at), which a hotlinked `<img src>`
  doesn't reliably survive in Outlook Web even though a clicked link does.
  Fixed narrowly with `emailAssetUrl()` normalizing just the logo URL's
  host to `www` when `siteUrl`'s hostname is the bare apex — **the real,
  more complete fix is still open**: either `NEXT_PUBLIC_SITE_URL` itself
  or Vercel's own canonical-domain Setting, both outside this codebase,
  flagged for Jim rather than changed unprompted. Also widened
  `wrapEmailHtml()`'s card from 600px/centered to 1200px/left-aligned,
  switched its body background to Strip (`#E5ECF7`), added
  `emailDescriptionBox()` (a white highlight box around the Description
  text, three templates), and replaced the old inline signup sentence with
  `emailSignupFooter()` (a standalone Blue-Pressed `#1E4AA0` question plus
  its own button, two templates). See the decisions log's second
  2026-08-22 entry. `npx tsc --noEmit`/`npm run lint` clean.
- **Five itemized fixes from Jim's uploaded doc (2026-08-22) — migration 041
  DRAFTED, NOT YET CONFIRMED RUN.** `addl items as of 8-22-26.docx`: (1) Add
  Location converted from an inline box to a real modal, matching Add
  Dialog's `.scrim`/`.modal` pattern — `CreateTodoForm.tsx` (staged) and
  `AttachmentsPanel.tsx` (live-insert, used by ToDo Detail/Response
  Detail/Request Response/Request Detail) — fixes a real bug where a typed
  Location could be silently discarded on navigation without Save. (2)
  Create Request's Reminder "Morning before" checkbox no longer requires a
  Contact when Due Date alone is 4+ days out — new
  `hasAmpleReminderLeadTime()`/`MIN_DAYS_TO_SKIP_CONTACT_CHECK = 4`
  (`app/src/lib/email.ts`), separate from the existing 3-day
  `isReminderEligible()`; Request Detail unaffected (Recipient is already
  fixed there). (3) "Daily thereafter" greys out once a Request is marked
  Done — Request Detail, Response Detail, Request Response (not Create
  Request, which can't yet be Done). (4) Main Screen search no longer
  matches a hidden Category name or a ToDo's Due Date when the
  corresponding Account toggle (`private_category_enabled`/
  `todo_dates_enabled`) is off — `filteredTodos` in `MainScreen.tsx`; Sent/
  Received needed no change, neither ever matched Category text. (5) **New
  ToDo Reminders feature** — `profiles.todo_reminders_enabled` (migration
  041) gates a new Account toggle ("Add Reminders (ToDos)," greyed out
  until Show Due/Done Dates (ToDos) is on) and a `todoReminderBanner()` on
  Create ToDo/ToDo Detail, reusing the existing `.reminderbanner` CSS
  as-is — no new per-ToDo columns needed, since `reminder_enabled`/
  `overdue_reminder_enabled`/`reminder_sent_at`/`overdue_notified_at`/
  `last_overdue_nudge_at` already exist on the shared `requests` table.
  **Scope judgment call, flagged for Jim's review**: "Daily thereafter"
  implied ToDos needed a real recurring Overdue-nudge mechanism, which
  didn't exist before (only a one-time day-before Reminder did) — built as
  a genuine new cron Phase A3 in `app/api/cron/tick/route.ts` (daily-only
  cadence, no hourly branch since ToDos have no `due_time`), new
  `buildTodoOverdueEmailSubject/Html/Text` templates in `email.ts`, new
  `counts.todoOverdueNotices`/`todoOverdueNudges`. If Jim only wanted the
  checkbox with no send behind it yet, this is the piece to walk back.
  **No mockups updated for any of the five items** — flagged in
  `design/README.md`. `npx tsc --noEmit`/`npm run lint` clean. See the
  decisions log's 2026-08-22 entry for the full write-up.
- **"Day of" Reminder — third Reminders-until-Done checkbox, "Morning
  before" renamed "Day before", spam-conscious default flip — migration
  042 confirmed run by Jim, 2026-08-22.** New, fully independent third
  checkbox (`reminder_day_of_enabled`/`reminder_day_of_sent_at`) alongside
  "Day before" (`reminder_enabled`) and "Daily thereafter"
  (`overdue_reminder_enabled`) on all six Reminders-until-Done screens
  (Create Request, Request Detail, Response Detail, Request Response,
  Create ToDo, ToDo Detail) — same-day send, no lead-time floor (unlike
  "Day before"'s 3-day `isReminderEligible` minimum), Contact still
  required on Create Request regardless of Due Date lead time (unlike
  "Day before"'s `hasAmpleReminderLeadTime` waiver — short-lead-time
  zone shifts matter more for a same-day send, not less). New cron
  Phases A1b (Request, Recipient's own zone) and A2b (ToDo, owner's own
  zone) in `app/api/cron/tick/route.ts`, deliberately not touching Phase
  B/C or the existing ToDo Overdue Phase A3. **Default flipped, per
  Jim's own spam-risk instruction, applying to both Requests and
  ToDos**: "Day of" defaults unchecked; "Daily thereafter" — checked by
  default since migration 037 — now also defaults to unchecked for newly
  inserted rows only (`alter column ... set default false`, existing
  rows unaffected). **Genuinely unresolved**: Jim's opening message also
  suggested "Day of" should connect to the lapsed-Due-Time Overdue
  notice ("Reminder/Overdue are close in meaning") — a clarifying
  question was interrupted before he could answer and he stepped away;
  built as fully independent of Overdue/"Daily thereafter" in the
  meantime, flagged in both new cron phases' own comments for revisit.
  **Real pre-existing bug found and fixed in the same migration pass**:
  `reminder_sent_at` was read by `ResponseDetailForm.tsx`/
  `RequestResponseForm.tsx` since 2026-08-20 but was never actually
  added to `get_request_by_token`'s or `get_received_request`'s jsonb
  payload in any migration — `payload.reminder_sent_at` was always
  `undefined` at runtime, and `undefined !== null` is `true` in JS, so
  "Day before" has been permanently disabled/greyed-out on both
  recipient-facing screens since that feature shipped. Fixed in
  migration 042 alongside the new columns. **No mockups updated** — none
  of the six screens' static HTML models the Reminders-until-Done banner
  at all. `npx tsc --noEmit`/`npm run lint` clean. See the decisions
  log's 2026-08-22 entry for the full write-up.
- **Initial Request email's reminder sentence rewritten to describe the
  full Reminders-until-Done schedule, 2026-08-22 (third same-day
  follow-up)** — resolves the "Blocked" item this same section flagged
  above. New `buildReminderScheduleSentence(dueDate, dueTime, schedule)`
  in `app/src/lib/email.ts` replaces the old fixed
  `requestReminderSentence()`, covering all 8 combinations of the three
  Reminders-until-Done checkboxes per Jim's own literal structure: none
  ("...no Reminders."), one ("...Reminders only on the day before." /
  "...only on the day of." / "...only daily thereafter."), two
  ("...Reminders: `<A>` and `<B>`."), and all three ("...Reminders: the
  day before, the day of, and daily thereafter."). `RequestEmailBodyFields`'s
  old boolean `reminderPromised` is now `reminderSchedule?:
  ReminderSchedule | null` — `null`/omitted skips the sentence entirely
  (used by the actual day-before/day-of Reminder emails themselves,
  Phases A1/A1b in `app/api/cron/tick/route.ts`, which don't restate the
  schedule inside a reminder that's already part of it); a real
  `ReminderSchedule` always renders a sentence, including the "no
  Reminders" case, since only the Initial Request email
  (`app/api/email/send-request/route.ts`) currently supplies one.
  "Day before" is still gated on `isReminderEligible` (unchanged from
  before this batch) so a checkbox left checked-but-greyed after a Due
  Date edit isn't reported as active; "Day of" and "Daily thereafter"
  have no eligibility floor and are reported as their stored values
  directly. `app/src/lib/ics.ts`'s `buildIcsDescription` now imports and
  calls `buildReminderScheduleSentence` directly instead of carrying a
  second, separately-maintained copy of the same branching logic — this
  also removed `ics.ts`'s own now-unused local `formatMDY`/
  `formatTime12h` copies. Verified the full 8-combination output against
  Jim's literal quoted examples with a standalone script before shipping.
  `npx tsc --noEmit`/`npm run lint` clean. See the decisions log's
  2026-08-22 entry for the full write-up.
- **"Daily thereafter" replaced by a single one-time "Day after" notice
  (Requests and ToDos); Account-level Reminder defaults — migration 043
  confirmed run by Jim, 2026-08-22 (same day, fourth
  follow-up).** Jim, citing spam-complaint risk with no way to measure
  it: "The 'Daily thereafter' should be replaced by the 'Day after'...
  The same three Reminder options should be available for ToDos — and
  send the reminder to the Account holder. One Account option (or 3
  options) could be the default settings of the three checkboxes for
  Reminders (for both Requests and ToDos). I expect there will be other
  reasons for cron functionality in the app... so I wouldn't encourage
  dropping the underlying structure." Superseded an earlier, more
  complex two-gate "Send Day-of Reminders" account-toggle-as-kill-switch
  concept (synthesized and mocked up via the visualize tool, then
  explicitly rejected by Jim as too confusing for end users) — the
  shipped design is pre-fill-only defaults, never a live send-time gate.
  `cron/tick/route.ts`'s old Phase B (Request Overdue transition) and
  Phase C (recurring hourly/daily nudges) are collapsed into one
  simplified Phase B: a single "Day after" send, gated on
  `overdue_reminder_enabled` (column reused in place, not renamed),
  idempotent on `overdue_notified_at` alone — no catch-up if the
  checkbox is toggled after its own eligible day has passed. ToDo Phase
  A3 gets the identical single-shot treatment (new capability for
  ToDos, previously recurring-only). **Timing for Requests' "Day after"
  switched from the owner's own zone to the Recipient's own zone**, for
  consistency with "Day before"/"Day of" (both already Recipient-facing)
  — a reasoned change, not explicitly confirmed with Jim, flagged in the
  route's own header comment. `last_overdue_nudge_at` (migration 032)
  and `hoursSinceLocalDateTime` (`app/src/lib/cronTime.ts`) are now
  unused by this route — left in place per Jim's own "don't drop the
  underlying structure" instruction, not deleted. **Migration 043** adds
  `profiles.reminder_default_day_before`/`day_of`/`day_after` (booleans,
  defaults true/false/false — matching the existing per-item checkbox
  defaults), each with the standard per-column `grant update` to
  `authenticated`; read once by Create Request/Create ToDo on mount to
  pre-fill their own Reminders-until-Done checkboxes, never touching an
  already-created Request or ToDo. Applied across all six
  Reminders-until-Done screens (Create Request, Request Detail, Response
  Detail, Request Response, Create ToDo, ToDo Detail — "Daily
  thereafter" → "Day after" everywhere it appeared as a live label, with
  historical "renamed from" references left in place for context),
  `email.ts` (`ReminderSchedule.dailyThereafter` → `dayAfter`,
  `buildReminderScheduleSentence` simplified to a uniform "on the day
  ___" phrasing for all three types), `send-request/route.ts`,
  `globals.css`'s `.reminderbanner` doc comment, and `AccountForm.tsx`
  (three new toggles added after "Notify Me When Reminders Are Sent,"
  before the testing-only Subscribed toggle). **No mockups updated** —
  none of the six screens' static HTML models the Reminders-until-Done
  banner at all; flagged in `design/README.md`, not silently skipped.
  `npx tsc --noEmit`/`npm run lint` clean. See the decisions log's
  2026-08-22 entry for the full write-up.
- **Manual "Send Reminder" button on Request Detail, built (2026-08-22, same
  conversation as the "Day after" batch above) — §6.44 PROPOSED, no mockup.**
  Closes the item flagged as "still open" immediately above. Jim: "It will
  not fit on my phone as I suggested it to the right of the Date and
  Recipient. It could go after or before the Reminders in its own
  section/panel. The overdue Due Date in red would be a nice touch." New
  `app/api/email/send-reminder/route.ts` — same posture as
  `send-request/route.ts` (anon key + forwarded JWT, not service_role, since
  this is triggered by the signed-in owner from the browser, unlike the cron
  route) — reuses the exact Overdue notice template
  (`buildOverdueRecipientEmailSubject/Html/Text`) the automatic "Day after"
  send already uses, but deliberately does **not** touch
  `overdue_notified_at`: a manual send is independent of the automated
  system's own one-shot idempotency marker by design, so it can be clicked
  regardless of that state and never suppresses or fast-forwards it.
  `RequestDetailForm.tsx` gained `isOverdue` (same calendar-date-only
  comparison as every other overdue treatment in the app — `due_date <
  todayIso()`, Done/archived excluded) driving two things: a new
  `.finput.overdue-date` class (`color: var(--alert-red)`, `globals.css`)
  applied to both Due Date `<input type="date">` occurrences (with and
  without Due/Done Time enabled), and a new `sendReminderPanel()` — reusing
  `.donerow`/`.donenote` (no new CSS shape needed) — rendered directly after
  `{reminderBanner()}` and only while overdue. `handleSendReminder()` mints
  a fresh response-link token via the existing owner-only `issue_request_link`
  RPC (migration 008, same call `CreateRequestForm.tsx`'s own automatic
  Initial-email flow already makes), then POSTs it to the new route; result
  surfaces inline in the panel (success text, or red failure text — no
  separate `.ferror` markup, just an inline style override on `.donenote`).
  The route re-validates server-side (not Done, not archived) rather than
  trusting the button's own client-side gating. `npx tsc --noEmit`/`npm run
  lint` clean.
- **Account restructured into four collapsible sections; Request/ToDo
  Reminder defaults split; new "Show Reminders" and "Always show Send
  Reminder button" toggles; Close/Cancel bug fixed on Response Detail —
  migration 044 DRAFTED, NOT YET CONFIRMED RUN (2026-08-23).** Jim, with his
  own mockup screenshot: "I think it would be useful to allow separately
  specified reminder options for Requests and ToDos, e.g., I prefer to send
  out Requests with a day before reminder and ToDos are best for me with a
  day of reminder. This brings up the possibility of an unwieldy list of
  options in the Account screen. So, I have created a mockup of how these
  options can be presented within respective sections with show/hide chips
  (the default Account presentation per session should be Open for General
  Options and Hide for all other options... during a session, the Open/Hide
  status should remain as last-used." Plus a new "Always show Send Reminder
  button" toggle, several wording changes, a shortened Send Reminder panel
  description, and a separate bug report: after a signed-in recipient sets
  Done Date and Send on Response Detail, the confirmation banner already
  says "Response saved," but the buttons still read Send/Cancel — should be
  Send/Close. Three genuine ambiguities were asked and resolved directly in
  chat (not via the AskUserQuestion widget — Jim: "If I see and then move
  off of this UI before answering a question, the question disappears," so
  this one was asked and answered in plain text instead): the new "Show
  Reminders" toggle gates standalone, not conditioned on any other setting;
  the mockup's own checkbox states were a snapshot of Jim's live account,
  not a specification of new defaults, so both new columns' actual defaults
  were left to engineering judgment (flagged below); and the new toggle also
  hides the Reminders-until-Done banner on both recipient-facing screens
  (Response Detail, Request Response), per this file's own Entitlements
  rule that rights on a Request come from its issuer, never its viewer.
  `AccountForm.tsx` rebuilt around four `.subcard` sections (General/
  Request/ToDo/Subscriber Options, reusing Main Screen's existing
  `.subcard`/`.subhead`/`.chips`/`.chip` components verbatim, new
  `.subhead.acct-head` CSS modifier for the title-left/chips-right single
  row) with Show/Hide chips persisted to `sessionStorage`
  (`wyp.acctGeneralOpen`/`RequestOpen`/`TodoOpen`/`SubscriberOpen` — General
  defaults open, the other three default hidden), a session-only scope
  deliberately not promoted to a `profiles` column, since Jim's own wording
  was "per session," unlike Main Screen's own cross-session
  `main_chip_prefs` (migration 016). **Migration 044** adds 8 new
  `profiles` columns: `request_reminders_enabled boolean not null default
  true` (new standalone master toggle, Request Options section — hides the
  Reminders-until-Done banner on Create Request/Request Detail and, via a
  new `owner_request_reminders_enabled` field added to both
  `get_request_by_token`/`get_received_request`, on Request Response/
  Response Detail too), `always_show_send_reminder boolean not null default
  false` (Request Detail's §6.44 Send Reminder panel shows unconditionally
  instead of only-when-overdue), and two new split triplets —
  `request_reminder_default_day_before/day_of/day_after` and
  `todo_reminder_default_day_before/day_of/day_after` (same true/false/false
  defaults as before) — replacing migration 043's single shared
  `reminder_default_day_before/day_of/day_after` trio outright: backfilled
  into both new triplets, then dropped from the table entirely, since
  nothing reads it anymore (unlike `last_overdue_nudge_at`'s own deliberate
  "kept per Jim's don't-drop-structure instruction" precedent — this case
  has zero remaining readers, not preserved-for-later infrastructure).
  **Two default values are my own engineering judgment, not confirmed by
  Jim** — both chosen to preserve today's already-live behavior rather than
  change anything: `request_reminders_enabled` defaults `true` (reminders
  keep showing for every existing account) and `always_show_send_reminder`
  defaults `false` (the button stays only-when-overdue). Flagged for Jim's
  review once migration 044 is run. `CreateRequestForm.tsx`/
  `RequestDetailForm.tsx` read the new master toggle and gate their own
  `reminderBanner()` call sites on it; `RequestDetailForm.tsx` also reads
  `always_show_send_reminder` to change `sendReminderPanel()`'s render
  condition from `isOverdue` alone to `isOverdue || alwaysShowSendReminder`,
  and its panel text is now Jim's own shortened wording verbatim: "This
  action is unrelated to the Reminder schedule above." `CreateRequestForm.tsx`/
  `CreateTodoForm.tsx` now read the new split default columns
  (`request_reminder_default_*` / `todo_reminder_default_*` respectively)
  instead of the old shared trio to pre-fill their own Reminders-until-Done
  checkboxes — an existing Request or ToDo's own already-stored checkbox
  values are never touched by this change, matching Jim's own understanding
  ("changing the default settings only applies to newly-created items").
  `app/api/cron/tick/route.ts`'s Phase A1 (Request day-before), Phase A1b
  (Request day-of), and Phase B (Request day-after) are now each
  additionally AND-gated on `request_reminders_enabled === false` (profile
  read, defaulting to enabled if the column is somehow missing — mirrors the
  `coalesce(..., true)` convention the SQL functions already use) — this is
  the same double-gate pattern `todo_reminders_enabled` already established
  for ToDos (the account flag only ever hides the *UI banner*; the per-item
  checkbox is still submitted/stored regardless; the real safety net is this
  cron-time AND-gate). `ResponseDetailForm.tsx`'s Close/Cancel bug fixed:
  the button's label logic gained `sendConfirmed ||` ahead of the existing
  `!hasChanges` check, since `hasChanges` alone never resets after a
  successful Send (its dirty-check snapshot is taken once at load, not
  re-taken post-Send) — a Response with, say, a changed Done Date kept
  reading "Cancel" even after that change was already saved, with nothing
  left to actually cancel. **No mockups updated** — none of the six
  Reminders-until-Done screens' static HTML models the banner at all
  (unchanged from every earlier entry in this family), and `AccountForm.tsx`
  itself has never had a mockup of its own; flagged in `design/README.md`.
  `npx tsc --noEmit`/`npm run lint` clean. See the decisions log's
  2026-08-23 entry for the full write-up.
- **"Account" renamed to "Account Options" (Housekeeping row + band title);
  four Account section headers dropped their own " Options" suffix
  (2026-08-24).** Jim: "please change both the Housekeeping task 'Account'
  title and the page title to 'Account Options' and then drop the word
  ' Options' on each of the sections." `MainScreen.tsx`'s Housekeeping row
  and `AccountForm.tsx`'s band title now read "Account Options"; the four
  `sectionHead()` calls (General/Request/ToDo/Subscriber) dropped "Options"
  from their own labels, unchanged otherwise — `sectionHead()` itself needed
  no change, it was already a pass-through. Logged as a same-day follow-up
  in the decisions log's existing 2026-08-23 Account-restructure entry
  rather than a new one, since it's a pure wording correction to that same
  batch. `npx tsc --noEmit`/`npm run lint` clean.
- **Description column heading becomes Category (sortable) or disappears,
  depending on Private Category; Category now shown on Sent rows too;
  print reports match; Done-row print-heading bold+grey CSS bug fixed
  (2026-08-24).** Jim: "On the main screen and on the Archive screen, for
  Requests Sent and for ToDos, replace the column heading of 'Description'
  (when Private Categories are shown per Account Options) with Category
  (including it being a sort option). For Requests Sent and for ToDos,
  remove the column heading of 'Description' (when Private Categories are
  not shown per Account Options). For Requests Received, for consistency
  remove the column heading of 'Description'. Apply these same changes to
  the printed reports... Another printed reports tweak, for items marked as
  Done, the Dialog and Locations (and I presume Attachments) headings are
  not bolded in the grey font... When Private Categories are shown... the
  only place the Category is currently displayed... is on the main screen
  for ToDos, it should also be displayed on the main screen Requests Sent
  (and Category should similarly be displayed for Archive and for printed
  reports for Requests Sent and for ToDos)." Applied identically to
  `MainScreen.tsx` and `ArchiveForm.tsx`: the `.namecell`/`.c-desc` pair
  that used to hold a static "Description" span now holds either a
  sortable Category `ColSort` button (Sent/ToDos, gated
  `private_category_enabled`) or nothing at all — Received's own colbar
  drops the heading unconditionally, since Received never shows Category
  (PRD §2.3) and a heading with nothing under it read as inconsistent
  either way. Sent rows gained the same `.cat`/em-dash prefix ToDos'
  description line already had. `MainScreen.tsx` split its Sent/ToDo sort-key
  types (`SentSortKey`/`TodoSortKey` each gained `'category'`; Received's
  own `ReqSortKey` deliberately did not, so Received can never sort by a
  column it doesn't show) — `ArchiveForm.tsx` instead added `'category'` to
  its one shared `ReqSortKey` (Sent and Received already share one sort
  state/switch there), relying on the colbar simply never rendering a
  Category button for Received to keep the key practically unreachable from
  that side; flagged in both files' own code comments so the asymmetry
  reads as deliberate, not inconsistent. Print colbars/rows in both files
  got the identical heading and `categoryPrefix()`-prefix treatment (a
  `[Category] ` prefix on the description line, matching the existing
  Repeat-line/other print conventions) — `MainScreen.tsx` already had
  `categoryPrefix()` calls on its Sent/ToDos print rows from the 2026-08-15
  batch; `ArchiveForm.tsx` needed the helper built from scratch. **New
  secondary-sort rule, same day**: "For columnar sorting, if To, From, or
  Category is selected - secondarily sort the output by descending Due Date
  (except for ToDos if Due Dates are not shown - then for ToDos secondarily
  sort by descending Date)." New `compareDueDesc()` (always descending,
  independent of the primary column's own direction) in both files,
  consulted only as a tie-break when the primary comparator returns 0, for
  the `name` (To/From) and `category` keys — never `date`/`due`/`done` or
  ToDos' `priority`, which already carry their own meaningful order.
  **Print CSS bug, same day**: `.prow.done .pdlghead`/`.patthead` (the
  Dialog/Locations/Attachments section headings on a printed Done row) were
  losing their base `font-weight: 700` to a later, more-specific
  `.prow.done { ...; font-weight: 500 }` rule that also covers several
  other classes at once — `.pdlgkind` (each Dialog entry's own
  Question/Answer/Comment label) was never swept into that shared rule and
  so kept its own bold weight while inheriting the row's grey color,
  producing exactly the bold+grey Jim described wanting for the section
  headings too. Fixed with a more-specific override rule immediately after
  the existing one in `app/globals.css`. **A tool-call was rejected
  mid-batch** ("STOP what you are doing and wait for the user to tell you
  how to proceed") after the first `ArchiveForm.tsx` edit — work paused
  immediately and only resumed once Jim explicitly said "Yes" to a direct
  question about continuing. **No mockups updated** — none of the affected
  screens' static HTML has interactive Category-column JS to convert;
  flagged in `design/README.md`. `npx tsc --noEmit`/`npm run lint` clean.
- **Spam-folder investigation for the sign-in email; small in-app note
  added (2026-08-24).** Jim reported a tester's sign-in email landed in
  spam and ran MXToolbox against wouldyouplease.com, which came back clean
  aside from a Tor-exit-node entry MXToolbox itself scores "Ignore." A
  Google AI conversation he consulted recommended migrating off Hostinger
  SMTP, on the mistaken assumption WYP sends mail directly from client-side
  React with a hardcoded password and that Vercel's own IP reputation is
  what the recipient sees — neither is true here (every email route is
  server-side, `EMAIL_SMTP_PASSWORD` never leaves Vercel's environment
  variables, and Hostinger's own mail servers, not Vercel's IP, do the
  actual handoff to the recipient). Live DNS lookups (via `dns.google`'s
  DoH API, since this sandbox's own resolver has no network route) showed
  SPF and DKIM both correctly configured for the domain; DMARC exists but
  sits at `p=none` (monitoring only) — flagged as a minor, non-urgent gap,
  worth tightening once a few weeks of clean sending confirm nothing
  legitimate fails alignment. Concluded the actual cause is ordinary
  new-domain reputation, not fixable by a provider swap. Added a second
  `.sent-meta` paragraph to `/login`'s "Check your email" screen
  (`app/login/page.tsx`), after the existing "Nothing yet? Check spam..."
  line, naming the new-domain cause and asking the recipient to mark the
  message "Not spam" if found there — a real signal to Gmail/Outlook,
  unlike just telling them where to look. Scoped to the sign-in email only,
  per the report; the app's other outbound email shares the same domain/
  auth and carries the same risk but wasn't touched this batch. `npx tsc
  --noEmit`/`npm run lint` clean.
- **"Become a Subscriber" pitch built into Account Options' Subscriber
  section (2026-08-24).** Jim wrote the actual sales content himself
  (Subscriber Features list, Cost, a "Sign up for a 1st year discount"
  button) and asked for it to be built where he'd originally sketched it —
  "or, more likely, have it present when the Subscriber section of Account
  Options is opened," which is what got built, rather than a separate
  screen/route. The whole Subscriber section was previously gated behind
  `canToggleTier` (migration 035's private-testing allowlist) — un-gated,
  2026-08-24, so every signed-in user can now open it; only the testing-only
  "Subscribed?" checkbox inside stays gated. New `BecomeSubscriberPromo()`
  component in `AccountForm.tsx`, shown whenever `tier !== 'subscriber'`
  (a subscriber sees a one-line thank-you instead) — reuses the existing
  `.promo`/`.promo-h`/`.promo-p`/`.promo .btn` component Request Response's
  "Free Account Features" pitch already established, plus two new classes
  (`.promo-sub` for the "Subscriber Features"/"Cost" sub-headings,
  `.promo-features` for the feature list — a small brand-blue bullet dot,
  since nothing in the app used list bullets before this). **The CTA button
  has nowhere real to go** — there is no eCommerce/checkout page anywhere in
  this app, on purpose (CLAUDE.md's own Scope Discipline defers payments).
  Built as a real, clickable primary button rather than left silently
  inert: clicking it reveals a small "Subscription checkout isn't available
  yet" note in place, rather than doing nothing or navigating somewhere
  fake. Swap for a real link once a checkout page exists. Pricing quoted
  verbatim from Jim's own copy ($17.95 first year / $23.95 renewal, 5 GB
  storage included / $10 per 5 GB/year additional) — not verified against
  the PRD's own $17.95/yr flat figure, which this supersedes; see the
  updated cost/revenue model (below) and PRD follow-up. **No mockup** —
  `AccountForm.tsx` has never had one; flagged in `design/README.md`, not
  silently skipped. `npx tsc --noEmit`/`npm run lint` clean.
- **Subscribe page mockup drafted; Stripe chosen over Paddle; Show Reminders
  rewritten to a pure UI-visibility toggle, sending fully decoupled from it
  — migration 045 confirmed run by the owner, 2026-08-25.** Jim asked which
  hosted checkout to use for a $17.95 purchase (worked with WooCommerce
  before); researched Stripe (2.9% + $0.30/charge, +0.7% for Billing/
  auto-renewal) vs. Paddle (flat 5% + $0.50, bundles merchant-of-record tax
  handling) and recommended Stripe given Jim's own stated preference to
  avoid tax/renewal complexity — he agreed the same day. New
  `design/screens/WYP_subscribe_palette1.html` (§6.45 PROPOSED, mockup
  only, no live route) — first draft drew a raw card-entry form, flagged
  as putting WYP in PCI DSS scope; same-day revision replaced it with a
  single `.checkrow` ("Subscribe now") under the same "Payment Method"
  heading per Jim's own instruction, swap for a real Stripe Checkout/
  Payment Element redirect once his corporation/bank account are ready —
  never a custom card form. Reuses `AccountForm.tsx`'s own `BecomeSubscriberPromo`
  copy verbatim (`.promo`/`.planrow`) so the two screens never diverge.
  **Same-day wording fix**: the What's-included bullet for storage dropped
  "included" and switched to the same em-dash separator every other bullet
  uses ("5&nbsp;GB of storage &#8212; for attachments..."), applied to both
  `AccountForm.tsx`'s `BecomeSubscriberPromo` and this mockup.
  **Separately the same day — Show Reminders rewritten wording +
  decoupled from sending, migration 045.** Jim rewrote both "Show
  Reminders" checknotes (Request Options and ToDo Options) to near-verbatim
  new text ending "Without regard to whether Reminders are shown, Reminders
  are sent as indicated with Default (Day before / Day of / Day after)
  settings. Off by default," and asked to "align the Reminder sending
  actions and default settings accordingly." Two real behavior changes
  followed from that one sentence, not just a wording edit: (1)
  `app/api/cron/tick/route.ts`'s Request Phases A1/A1b/B and ToDo Phases
  A2/A2b/A3 had each been AND-gated on `request_reminders_enabled`/
  `todo_reminders_enabled` (the account-level Show Reminders flags) since
  migration 044 (Request side) and 2026-08-22 (ToDo side) — **all six gates
  removed**. Sending now depends solely on each row's own
  `reminder_enabled`/`reminder_day_of_enabled`/`overdue_reminder_enabled`
  columns, pre-filled from the owner's Default settings
  (`request_reminder_default_*`/`todo_reminder_default_*`, migration 044)
  at creation time regardless of whether the banner was ever shown —
  verified `CreateRequestForm.tsx`'s own pre-fill effect already writes
  these unconditionally, independent of the `requestRemindersEnabled` state
  that only gates `reminderBanner()`'s render, so no change was needed
  there beyond the default-value fix below. `todo_dates_enabled` stays as
  the ToDo phases' one remaining gate — a data-availability check (a ToDo's
  Due Date column has no meaning without it), not a visibility gate, so it
  was kept. (2) `profiles.request_reminders_enabled`'s own column default
  flips true -> false (migration 045) to match "Off by default" — ToDo's
  own `todo_reminders_enabled` was already false by default (migration
  041), unchanged. Existing rows are unaffected, only new signups; every
  `?? true` fallback reading this column client-side
  (`AccountForm.tsx`/`CreateRequestForm.tsx`/`RequestDetailForm.tsx`) was
  updated to `?? false` to match, and the two
  `owner_request_reminders_enabled` coalesce-if-null fallbacks inside
  `get_request_by_token`/`get_received_request` (migration 044) were
  updated `true` -> `false` for the same edge-case-only reasoning
  migration 044's own header gave for `owner_request_time_enabled`'s
  identical pattern. **Separate wording addition, same message**: each of
  the four Day Of/Day After Default checknotes (Request and ToDo) gained
  "Changing this setting never affects anything already created." — Jim's
  own instruction; previously only the two Day Before notes had it. `npx
  tsc --noEmit`/`npm run lint` clean. No mockup updated — none of the six
  Reminders-until-Done screens' static HTML models the banner or the
  Account Options screen at all (unchanged from every earlier entry in
  this family). See the decisions log's 2026-08-25 entry for the full
  write-up.
- **Cost/revenue model updated in place with the new subscriber pricing
  (2026-08-24, `docs/WYP_Hosting_Cost_Crossover_Model.xlsx`).** Jim asked
  to re-run the PRD §8.2/§11.3 cost/revenue estimates against his new
  pricing (above) including the new storage add-on. The prior
  cost-crossover model (built under tasks #305–310, an earlier session)
  was in fact already saved into `docs/` — patched in place rather than
  rebuilt from scratch, preserving its existing Assumptions/User
  Tiers/Vercel Cost Model/Supabase Cost Model/AWS (PRD sec 6.2)/Crossover
  Summary/AWS Activate Credits structure. Added: a 4th Assumptions section
  (Year 1/renewal price, storage included per subscriber, additional
  storage block size/price, % buying extra storage, free-to-paid
  conversion rate — each its own labeled input cell, referenced via
  openpyxl workbook-scoped defined names rather than hardcoded row
  references, to avoid the row-miscounting bug this file's own build
  history had already hit twice); a new "Subscriber Revenue" sheet (per
  tier: subscriber count, Year 1 vs. renewal-price revenue, storage
  add-on revenue, two TOTAL rows, and a separate storage-overage-cost line
  using the Supabase Cost Model sheet's own existing 100GB-pooled/
  $0.0213-per-GB convention); and four new Crossover Summary columns
  (Subscribers, Year 1 revenue, Renewal revenue, Renewal revenue minus
  Vercel+Supabase MID cost). **`recalc.py`'s LibreOffice pass could not
  complete in this sandbox session** — repeated attempts, including a
  bare `soffice --headless --terminate_after_init` with no document
  involved, hung or were killed by the tool harness's own ~178-second
  per-call cap; this reads as sandbox/environment instability, not a
  file problem. Verified instead with the `formulas` package (a pure-
  Python Excel formula engine, `pip install formulas`), which evaluated
  all 580 cells in the workbook with **zero formula errors** and produced
  sane, hand-checkable results (e.g. at the 10,000-user Pilot tier: 300
  subscribers, $5,535 Year 1 revenue, $7,335 renewal revenue, $357.84/yr
  storage-overage cost — all match a manual recompute of the formulas).
  Because openpyxl strips cached values on save, the file's cells will
  read blank in any viewer that doesn't itself recalculate — real Excel
  and Google Sheets both recalculate automatically on open (Automatic
  mode is the default), so this has no effect for Jim's actual use, but
  is why a LibreOffice-based preview/thumbnail of the file might show
  blanks. **Known gap, not yet wired into the model**: the storage
  overage cost (Subscriber Revenue row 17) is computed but not currently
  subtracted in Crossover Summary's "Renewal revenue minus cost" column —
  worth folding in if Jim wants a true net-of-storage figure, flagged
  rather than silently decided. See the decisions log's 2026-08-24 entry
  for the full pricing inputs, assumptions, and computed results across
  all five tiers.
- **Main Screen ad banner now gated by subscription tier; Archive gains a
  full UnArchive action — migration 046 confirmed run by Jim, 2026-08-25.**
  Jim: the `.adslot` ("AD — 320×50 RESERVED") on Main
  Screen "is not being gated by the Subscription status," plus a pasted
  mockup asking for an UnArchive action on `/archive` with the band's "xx
  Selected" button reflecting Archive vs. UnArchive. `MainScreen.tsx` had no
  tier-awareness anywhere — added a `tier` state (read off the same
  `profiles` round trip as `categoriesEnabled`/etc., no extra query) and
  wrapped `.adslot` in `tier !== 'subscriber'`; `.subbanner` stays
  unconditional, unaffected by the report. `ArchiveForm.tsx` gained a new
  `action` state (`'archive' | 'unarchive'`, `ARCHIVE_ACTION_KEY`
  sessionStorage-persisted like `currentType` — survives a fresh visit,
  unlike the filter/selection state) and a new Action chip row above Record
  Type, reusing the existing `.archtyperow` classes verbatim. The `rows`
  useMemo's candidate filter, `LIST_TITLE` (split into
  `LIST_TITLE_ARCHIVE`/`LIST_TITLE_UNARCHIVE`, consumed through one
  `listTitle` variable), the instruction paragraph, both empty-state
  messages, and the band button label are all now action-aware.
  `handleArchiveSelected` renamed `handleActionSelected`: Sent/ToDos'
  `archived_at` is already plain-RLS-writable either direction (no new SQL
  needed for UnArchive there); Received goes through new
  `unarchive_received_request()` (**migration 046**), a direct mirror of
  `archive_received_request()` (migration 028) with `received_archived_at`
  set to `null` instead of `now()` — its body was copied verbatim from
  migration 028's actual text (grepped fresh, not recalled from memory)
  after an earlier same-session incident where a guessed function body
  drifted from the original. UnArchive now works end to end for all three
  Record Types, Received included. No mockup updated —
  `design/screens/WYP_archive_palette1.html` still shows the original
  Archive-only flow; flagged in `design/README.md`. `npx tsc --noEmit`/`npm
  run lint` clean. See the decisions log's 2026-08-25 entry for the full
  write-up.
- **Search scope control replaced with chip buttons; scope chips relocated
  to the "Search" band header; ad banner gating extended to every screen
  that shows it (2026-08-25, same session as the batch above).** Jim
  reported the Search scope's native `<select>` (All/Dates) opened Android
  Chrome's own full-screen radio-button dialog rather than a compact
  dropdown — no CSS on a `<select>` can suppress that, it's OS picker
  chrome. Replaced with two `.chip` buttons (`.scopechips`, reusing the
  app's own `.chip.sel` selected-state convention) in `MainScreen.tsx`;
  `selectSearchScope()` needed no change. **Follow-up, same day**: those
  chips originally sat inside `.searchbar` itself, competing with the
  search field/Date Range fields/magnifying-glass icon for width — on a
  phone, selecting Dates wrapped the icon below the visible band. Moved
  into the "Search" `.band`'s own `.bandcluster` (right-aligned header
  slot, the pattern every other band with controls already uses), leaving
  `.searchbar` as just the field row. **Separately, same day**: the ad
  banner (`.adslot`) was gated on subscriber tier for Main Screen only in
  the batch above — Jim found it still showed everywhere else. Extended to
  all 8 remaining screens that render it: `CreateRequestForm.tsx`,
  `RequestDetailForm.tsx`, `CreateTodoForm.tsx`, `TodoDetailForm.tsx` (all
  four already had their own `tier` state from other gating, just wrapped
  `.adslot`); `ContactDetailForm.tsx`/`AddContactForm.tsx` (added a `tier`
  state each — `AddContactForm.tsx` piggybacks on its existing
  unconditional `profiles` fetch, `ContactDetailForm.tsx` needed a new
  always-run effect since its own `profiles` select only fires in a rare
  fallback branch); `ResponseDetailForm.tsx` (signed-in recipient — gated
  on a new `viewerTier`, the *viewer's own* `profiles.tier`, deliberately
  not `data.owner_tier` like this screen's other gates, since an ad-free
  benefit is personal to the viewer, not a property of the Request being
  viewed); `RequestResponseForm.tsx` (the anonymous `/r/[token]` path — no
  viewer identity exists, gated on `data.owner_tier` instead, matching this
  screen's own existing Attachments/voice-dictation precedent — a
  considered design call, flagged rather than assumed uncontroversial).
  `npx tsc --noEmit`/`npm run lint` clean across both fixes. See the
  decisions log's 2026-08-25 entry for the full write-up.
- **Search results now survive the round trip to a Detail screen and back
  (2026-08-26).** Jim: opening a Sent/Received/ToDo row from Search Results
  to view its Request/ToDo/Response Detail, then Close/Cancel back, dropped
  into a normal non-searching Main Screen instead of the same search
  results — "the app should instead return to the search results." Same
  root cause as this file's own 2026-08-09 scroll-position/filter-chip
  fixes (a Detail-screen round trip fully remounts `MainScreen.tsx`, and
  `searchText`/`searchScope`/`fromDate`/`toDate` were plain `useState` with
  no persistence at all). Fixed by mirroring `ArchiveForm.tsx`'s own
  `ARCHIVE_ROUNDTRIP_KEY` pattern (2026-08-14/16) exactly: four new
  `sessionStorage` keys for the four search fields plus a
  `wyp.mainSearchRoundTrip` marker; the four `useState` calls became lazy
  initializers that restore stored values only when the marker is present;
  a mount effect clears the marker afterward (consumed-once); a new
  `openDetailRow(path)` helper sets the marker immediately before
  `router.push`, replacing the bare `router.push` calls in all three
  sections' row `onClick`/`onKeyDown` handlers. Deliberately scoped to the
  one round trip, not permanent like the filter chips — a genuinely fresh
  visit still starts with Search cleared, preserving the 2026-08-09
  decision that search shouldn't persist indefinitely across visits. `npx
  tsc --noEmit`/`npm run lint` clean. See the decisions log's 2026-08-26
  entry for the full write-up.
- **"My Subscription" / "Become a Subscriber" screen pair, fully dynamic —
  migration 047 confirmed run by Jim, 2026-08-26.** New shared
  `app/components/SubscriptionPanels.tsx` (`SUBSCRIBER_FEATURES` data,
  `BecomeSubscriberPitch`, `MySubscriptionSummary`, plus Renewal Date/
  Attachment Storage/Plan Summary sub-panels), used at two call sites: the
  new full-page `/account/subscription` (`SubscriptionForm.tsx`), reached
  from `MainScreen.tsx`'s own `.subbanner` ("See Subscription Features and
  Other Options" — existed since 2026-08-13, was never wired to anything
  until now), and `AccountForm.tsx`'s own embedded Subscriber section,
  which now renders through the same components instead of its old local
  `BecomeSubscriberPromo`. Not caption-based — fully driven by the real
  `tier` value, which the "Subscribed? (testing only)" checkbox (top of
  both screens, `canToggleTier`-gated) controls live during testing.
  Migration 047 adds `profiles.subscription_renewal_date`/
  `subscription_storage_gb` — the former recomputed to `current_date + 365`
  every time `set_tier_for_testing('subscriber')` actually runs (Jim: "based
  on date of clicking the checkbox"), the latter always 5 (the account's
  real granted storage; no purchase path exists yet). Buy Add'l/Cancel
  Renewal/Sign Up all show the same inert "not available yet" note. New
  `.planrow`/`.plan-name`/`.plan-sub`/`.plan-price` CSS ported verbatim from
  `design/screens/WYP_subscribe_palette1.html`. No mockups updated — Jim's
  five reference screenshots for this batch aren't part of `design/
  screens/`. `npx tsc --noEmit`/`npm run lint` clean. See the decisions
  log's 2026-08-26 entry for the full write-up.
- **Request<->ToDo conversion banner; ToDo Attachments replace Locations;
  URL auto-linkify — migration 048 DRAFTED, NOT YET CONFIRMED RUN
  (2026-08-26).** Jim's own three-message design, refined to its final
  shape across the exchange: a shared bottom-of-form banner/modal
  (`app/components/ConversionBanner.tsx`) on Request Detail ("Create a
  ToDo from this Request"), ToDo Detail ("Create a Request from this
  ToDo"), and Response Detail (request-to-todo direction only — a
  signed-in recipient has no ToDo of their own to convert back the other
  way). If the source item isn't already Done, two independent, fully
  skippable checkboxes ("Mark as Done" / "Mark as Done and Archive this
  Request/ToDo"); if it's already Done, only "Archive this Request/ToDo"
  shows — Jim's own final refinement. Continue stashes a
  `ConversionCarryPayload` (`app/src/lib/conversionCarry.ts`, single-
  consumption `sessionStorage`, same round-trip pattern as
  `ArchiveForm.tsx`'s `ARCHIVE_ROUNDTRIP_KEY`) and navigates to the other
  record type's Create screen, which applies both the Description/
  Category/Due Date pre-fill and the queued Done/Archive side effect only
  once its own Save/Send actually succeeds — never at the moment Continue
  is clicked. The side effect branches on source: a plain `requests` table
  update for the signed-in owner (Request Detail/ToDo Detail), or the
  existing `set_response_done_as_recipient()`/`archive_received_request()`
  RPCs for Response Detail — never a raw table update from the recipient
  side, per the Entitlements section above.
  **ToDo Attachments now replace ToDo Locations entirely** — confirmed
  while reading `AttachmentsPanel.tsx` that a ToDo is simply a `requests`
  row with `contact_id = null`, and the Attachments RLS/API layer
  (migration 025) is already fully ownership-based with no Request-vs-ToDo
  distinction, so this needed no schema/security change: ToDo Detail's
  `AttachmentsPanel` call switched `mode="reference"` -> `mode="file"`,
  and Create ToDo's staged-Locations modal/state was replaced by a
  mechanical port of Create Request's own staged-file-upload pattern.
  **Migration 048** folds every existing `kind='reference'` row (in
  practice, always a ToDo Location) into its parent's own `description` as
  `" -- Location(s): xxxxx, yyyyyy, zzzzz"` (Jim's own "note: value" join
  format, approved unchanged), then deletes the reference rows outright —
  a one-time cutover before the app stops writing/reading them.
  **URL auto-linkify**: new `linkifySegments()` (`app/src/lib/
  attachments.ts`, refactored out of the existing `urlLocationHref()`) and
  a new shared `app/components/Linkified.tsx`, applied to read-only
  Description and Dialog-body display on Request Detail, ToDo Detail,
  Request Response, and Response Detail (never to an editable
  `<textarea>`, which would fight the cursor). **No mockups updated** —
  none of the affected screens' static HTML models any of this; flagged in
  `design/README.md`. `npx tsc --noEmit`/`npm run lint` clean. See the
  decisions log's 2026-08-26 entry for the full write-up.
- **`/auth/callback` now forwards a Supabase auth-failure hash to `/`
  instead of silently swallowing it (2026-08-27).** Owner-reported: signed
  out and back in, sign-in took longer than usual and produced two
  sign-in-link emails; the first worked, clicking the second's link bounced
  to a bare landing page with no explanation. `app/page.tsx`'s own
  `parseAuthError()` (2026-08-18) already turns a `#error=...` hash from a
  used/expired magic link into a friendly banner — but only if that hash
  actually reaches `/`. The 2026-08-18 write-up's own example showed
  Supabase's failure redirect landing on its project-level Site URL (a
  `*.vercel.app` address in that case); this occurrence landed the failure
  on `emailRedirectTo` (`/auth/callback`) instead, a route with zero error-
  hash awareness before this fix — it only ever checked `getSession()` and,
  finding none, sent the visitor to `/login` with the failure reason
  dropped. `/auth/callback/page.tsx` now checks for `error=` in the hash
  before calling `getSession()` at all, and if present, forwards to `/`
  with the hash intact, verbatim, so the existing `parseAuthError()`/banner
  logic picks it up regardless of which of the two targets Supabase
  actually used. **Root cause of the two emails themselves is unconfirmed**
  — the `/login` submit button is already `disabled` while sending (no
  client-side double-submit gap found), so the most likely explanations are
  either the SMTP relay being slow enough that Supabase's mailer/Hostinger
  retried the send (same underlying token, single-use — whichever link is
  opened first wins, the other then hits the now-fixed failure path), or a
  second manual resend by the owner. Flagged for the owner to note the
  exact address-bar contents if this recurs. `npx tsc --noEmit`/`npm run
  lint` clean.
- **Office attachments (.xlsx/.docx/.pptx) now open through Microsoft's
  Office Online viewer instead of downloading (2026-08-27).** Owner-
  reported, tracing a real phone test to its root cause across a short back-
  and-forth: tapping an Excel attachment correctly triggered Chrome's own
  "Download this file?" prompt (not a bug — a browser can't render .xlsx
  natively on any platform) and downloaded successfully, but a download's
  only destination is a device folder most users don't know how to find
  afterward, with no in-app confirmation once it completes. New
  `isOfficeViewable()`/`officeViewerUrl()` (`app/src/lib/attachments.ts`) —
  for `.doc/.docx/.xls/.xlsx/.xlsm/.ppt/.pptx/.rtf/.odt/.ods/.odp`,
  `AttachmentsPanel.tsx`'s attachment link now points at
  `view.officeapps.live.com/op/view.aspx?src=<signed URL>` instead of the
  signed URL directly — the document renders in-browser, no download,
  nothing to go looking for afterward. Confirmed with the owner before
  building it (`AskUserQuestion`) rather than assumed: this sends the
  attachment's temporary signed link to Microsoft's own servers to fetch
  and render, a real third-party dependency and a privacy consideration
  for sensitive file content, accepted in exchange for a phone experience
  that doesn't depend on which apps happen to be installed — replaces the
  download outright rather than sitting alongside it as a second option.
  Every other file type (PDFs, images, zips, ToDo Locations) is untouched.
  New shared `ATTACHMENT_SIGNED_URL_TTL_SECONDS` (`app/api/attachments/
  _shared.ts`, 900 — was a 300-second literal duplicated in both
  `list/route.ts` and `upload/route.ts`) gives the viewer's own server-side
  fetch more headroom on a slow mobile connection before the link goes
  stale. `npx tsc --noEmit`/`npm run lint` clean.
- **`AttachmentsPanel.tsx` now silently refreshes its signed URLs in the
  background before they expire (2026-08-27)** — owner-reported, same day
  as the Office-viewer fix above: "I have seen that failure a few times
  when I leave an item open and later try to see the attachment." A
  panel's `rows` (and each `kind = 'file'` row's signed `url`) were fetched
  once on mount and never again; leaving a Request/ToDo Detail screen open
  longer than `ATTACHMENT_SIGNED_URL_TTL_SECONDS` (900s/15 min) made a
  later click hit an expired-link error from Storage (or from the Office
  Online viewer trying to fetch it) instead of the file. New
  `fetchedAtRef` (a ref, not state — nothing renders off it, and updating
  it must not itself retrigger the fetch effect) records when the current
  batch of signed URLs was fetched; a `setInterval` checked once a minute
  re-fetches a fresh batch via `load({ silent: true })` once more than
  `REFRESH_THRESHOLD_MS` (10 minutes — a 5-minute safety margin under the
  15-minute TTL) has elapsed. `silent` mode deliberately never touches
  `loading` (would otherwise hide the whole panel behind `if (loading)
  return null` every ten minutes) or clear `rows`/`error` on a failed
  retry — a failed background refresh just leaves whatever's already on
  screen in place and tries again a minute later, rather than blanking a
  working panel over a background call that didn't matter yet. Matches the
  owner's own proposed mechanism verbatim ("a timestamp of initial
  attachment acquisition compared to the current time"). `npx tsc
  --noEmit`/`npm run lint` clean.
- **Conversion banner can now copy an existing Dialog thread and/or
  Attachments into the new item (2026-08-27).** Jim's own follow-up on the
  2026-08-26 Request<->ToDo conversion feature: "The create ToDo and
  Request from a Request and ToDo should have the ability to copy existing
  Dialog and Attachments if desired," plus a pasted mockup moving the
  banner's "Carries..." wording into the modal and adding a single combined
  "Include Attachments and Dialog" checkbox. `ConversionBanner.tsx`'s
  at-rest button is now a plain `.fieldact` row with no accompanying
  text — the sentence lives in the modal's own first line instead, with
  "Category" appearing only when a new `categoriesEnabled` prop is true
  (which also nulls `categoryName` in the payload when false, so a hidden
  Category is never copied either). `.donerow-stack` (added the day before
  for this exact text/button pairing) is now dead code, removed from
  `globals.css`. The two Mark-as-Done checkboxes were reworded to name the
  source item explicitly on both lines ("Mark ToDo as Done" / "Mark ToDo as
  Done and Archive it"). The Include checkbox only renders when there's
  something to include (`dialogEntries.length > 0` or
  `canCopyAttachments && attachmentCount > 0`) and only names whichever of
  Attachments/Dialog is actually present — `canCopyAttachments` is the
  *new* item's future owner's own tier (Response Detail's `viewerTier`;
  Request/ToDo Detail's own `tier`), never the source's issuer tier, since
  copying onto a brand-new item is "adding" there, gated on whoever will
  own it (CLAUDE.md's own Entitlements section). Dialog copies via a plain
  client insert in `conversionCarry.ts`'s new `applyConversionContentCopy()`
  — the source thread is snapshotted into the payload at Continue time
  (`ConversionDialogSnapshotEntry[]`, since a 'recipient' source has no RLS
  path to re-read someone else's dialog later from the target Create
  screen), inserted in original id order with an old-id -> new-id map so an
  Answer's `replies_to_id` still resolves correctly on the new thread.
  Attachments require a new server route, `app/api/attachments/copy/route.ts`
  (service_role, mirroring `/api/attachments/upload`'s posture — a
  `kind = 'file'` row can never be created by a direct client insert) —
  permission on the source resolved via the existing `resolvePermission()`,
  destination ownership verified via the caller's own forwarded client,
  gated on the caller's own tier (silent no-op if not a subscriber, per
  Jim's own scoping: "it for attachments will only be used for
  Subscribers"), duplicates the actual Storage object (`.copy()`, same call
  Repeat's own carry-forward already makes) rather than sharing a
  reference — an accepted trade-off, Jim's own words: "I also considered
  the duplication of attachments which results from this approach and
  would expect this process to be infrequently used." `uploaded_by`/
  `uploaded_by_label` are set to the *caller*, not the original uploader,
  so an unrelated original uploader never gains delete rights on the new
  item. `CreateRequestForm.tsx`/`CreateTodoForm.tsx` call the new
  `applyConversionContentCopy()` right alongside the existing
  `applyConversionSideEffect()` call, same post-Save timing. No mockup
  updated — this feature family has none; see `design/README.md`'s
  2026-08-27 entry. `npx tsc --noEmit`/`npm run lint` clean.
- **iOS PWA install — `apple-mobile-web-app` metadata added (2026-08-27).**
  Jim asked whether app-icon installation works on an iPhone like it does on
  Android/Windows. It doesn't, fully: `PWAProvider.tsx`'s
  `canInstall`/Install-Housekeeping-row mechanism depends on
  `beforeinstallprompt`, a Chromium-only event Safari never fires on iOS —
  a platform limitation, not a bug here. The manual path (Safari Share ->
  Add to Home Screen) does work and already picks up `app/manifest.ts`'s
  icons/`display: standalone` and `layout.tsx`'s `icons.apple`
  (`apple-touch-icon`). Closed the one remaining gap in that manual path:
  `layout.tsx`'s `metadata` gained `appleWebApp: { capable: true, title:
  "Would You Please", statusBarStyle: "default" }` — `capable: true` is
  what makes the launched icon open standalone (no Safari chrome) rather
  than as a bookmark tab; `statusBarStyle: "default"` (not
  `"black-translucent"`) was a deliberate choice, since this app has no
  safe-area-inset padding anywhere and the translucent variant draws
  content under the status bar/notch. `npx tsc --noEmit`/`npm run lint`
  clean.
- **Landing page subscription content caught up to real pricing/features
  (2026-08-27).** Jim: the landing page "needs to be caught up to the
  latest subscription/etc changes" — it still quoted a flat "$17.95 / yr"
  (predating the 2026-08-24/25 first-year-discount/renewal price split) and
  was missing 5 GB storage, Automatic Repeating, and Voice dictation from
  its feature list, while still pitching Voice dictation as "Coming soon"
  after it had already shipped as a live Subscriber feature. `LandingPage.tsx`
  now imports `SUBSCRIBER_FEATURES` directly from `SubscriptionPanels.tsx`
  (the same canonical list Account Options/`/account/subscription` already
  use) instead of hand-duplicating it a third time; badge/note/final-CTA
  pricing text updated to "$17.95 1st yr" / "$23.95/yr" throughout; the
  "Coming soon" Voice search bullet trimmed to just the still-unbuilt
  search-dictation piece. `design/marketing/WYP_landing_page.html` (the
  static mockup, kept hand-synced on every prior content change) got the
  identical literal content, with a comment pointing back at
  `SubscriptionPanels.tsx` as the source of truth. **Also answered**: Jim
  can't see the anonymous landing page on his own device because "Keep me
  signed in" persists via `localStorage` even after logging out on the same
  browser profile — a private/incognito window has none of that storage, so
  `getSession()` finds nothing there and `/` renders the landing page
  regardless of his normal window's signed-in state. No code change for
  that part. `npx tsc --noEmit`/`npm run lint` clean.
- **Free-tier feature expansion: Attachments (100 MB cap) and Repeat
  (5-occurrence cap); "Unlimited" prefix on the two Subscriber equivalents;
  landing/onepager/Subscribe pricing updates; $2.95/mo Monthly option
  (2026-08-27).** Jim: "I got some feedback that it would be better to let
  users get familiar with more features (with limits)." Attachments moved
  from fully `tier === 'subscriber'`-gated (all six Request/ToDo screens)
  to always-available, gated instead by a real server-side storage quota —
  new `getOwnerStorageStatus()` (`app/api/attachments/_shared.ts`) sums
  every `kind = 'file'` attachment across everything the *owner* (never the
  uploader) has, checked in `upload/route.ts` against a new
  `FREE_TIER_STORAGE_LIMIT_BYTES` (100 MB, `app/src/lib/attachments.ts`) for
  Free or `profiles.subscription_storage_gb` for Subscriber; no migration
  needed. `AttachmentsPanel.tsx` gained an `extraNote` prop surfacing
  "(optional, 100 MB total)" for Free. Repeat moved from hidden-entirely
  behind the same tier check (four call sites) to always rendered, capped
  instead at a new `FREE_TIER_MAX_REPEAT_OCCURRENCES = 5`
  (`app/src/lib/repeatRule.ts`) checked in `cron/tick/route.ts`'s Phase E
  generation loop alongside the rule's own Stops-Repeating check;
  `RepeatControl.tsx` gained an optional `tier` prop showing an
  informational cap note when Free. `ProfileRow` (cron route) gained
  `tier`/`subscription_storage_gb`, and Phase E's attachment
  carry-forward loop gained its own inline storage-quota safety net (same
  query shape as `getOwnerStorageStatus()`, duplicated per this codebase's
  established convention rather than imported) so an unattended Repeat
  can't silently carry a Free owner past their cap over several
  generations. **"Unlimited" prefix** — Jim's own annotation — added to
  `SUBSCRIBER_FEATURES`' "File attachments"/"Automatic Repeating" entries
  (`SubscriptionPanels.tsx`), propagating to Account Options, `/account/
  subscription`, the landing page, `WYP_subscribe_palette1.html`, and
  `docs/WYP onepager.html`. **New landing-page Free-tier card** — a new
  `FREE_TIER_ADVANCED_FEATURES` array backs a 7th "Advanced Subscription
  Features" card in the feature grid (`LandingPage.tsx` + its mockup +
  `docs/WYP onepager.html`). **Wording fixes**, Jim's own literal wording:
  the hero's "Nothing to install" line is now "No App to install*" with a
  new footnote about the home-screen icon; both ToDo↔Request conversion
  card sentences now read "in two taps" (was "in one tap," ToDo card only)
  and the Trackable Requests card gained its own converse sentence. **$2.95/mo
  Monthly option** — a third, informational row/line in `PlanSummaryPanel`
  and `BecomeSubscriberPitch` (`SubscriptionPanels.tsx`, so Account Options
  and `/account/subscription` picked it up automatically), ported by hand
  into `WYP_subscribe_palette1.html` and `docs/WYP onepager.html` — no
  plan-switching mechanism exists yet, same "checkout isn't available yet"
  posture as every other subscription control. **Flagged, not built**:
  "Storage Management" -> "Storage and Usage Management" (Jim's own
  tentative wording; no such screen is live — Storage Maintenance is
  mockup-only, see `design/README.md`). **Flagged inconsistency**: Conversion's
  `canCopyAttachments` (`RequestDetailForm.tsx`/`TodoDetailForm.tsx`) and
  `/api/attachments/copy/route.ts`'s own tier check are both still
  Subscriber-only — not mentioned in Jim's request, left as-is rather than
  assumed to expand. `docs/WYP onepager.html`'s one-pager remains
  **unverified against a real one-page print** (task blocked, no headless
  browser/Chrome extension reachable this session) — the new 7th feature
  card and expanded subscription-bullet list make this more likely to spill
  onto a second page than before; flagged for Jim to check. `npx tsc
  --noEmit`/`npm run lint` clean.
- **Merged File Attachments+Storage bullet, Title Case feature wording,
  Free vs. Subscriber Comparison table — supersedes the "Unlimited" prefix
  and resolves the onepager one-page flag above (2026-08-27).** Jim, with
  two pasted Account Options screenshots: merge File Attachments and
  Storage into one bullet (his own drafted wording); add a two-view toggle
  to Account Options' Subscriber section ("Subscriber Features" / "Free
  vs. Subscriber Comparison") sized so switching doesn't jump/pop the
  layout; rename "Cost" to "Subscription Cost" and keep it (and everything
  below — pricing, Sign Up button, cancel note) fixed regardless of view;
  apply exact Title Case everywhere the feature list appears: "Voice
  Dictation, File Attachments with 5 GB of Storage, Automatic Repeating,
  Request Texting, Ad-Free, and Priority Support" — supersedes the
  "Unlimited" prefix added the day before, now redundant since the merged
  bullet states "5 GB" directly and the new table itself carries the
  Free-vs-Subscribed contrast for Automatic Repeating. `SUBSCRIBER_FEATURES`
  rewritten accordingly (`SubscriptionPanels.tsx`); new exported
  `SubscriberComparisonTable`/`COMPARISON_ROWS` and `.comparetable`/
  `.viewtoggle` CSS (`app/globals.css`, reusing existing tokens only).
  `BecomeSubscriberPitch` gained a `view` state driving the toggle;
  `SubscriberFeatureList`'s `heading` prop is now optional (the toggle
  buttons serve as the heading there; `PlanSummaryPanel`'s own "What's
  included" call site is unaffected). `LandingPage.tsx` renders the same
  comparison table always-visible (no toggle there, per Jim's own
  instruction), directly under its own bullet list. Ported by hand into
  `WYP_subscribe_palette1.html` (wording only — no toggle on this
  checkout/Plan-Summary screen) and `design/marketing/WYP_landing_page.html`
  (wording plus table, with its own local CSS copy — this mockup is fully
  self-contained). **`docs/WYP onepager.html` reworked, not just
  re-worded** — resolves the prior entry's own "unverified against a
  real one-page print" flag by dropping the one-page goal outright, per
  Jim's own instruction ("it has extended past a page and does not
  easily reformat onto one page... it can follow the formatting of the
  landing page with a comparison table added"): the `.page` no longer
  targets `min-height:11in`, content is allowed to flow onto a second
  printed page via the browser's own pagination, and an eventual
  two-sided-print page-break point is explicitly left undecided ("to be
  determined later") rather than guessed at. The "Who benefits" paragraph
  reverted from an artificially undersized 11.5px back to 12.5px now that
  the one-page budget is gone. Both the free-tier "Advanced Subscription
  Features" card and the subscription bullet list were updated to the
  same merged/Title-Case wording, and the identical comparison table was
  added beneath the bullet list, with its own locally-duplicated
  `.comparetable`/`.promo-sub` CSS (no shared stylesheet to import from,
  same as the landing-page mockup). `npx tsc --noEmit`/`npm run lint`
  clean.
- **"Better disclose" subscription pricing; Private Testing dialog on Start
  Free Account; "canceled" spelling fix (2026-08-28).** Jim, with two
  pasted mockups: landing page's "Coming with a subscription" `.slabel`
  became plain "Subscription," with the 25%-discount/price/monthly cadence
  spelled out inline via new `.subline` spans flanking the existing
  `.badge.sub` pill, in `LandingPage.tsx`/`landing.css`, ported into
  `design/marketing/WYP_landing_page.html` and `docs/WYP onepager.html`.
  Subscription note gained "A month-to-month subscription is available for
  $2.95." (all three places — the onepager's own note previously folded an
  "or $2.95/mo" clause mid-sentence instead, normalized to match). The
  Free vs. Subscriber Comparison table's column-header background changed
  from `var(--strip)` to white (`app/globals.css`, plus both static
  copies). `BecomeSubscriberPitch`'s Subscription Cost paragraph
  (`SubscriptionPanels.tsx`) simplified — drops the repeated "subscription"
  suffix per line, states renewal behavior directly ("renews each
  year/month until canceled" instead of "thereafter"). **"cancelled" →
  "canceled"** audited codebase-wide: the vast majority of matches were the
  unrelated `let cancelled = false` async-effect-guard variable name (left
  untouched, not user-facing) or historical prose in `CLAUDE.md`/
  `design/README.md`/the decisions log itself (left untouched, per their
  own historical-record purpose); the two real user-facing occurrences —
  `PlanSummaryPanel`'s Monthly `.plan-sub` text and the identical text in
  `WYP_subscribe_palette1.html` — were fixed. **Private Testing dialog** —
  both landing page Start Free Account controls (hero-top, final CTA band)
  now open a `.scrim`/`.modal` (§6.12) dialog with Jim's own wording and a
  real `mailto:notifications@wouldyouplease.com` link, instead of
  navigating to `/login?intent=signup` — new `testingDialogOpen` state in
  `LandingPage.tsx`; with no `.app` ancestor on this page, the overlay
  correctly covers the full viewport rather than confining to a 480px
  frame. Sign In is unaffected; `RequestResponseForm.tsx`'s own
  differently-worded "Create your own Free Account" link (a different
  pitch, anonymous-recipient-only) is untouched. **Not ported into
  `design/marketing/WYP_landing_page.html`** — that mockup has no
  `<script>` anywhere; flagged with a header comment rather than adding a
  first script tag for one interaction. `npx tsc --noEmit`/`npm run lint`
  clean.
- **Advanced Features heading retitled; final CTA band amt/per reworded —
  landing page, onepager, and the marketing mockup, same-day follow-up
  (2026-08-28).** Jim's own pasted mockup: the Free-tier feature-grid card
  heading changes from "Advanced Subscription Features" to "Advanced
  Features (limited unless subscribed)" (new `.ct-note` class, `var(--brand-
  blue)` at `opacity: .65` — reusing the existing token rather than a new
  hex value), bullet content unchanged; the final CTA band's pricing side
  becomes one sentence, "Free, or Advanced Features with a Subscription,"
  with prices on their own line, "— $17.95 first year, $23.95/yr after, or
  monthly at $2.95." Applied identically to `LandingPage.tsx`, `docs/WYP
  onepager.html`, and `design/marketing/WYP_landing_page.html`. Jim's own
  screenshot had a typo ("monhly") — caught and corrected to "monthly" in
  all three places before it shipped. `npx tsc --noEmit`/`npm run lint`
  clean.
- **2/3-1/3 layout for Advanced Features/Subscription/Coming soon; Final CTA
  band simplified back to a single headline (landing + onepager + mockup,
  2026-08-28).** Jim's own pasted mockups: pulled the "Advanced Features"
  card out of the 3-up feature grid into its own row, reusing `.cols` with
  one child (a single child in a `2fr 1fr` grid lands at 2/3 width, 1/3 left
  blank) — the same `.cols` class already used by the Subscription/Coming
  soon row, so widening its ratio from ~50/50 to `2fr 1fr` gives both rows
  the 2/3-1/3 split in one change. "Coming soon" dropped its "Roadmap"
  badge, per Jim's instruction to read as just "Coming Soon." The Final CTA
  band dropped its repeated `.price`/`.amt`/`.per` pricing block (already
  stated once in the Subscription panel above) in favor of a single bold
  headline + smaller subtext line — "Start free today at
  wouldyouplease.com" / "No download. No setup. Send your first request in
  under a minute." — reviving the exact wording the 2026-08-17 batch had
  dropped as "redundant" back when it sat alongside a second `.lead` line;
  it reads fine now as the only line. The onepager's own `.ctabar` never
  migrated off its original `.big`/`.sub` pair, so this closes that
  divergence rather than adding a third wording; with no button and one
  child left, it switched from a flex row to centered text. `npx tsc
  --noEmit`/`npm run lint` clean.
- **Fixed: Private Testing dialog appeared off-screen from the landing
  page's bottom CTA (2026-08-28).** Jim: clicking Start Free Account near
  the bottom of the page seemed to do nothing. Root cause: globals.css's
  shared `.scrim`/`.modal` (§6.12) use `position: absolute`, correct
  everywhere else in the app since `.app` is a viewport-height frame with
  its own internal `.scroll` region — the modal's containing block never
  moves there. `LandingPage.tsx` has no such frame; it's an ordinary
  scrolling document, so `position: absolute` with no positioned ancestor
  anchors to the height of the *whole page*, not the visible viewport — a
  click from far down the page opened the modal well above what was on
  screen. Fixed with a page-scoped override in `landing.css`:
  `.wyp-landing .scrim`/`.wyp-landing .modal { position: fixed; }` — always
  centers in the current viewport regardless of scroll position, no JS or
  scroll-to-top needed, and none of the shared global rules other screens
  depend on were touched. `npx tsc --noEmit`/`npm run lint` clean.
- **Five wording/UX fixes from Jim's 5-part message (2026-09-02).** (1) Send
  Reminder panel's donenote fallback text (`RequestDetailForm.tsx`) no
  longer references "the Reminder schedule above" — reads "This action is
  unrelated to scheduled Reminders." unconditionally, per Jim's own
  wording. (2) `MainScreen.tsx`'s three Housekeeping Tasks lines
  (Contacts/Account Options/Archive) updated to Jim's exact text. (3)
  "How-to Videos" chip relabeled "Help" — internal `hkTab` value stays
  `'videos'`, unchanged. (4) The "See Subscription Features and Other
  Options" `.subbanner` (9 files: `MainScreen.tsx`, `RequestDetailForm.tsx`,
  `ContactDetailForm.tsx`, `RequestResponseForm.tsx`, `TodoDetailForm.tsx`,
  `ResponseDetailForm.tsx`, `CreateRequestForm.tsx`, `CreateTodoForm.tsx`,
  `AddContactForm.tsx`) replaced with a new `.subbanner-row` holding two
  `.btn-secondary` buttons — "Subscription Features and Options" and a new
  "Privacy" button linking to `/privacy` — per Jim's own reasoning that
  privacy access belongs in the footer and the landing page's own footer
  link disappears once a visitor signs in. (5) The Send/Save band button on
  `RequestDetailForm.tsx` ("Send"), `ResponseDetailForm.tsx` ("Send"), and
  `TodoDetailForm.tsx` ("Save") now stays disabled until the existing
  `hasChanges` dirty-check snapshot (2026-08-20) detects a real edit —
  reused verbatim, no new tracking built. **Deliberately not extended to
  `RequestResponseForm.tsx`** (the anonymous `/r/[token]` path never got a
  `hasChanges` snapshot — its own Cancel button was removed outright
  2026-08-20 as having no purpose) or to either Create screen (nothing to
  compare "before edits" against on a blank form) — flagged as a scoping
  read of Jim's "and the same for other screens," not a literal
  every-screen sweep. `npx tsc --noEmit`/`npm run lint` clean. No mockup
  changes — none of the affected screens' static HTML has interactive
  footer-link or Send/Save-disabling JS to update.
- **`.subbanner-row` buttons switched to white; dynamic copyright line
  added (2026-09-02, same-day follow-ups to the batch above).** Jim: the
  light-blue `.btn-secondary` background on the new Subscription/Privacy
  buttons drew more attention than he wanted ("the white backgrounds are
  better... a little less visually complicated"). Fixed with a scoped
  override, `.subbanner-row .btn-secondary { background: #fff; }` plus a
  matching `:active` state, in `app/globals.css` — the app-wide
  `.btn-secondary` rule itself is untouched. Separately, Jim asked for a
  centered copyright line below the two buttons, "© 2026 Would You Please,
  Inc. All rights reserved.," with the year computed live for
  America/Los_Angeles rather than hardcoded. New `.subcopyright` CSS and a
  `losAngelesYear()` helper — duplicated per file, this codebase's own
  small-helper convention — added to all 9 `.subbanner-row` screens. `npx
  tsc --noEmit`/`npm run lint` clean.
- **Privacy Policy page: standard header + grey-band Close, effective-date
  note moved to a `.noticeband` (2026-09-02).** Jim's first ask — a plain
  Close button inside `WypHeader`'s own right-hand action slot — was
  superseded the same day by his own follow-up: "otherwise could imply
  closing the app." `app/privacy/page.tsx` now renders a plain `WypHeader`
  with no action, followed by the same `.band`/`.glabel`/`.bandcluster`
  screen-title row every other screen uses (`<h1 className="glabel">Privacy
  Policy</h1>` plus a `.btn-secondary` Close, `router.back()` — this page
  has no single fixed return destination, same reasoning as Request/ToDo/
  Contact Detail's own Close). The old plain `<h1>`/`.eff` caption is gone;
  the effective date now sits in a `.noticeband`, reusing Request Detail's
  own "Note: ..." light-blue treatment verbatim ("Note: Effective September
  1, 2026."). `h1` is deliberately kept as a real heading element (every
  other screen's band uses a plain `<span>`) — a considered call, not
  literally instructed: this is real content, not transient app UI, and
  benefits from a proper heading for accessibility/SEO; `.glabel` is a
  plain class rule so it renders identically either way. `privacy.css`'s
  own now-conflicting `.wyp-privacy h1`/`.eff` rules were removed rather
  than left to silently override the shared `.glabel` class. `npx tsc
  --noEmit`/`npm run lint` clean. No mockup — this page still has none, per
  its own 2026-09-01 reasoning (prose content, not a Palette-1 screen).
- **Dead-link message reworded to name the sender, not the app — migration
  049 confirmed run by the owner, same day (2026-09-02).** Jim: worried that an
  email recipient clicking an old Request Response link after the WYP user
  deleted the underlying Request — via a Contact deletion cascade
  (2026-09-01) or Archive's own standalone Delete (2026-08-15) — has no way
  to know the sender caused the dead link, and could read it as the app
  being unreliable instead. Confirmed both deletion paths hard-delete the
  `requests` row outright, so `link_token_hash` is gone with it —
  `get_request_by_token` genuinely cannot tell "a real Request the sender
  removed" apart from "a malformed or never-valid token," both hit the same
  not-found branch. Recommended against a tombstone row to make that
  distinction real (would reopen the 2026-09-01 hard-delete-for-privacy
  decision for a wording problem); Jim agreed, scope stayed to copy only.
  Migration 049 changes the function's one generic exception message from
  "This link is no longer valid." to "This link is no longer active. The
  sender has removed the Request it pointed to." — still applies uniformly
  to every failure branch (never-existed, expired, revoked, deleted).
  `RequestResponseForm.tsx`'s two matching fallback strings (network-level
  failure with no message) updated to match in the same commit.
  `get_received_request`'s own "Request not found." message (the
  signed-in-recipient Detail-URL path, not a durable mailed link) was
  deliberately left unchanged — a different scenario than the one Jim
  described. **Accepted, flagged tradeoff**: the new wording is technically
  inaccurate for the rare case of a link that was truly never valid (a
  mistyped or truncated URL) — it will still say "the sender has removed"
  something that was never there. `npx tsc --noEmit`/`npm run lint` clean.
- **Archive: "select/deselect all" master checkbox (2026-09-02).** Jim,
  testing a 23-item Sent Requests Delete list: add an "all" checkbox at the
  top of the checkbox column. `ArchiveForm.tsx`'s header row previously
  used `.archspacer` — an inert 18px placeholder just to keep the
  To/Date/Due/Done labels aligned with the checkbox column below — replaced
  with a real `.archcheck` input (same class every row checkbox already
  uses) driven by a new `allChecked` derived value and a new
  `toggleAllChecked(checked)` handler that adds/removes every currently
  *displayed* row's id (`sortedMatches`, not the full unfiltered `matches`)
  from `deselected[currentType]` in one `setDeselected` call, matching
  every other control on this screen's own scoping. `.archspacer` is now
  unused in `ArchiveForm.tsx` but left in `globals.css` — still read by
  `design/screens/WYP_archive_palette1.html`'s own self-contained styles;
  no mockup update made for this change, flagged rather than silently
  skipped. `npx tsc --noEmit`/`npm run lint` clean.
- **Archive: column-header alignment fix, same-day follow-up (2026-09-02).**
  Jim, from a screenshot: the new master checkbox sat right of the row
  checkboxes below it, and the To/Date/Due/Done labels were themselves
  shifted right of the data columns they head. Two independent mismatches —
  the header's `.archrow` sat inside a div padded `var(--pad)` (14px) vs.
  each data row's own `.row` padding (6px), offsetting the checkbox; and
  `.colbar`'s own built-in 6px left/right padding vs. `.r1`/`.trd`'s none,
  offsetting the labels even once the wrapper padding matched. New
  `.archcolhead` class replaces the inline wrapper padding (now 6px, matching
  `.row`) and zeroes `.colbar`'s own left/right padding for this one header
  instance only — the shared `.colbar` class itself is untouched, so Main
  Screen's identical header-over-`.r1` pairing (no checkbox, already relies
  on `.colbar`'s and `.row`'s paddings being equal) is unaffected. `npx tsc
  --noEmit`/`npm run lint` clean.
- **ToDos colbar "Date" header right-aligned to stop overlapping "Category"
  on phone (2026-09-02).** Jim, phone-only, ToDos only (confirmed not an
  issue for Sent): when Private Category is shown and either Priority or
  Category is the active sort column, that ColSort button's highlighted
  `.pill` grows wide enough to run into "Date" beside it. Added
  `.colbar.dcols .c-dt { text-align: right; }`, scoped to the ToDos colbar
  only — right-aligns "Date" within its fixed 58px column, opening
  breathing room on the side Category grows into. The date values in the
  rows below (`.trd .dt`) are untouched, still centered — only the header
  moves. Applies to both Main Screen's and Archive's ToDos lists, since
  both share the identical `.colbar.dcols` markup. `npx tsc --noEmit`/`npm
  run lint` clean.
- **Privacy page scroll fix; ToDos Date-header alignment narrowed to
  Category-shown only; Archive "To"/"From"/"Priority" breathing room
  (2026-09-02, same-day follow-ups).** Three corrections/completions from
  Jim in one message. (1) `/privacy` used to scroll its header/band/Close
  button away with the rest of the page — reaching Close required
  scrolling all the way back up. `app/privacy/page.tsx`/`privacy.css`
  reproduce this app's own fixed-header/scrolling-body pattern (`.scroll`,
  globals.css) at Privacy's own wider scale: `.wyp-privacy` is now a
  `100vh`/`100dvh` flex column, and a new `.privacy-scroll` div (wrapping
  `<main>`+`<footer>`) is the one region that actually scrolls. (2) The
  bullet directly above was too broad — right-aligning ToDos' "Date" header
  should only happen when Private Category is actually shown, since
  Category is what grows wide enough to cause the overlap in the first
  place; with Category off, nudging "Date" was an unexplained shift with
  no visible cause. Both `MainScreen.tsx`'s and `ArchiveForm.tsx`'s ToDos
  colbar `className` gained a new conditional `cat` modifier alongside the
  existing `wide` one, and the CSS narrowed from `.colbar.dcols .c-dt` to
  `.colbar.dcols.cat .c-dt`. (3) A real side effect of the Archive
  header-alignment fix two bullets up: zeroing `.colbar`'s own left/right
  padding correctly aligned Date/Due/Done with the data rows below, but
  left "To"/"From"/"Priority" (the leftmost label) jammed flush against
  the blue band's own left edge, with no breathing room at all — Jim's own
  wording asked for "one or two nonbreaking spaces in front of it."
  Implemented instead as a scoped CSS inset, `.archcolhead .colbar
  .namecell { padding-left: 6px; }` — targets just the leftmost grid
  cell's wrapper rather than `.colbar` itself, so it doesn't re-shift the
  Date/Due/Done columns the way padding `.colbar` again would; a
  deliberate substitution for the literal nbsp request, flagged as an
  engineering-judgment call rather than assumed uncontroversial. `npx tsc
  --noEmit`/`npm run lint` clean across all three. No mockup changes.
- **Same-day follow-up: fixed a real color-collision bug the `cat` modifier
  class introduced (2026-09-02).** Jim, from a screenshot: every ToDos
  column heading (Priority/Category/Date/Due/Done) rendered dark instead of
  white. `cat` collided with a pre-existing, unrelated `.cat` class
  (`font-weight: 700; color: var(--ink)`, a ToDo row's own Category text
  span) — applied directly to the colbar `<div>`, `.cat`'s color rule and
  `.colbar`'s own `color: #fff` sat at equal specificity, and `.cat`'s later
  source position won, exactly the same collision shape as the `.tdd`/
  `.dcols` bug fixed 2026-08-17. Renamed the modifier `cat` -> `catcol`
  everywhere (`MainScreen.tsx`, `ArchiveForm.tsx`, `globals.css`'s
  `.colbar.dcols.catcol .c-dt` selector). `npx tsc --noEmit`/`npm run lint`
  clean.
- **Category column heading recolored white, not greyed (2026-09-02).** Jim:
  the sortable "Category" heading (Main Screen ToDos, and the same pattern
  on Sent, and on Archive) read as greyed text against the blue band —
  wrong now, since this app's own convention is to grey a column heading
  only when it's genuinely non-interactive/disabled (the "Description"
  label, or "Done" while Open/Overdue is selected), and Category is always
  a real, sortable column. Root cause: the 4 live Category `ColSort` call
  sites (`MainScreen.tsx`'s and `ArchiveForm.tsx`'s Sent/ToDos colbars) all
  reused `.c-desc` — the plain-label class, whose `opacity: .55` was never
  meant for an interactive column. New `.c-cat` class (`globals.css`, same
  layout rules, no opacity override) swapped in at those 4 sites; the
  genuinely non-interactive `.c-desc` usages (Description labels on the
  Detail/Create screens, and the print reports' own static Category
  headings) are unaffected — not part of Jim's report. `npx tsc --noEmit`/
  `npm run lint` clean.
- **Send/Save button gated on Dialog/Attachments too (`contentChanged`);
  migration 050 fixes a real error answering a Question from Response
  Detail — migration CONFIRMED RUN by the owner, 2026-09-02.** Jim,
  three screenshots: the Send/Save button on Request Detail/Response
  Detail/ToDo Detail stayed disabled after adding a Dialog entry or an
  Attachment, only enabling once a text/date field was also touched — the
  same-day `hasChanges` dirty-check batch (#611) had reused the existing
  `hasChanges` snapshot to gate the button, but that snapshot was
  deliberately built 2026-08-20 to exclude Dialog/Attachments (which
  already save independently), for the Close/Cancel *label* only — never
  meant to gate the button itself. Fixed with a second, separate
  `contentChanged` boolean per screen, set by a successful Dialog-modal
  save and by a new `onContentChange` callback prop on `AttachmentsPanel`
  (fired on upload/Location-add/delete success, deliberately not by the
  Repeat-carry toggle); the button's `disabled` is now `saving/sending ||
  (!hasChanges && !contentChanged)`, Close/Cancel's own label logic
  untouched. Separately, Jim also hit a real SQL error answering a
  Question on Response Detail ("column 'subject_id' is of type uuid but
  expression is of type bigint") — the identical uuid/bigint `events`
  logging bug migration 010 already fixed once in `add_dialog_by_token`
  (2026-08-10), never ported into its sibling `add_dialog_as_recipient`
  when that was written a day later (migration 012). **Migration 050**
  (`docs/Week6 - SQL history.txt`, confirmed run by the owner 2026-09-02)
  applies the same fix: logs the Request's own uuid as `subject_id`, not
  the new dialog row's bigint id — the Answer error is now fixed in
  production. `npx tsc --noEmit`/`npm run lint` clean for the
  `contentChanged` batch. No mockup changes. See the decisions log's
  2026-09-02 entry for the full write-up.
- **Change-notification "UPDATED:" emails, both directions — built end to
  end, no migration needed (2026-09-02, same-day follow-up).** Jim, with his
  own mocked-up email screenshot: "I think all changes warrant an email to
  the other party... We don't currently need an option not to send an
  email." Makes Request Detail's own long-standing `.noticeband` claim ("The
  Request Recipient is notified of changes.") actually true for the first
  time — confirmed no change-triggered email existed anywhere before this.
  Owner edits (Request Detail) -> notify Recipient, via a new
  `send-request-update` route (forwarded-JWT posture, mirrors
  `send-request/route.ts`) and the *same* `buildRequestEmailHtml`/`Text`
  templates the Initial Request/Reminder emails already use, now accepting
  an optional `changedFields` that renders a white "have changed: **X**,
  **Y**." box directly above the existing button. Recipient edits (Response
  Detail, signed in, or Request Response, anonymous) -> notify the
  owner/Requestor, via a new, deliberately separate `buildOwnerUpdateEmailSubject/
  Html/Text` template pair (no "from `<name>`... mark as completed" framing,
  no `/r/[token]` link — links straight to the owner's own `/requests/[id]`
  instead) and a new `send-request-update-to-owner` route, which genuinely
  needs service_role (the same justified exception already carved out for
  Attachments/cron) since it has to resolve another user's own account
  email via `auth.admin.getUserById` — gated by verifying the caller's
  permission first, through the existing `get_request_by_token`/
  `get_received_request` RPCs, before service_role is ever touched. New
  exported `CHANGED_FIELD_LABELS` (Due Date, Due Time, Description,
  Category, Done Date, Done Time, Dialog, Attachments) and
  `sanitizeChangedFields()` allow-list validator — the changed-field list is
  the one thing these routes trust from the client by necessity (the server
  can't reconstruct "what just changed" from the row's current state
  alone), sanitized before it can reach a third party's inbox.
  **Deliberately excludes the three Reminders-until-Done checkboxes and
  Repeat** — neither was in Jim's own mockup/message, both read as internal
  sender preference rather than something worth telling the other party;
  flagged as a scoping call, easy to extend later. `RequestDetailForm.tsx`,
  `ResponseDetailForm.tsx`, and `RequestResponseForm.tsx` each gained
  `computeChangedFieldLabels()` (diffing the live form against the same
  load-time snapshot each screen's own dirty-check already maintains, or a
  new one built for this purpose on Request Response, which never had one)
  plus `dialogChanged`/`attachmentsChanged`, split out of the same-day
  `contentChanged` flag at its identical two call sites. Every send is
  fire-and-forget, called only after the underlying Save/Send RPC already
  succeeded. `npx tsc --noEmit`/`npm run lint` clean. No mockup changes. See
  the decisions log's 2026-09-02 entry for the full write-up.
- **Singular/plural fix on the change-notification email; UTC-vs-local date
  bug fixed on Dialog/created_at display (2026-09-03, no migration).** Jim:
  the "have changed" sentence needed to read "has changed: Due Date." for a
  single field, not always plural — new shared `changedFieldsSentence()`
  helper in `app/src/lib/email.ts`, used by both the HTML box and the two
  plain-text builders. Separately, Jim reported Dialog entries showing
  tomorrow's date in the evening ("Dialog entries are now being dated
  9/3/26. Am I set up for a wrong time zone?") — root cause was `formatMDY()`
  (built for date-only columns, reads the date via `value.slice(0, 10)`)
  being reused on genuine `timestamptz` columns (`dialog.created_at`,
  `requests.created_at`), where slicing an ISO string reads its **UTC**
  calendar date rather than the viewer's own local one — wrong for any
  negative-UTC-offset zone once the timestamp has crossed UTC midnight but
  not yet local midnight. Fixed with a second helper,
  `formatMDYFromTimestamp()` (built from `new Date(value).getFullYear()/
  getMonth()/getDate()`, real local-time getters), repointed at every
  `created_at` display across `RequestDetailForm.tsx`,
  `RequestResponseForm.tsx`, `ResponseDetailForm.tsx`, `TodoDetailForm.tsx`,
  `MainScreen.tsx` (6 sites), and `ArchiveForm.tsx` (3 sites) — 13 sites
  total. `formatMDY()` itself is unchanged and still correct for genuine
  date-only columns (`due_date`/`done_date`). Jim's separate report that
  "changes are not creating emails for Dialog or Description" turned out to
  be Gmail spam filtering on a still-reputation-building sending domain, not
  a code issue — confirmed via Vercel production log inspection (clean 200
  responses, no runtime errors) and Jim's own follow-up. `npx tsc --noEmit`/
  `npm run lint` clean. See the decisions log's 2026-09-03 entry.
- **Help-chip topic screens built — Getting Started / Creating a Request /
  Responding to a Request / new ToDo Features (2026-09-03, §6.46 PROPOSED,
  no mockup, no migration).** Jim: "an introduction for Private Testing
  participants which gives them a quick look at what is available with
  WYP — something focused on how to be more efficient... one or several
  HTML pages under the Help chip would be ideal." Confirmed scope: "The
  three topics work, and add a ToDo features item." Four new routes
  (`app/help/getting-started`, `.../creating-a-request`,
  `.../responding-to-a-request`, `.../todo-features`), each `RequireAuth`-
  wrapped (reached only from the signed-in Main Screen's Housekeeping Help
  tab, unlike `/privacy`). New shared `HelpTopicShell.tsx`
  (`app/components/help/`) reuses the app's own `.frame-none`/`.app`/`.band`/
  `.scroll` in-app screen shell, not `/privacy`'s wide reading-width layout —
  this content lives inside the authenticated mobile UI, not a signed-out
  external context. Each topic is prose-first with one schematic-SVG "sample
  screen," hand-built from the app's own `:root` design tokens (brand blue,
  ink, row tint, alert red) rather than a real screenshot — no headless
  browser is reachable from this session to capture the live app, and a
  labeled schematic can call out just the feature being discussed. Content
  was checked against the app's actual current entitlements rather than
  assumed — Attachments and Repeat are described as free-tier-available
  with caps (100 MB / 5 occurrences), not Subscriber-exclusive, matching the
  2026-08-27 free-tier expansion. New `.help`/`.help-shot`/`.help-next` CSS
  reuses existing global components (`.panel` for the sample-image frame)
  rather than inventing new ones. `MainScreen.tsx`'s three placeholder
  Help-tab rows ("— placeholder, no video linked yet") now `router.push` to
  their real routes, same onClick/onKeyDown pattern the Tasks tab's own rows
  already use; a fourth "ToDo Features" row was added the same way. `npx
  tsc --noEmit`/`npm run lint` clean. See the decisions log's 2026-09-03
  entry for the full write-up.
- **Install Housekeeping row extended: Apple/Safari guidance, platform-
  sensed Homepage/Desktop naming (2026-09-03, no mockup, no migration).**
  Jim: extend the existing Chromium-only install row (`canInstall`/
  `promptInstall`, PWAProvider.tsx — no equivalent exists on Apple
  platforms, since Safari never fires `beforeinstallprompt`) to also guide
  iOS/iPadOS/macOS Safari users through their own real manual install step,
  and name the row "Homepage Icon Installation" or "Desktop Icon
  Installation" depending on the sensed OS. New `app/src/lib/platform.ts` —
  `isIOSDevice()`/`isMacOSDevice()`/`isSafariBrowser()`/`isAndroidDevice()`/
  `isMobileDevice()`/`isStandaloneDisplay()`, all client-only UA/media-query
  heuristics, none security-relevant (worst case is showing the wrong
  install copy, never a data-access decision). `MainScreen.tsx` gained
  `installGuidance` (`'none' | 'ios-safari' | 'ios-other' | 'mac-safari'`)
  and `installLabel` (`'Homepage' | 'Desktop'`), both computed once in a
  microtask-deferred mount effect (same `react-hooks/set-state-in-effect`-
  satisfying pattern as `CreateRequestForm.tsx`'s own `voiceSupported`).
  `isStandaloneDisplay()` wins outright and leaves `installGuidance` at
  `'none'` on every platform, so an already-installed visitor is never
  offered a second icon — the same guarantee the pre-existing `canInstall`
  behavior already gave on Chromium. The Apple-guidance row (shown only
  when `!canInstall && installGuidance !== 'none'`) opens a new `.scrim`/
  `.modal` (§6.12) instructions dialog instead of calling the
  Chromium-only `promptInstall()` — platform-specific copy for Safari on
  iOS (Share icon → Add to Home Screen → Add), a non-Safari iOS browser
  (explains only Safari can install there), and Safari on macOS (File menu
  → Add to Dock… → Add). Steps are plain bold-numbered `<p>` tags, not
  `<ol>`/`<li>` — no confirmed precedent that native list markers render
  under this app's Tailwind v4 preflight (only `.promo-features` uses a
  `<ul>`, and it explicitly resets `list-style` itself). `npx tsc
  --noEmit`/`npm run lint` clean. See the decisions log's 2026-09-03 entry
  for the full write-up.
- **Storage Management: view-by-name + a real forcing Download link
  (2026-09-04).** Jim, testing Storage Management the day it shipped:
  clicking "Download" opened .jpg/.pdf/.html attachments directly in the
  browser instead of saving them (.xlsx/.docx, which a browser can't render
  at all, correctly went to the Downloads folder either way), and separately
  asked for the attachment name itself to be clickable, matching
  AttachmentsPanel.tsx's own existing name-click "View" behavior elsewhere
  in the app. New `createAttachmentUrls()` in `app/api/attachments/
  _shared.ts` generates two signed Storage URLs per file from now on — the
  existing plain `url` (used for viewing: routed through `officeViewerUrl()`
  for Office-viewable types, a browser's own native rendering for everything
  else) and a new `download_url`, the same object with Supabase's own
  `download` option set, which sets a real `Content-Disposition: attachment`
  response header — the one thing that reliably overrides a browser's
  render-inline default regardless of file type or device (an anchor's own
  `download` attribute is silently ignored cross-origin, so that alone was
  never going to work against a Supabase Storage signed URL). Wired into
  `list/route.ts`, `owner-summary/route.ts`, and `upload/route.ts` (all
  three previously called `createSignedUrl` inline); `AttachmentRow`'s type
  in `app/src/lib/attachments.ts` gained the new field.
  `StorageManagementForm.tsx`'s `.aname` is now a real link (View, same
  `isOfficeViewable()`/`officeViewerUrl()` routing) and its "Download" link
  now points at `download_url` instead of the plain view URL. Not extended
  to `AttachmentsPanel.tsx` itself — that screen's one existing link was
  always meant as View, not Download, and Jim's report and question were
  both specifically about Storage Management's own separate Download
  control. `npx tsc --noEmit`/`npm run lint` clean.
- **"Can't view this type" dialog for attachments — isViewableInBrowser(),
  Storage Management + AttachmentsPanel.tsx (2026-09-04).** Jim, same-day
  follow-up on the view/download fix above: a .ics attachment downloaded
  instead of viewing (Outlook Web inconsistently intercepts it depending on
  the browser), and a .html attachment "viewed" by literally rendering as a
  page — neither is really "viewing an attachment," and both behaviors are
  entirely up to whatever the browser feels like doing with that content-type,
  not something WYP controls once a raw link is clicked. New
  `isViewableInBrowser()` (`app/src/lib/attachments.ts`) is a deliberate
  allowlist (images, PDF, `.txt`, plus every `isOfficeViewable()` type),
  not a blocklist of "known bad" extensions — a similarly bad type
  (`.json`, `.xml`, `.eml`, `.vcf`, etc.) is automatically caught the same
  way, no separate exception needed per type. Both `StorageManagementForm.tsx`
  and `AttachmentsPanel.tsx` now check it before turning a file name into a
  real "View" link (`<a>`); when false, the name becomes a `.linkbtn` button
  that opens a small `.scrim`/`.modal` (§6.12) dialog instead — "Can't view
  '‹name›'... This file type can't be viewed here — download it instead."
  — with Close and a real Download button pointing at `download_url` (the
  2026-09-04 view/download fix's own field). Confirmed both screens now
  behave identically, per Jim's own observation that "Both file types are
  handled in the Request attachments the same way when viewed." `npx tsc
  --noEmit`/`npm run lint` clean.
- **Same-day correction: Install row titles renamed "Add to Home Screen"/
  "Add to Desktop"; the "icon" detail moved into the note text
  (2026-09-03).** Jim, after his own follow-up research: his own naming
  suggestion above ("Homepage/Desktop Icon Installation") wasn't the
  platform-standard phrasing — "the explanatory wording you used was
  correct, but my suggested titles were not. We should use 'Add to Home
  Screen' or 'Add to Desktop' — and the descriptive text can add the
  'icon' detail." Both Housekeeping rows (the Chromium `canInstall` row and
  the Apple-guidance fallback row) and the Apple-guidance modal's own title
  now read `installLabel === 'Homepage' ? 'Add to Home Screen' : 'Add to
  Desktop'` instead of `{installLabel} Icon Installation`; the `.hknote`
  text is unchanged — it already said "add a Would You Please icon to your
  home screen/desktop," which is exactly where Jim wanted the icon detail
  to live. `installLabel`/`installGuidance` and every platform-sensing
  helper in `app/src/lib/platform.ts` are untouched — this was copy only.
  `npx tsc --noEmit`/`npm run lint` clean.

- **Storage Management is now live — migration 051 confirmed run by the
  owner, 2026-09-03 (§6.49 PROPOSED).** Jim: "storage management
  seems like a next step... And, create test data to allow testing (maybe
  set lower thresholds for test which get raised later?" Two design
  questions resolved via `AskUserQuestion` before building: a **testing-
  only per-account storage-cap override** (rather than temporarily lowering
  the real free-tier constant for everyone), and building the live screen
  in the same batch rather than seeding data first. `app/components/
  StorageManagementForm.tsx` (`/account/storage`) converts `design/screens/
  WYP_storage_maintenance_palette1.html` to live — see `design/README.md`'s
  own status-table row for the three deliberate departures from the mockup
  (no `.sortrow`/`.pill`/`.autonote`, reusing the app's ordinary `.chips`/
  `.chip.sel` toggle and dropping the auto-deletion note outright since no
  lapse-and-auto-delete job exists yet; no `.sumoffer` button, replaced by
  the same `.subbanner-row` every other screen already ends with; the
  confirm-Remove modal drops the mockup's own aspirational "the Request
  will show that an attachment was removed" sentence — no such audit trail
  exists, this is a genuine hard delete). Backed by a new owner-only
  `POST /api/attachments/owner-summary` route — the first attachments route
  to read across every Request/ToDo an owner has, rather than being scoped
  to one `requestId` like `list`/`upload`/`delete` — reusing
  `getOwnerStorageStatus()` (the same function `upload/route.ts`'s quota
  gate already calls) so the usage bar and the real enforcement can never
  disagree. Reachable from a new "Manage Storage" button in Account
  Options' Subscriber section and a new Main Screen Housekeeping row,
  following the same also-reachable-two-ways precedent Archive and Install
  already set. **Migration 051** adds `profiles.storage_limit_override_bytes`
  (nullable — null means "use the real tier-based cap," a non-null value
  replaces it outright for either tier) and `set_storage_limit_override
  (p_bytes)`, gated by the *same* `can_toggle_tier()` migration 035 already
  uses for the Subscribed? testing checkbox — reused rather than
  duplicated into a third parallel allowlist table, since both are the
  same shape of concern: a self-service bypass of a real business rule,
  meant only for the sole account-holder testing this app before real
  users exist, never meant to survive into a multi-user launch unexamined
  (same posture as migration 024's own tier grant, which migration 035
  already had to revoke once). `getOwnerStorageStatus()` and
  `cron/tick/route.ts`'s own Phase E Repeat carry-forward safety net both
  read the override the same way the upload route's quota check now does.
  New "Test Storage Cap (MB, testing only)" control added to Account
  Options, sharing the existing Subscribed? checkbox's `canToggleTier`
  gate. `docs/seed-test-attachments.mjs` — a real, runnable Node script
  (not a SQL history block, since Storage objects need actual bytes
  uploaded through the Storage API, which plain SQL can't do) that uploads
  a few small real files onto Jim's own existing Requests/ToDos via
  service_role, sized to matter against a small Test Storage Cap. This
  sandbox has no network route to Jim's live Supabase project, so — like
  every other seed script in this project's history — it's written for Jim
  to run himself (`node --env-file=.env.local docs/seed-test-attachments.mjs`
  from the repo root), not executed here. `npx tsc --noEmit`/`npm run lint`
  clean for every file this batch touched. No mockup was changed. See the
  decisions log's 2026-09-03 entry for the full write-up.

- **Help topic wording tweaks; Send/Save label on the two recipient-facing
  Response screens when only Reminders changed (2026-09-04).** Jim sent
  exact revised wording for four paragraphs across the Help topics — see
  `RespondingRequestHelp.tsx` ("Turning Reminders Off," "Already Have an
  Account?"), `GettingStartedHelp.tsx` ("Your Main Screen at a Glance"'s
  second paragraph, plus the "Add to Home Screen or Desktop" efficiency-tip
  bullet, retitled from "Install the icon" to match the row names
  themselves), `CreatingRequestHelp.tsx` ("Repeating Requests," which now
  says "up to 5 of the Requests and ToDos" rather than "up to 5 times"),
  and `TodoFeaturesHelp.tsx` ("Simple by Default," dropping a trailing
  clause, and "Reminders and Repeat for ToDos," same "5 of the Requests and
  ToDos" correction) — applied verbatim, no paraphrasing. Jim's message
  also carried a bracketed implementation note, `[If only Reminders change,
  Send button should read Save.]`, addressed to me rather than page copy —
  confirmed afterward (Jim asked directly) that this bracket text was never
  written into any file; it was correctly treated as an instruction, not
  content. Built as a new `remindersOnlyChanged` derived value on both
  recipient-facing Response screens: `ResponseDetailForm.tsx` (signed-in
  recipient) computes it from the existing `hasChanges`/`contentChanged`
  dirty-check pair, true when `hasChanges` is set but Done Date/Time are
  unchanged and no Dialog/Attachment was touched — meaning the only edit
  was one of the three Reminder checkboxes — and the band button's label
  becomes `remindersOnlyChanged ? 'Save' : 'Send'` (kept inside the
  existing `disabled` expression, which is unchanged). `RequestResponseForm.tsx`
  (the anonymous `/r/[token]` path) had no such dirty-check at all before
  this — its own `initialFormRef` previously snapshotted only
  `{doneDate, doneTime}` for `computeChangedFieldLabels()`'s sake; extended
  to also snapshot the three reminder booleans at load time, purely to
  derive a local `remindersOnlyChanged` (using the existing
  `dialogChanged`/`attachmentsChanged` one-way flags for the "nothing else
  changed" check) — `computeChangedFieldLabels()` itself is untouched, so
  the owner-facing change-notification email still never mentions Reminder
  toggles, per its own 2026-09-02 scoping. This screen's Send button stays
  always-enabled as before (2026-08-20's own removal of any
  `disabled`-by-dirty-check precedent here is unchanged) — only the label
  swaps. `npx tsc --noEmit`/`npm run lint` clean. No mockup changes — none
  of the four Help topics or the two Response screens have static-HTML
  counterparts with this logic to update.

- **Migrations 034, 041, 044, and 048 all confirmed run — 2026-09-04, via a
  direct `information_schema`/`pg_catalog` check, not the SQL Editor
  History view.** All four had sat flagged "DRAFTED, NOT YET CONFIRMED
  RUN" in their own entries above with no later "confirmed run" follow-up
  ever recorded — a real documentation gap, not a known outage; Jim had
  been testing the features built on top of all four without incident, but
  asked to verify rather than assume, especially once Supabase's own SQL
  Editor History view turned out to be silently truncating (reported
  showing 1,600 lines, had previously shown over 3,000), making it
  unusable as a source of truth here. New `docs/verify-migrations-034-041-
  044-048.sql` — a real, runnable diagnostic script (same "written for Jim
  to run himself" posture as `docs/seed-test-attachments.mjs`, since this
  sandbox has no network route to his live Supabase project) checking: the
  `contacts.phone_ext` column and its `authenticated` UPDATE grant (034);
  `profiles.todo_reminders_enabled` and its grant (041); all 8 new
  `profiles` columns from the Account Options restructure plus their
  grants, confirmation the old shared `reminder_default_day_before/day_of/
  day_after` trio was actually dropped (not just superseded), and that
  `get_request_by_token`/`get_received_request` were updated to return
  `owner_request_reminders_enabled` (044, checked via `pg_get_functiondef`
  against each function's own source rather than guessed at); and a
  data-level check that no `attachments` row still sits at the retired
  `kind = 'reference'` (048 — flagged in the script's own comment as a
  weaker signal, since it also reads OK if no ToDo Locations ever existed
  to convert). **Jim ran it and every one of the 21 checks came back
  OK.** All four migrations, including their full column/grant/function
  surface, are confirmed live in production — nothing further to do here.

- **Storage-limit messages now point to Subscription Features and Options
  (2026-09-04), no migration.** Jim, after testing the Test Storage Cap
  override end to end: the upload route's over-cap error (`app/api/
  attachments/upload/route.ts`, `error: 'storage_limit'`) now ends with "
  Additional storage is available, see Subscription Features and Options
  below." — shown verbatim by `AttachmentsPanel.tsx` wherever an upload is
  refused for exceeding the account's storage allowance, on every screen
  that panel appears on. The identical sentence was also appended to
  Storage Management's own always-shown `.sumnote` (`StorageManagementForm.tsx`,
  under the usage bar). Both references to "below" are accurate on every
  screen involved: all of them already end with the `.subbanner-row`'s
  "Subscription Features and Options" button (2026-09-02 batch). `npx tsc
  --noEmit`/`npm run lint` clean.
- **Calendar View's Week/Day time-slot range now auto-fits instead of
  showing all 24 hours (2026-09-24, `app/components/CalendarView.tsx`).**
  Jim: empty hours are dead weight since a slot can't be clicked to create
  anything. FullCalendar's time grid needs one continuous hour range, so a
  sparse "only the hours with an event" grid isn't buildable there — agreed
  instead (`AskUserQuestion`) on a default 06:00–18:00 window that widens
  only as far as needed to include a real event falling earlier or later.
  `slotMinTime`/`slotMaxTime` are computed from `filteredItems`, narrowed to
  whatever `datesSet` reports as the currently visible range, so the window
  re-tightens per Day/Week as you navigate rather than staying pinned to the
  widest range across every loaded item. Month view is unaffected — it
  never reads these props. `npx tsc --noEmit`/`npm run lint` clean. Note:
  Calendar View itself (built 2026-09-16, see `docs/WYP_Calendar_View_Plan.md`)
  has no earlier entry in this file — this is its first, flagged as a
  pre-existing documentation gap rather than silently left that way.
- **Receipt Confirmation for Requests — migration 069, built end to end
  (2026-09-24), confirmed run by Jim 2026-09-25.** Jim's own PDF spec ("WYP Receipt
  Confirmation for Requests"), with two 14x14 PNG icon references (outline
  check = awaiting, filled check = confirmed) — redrawn as inline SVG
  matching `DialogIcon`/`AttachmentIcon`'s own `currentColor` convention
  rather than embedded directly, same as every other icon conversion in
  this app. `profiles.offer_receipt_confirmation` (Account Options, Create
  Request section, off by default) gates whether Create Request shows its
  own per-item `requests.receipt_confirmation_requested` checkbox at all —
  written once at Send, never editable afterward, matching the spec's own
  scope (no mockup shows this anywhere but Create Request). When set, the
  Initial Request/Day-before/Day-of Reminder/change-notification emails
  (every email built from `buildRequestEmailHtml`/`Text`) all gain a second
  "Click to confirm receipt" button, first/left of the usual "Click to
  respond..." button, linking to `/r/[token]?confirm=1`. `get_request_by_token`
  now takes an added `p_confirm_receipt` parameter and, as a side effect of
  that same read call, sets `receipt_confirmed_at` — the owner's own explicit
  requirement that "the user should not need to additionally click the Send
  button": `RequestResponseForm.tsx` seeds its dirty-gating snapshot the
  moment receipt is confirmed (same mechanism already used for "arrived
  already Done"), so Send starts disabled until a real further edit, and a
  new `.noticeband` reads "Receipt confirmed. Make other changes if desired,
  and then Send." **Two scoping questions, not in Jim's own spec, resolved
  via `AskUserQuestion` before building**: Response Detail (the signed-in
  recipient's own view, never reached via the emailed link) and Request
  Detail (the owner's own screen, which the spec never draws this on at all)
  both get a read-only `.metarow` status line ("Awaiting confirmation" /
  "Confirmed on ‹date›") rather than either an active control or nothing —
  the actual confirming action stays exclusive to the emailed
  `/r/[token]?confirm=1` link. **Response Detail's own read-only choice was
  superseded the next day — see migration 070 below.** Sent list icon (Main
  Screen and, for
  consistency with the existing Dialog/Attachment icon precedent, Archive
  too) is first/left of Dialog/Attachments per the spec's own instruction;
  both screens' print reports gained a matching "Receipt Confirmation: ..."
  line, reusing the existing `.prepeat`/`.prepeathead` shape rather than a
  near-duplicate class. `get_request_by_token` needed a real drop-then-
  recreate (a new input parameter changes its signature, which
  `create or replace` can't apply — the same lesson this file's RETURNS
  TABLE precedents already established, here for input arity instead of
  output shape); `get_received_request` needed only a plain
  `create or replace` (no signature change). No column-level grant needed
  on the two new `requests` columns (that table uses a blanket table-level
  grant, unlike `profiles`' own per-column convention) —
  `offer_receipt_confirmation` on `profiles` does need one, matching every
  other Account Options toggle. `npx tsc --noEmit`/`npm run lint`/`npm run
  build` all clean. No mockup updated — this feature has none beyond Jim's
  own PDF reference. Confirmed run by Jim 2026-09-25.
- **Receipt Confirmation, signed-in recipient path — migration 070,
  confirmed run by Jim 2026-09-25, right after migration 069 (2026-09-25).**
  Jim, asked directly what's available for Receipt Confirmation on the
  Received side: "one 'selling argument' for the app is the ability to work
  in the received list for incoming requests — so, I think we have to add an
  ability to confirm receipt on the Response Detail... it could be a
  checkbox similar to the Create Request with different wording, e.g. 'Check
  and Save for Receipt Confirmation' or 'Receipt Confirmed' for that
  status." Supersedes the read-only-status-only decision for Response
  Detail from the day before — `ResponseDetailForm.tsx` now has a real
  `.checkrow`, Jim's own two wordings verbatim: unchecked/editable "Check
  and Save for Receipt Confirmation" before confirmation, checked/disabled
  "Receipt Confirmed" (with a "Confirmed on ‹date›" note) once it is —
  permanently locked once true, same one-way behavior as the anonymous
  `/r/[token]` flow, no un-confirm path either way. Folds into this screen's
  existing dirty-gating (`hasChanges`/`remindersOnlyChanged`): checking the
  box alone (nothing else touched) reads "Save," matching Jim's own "Check
  and Save" phrasing. `set_response_done_as_recipient` needed the same
  drop-then-recreate treatment as `get_request_by_token` (a new parameter,
  `p_confirm_receipt boolean default false`) — only ever moves
  `receipt_confirmed_at` from null to `now()`, mirroring migration 069's own
  idempotent side effect. **Confirmed unchanged: Archive** — Jim: "There
  should be nothing available related to Archive," and Archive's own
  Received rows never selected or rendered anything for this feature in the
  first place, so no code change was needed there. `RequestResponseForm.tsx`
  (the anonymous mailed-link path) is untouched — its existing
  `?confirm=1` auto-confirm flow already covers that path. `npx tsc
  --noEmit`/`npm run lint` clean. No mockup — same as migration 069, nothing
  beyond Jim's own PDF reference exists to update.
- **Receipt Confirmation icons recolored (red/grey) after two rejected
  geometric drafts; icon extended to Requests Received — migration 071
  confirmed run by Jim, 2026-09-25.** Two separate follow-ups in
  one message, plus a same-day course correction on the first.
  (1) Jim: the awaiting/confirmed icons (originally identical checkmark
  path, differing only in `strokeWidth`) "not quickly visually
  distinguishable... unless they are next to each other. I prefer an
  outlined check mark for the awaiting version." First draft — a thin
  Material Design "check" glyph, hollow (`fill="none"`, thin stroke) for
  awaiting vs. solid-filled for confirmed — was placed in
  `docs/check_awaiting.svg`/`docs/check_confirmed.svg` for review, not yet
  wired into the app. Jim's own follow-up rejected it: too thin to read at
  this app's ~14-15px icon size, and thinner-looking overall than the
  original PNG reference he'd supplied for "confirmed." He then proposed a
  third approach, adopted outright: keep the one bold checkmark
  shape/thickness this icon has used since it first shipped (no legibility
  risk — proven at this size already) and distinguish the two states by
  color instead — Awaiting hardcoded to `var(--alert-red)` ("Awaiting
  deserves a red highlighting"), Confirmed left on `currentColor`
  (`--icon-grey`, matching Dialog/Attachments — a confirmed item needs no
  attention). `MainScreen.tsx`'s and `ArchiveForm.tsx`'s
  `ReceiptAwaitingIcon`/`ReceiptConfirmedIcon` both updated; the two
  `docs/check_*.svg` review files updated to match the final direction, not
  left showing the rejected hollow-outline draft. (2)
  Jim, a real (not draft) instruction: "since the dialog and attachments
  icons are shown, the confirmed icons should be shown in the Requests
  Received list" — extended to *both* awaiting and confirmed (not
  confirmed-only, despite his own shorthand), matching Sent's own
  treatment, since an unconfirmed item needs an icon too. **Migration 071**
  adds `receipt_confirmation_requested`/`receipt_confirmed_at` to
  `get_received_requests()` — `RETURNS TABLE`, so the migration-017/021/
  027/040/069 drop-then-recreate precedent applies again. `MainScreen.tsx`'s
  `ReceivedRow` and `ArchiveForm.tsx`'s `ReceivedCandidate`/shared `Row`
  both gained the two fields (Archive's Received branch previously
  hardcoded `false`/`null`, now reads the real values); the icon-render
  gate in `ArchiveForm.tsx` dropped its old `currentType === 'sent' &&`
  restriction, matching Dialog/Attachments' own always-shown-on-both
  treatment right beside it. Both screens' Received print reports also
  gained the matching "Receipt Confirmation: ..." line, via the same shared
  `PrintReceiptConfirmationLine` component Sent already uses. **Archive's
  own confirm *action* is still unavailable** — unchanged from the day
  before ("There should be nothing available related to Archive") — this
  batch only extends the read-only icon/print display, never a control.
  `npx tsc --noEmit`/`npm run lint`/`npm run build` all clean.
- **Three fixes from real use — Response Detail's Receipt Confirmation
  becomes automatic (migration 072, confirmed run by Jim 2026-09-25); email
  button spacing; Copy to Create ToDo alignment (2026-09-25).** (1) Jim,
  after actually using the feature: "the behavior of the 'receipt
  confirmation' when a Request Response is opened should be the same if a
  user opened a Response Detail from within the app. In both cases,
  'looking' at the Request is a receipt confirmation" — supersedes
  migration 070's checkbox outright, which is removed from
  `ResponseDetailForm.tsx` entirely, along with its own wording bug Jim
  separately caught ("Check and Save" implied a Save button that doesn't
  exist on this screen — moot now). **Migration 072** makes
  `get_received_request()` confirm receipt as an unconditional side effect
  of every read — no new parameter needed (unlike `get_request_by_token`'s
  own `p_confirm_receipt`, migration 069), since there's no mailed-link-
  vs-not distinction to gate on here; every call already is a signed-in
  recipient looking at their own item. `ResponseDetailForm.tsx` now shows
  the identical `.noticeband` `RequestResponseForm.tsx` already has —
  "Receipt confirmed. Make other changes if desired, and then Send." —
  and no longer passes `p_confirm_receipt` to `set_response_done_as_
  recipient` at all; that parameter is left in the schema unused, per this
  file's own established practice of not dropping structure the app stops
  calling into. (2) Jim: the email's two CTA buttons (Receipt Confirmation
  + the usual "Click to respond...") "need a small margin or padding on
  the top and/or bottom. When viewed on a phone, they wrap and vertically
  run together." `emailButtonRaw` (`app/src/lib/email.ts`) gained
  `margin:4px 8px 4px 0` on every button it renders — fixes the vertical
  gap on wrap and makes the Receipt Confirmation button's old manual
  10px horizontal spacer span redundant (removed). (3) Jim: "the 'Copy to
  create ToDo' button on the Response Detail screen is adjacent to the
  right margin... instead of matching the normal spacing of other
  buttons — this is the only such button alignment issue I saw." Root
  cause: `ConversionBanner`'s own `.fieldact` row has no horizontal padding
  of its own, relying entirely on an ancestor's inset — `RequestDetailForm.tsx`'s
  `<form className="form">` supplies that (`.form`'s own `padding: 14px
  var(--pad) 6px`), but `ResponseDetailForm.tsx`'s `<form>` has no such
  class (every other control on that screen gets its own inline
  `style={{ padding: '0 var(--pad)' }}` instead, the established
  convention there) — `ConversionBanner` was the one control on this
  screen that never got wrapped that way. Fixed by wrapping it in the same
  padding style every sibling element already uses, rather than adding
  `.form`'s own background/padding to the whole `<form>` (a bigger,
  unrequested visual change). `npx tsc --noEmit`/`npm run lint`/`npm run
  build` all clean.
- **Reminder-family email rewrite — manual Send Reminder always sent
  Overdue-styled email regardless of actual state; new 3-way message spec
  (2026-09-25, no migration).** Jim, with a PDF spec and a screenshot: the
  manual "Send Reminder" button sent "OVERDUE: ... has passed" for a
  Request due four days out and still awaiting Receipt Confirmation — a
  real bug, confirmed via `AskUserQuestion`. Root cause:
  `app/api/email/send-reminder/route.ts` always used
  `buildOverdueRecipientEmailHtml/Text`, with no check of the Request's
  actual Due-Date/Receipt-Confirmation state at all — the button can be
  clicked any time (`always_show_send_reminder`, migration 044, shows it
  even when not overdue). Replaced with a proper 3-state classification,
  exactly matching Jim's own spec (priority order): **awaiting_confirmation**
  (still awaiting Receipt Confirmation, regardless of before/after Due
  Date) → subject "REMINDER", "This is a reminder to confirm receipt of
  this Request by clicking the button below. The Due Date is …", plus the
  Receipt Confirmation button; **before_due** → subject "REMINDER", "This
  is a reminder for the Request described below with a Due Date of …", no
  extra button; **after_due** → subject "OVERDUE", "The Due Date for this
  Request has passed (…) and it has not been reported as Done.", no extra
  button (this branch is the old Overdue wording, now correctly gated to
  only fire when genuinely overdue, and with a stray "/Time" conditional
  Jim's own literal text never had now removed). New shared
  `buildReminderNoticeSubject/Html/Text` (`app/src/lib/email.ts`) replace
  the old single-purpose `buildOverdueRecipientEmailSubject/Html/Text`
  outright — no other caller existed. **Scope, confirmed via two rounds of
  `AskUserQuestion`**: applies fully (all 3 states) to the manual Send
  Reminder button and the automatic Day-after cron send (`cron/tick/
  route.ts` Phase B, which already only fires once genuinely overdue but
  never checked for a still-outstanding Receipt Confirmation override);
  the automatic Day-before/Day-of cron sends (Phases A1/A1b) keep their
  own existing detailed body (CTA button, full Description, reminder-
  schedule sentence) and "REMINDER"/"DUE TODAY" subjects for the ordinary
  case, switching to the new terse `awaiting_confirmation` wording only
  when Receipt Confirmation is still outstanding for that send. The manual
  route needed a real Due-Date-passed check it never had before —
  `hasLocalDateTimePassed` (`app/src/lib/cronTime.ts`, previously only
  imported by the cron route, now also used here), zoned to the
  Recipient's own `contacts.time_zone` falling back to the owner's
  `profiles.time_zone`, same fallback chain Phase A1/B already use.
  **Same-day companion bug also fixed**: `RequestDetailForm.tsx`'s own
  client-side failure message for this button, "This Request is no longer
  overdue," was already inaccurate before this batch (the route's
  `not_overdue` reason actually means Done/archived, not "no longer
  overdue") and became clearly wrong once the button could be shown/used
  on a never-overdue Request — reworded to "This Request has already been
  marked Done or archived." `npx tsc --noEmit`/`npm run lint`/`npm run
  build` all clean. No mockup — this feature family has none beyond Jim's
  own PDF references.
- **Private Categories — a real management screen for renaming/deleting
  Categories, new (2026-09-28), no migration needed.** Closes a gap Jim
  spotted: Create Request/Create ToDo's own Add Category modal could only
  ever add a category — nothing anywhere let a user rename or remove one
  once created. New `app/components/PrivateCategoriesList.tsx` (`/categories`),
  built from Jim's own pasted mockup — a Contacts-list-shaped screen
  (`.hkrows`/`.hkrow`, Add Category + Close band) where clicking a plain-name
  row opens an Edit Category modal: Category Name field, an "In use: N
  ToDos&nbsp;&nbsp;N Requests" recap (`.actsummary`, the exact component
  Contact Detail's own Delete Contact confirmation already uses), and a
  Delete Category button — no second confirm step, unlike Delete Contact:
  `requests.category_id references categories(id) on delete set null`
  (migration 003) means deleting a Category only clears the label off
  whatever Request/ToDo referenced it, never cascades to deleting the item
  itself, so the usage recap sitting right there **is** the warning, per
  Jim's own mockup showing no separate confirmation dialog. **No migration
  needed at all** — `categories` already carries full owner-scoped RLS
  (select/insert/update/delete, migration 003), so rename and delete are
  both plain client calls, same posture Add Category's own insert already
  had. Usage counts come from a plain client-side tally (`requests.select
  ('category_id, contact_id').not('category_id','is',null)`, RLS-scoped,
  `contact_id === null` distinguishing a ToDo from a Request) — no RPC
  needed, unlike Contacts' own Sent/Rec'd counts, which need one specifically
  because they cross-reference another user's own login email server-side.
  **Named "Private Categories," not "Categories"** — Jim's own correction,
  matching Account Options' existing "Show Private Category" toggle wording
  rather than the mockup's own shorter caption. The new Housekeeping row
  (`MainScreen.tsx`, right after Contacts, alphabetically before Storage
  Management) is gated on that same `private_category_enabled` toggle — a
  category can only ever be created while the feature is on, so hiding this
  management screen while it's off is consistent, not a loss. Gained a Print
  icon/report too (new `.pcat-*` CSS, mirroring Contacts' own `.pcon-*`
  namespace) — present in Jim's own mockup, not just inferred. `npx tsc
  --noEmit`/`npm run lint`/`npm run build` all clean.
- **Voice dictation: hardened the space-insertion between existing
  Description text and newly dictated text (2026-09-28).** Jim: dictated
  text was landing glued directly onto existing text with no separating
  space. Traced `useSpeechDictation.ts`'s own join logic
  (`baseTextRef.current` + committed/interim transcript, joined via
  `joinParts`) and found it already inserts a space in isolation — every
  part is individually trimmed before the join, and `.filter(Boolean)
  .join(' ')` always separates two non-empty parts. Couldn't reproduce a
  definitive counter-example through static tracing or a standalone Node
  simulation, so rather than guess at a specific root cause, hardened
  `joinParts` itself to trim every part again right at the join point —
  makes a stray leading/trailing space on any one part harmless instead of
  silently load-bearing, which is the one change that unconditionally
  guarantees what was reported (never zero spaces between two non-empty
  parts). Flagged rather than claimed as a confirmed root-cause fix — if
  the issue persists after this, it likely wants a specific device/browser
  repro to chase further, since the underlying `SpeechRecognition` API
  itself is the one part of this feature not under this codebase's control.
  `npx tsc --noEmit`/`npm run lint` clean.
- **Voice dictation: real fix for "staircase" duplication, same day
  follow-up (2026-09-28).** The space fix above didn't hold — Jim tested
  again (both appending to existing Description text and on a fresh
  Create Request) and got the exact bug this hook's own Sept 11 rewrite
  was supposed to have already fixed: each new bit of speech re-appending
  everything already said, e.g. "Hello" → "Hello Hello world" → "Hello
  Hello world Hello world today". Root cause, now actually found: the old
  design accumulated finalized speech in a `Map<number, string>` keyed by
  `SpeechRecognition` result index, joining every entry — correct only if
  the browser reports each final result index as its own self-contained
  incremental phrase. Some browsers instead report each new final result
  as the *whole growing transcript so far*; blindly joining that onto
  everything already committed is exactly what produces a staircase.
  Replaced the Map with a single accumulating `committedTextRef` and a new
  `mergeFinal()` that checks for overlap in both directions before
  deciding whether to append or replace: nothing committed yet → take it;
  the new transcript already starts with everything committed → it's the
  cumulative case, replace instead of append; what's committed already
  starts with the new transcript → an old final got re-sent, already
  accounted for, drop it; neither contains the other → genuinely new
  incremental content, append it. Verified with a standalone Node
  simulation of both browser conventions plus the re-sent-old-final case —
  all three land on the correct, non-duplicated text (kept the script in
  the turn, not committed to the repo, same as this project's own
  8-combination reminder-sentence verification precedent). `finalResultsRef`
  (the old per-index Map) is gone; `finalizedIndexesRef` (a plain
  `Set<number>`) now only tracks which indices have already been merged,
  so a re-reported already-final index is skipped rather than merged
  twice. `npx tsc --noEmit`/`npm run lint`/`npm run build` all clean.
- **Voice dictation: auto-restart on a brief silence, same day (2026-09-28,
  third follow-up).** With the staircase fixed, Jim found a second, real
  issue: "hesitations in speaking result in the voice acceptance being
  turned off more quickly — and a little too quickly... only a 1 second
  hesitation... 3 seconds of no-speech should occur before it turns off
  listening." The Web Speech API has no standard, cross-browser property
  to configure that pause threshold directly — it's the browser/OS's own
  speech endpointer, not something this codebase can tune, and nothing in
  the staircase fix touched session timing at all (a coincidence of timing
  on Jim's end, not a regression this session introduced). What IS
  controllable is the reaction: `useSpeechDictation.ts` now auto-restarts
  listening instead of treating a pause-triggered end as "the user is
  done." `onerror`'s own type gained the real event shape
  (`{ error?: string }`, was ignored entirely before) so a recoverable
  `'no-speech'` error can be told apart from a real one
  (`'not-allowed'`/`'audio-capture'`/etc., which still stop immediately —
  auto-restarting those would loop forever chasing a mic the browser will
  never grant). `onend` is where the actual restart happens (the one
  reliably safe place to call `recognition.start()` again, per the common
  cross-browser workaround pattern for this exact limitation) — restarts
  whenever `sessionRef.current` wasn't already zeroed by `toggle()`'s own
  explicit stop path, so a genuine user-initiated stop is unaffected.
  `baseTextRef`/`committedTextRef` survive a restart untouched (only
  `toggle()`'s own start path clears them) — from the user's own
  perspective the mic just never turns off. Two real edge cases caught and
  fixed while building this: a restarted recognition instance renumbers
  its own results from 0, so `finalizedIndexesRef` has to clear on every
  restart too, or the new session's real speech reads as "already merged"
  and gets silently dropped; and whatever was still interim (never
  finalized) at the exact moment the browser cut the session off would
  otherwise be lost when the next session's first render overwrites the
  whole field from scratch — a new `lastInterimText` local, read by the
  restart path and folded into `committedTextRef` via the same
  overlap-aware `mergeFinal` the staircase fix already uses, closes that
  gap. `npx tsc --noEmit`/`npm run lint`/`npm run build` all clean.
- **Voice dictation: 4-second silence budget on the auto-restart, same day
  (2026-09-28, fourth follow-up).** Jim: "I like the auto-turn-off
  'feature', just not how quickly it happens. Could you allow it to turn
  off after 4 seconds?" — confirms the restart-on-pause behavior itself
  was right, it just needed a real grace period rather than restarting
  forever. New `lastActivityAtRef`, refreshed on every real `onresult`
  event and initialized when dictation starts; `handleEnd()` now compares
  elapsed time against it before deciding to restart, calling
  `finishSession()` for real once 4 seconds (`SILENCE_TIMEOUT_MS`) of
  actual silence have passed — stitching together however many of the
  browser's own short (~1 second) internal cutoffs it takes to reach that,
  so the *browser's* timeout stays exactly as short as it's always been,
  but the *app's* behavior reads as one continuous ~4-second grace period.
  Found and fixed a real bug in the same pass, latent since the restart
  logic first shipped a few hours earlier: a genuinely fatal error
  (`'not-allowed'`, `'audio-capture'`, etc.) called `finishSession()` from
  `onerror` but never zeroed `sessionRef`, so the `onend` browsers fire
  right after an error would have seen a non-zero session and tried to
  restart a recognizer that had just failed for a reason no restart could
  fix — `onerror`'s non-recoverable branch now zeroes `sessionRef` first,
  same signal `toggle()`'s own explicit stop path already sets. `npx tsc
  --noEmit`/`npm run lint`/`npm run build` all clean.
- **Voice dictation: real setTimeout instead of a per-onend elapsed-time
  check, same day (2026-09-28, fifth follow-up).** The 4-second grace
  period didn't hold either: "The turn-off delay seems a little longer -
  but not more than 2 seconds?" The previous version compared
  `Date.now()` against a last-activity timestamp only at whatever moment
  the browser's own `onend` happened to fire — meaning the real grace
  period depended on how many of the browser's own short (~1 second)
  restart cycles it took to reach 4 seconds, and on every one of those
  restarts actually succeeding, which apparently isn't reliable in
  practice. Replaced with a real `setTimeout`/`clearTimeout` pair
  (`silenceTimerRef`, armed by a new `armSilenceTimer()`) that's
  authoritative on its own: re-armed on every burst of speech
  (`onresult`) and once when dictation first starts (`toggle()`, via a new
  `armSilenceTimerRef` so the timer-arming function defined inside the
  setup effect is reachable from `toggle()` outside it) — its firing,
  once, at exactly 4000ms of no qualifying reset, is now the *only* thing
  that actually stops recognition, decoupled entirely from how many times
  or how reliably the browser's own short internal cutoff fires and
  restarts in between. `handleEnd()` simplified to match: no more elapsed-
  time math, just "finish if the timer/an explicit stop/a fatal error
  already zeroed the session, otherwise restart unconditionally." `npx tsc
  --noEmit`/`npm run lint`/`npm run build` all clean.
- **Email "...or to turn off notifications" made conditional everywhere it
  appears, not just the one screenshotted email (2026-09-28, no
  migration).** Jim, from a screenshot: the button on a Reminder email said
  "Open Request to mark Done or to turn off notifications," but the
  Requestor's own Account Options → Create Request → "Show Reminders" was
  off for that Request — with the Reminders-until-Done banner hidden
  entirely on both recipient-facing screens in that state
  (`owner_request_reminders_enabled`), there's genuinely nothing to "turn
  off" if the recipient clicks through, so the claim was false. The exact
  same fixed-phrase pattern existed in three other places sharing the same
  root cause, all fixed together for consistency rather than leaving the
  same bug class live elsewhere: the Request Reminder/Overdue notice
  (`buildReminderNoticeHtml`/`Text`, all three urgency states), the two
  Requestor-facing digest emails (`digestRowHtml`/`Text` — one row per
  Request, but the Show Reminders flag is per-owner, so it's the same
  value repeated onto every row in one digest, matching how
  `recipientName`/`description`/`dueTime` already denormalize onto
  `DigestItem`), and the ToDo-side day-before/day-of/Overdue notices
  (gated on `profiles.todo_reminders_enabled`, the ToDo-side "Show
  Reminders," instead — closes a second, previously-uncaught gap in
  `TODO_REMINDER_LINK_TEXT`'s own 2026-08-19 comment, which claimed "a
  ToDo has no per-item Reminder toggle" — true then, made stale by the ToDo
  Reminders feature three days later). Each fixed-string constant
  (`OVERDUE_LINK_TEXT`, `TODO_REMINDER_LINK_TEXT`, `TODO_OVERDUE_LINK_TEXT`)
  became a small function taking a `remindersShown: boolean`, now a
  required field on every affected fields type
  (`ReminderNoticeFields`/`TodoReminderEmailFields`/`TodoDayOfEmailFields`/
  `TodoOverdueEmailFields`/`DigestItem`) — required, not optional/defaulted,
  so a missed call site fails to typecheck rather than silently defaulting
  to the wrong wording (confirmed: every call site needed the update, and
  `npx tsc --noEmit` came back clean once all of them had it). Read from
  `profiles.request_reminders_enabled`/`todo_reminders_enabled` — both
  reintroduced to `cron/tick/route.ts`'s own `ProfileRow` (removed
  2026-08-25 as sending gates, per that migration's own reasoning) for this
  narrower, read-only, wording-only purpose; the file's own header comment
  and the new field's own comment are explicit that this does **not**
  reopen that decision — sending still depends solely on each row's own
  `reminder_enabled`/`reminder_day_of_enabled`/`overdue_reminder_enabled`
  columns, regardless of these two account-level flags. `npx tsc --noEmit`/
  `npm run lint`/`npm run build` all clean.
- **Admin Statistics' "Changed" column no longer double-counts a Done-only
  save (2026-09-29, no migration).** Jim asked directly: does "Changed"
  include a Done Date/Time entry, given there's already a separate "Done"
  column? Checked the actual event-logging code and confirmed yes — every
  one of the three places that logs a `'changed'` events-table row
  (`send-request-update/route.ts`, owner edits; `send-request-update-to-
  owner/route.ts`, recipient edits; `TodoDetailForm.tsx`, direct
  `log_event` RPC) logged one unconditionally whenever `changedFields.length
  > 0`, with no check for whether Done Date/Time were the *only* thing in
  that list — so a save that only marked something Done bumped both the
  "Done" and "Changed" counts, in addition to its own paired `'done'`
  event. New shared `hasStatsWorthyChange()` (`app/src/lib/email.ts`) —
  true when the changed-fields list contains anything other than "Done
  Date"/"Done Time" — now gates whether each of the three sites logs the
  `'changed'` event at all; the `'done'` event's own condition is
  unchanged. A save that changes Done Date *alongside* something else
  (e.g. also edited the Description) still counts as "Changed," correctly
  — this only suppresses the case where Done is the entire story. Fixed at
  the point each event is created, not in how `admin_stats_requests()`/
  `admin_stats_todos()` later tally existing `'changed'` rows — those SQL
  functions needed no change, they just count what's already there.
  **Historical counts are still inflated** by every Done-only save logged
  before this fix — not touched here; offered to Jim as a one-time cleanup
  script if he wants past stats corrected too, not built unprompted. `npx
  tsc --noEmit`/`npm run lint`/`npm run build` all clean.
- **6-digit code fallback on `/login`, for iOS home-screen-icon sign-in —
  new, 2026-09-29, no migration.** A private tester (John) reported his
  iPhone home-screen icon (added either via a native install prompt or via
  Chrome's iOS share-sheet "Add to Home Screen," both end up the same way)
  always lands back on the sign-in screen, even though his regular Chrome
  browsing signs in and stays signed in correctly. Root-caused via
  `WebSearch` against Apple's own WebKit bug tracker and other real apps
  hitting the identical problem (e.g. Outline's GitHub issue "Magic link
  aren't compatible with iOS PWA mode"): a home-screen web app runs in its
  own isolated storage container on iOS, completely separate from any full
  browser app's own storage — Chrome or Safari alike, regardless of which
  one is the device's default. Tapping the emailed sign-in link always
  opens in the default browser (confirmed with Jim: Chrome, for this
  tester), which writes the session into *that* app's storage — the icon's
  own separate storage never receives it, no matter how many times the
  flow is repeated. This is a genuine, documented iOS/WebKit platform
  limitation, not a bug in this codebase, and there's no way to route a
  tapped external link back into an already-open standalone web app on
  iOS (no equivalent to Android's app-link handling exists for pure web
  apps). **The fix**: Supabase's own `signInWithOtp` already generates a
  6-digit numeric code alongside the magic link on every send; added a
  "Or enter the 6-digit code from that email" field + Verify button to
  `/login`'s existing "Check your email" screen, calling
  `supabase.auth.verifyOtp({ email, token, type: 'email' })` (the correct
  pairing for a `signInWithOtp({ email })`-generated code, not the
  `'sms'`/phone variant). Because reading and typing a code never requires
  leaving the current window — unlike tapping a link, which always does —
  the resulting session gets written directly into the icon's *own*
  storage via the same `hybridStorage`/`setRememberMe` mechanism a normal
  browser tab already uses correctly, sidestepping the isolation problem
  entirely rather than trying to work around it. **No architecture
  change** — still magic-link-only, no passwords; this is a second way to
  complete the exact same underlying one-time-password flow Supabase
  already implements, not a new auth mechanism. **Real dependency, not yet
  confirmed**: this only works if the Supabase project's own Magic Link
  email template (dashboard → Authentication → Email Templates) actually
  includes `{{ .Token }}` somewhere in its body — a project-level setting
  outside this codebase, same category as the Custom SMTP configuration
  documented above; if the current template only shows the link, the code
  field has nothing for a user to read and type. Flagged for Jim to check/
  add before this is genuinely usable end to end. `npx tsc --noEmit`/`npm
  run lint`/`npm run build` all clean. The separate "cannot add attachments
  on iPhone" report from the same conversation is still open, pending more
  diagnostic detail from the tester — not yet investigated further.
- **Sign-in code field no longer hardcoded to 6 digits (2026-09-29, same-day
  follow-up).** Jim: "The sign-in link is issued as an 8-digit number. When
  pasted into the field named '6-digit code' it truncates and fails." The
  batch above assumed Supabase's documented 6-digit default without
  confirming this project's actual configured length. `app/login/page.tsx`'s
  `maxLength`/truncating `.slice()`/button-`disabled` length check and
  `handleVerifyCode`'s own regex all widened from an exact `\d{6}` match to
  `\d{4,10}` — `verifyOtp()` itself is the real authority on whether a code
  is correct, so the field no longer guesses an exact digit count at all.
  Label/copy changed from "6-digit code" to "sign-in code" throughout so a
  future change to Supabase's own code length (a dashboard setting, not
  controlled here) can't make the wording wrong again. `npx tsc --noEmit`/
  `npm run lint` clean.
- **Attachment-upload failure on iPhone Chrome — investigated, not yet
  root-caused; diagnostics improved instead (2026-09-29).** Jim reproduced
  with a screenshot: creating a Request on iPhone Chrome (regular browsing,
  not the home-screen icon — already signed in normally) saved the Request
  but failed a 47 KB PNG attachment with the generic "Request saved, but
  attachments could not be uploaded: Could not upload IMG_1469.png." —
  `uploadAttachmentWithRetry`'s own fallback text, which only ever fires
  when the server's response carries no `detail` field. Traced every branch
  of `app/api/attachments/upload/route.ts`: `limit_reached`/`storage_limit`
  are ruled out (both already produce distinct, more specific client-side
  text); `upload_failed`/`insert_failed` (true 500s) are unlikely, since
  both already always carry a real Storage/Postgres error message as
  `detail` and would show *that*, not the generic fallback — leaving
  `bad_request` (a `file instanceof File`/`requestId` check failing) or a
  persistent `not_found` (despite the existing 2026-09-20 iPhone-specific
  3x server-side retry in `resolvePermission()`, `_shared.ts`) as the two
  most likely candidates, with no way to distinguish which from static
  analysis alone. Also checked `uploadAttachmentWithRetry`'s own `fetch()`
  call against the one well-known iOS-adjacent FormData pitfall (manually
  setting `Content-Type`, which breaks the multipart boundary) — not
  present here; only `Authorization` is ever set. **Rather than guess at a
  fix for an unconfirmed cause**, every error branch in `upload/route.ts`
  that previously returned no `detail` (`bad_request` ×2, `not_found` ×2,
  `too_large`, `limit_reached`) now returns a specific one — the client
  already shows `detail` verbatim whenever present, so the next
  reproduction will surface exactly which check failed instead of the
  generic fallback. `npx tsc --noEmit`/`npm run lint` clean. **Still open**
  — needs a real repro with the improved message before a fix can be
  targeted; ask Jim to have the tester try again on the next deploy.
- **Attachment-upload failure on iPhone — root-caused and fixed, same day
  (2026-09-29, `public/sw.js`).** The diagnostics above worked immediately:
  John retried and the improved error surfaced "Could not read the upload:
  Failed to parse body as FormData." — identically in both Chrome and the
  home-screen icon (both are WebKit under Apple's rules, regardless of
  which browser's chrome wraps them), and only for the attachment upload,
  never the Request save itself (plain JSON, unaffected). Root cause: the
  PWA service worker (`public/sw.js`, 2026-08-18) intercepts every fetch
  and re-issues it via `event.respondWith(fetch(event.request))` — a known
  WebKit bug is that passing a `Request` carrying a multipart/FormData body
  (a real `File`) through a service worker this way doesn't reliably
  reconstruct the body, corrupting the multipart boundary before it ever
  reaches the server (this app's own `request.formData()` call in
  `upload/route.ts` is what actually surfaced the corruption as a parse
  failure). Fixed by scoping the interception to `GET` only —
  `if (event.request.method !== 'GET') return` before the existing
  `respondWith` call — since this worker does no caching either way (see
  its own header comment), there was never a reason to intercept a POST at
  all; Chrome's installability check only requires an active fetch
  listener to exist, not that it handle every request, so letting non-GET
  requests fall through untouched preserves the Android install-prompt
  behavior this file exists for while eliminating the iOS corruption path
  entirely. `npx tsc --noEmit`/`npm run lint` clean. **Confirmed fixed by
  Jim** — the private tester's iPhone attachment upload now succeeds. Both
  iPhone reports from this same conversation (sign-in code truncation,
  attachment upload) are now closed.
- **`/login`'s "Check your email" screen now leads with the code, not the
  link, when it detects a standalone iOS home-screen icon (2026-09-29, same
  conversation).** Jim: "Is there a way to only offer the method that works
  (the 8-digit #) to iPhone users - to avoid their needing to either be
  instructed on what to ignore?" Scoped precisely to the diagnosed bug, not
  "iPhone" broadly — a normal iOS Safari/Chrome tab's magic link works fine;
  only a *standalone* iOS home-screen icon is guaranteed broken (tapping the
  link always opens the external browser, never back into the icon's own
  window). Reuses `isIOSDevice()`/`isStandaloneDisplay()`
  (`app/src/lib/platform.ts`, built for the Install-row detection) via a new
  `iosStandalone` state, computed once in a microtask-deferred mount effect
  — same `react-hooks/set-state-in-effect`-safe pattern as
  `CreateRequestForm.tsx`'s own `voiceSupported`, so there's no hydration
  mismatch. When true: the "click the link" paragraph is replaced with one
  explaining the link will open a separate tab instead of signing in here,
  and the code field's own lead-in drops its "On a Home Screen icon and the
  link doesn't sign you in?" framing (now redundant) for a direct "Enter the
  sign-in code from that email:" Every other context is unchanged — normal
  browser tabs, Android, desktop — so this never adds friction to the case
  that already works. Not security-relevant: a wrong platform guess only
  changes which instructions are shown, never what `verifyOtp()` itself
  accepts. `npx tsc --noEmit`/`npm run lint` clean.
- **`app/src/version.ts` (the in-app build-version stamp, `scripts/stamp-
  version.mjs`) goes stale whenever a batch is verified with only `npx tsc
  --noEmit`/`npm run lint` and no `npm run build`** — the stamping only
  happens as `npm run build`'s own `prebuild` hook, which can't run in this
  sandbox (the known SWC-binary limitation, Known gaps above). Caught
  2026-09-29 when Jim noticed the two most recent pushes (the service-
  worker fix, the iOS-standalone login copy) never bumped the number he
  was seeing. Fixed by writing the file directly with the value the script
  would have produced (`1.03.<git rev-list --count HEAD>` — the count
  reflects the *parent* commit, since the version-bump lands in its own
  commit on top). Watch for this after any batch pushed without a real
  local `npm run build` — Jim's own next local build will self-correct it
  regardless, but it can otherwise sit stale for several commits.
- **Private Category split into independent Requests(sent)/ToDos toggles;
  Receipt Confirmation becomes a Subscriber feature; Account Options'
  General section removed — migrations 073/074, confirmed run by Jim,
  2026-09-30.** Jim: "I would like to be able to just use Private
  Categories for ToDos and think that instead of a single option it should
  be optional for both ToDos and Requests... These options can be placed
  at the top of the Requests and ToDos sections... we can continue to use
  a single Category list for both," plus exact new checknote wording for
  each of the two split toggles (used verbatim). **Migration 073** replaces
  the single `profiles.private_category_enabled` (migration 018) with
  `request_category_enabled`/`todo_category_enabled`, each backfilled from
  the old shared value before it's dropped — the underlying `categories`
  table/list is untouched, still one shared list for both, only the two
  *visibility* toggles split (same shape as `request_time_enabled`/
  `todo_time_enabled`). Every app-side read repointed in this batch:
  `AccountForm.tsx` (now two separate `.checkrow`s, one first in each of
  the Requests (sent)/ToDos sections, Jim's own exact wording for each),
  `MainScreen.tsx` and `ArchiveForm.tsx` (each split into
  `sentCategoriesEnabled`/`todoCategoriesEnabled` — both screens show
  *both* Sent and ToDos, unlike the single-type Detail/Create screens,
  which just repoint their existing `categoriesEnabled` local variable to
  the one relevant column), `CreateRequestForm.tsx`/`RequestDetailForm.tsx`
  (`request_category_enabled`), `CreateTodoForm.tsx`/`TodoDetailForm.tsx`
  (`todo_category_enabled`). The "Private Categories" Housekeeping row
  (`MainScreen.tsx`) is now gated on *either* toggle being on, since the
  list is still shared — a category can be created from either side.
  **Section titles renamed**, same batch: "Create Request" → "Requests
  (sent)" (Jim: "some of the options for the current 'Create Request'
  section relate to being in a Requests sent state") and "ToDo" → "ToDos"
  (Jim's own consistency follow-on). "Notify Me When Reminders Are Sent"
  and "Notify Me When Requests Are Marked Done" moved from the old General
  section to the bottom of the new Requests (sent) section, per Jim's own
  instruction. **The General section itself is removed outright** (JSX and
  its `generalOpen`/`wyp.acctGeneralOpen` state), not just emptied — Jim's
  own words left this genuinely open-ended ("there is currently no need
  for the General section, although there may be a need for it later.
  Perhaps it is only hidden now."), interrupted before he could finish the
  thought; removed as an engineering-judgment call rather than left as a
  visible-but-empty section (which would read as a bug), flagged here for
  Jim to correct if he'd rather it stayed visible. `sectionHead()` itself
  is untouched and fully reusable if a future setting needs a similar
  home. **Migration 074**, same conversation, same day: Jim, separately —
  "the Receipt Confirmation should be a Subscriber feature, not a Free
  Account feature." `AccountForm.tsx`'s "Optionally add a Receipt
  Confirmation to a Request" toggle and `CreateRequestForm.tsx`'s own
  per-item checkbox are both now additionally gated on `tier ===
  'subscriber'`, hidden entirely rather than `.is-locked` — same precedent
  Repeat used before its own free-tier expansion. Client-side hiding alone
  was judged insufficient, matching CLAUDE.md's own "the locked button is
  a courtesy" doctrine: `requests.receipt_confirmation_requested` is set
  via a plain client insert (RLS-protected owner-insert-own, no SECURITY
  DEFINER function in front of it), so migration 074 adds a real
  `before insert or update of receipt_confirmation_requested` trigger that
  silently forces the value back to `false` whenever the request's own
  owner isn't currently a subscriber — silent, not a raised exception, so
  a bypass attempt can't turn into a failed Send for the whole Request,
  just a quietly-withheld add-on. Per the Entitlements section above, an
  already-requested confirmation on an existing row is untouched even if
  the owner later lapses tier — the trigger's `WHEN` clause only matches a
  genuine attempt to newly set the value `true`. No email/cron code needed
  any change: every downstream read of `offerReceiptConfirmation` already
  derives it from the row's own already-set `receipt_confirmation_requested`/
  `receipt_confirmed_at`, never re-reading the account-level toggle live.
  `npx tsc --noEmit`/`npm run lint` clean. No mockup — this feature family
  has none beyond Jim's own PDF references (Receipt Confirmation) and this
  file's own AccountForm.tsx (which has never had one).
- **A real WYP ToDo tracking marketing-content follow-up, one-time data
  insert (not a migration), `docs/Week6 - SQL history.txt` (2026-09-30).**
  Jim, confirming migrations 073/074: "a WYP 'ToDo' needs to be set up for
  updating the sales literature piece and the home page for WYP and the
  Free vs Subscription and other related text in the Subscriber section of
  Account Options — as it relates to the Receipt Confirmation being a
  subscription feature." Categorized under "Would You Please" (the same
  category the Week2 demo-data seed already established for WYP-business
  ToDos), no due date, priority 2. **Not yet run by Jim as of this
  writing.** The actual content update itself (landing page's
  `SUBSCRIBER_FEATURES`/comparison table, `docs/WYP onepager.html`,
  `AccountForm.tsx`'s own Subscriber section text) is intentionally not
  built in this batch — Jim's own framing was to track it as a ToDo for
  later, not to do it now.
- **Response-link tokens: a Request can now hold multiple simultaneously-
  valid tokens instead of one — migration 075, confirmed run by Jim,
  2026-09-30.** Root-caused from a real bug Jim reproduced: a private
  tester (John) got "This link is no longer active. The sender has removed
  the Request it pointed to." clicking the FIRST of two emails for the same
  Request — nothing was ever deleted. Jim's own repro: create a Request
  with an attachment in a desktop-icon PWA session (Initial Request email,
  token A), open the same Sent Request in a separate Chrome tab, add a
  second attachment and Send (triggers the "UPDATED:" change-notification
  email, token B) — token A's link goes dead. Root cause:
  `issue_request_link` (migration 008) always overwrote a single column,
  `requests.link_token_hash` — its own header comment already said so
  explicitly ("Regenerating silently invalidates whatever token existed
  before"). Four call sites mint a fresh token whenever *they* need a link
  for an email they're sending (`CreateRequestForm.tsx`'s Initial Request,
  `RequestDetailForm.tsx`'s manual Send Reminder and "UPDATED:"
  notification, `cron/tick/route.ts`'s every automated day-before/day-of/
  day-after Reminder) — each call silently killed whatever link was in
  *every earlier* email for that Request. In practice only the
  most-recently-sent email's link has ever actually worked, contradicting
  this file's own Database-section principle ("Request links are
  multi-use... a durable capability bounded by expiry and revocation") —
  the design intent was always correct, the implementation just never
  matched it. Likely silently breaking links since the day-before Reminder
  shipped (2026-08-15), worse since "UPDATED:" notifications did
  (2026-09-02) — not limited to Jim's own two-session repro. **Fix**: new
  table `request_links`, one row per token ever issued (`request_id`,
  `token_hash`, `expires_at`, `revoked_at`) — the raw token is still never
  stored, only its hash, so a still-valid earlier token's plaintext can
  never be recovered to re-embed in a later email; letting every emailed
  link keep working requires holding multiple valid hashed tokens at once,
  not reusing one. Six functions touched: `issue_request_link`/
  `cron_issue_request_link` now INSERT instead of UPDATE-overwriting;
  `revoke_request_link` now revokes every currently-live token for a
  Request at once (the only sensible reading of "revoke this Request's
  link" once more than one can be valid — not currently called from any
  live app code, rewritten anyway for correctness); `get_request_by_token`/
  `set_response_done_by_token`/`add_dialog_by_token` all look up through
  `request_links` instead of the single column, same generic exception for
  every failure mode (migration 049's wording, unchanged), no signature
  changes so all six are plain `create or replace`, no drops needed.
  Existing live tokens are backfilled into `request_links` before the old
  columns are marked deprecated (comment only, not dropped — left in place
  for one cycle as an easy rollback/inspection point), so nothing already
  working breaks the moment this runs. No client-side app code changes
  needed at all — every call site already just calls the RPC and gets a
  token back; only the SQL changed. `npx tsc --noEmit`/`npm run lint`
  clean (no app code touched besides two comment updates,
  `cron/tick/route.ts`'s `mintLink()`). See migration 075's own header
  comment in `docs/Week6 - SQL history.txt` for the full write-up and its
  verify block for the exact repro steps to confirm the fix once run.
  **Confirmed run by Jim, 2026-09-30** — re-tested end to end (added an
  attachment to a Sent Request, Sent it, the email link worked).
- **Calendar View: white text on timed events; time prefix, 2026-09-30
  (`app/components/CalendarView.tsx`, `app/globals.css`).** Jim, with a
  screenshot: a timed item (Due Time set) showed black text on its dark
  red/blue background, unreadable. Root cause: FullCalendar renders a timed
  (non-all-day) event as its own "dot" style in Month view, distinct from
  an all-day event's "block" style — only the block style gets white text
  by default, so `.wypcal .fc-event.wypcal-overdue`/`-done`/`-open`
  (`background`/`border-color` only, no `color`) left a timed event's text
  at the inherited black. Fixed with an explicit `color: #fff` on all
  three. Separately, Jim asked for the time to precede the Description
  text on a timed event — it wasn't shown at all before (the custom
  `eventContent` render only ever output `item.label`, which never
  included a time). New `formatTime12h()` (same small helper duplicated
  across several other files in this codebase) prefixes the event's
  `title` with its formatted time whenever `item.hasTime && item.dueTime`
  — the same condition that already makes the event non-all-day. `npx tsc
  --noEmit`/`npm run lint` clean.
- **Install Housekeeping row: desktop fallback for non-Apple platforms
  (2026-10-01, `MainScreen.tsx`), no mockup, no migration.** Jim
  (Windows): removed his desktop icon, signed out and back in, and
  expected the Install row back but saw nothing. Root cause: the Chromium
  row (`canInstall`/`promptInstall`) depends entirely on Chrome firing
  `beforeinstallprompt`, which isn't guaranteed every session — Chrome's
  own engagement/re-prompt heuristics can suppress it for a while right
  after an uninstall, with no API to force it — and the existing
  2026-09-03 Apple-guidance fallback only covered iOS/macOS Safari, so a
  Windows (or Linux, or Mac-on-a-non-Safari-browser) visitor with no live
  prompt had no fallback at all. New `installGuidance` value,
  `'desktop-chromium'`, covering any non-mobile, non-(Mac+Safari),
  non-iOS platform — reuses the exact same row/modal mechanism the Apple
  branches already established, with generic manual instructions (address
  bar install icon, or browser menu → "Install Would You Please…"). Not
  narrowed to detect Chromium specifically (no reliable check exists
  without more UA-sniffing than this file's other platform checks use,
  all of which already accept "worst case is slightly wrong instructions,
  never a data-access decision" per `platform.ts`'s own header comment) —
  a desktop Firefox visitor would see instructions that don't quite
  apply, judged an acceptable tradeoff against showing nothing at all.
  `npx tsc --noEmit`/`npm run lint` clean.
- **Install instructions: "only see Uninstall?" guidance added, same day
  follow-up (2026-10-01).** Jim tried the new desktop-chromium
  instructions above and hit a real platform wrinkle: deleting a desktop
  shortcut file does **not** uninstall a Chrome-installed web app — Chrome
  keeps its own internal "this origin is installed" registration entirely
  separate from the shortcut icon, so Chrome's own menu only ever offers
  "Uninstall," never "Install," once an origin is registered, regardless
  of whether any icon still points at it. There is no web API a normal
  page can use to ask "is this origin already installed?" (removed from
  browsers for privacy reasons), so this can't be detected and handled
  automatically — the fix had to be better instructions, not better code.
  Added a paragraph to the `'desktop-chromium'` modal: open
  `chrome://apps`, right-click the icon, "Create shortcuts…" to recreate
  just the desktop icon without reinstalling (no data/session lost); or
  uninstall via the menu already being shown, then revisit the site fresh
  in a normal tab for a real reinstall. **Jim confirmed the
  uninstall-then-revisit path worked** — a fresh desktop icon was
  recreated. `npx tsc --noEmit`/`npm run lint` clean.
- **`/login` surfaces raw browser network-error text verbatim; friendlied
  up, with a safe retry on the one read-only call (2026-10-02,
  `app/login/page.tsx`).** Jim: a private tester (bmccoy@ourdds.org —
  likely an institutional domain with its own firewall/web filtering) saw
  the literal "TypeError: NetworkError when attempting to fetch resource."
  in the sign-in form's error area. The diagnostic query from 2026-09-30
  confirmed this is the actual root cause, not a red herring —
  `auth_user_id` is still null for this email, meaning `signInWithOtp`
  never even reached Supabase; `tier_toggle_allowlist`/`beta_allowlist`
  (the earlier add-private-tester SQL) are both already correctly in
  place, unaffected. `supabase-js` catches the underlying thrown fetch
  exception and surfaces it as `error.message` verbatim — correct
  library behavior, just not something a non-technical visitor can act
  on. New `isNetworkFetchError()`/`friendlyAuthErrorMessage()` match
  across browsers' differently-worded phrasing for the same failure class
  (Firefox "NetworkError when attempting to fetch resource", Chrome
  "Failed to fetch", Safari "Load failed") and replace it with "Could not
  reach the sign-in service. Check your internet connection — a work or
  school network sometimes blocks this — and try again, or try a
  different network." — pointing at the actual likely cause (the
  visitor's own network) rather than implying an app bug. Also added a
  short retry (0/600/1600ms, matching this app's established pattern)
  around `can_create_account` specifically — a pure read with no side
  effects, always safe to retry — but deliberately **not** around
  `signInWithOtp` itself: a retry there risks a second real email if the
  first request actually reached Supabase and only the response was lost,
  the same duplicate-email risk `/auth/callback`'s own 2026-08-27 history
  already flagged. If this is genuinely the tester's network/firewall
  blocking Supabase's domain, no code change fixes it outright — the
  practical next step is asking the tester to try a different network
  (e.g. a personal hotspot) to confirm. `npx tsc --noEmit`/`npm run lint`
  clean. **Confirmed browser-specific, not network/firewall** — the
  tester switched from Firefox to Edge on the same device/network and
  sign-in worked immediately. Narrows the cause to Firefox itself (most
  likely its own Enhanced Tracking Protection or an installed extension
  blocking the request to Supabase's domain) rather than an institutional
  firewall — still nothing this app's own code can control either way,
  same bottom line as before.
- **Conversion banner's "Include Attachments" silently failed to copy an
  attachment added during the same visit — real bug, fixed (2026-10-02,
  `AttachmentsPanel.tsx`, `RequestDetailForm.tsx`, `TodoDetailForm.tsx`,
  `ResponseDetailForm.tsx`).** Jim: used "Copy to Create Request" from a
  ToDo with "Include Attachments" checked, but the new Request came
  through without the attachment — his own working theory was that he
  hadn't saved the ToDo first. Traced the actual mechanism instead of
  accepting that theory at face value: `ConversionBanner`'s own
  `attachmentCount` prop was fed from each screen's `printAttachments`
  state, a one-time fetch done at mount purely for the Print feature —
  never refreshed again. `AttachmentsPanel`'s own `onContentChange`
  callback (built 2026-09-02 for a different purpose, gating the Send
  button) already fires on every add/delete, but only as a bare
  notification with no count — so adding an attachment during the visit
  updated the panel's own on-screen list immediately (uploads are never
  "staged," they save the moment they succeed, independent of the
  surrounding form's own Save button) while `attachmentCount` stayed at
  whatever it was when the page first loaded. Checking "Include
  Attachments" against a stale zero either hid the option from the
  checkbox's own label entirely or copied nothing — not a "you forgot to
  save" issue at all. Fixed at the source: `onContentChange` now reports
  the panel's own up-to-the-moment `kind = 'file'` row count (computed
  from the actual new `rows` array at each of its 4 call sites, never a
  hand-tracked +1/-1 that could drift), and all three parent screens
  (Request Detail, ToDo Detail, Response Detail — the only three with a
  `ConversionBanner`) now track a real `liveAttachmentCount` state, seeded
  from the same initial Print fetch and kept live by the callback, instead
  of reading `printAttachments.length` directly. `RequestResponseForm.tsx`
  (the anonymous path) also uses `onContentChange` but has no
  `ConversionBanner` at all, so it's unaffected by the signature change.
  `npx tsc --noEmit`/`npm run lint` clean.
- **Recipient-facing emails now thank an already-registered Recipient
  instead of pitching a signup — migration 076, confirmed run by Jim,
  2026-10-03.** Jim, with three reference screenshots: the
  "New to Would You Please?" signup CTA at the bottom of every Recipient-
  facing email showed unconditionally, even when the Recipient already has
  their own account (e.g. a self-sent Request, or any Recipient who
  happens to already be a WYP user). New `get_account_status_by_email()`
  (migration 076) — same `auth.users`-reading `SECURITY DEFINER`
  precedent as `can_create_account()`/`get_contact_request_counts()` —
  returns `'none'`/`'free'`/`'subscriber'` for an arbitrary email,
  case-insensitive, granted to `authenticated` and `service_role` (every
  owner-side email route runs as the forwarded owner session; the cron
  route uses service_role), never `anon`. New
  `RecipientAccountStatus` type and `accountStatusThankYou()` in
  `app/src/lib/email.ts` — `emailSignupFooter()`/`textSignupFooterLines()`
  now take the status and show Jim's own two thank-you lines verbatim
  ("Thank you for being a Would You Please Subscriber." /
  "...Free Account user.") instead of the CTA whenever it's not `'none'`.
  Scoped to exactly the two Recipient-facing template families that ever
  called this footer — `buildRequestEmailHtml/Text` (Initial Request,
  day-before/day-of Reminder, "UPDATED:" notification) and
  `buildReminderNoticeHtml/Text` (the Reminder/Overdue notice family) —
  every other outbound email (ToDo Reminders, the two Requestor digests)
  goes to the *owner's* own account email, whose status is already known
  without a lookup, and was never wired to this footer in the first
  place. `recipientAccountStatus` is now a required field on both
  `RequestEmailBodyFields`/`ReminderNoticeFields`, threaded through all 4
  server-side callers: `send-request/route.ts`, `send-request-update/
  route.ts`, `send-reminder/route.ts` (each a single lookup via the
  caller's own forwarded client), and `cron/tick/route.ts`'s Phases A1/
  A1b/B (a new `getRecipientAccountStatus()` helper, cached per
  lowercased email alongside the file's existing `getOwnerEmail()` cache,
  since the same Contact's address can recur across several rows in one
  run). `npx tsc --noEmit`/`npm run lint` clean. No mockup — this feature
  has none beyond Jim's own reference screenshots.
- **iCloud sign-in email non-delivery, investigated and root-caused as
  silent inbox-side junk filtering, not a WYP/Supabase bug; raw error
  body ("{}") on `/login` fixed, no migration (2026-10-07).** Jim's new
  test address (`wypgillon@icloud.com`, a real iPhone 14 Pro Max, iOS
  18.1.1) never appeared to receive a sign-in email across several
  attempts. Traced methodically rather than guessed at: DNS (SPF/DKIM/
  DMARC/MX for wouldyouplease.com) all checked out exactly as the
  2026-08-24 spam investigation found, unchanged; Supabase's own
  Authentication Logs showed every `/otp` request completing with
  `action: user_confirmation_requested`, `status: 200` — confirming
  Supabase accepted each request and handed it to the configured Custom
  SMTP (Hostinger) correctly, ruling out an app-side or Auth-API-side
  failure; the `notifications@wouldyouplease.com` Hostinger mailbox
  showed no bounce-back for any of the attempt timestamps, ruling out a
  hard SMTP-level rejection by Apple. Resolved once Jim checked iCloud's
  own Junk folder directly (at icloud.com, not just the iPhone Mail app,
  which doesn't reliably sync/surface Junk) — all 6-7 attempts were sitting
  there, silently filtered by Apple with zero trace on the sending side,
  exactly the documented behavior new/low-volume sending domains hit with
  iCloud. Marking them "Not Junk" is the standard remedy (same mechanism
  already noted on `/login`'s own spam-folder hint for Gmail). **Not a
  code or DNS problem** — no migration, no SPF/DKIM/DMARC change made;
  DMARC is still `p=none` and flagged only as a future consideration if
  this recurs with other strict providers, not changed reactively off one
  account's result. **Real bug found along the way, fixed**: after Jim
  fired off several OTP requests in a short window chasing the above,
  `/login` rendered the literal text "{}" in red instead of a readable
  error — `signInWithOtp`'s error path (`sendLink()`,
  `friendlyAuthErrorMessage()`, 2026-10-02) only special-cased network-
  fetch errors, so a different failure shape (a Supabase Auth response
  with no readable error field — see the real root cause below) passed
  the raw body straight through to the user. New `isUnhelpfulErrorMessage()`
  catches an empty, `"{}"`, `"[object Object]"`, or otherwise raw-JSON-
  shaped message and replaces it with a plain-language explanation; the
  message's own wording guesses rate-limiting as the likely cause, which
  turned out not to be it this time (see below) — left as-is since a wrong
  guess here only costs a sentence of phrasing, not a functional problem,
  and rate-limiting is still a real possibility for a future occurrence of
  this same generic error shape. `npx tsc --noEmit`/`npm run lint` clean.
  No mockup — this screen's own static HTML has no error-state JS to
  update. **Real root cause of the "{}"/follow-up error, found via
  Supabase's own Authentication Logs (filter: Pathname `/otp`), same day**:
  not a rate limit at all — every failing `/otp` request was a genuine
  `500`, and the underlying `event_message` read `535 "5.7.8 Error:
  authentication failed: (reason unavailable)"` — a standard SMTP rejection
  code, meaning Supabase's Auth server was being refused outright when it
  tried to log in to Hostinger's mail server to send the email. Root cause:
  the `notifications@wouldyouplease.com` mailbox's own password had been
  changed or locked on Hostinger's side (most likely Hostinger's own
  automated anti-abuse response to the earlier burst of send attempts while
  chasing the iCloud-junk investigation above) — Jim confirmed this
  directly: his own normal password stopped working when he tried logging
  into the Hostinger webmail, and resetting it there restored access.
  **This silently broke more than just sign-in** — the exact same mailbox
  and password are also used by this app's own `nodemailer`-based
  notification emails (`app/api/email/*`, Initial Request/Reminders/
  "UPDATED:" notices/etc.), a completely separate code path from Supabase
  Auth's own mailer but sharing the one credential, so all of that was
  almost certainly failing too for the same window of time. Fixed by
  updating the password in all three places that independently store it —
  **Supabase Dashboard → Authentication → SMTP Settings** (controls the
  sign-in email, the one actually failing here), **Vercel → Environment
  Variables → `EMAIL_SMTP_PASSWORD`** (controls this app's own
  notification emails; redeployed via Vercel's dashboard to pick up the
  change, no git push involved), and `.env.local` (local-dev only, no
  effect on either the live site or Supabase's own mailer — updating it
  alone, which Jim tried first, understandably had no effect on the
  live-site symptom and caused some confusion about needing a "push";
  worth remembering next time this comes up that none of SMTP's three
  credential stores are git/Vercel-build-controlled, so no push is ever
  needed for a credential-only fix). **Confirmed resolved end to end** —
  Jim re-sent from the iPhone, the email arrived (still landing in iCloud
  Junk, consistent with the separate, already-diagnosed filtering issue
  above — confirmed "Not Junk" again), and he's now signed in and using
  the live app on the iPhone.
- **Receipt Confirmation emails collapsed from two buttons to one
  (2026-10-08), no migration.** Jim, after seeing the live two-button
  layout (migration 069/070/071, 2026-09-24/25): concerned a recipient
  could click the second ("Click to respond...") button without intending
  to confirm receipt and be surprised the confirmation happened anyway.
  In fact the two links were already functionally distinct — only the
  first button's `?confirm=1` query param ever triggered
  `RequestResponseForm.tsx`'s auto-confirm — but two adjacent buttons
  where only one names "confirm receipt" read as confusing regardless of
  what each actually did, so the fix is a real UI collapse, not just a
  clarification. New `emailButtonTwoLine()` (`app/src/lib/email.ts`)
  renders one button with two lines of text — `RECEIPT_CONFIRM_LINK_TEXT`
  ("Click to confirm receipt") large/bold on top, the usual "Click to
  respond..."/"Open Request..." instruction smaller/lighter beneath it —
  and that one button always links to `?confirm=1`, so confirming receipt
  and opening the Response screen are now the same single click, matching
  Jim's own pasted mockup. Applied to both templates that ever showed the
  two-button layout: `buildRequestEmailHtml/Text` (Initial Request,
  day-before/day-of Reminder, "UPDATED:" notification) and
  `buildReminderNoticeHtml/Text`'s `awaiting_confirmation` state (the
  manual Send Reminder button and the automatic day-after cron send) —
  grepped `RECEIPT_CONFIRM_LINK_TEXT`/`emailButtonRaw` across the whole
  repo first to confirm no third call site had the same pattern. Plain-
  text alternative parts collapsed the same way — one link line instead
  of two, the secondary instruction folded into a parenthetical. No
  server route or type signature changed, only the internal HTML/text
  construction, so none of the four callers (`send-request/route.ts`,
  `send-request-update/route.ts`, `send-reminder/route.ts`,
  `cron/tick/route.ts`) needed any change. `npx tsc --noEmit`/`npm run
  lint` clean. No mockup — this feature family has none beyond Jim's own
  reference images.
- **Subscriber feature list revised — Receipt Confirmation and Data
  Retention added, Priority Support dropped (2026-10-08, "sales lit and
  main page updates.pdf"), no migration.** Jim supplied exact replacement
  wording for the full Subscriber Features bullet list and the Free vs.
  Subscriber Comparison table, to reflect Receipt Confirmation (migration
  074, Subscriber-only) now being a real feature rather than unlisted
  anywhere in the sales copy. Used verbatim, not paraphrased. Updated the
  one canonical source, `app/components/SubscriptionPanels.tsx`'s
  `SUBSCRIBER_FEATURES`/`COMPARISON_ROWS` (2026-08-26 single-source-of-
  truth design) — this alone propagated to Account Options' Subscriber
  section, `/account/subscription`, and the live landing page, which all
  read from it directly. **Real side effect caught and fixed**: the
  landing page (`LandingPage.tsx`) had its own standalone "Keep everything
  forever" bullet appended *after* the shared list, predating this
  revision — now that a real "Data Retention" bullet is part of
  `SUBSCRIBER_FEATURES` itself, that old bullet would have shown twice;
  removed. Three static files with no way to import the canonical source
  directly were updated by hand, per this project's own established "kept
  in sync by hand, update both places together" convention for these:
  `docs/WYP onepager.html` and `design/marketing/WYP_landing_page.html`
  (Jim's explicit "sales literature" and "WYP home page"), plus
  `design/screens/WYP_subscribe_palette1.html` (the Subscribe checkout
  mockup — not explicitly asked for, updated anyway for consistency with
  the other two, flagged here rather than silently done). **Resolved same
  day**: the flagged second one-pager file was confirmed stale — Jim: "The
  three .html files you created are all that is needed. We should either
  remove or mark the other files as PRIOR or RETIRED." Renamed (`git mv`,
  history preserved) `docs/onepager_2.html` → `docs/onepager_2 -
  RETIRED.html`, with a header comment added inside the file itself
  pointing back at `docs/WYP onepager.html` as the one maintained
  one-pager. `npx tsc --noEmit`/`npm run lint` clean (the two `.tsx`
  files; the HTML files aren't typechecked per
  this file's own Repository layout table).
- **First real-iPhone-hardware testing (iPhone 14 Pro Max, iOS 18.1.1) —
  two rendering findings, one self-resolved, one fixed (2026-10-08), no
  migration.** Jim's first test of the live app on genuine iPhone
  hardware (every prior iOS report in this file came from Jim's own
  existing phone, not a fresh device) surfaced two issues this scale of
  real-device testing hadn't caught before. **(1) Whole-app horizontal
  overflow, requiring pinch-zoom to fit the screen** — investigated
  (Next.js's own auto-injected viewport meta confirmed present and
  correct via the framework's bundled output; `.app`/`.scroll` both
  already have `overflow-x: hidden`; no fixed-width/min-width culprit
  found in `globals.css` despite a real search) but self-resolved as Jim
  continued using the app, with no code change made — flagged as likely a
  transient first-load render glitch rather than a reproducible bug,
  since it could not be pinned to any CSS rule and stopped recurring on
  its own. **(2) Native date/time picker fields rendering cramped/
  garbled once a value is set** — a real, reproducible bug, confirmed
  across three different layouts (Create Request's lone Due Date field,
  Request Detail's paired Due/Done Date-Time grid, Create ToDo). Ruled
  out Dynamic Type/larger system text (confirmed factory default) before
  concluding this is WebKit's own native date/time control needing more
  rendering width than this app's existing field-width budgets provide.
  Two separate fixes, matched to the two different layouts affected:
  (a) **Lone-field case** (`.frow > .ffloat.picker.native:only-child`/
  `.due-with-reminder`, §6.33/§6.41) — the existing 220px cap (tuned
  2026-08-13, presumably against an earlier iOS version or device) bumped
  to 260px, a reasoned-but-unverified increase applied universally (low
  risk either way, since a lone field has no competing sibling claiming
  that width); (b) **paired-field case** (`.frow .ffloat`, Due Date+Due
  Time / Done Date+Done Time sharing one row 50/50, §6.11) — a real
  design tradeoff, not just a number tweak: on this device, 50/50 gives
  each field only ~197px, and even this app's own 480px maximum frame
  width can't give a paired split much more than ~220px, so no magic
  number fixes this without also affecting every other phone width.
  **Jim's own direct test was the key piece of evidence**: this identical
  side-by-side layout already renders correctly on Android and on
  desktop, isolating the problem to WebKit's native control specifically,
  not a real layout-math problem — so the fix is scoped to iOS only via
  `@supports (-webkit-touch-callout: none)` (a well-established iOS-
  Safari-only feature query), applying `flex-wrap: wrap` plus a fixed,
  equal 210px `min-width` floor on both paired `.picker.native` fields —
  deliberately not `min-width: auto` (browser-computed), which would let
  one field's own content-dependent width outgrow the other again, the
  exact "Due Date wider than Done Date" asymmetry the base rule's
  `min-width: 0` was already built to prevent (2026-08-11). When the row
  has room at that floor, the pair stays side by side and equal-width,
  unchanged; when it doesn't — every real iPhone width — the pair wraps
  onto two full-width lines instead of squeezing below WebKit's own
  comfortable rendering width. Android and desktop are completely
  unaffected by this rule (the `@supports` block never matches). Also
  answered, not built: Jim asked whether a single combined
  `datetime-local` input could replace the separate date/time fields —
  explained that `due_date`/`due_time` (and the Done-Date/Done-Time,
  Repeat-stop-date, etc. equivalents) are separate, independently-
  optional columns threaded through dozens of files, migrations, email
  templates, and the cron/Reminder logic specifically because a Due Date
  can exist with no Due Time — merging them would be a much larger schema
  change than this rendering bug calls for. `npx tsc --noEmit`/`npm run
  lint` clean. **Neither fix has been confirmed on a retest yet** —
  flagged, pending Jim's next iPhone session.
- **Paired Due/Done Date+Time fields redesigned into Date-alone-plus-opt-in-
  Time, superseding the same-day iOS-only CSS wrap fix above outright
  (2026-10-08, new `app/components/DateTimeField.tsx`, no migration.**
  Jim pushed back on the CSS wrap fix after seeing it: asked whether a
  single combined date+time field was possible instead, "separate the
  values for the database, recombine them for presentation," concerned
  about vertical space. A real `datetime-local` widget was ruled out
  (two rounds of discussion) — it can't cleanly represent "Due Date is
  set, Due Time intentionally isn't" without the browser silently
  defaulting a time in, and this app treats that distinction as real
  (Reminders/.ics/print reports all branch on it). Landed instead on
  Jim's own refined design, confirmed over several exchanges: Date always
  renders alone, full width; Time is individually opt-in per item via a
  small "+ Add Time" link (shown only when the account's own Show
  Due/Done Time toggle is on — unchanged gate, just no longer shown
  unconditionally), which reveals a genuinely separate, empty `type=
  "time"` input only when tapped — never a combined widget, never a
  defaulted value. Date and Time never share a row, so the WebKit
  width problem the CSS wrap fix was working around doesn't arise in the
  first place, and this actually uses *less* vertical space than before
  on the common case (Time hidden by default) despite stacking instead
  of pairing when it is added.

  New shared `DateTimeField.tsx` replaces ~140-line hand-written Date+Time
  blocks that had been duplicated, with real drift, across all six
  screens that have one (Create Request, Request Detail, Response Detail,
  Request Response, Create ToDo, ToDo Detail) — a deliberate departure
  from this codebase's usual per-file-duplication convention, justified
  the same way `AttachmentsPanel.tsx`/`RepeatControl.tsx`/
  `ConversionBanner.tsx` already are: genuinely non-trivial, reused
  identically everywhere. Collapsing onto one component also **eliminated
  two entire branches of duplicated logic** that existed only to work
  around the old side-by-side layout: Request Detail's and ToDo Detail's
  own `requestTimeEnabled ? (paired rows) : (combined single row)` split,
  and Create Request's `due-with-reminder` width-sharing hack — all now
  just `timeEnabled={...}` on one `<DateTimeField>` call per Date/Time
  pair, no branching left in any of the six files.

  Real engineering details worth recording: the component's internal
  "has the user added Time" state can't come from a lazy `useState`
  initializer alone, since Request Detail/ToDo Detail/etc. all fetch
  their record *after* mount — a `useEffect` (microtask-deferred, same
  `react-hooks/set-state-in-effect`-satisfying pattern as `CreateRequestForm.tsx`'s
  own `voiceSupported`) expands the field whenever a real Time value
  arrives, whenever that happens, without ever auto-opening the native
  picker (only the explicit "+ Add Time" click does that, via a separate
  ref flag) — so loading an existing Time value never pops a picker open
  unprompted. A real gap caught and fixed before shipping: the shared
  component's date `<input>` wasn't applying `.opt` (the existing
  grey-while-empty/white-once-filled treatment every other optional field
  in this app already gets) for non-required fields like Done Date — the
  first draft only ever applied `.req`, silently dropping that styling
  for every optional date across all six screens.

  **Per-item quick-Done `scrollIntoView()` preserved** (Response Detail,
  Request Response) via a new `dateInputRef` prop forwarding to the
  underlying date `<input>` — those two screens' `handleQuickDone()`
  still scrolls Done Date into view after filling it, unchanged.
  **Cleaned up as dead code once all six screens were migrated**: the
  whole `@supports (-webkit-touch-callout: none)` block from the
  superseded fix above, the `:only-child` 260px cap, `.due-with-reminder`,
  `.checkrow-inline`, and `.reminderbanner-inline` — none of these has any
  remaining caller now that Date/Time never share a `.frow` anywhere in
  the six migrated screens. **Left alone, deliberately**: the base
  `.frow .ffloat { flex: 1 1 0%; min-width: 0; }` pairing rule itself —
  `ArchiveForm.tsx`'s own Starting/Ending Done date-range filter still
  uses it for a real, still-paired two-date-field row, and nobody has
  reported a problem with that one. `npx tsc --noEmit`/`npm run lint`
  clean across every file touched. No mockup — none of the six screens'
  static HTML has interactive Date/Time JS to update.
  **Real bug found on first retest, same day — `.ffloat` had no explicit
  `display`.** Jim's retest showed Due Date rendering as a tiny pill with
  "+ Add Due Time" sitting on the same line (iPhone) and, separately, the
  "Due Date"/"Due Time" label text overlapping the native widget's own
  value text (Android, same screen). Root cause: every prior `.ffloat`
  usage sat inside a `.frow` (`display: flex`), which "blockifies" a flex
  item regardless of its own `display` value — so `.ffloat` itself never
  needed an explicit `display` before. `DateTimeField.tsx` is the first
  usage with no `.frow` ancestor, so the `<span>` fell back to its tag
  default (`inline`), which (a) let a trailing sibling sit on the same
  line instead of starting a new one, and (b) gave the `.finput` child's
  `width: 100%` an ambiguous containing block — different browsers
  resolved that ambiguity differently, WebKit computing something far too
  wide (the whole-page overflow report) and Chrome/Android computing a
  reasonable-looking box that still broke the label's vertical spacing
  (the overlap report). One fix for both: `.ffloat { display: block; }`.
  Safe for every pre-existing `.frow`-contained usage (already
  blockified there, so this is a no-op), and for the few plain
  `.fgroup.ffloat` combined-class fields (Email on `/login`, etc.), whose
  div already defaulted to block regardless.
  **Second retest, same day: the `display: block` fix resolved Android and
  desktop fully (confirmed) and fixed iPhone's stacking/overlap, but Due
  Date/Due Time still rendered as a tiny box on iPhone specifically.**
  Scoped `.ffloat.picker.native { overflow: hidden; }` (the 2026-09-16
  "iPhone Safari overlap fix," built for two native pickers sharing a row)
  down to `.frow .ffloat.picker.native` — DateTimeField.tsx's own fields
  never share a row with another native picker anymore, so that
  protection has nothing left to guard there, and `overflow: hidden` on a
  block box wrapping a replaced `<input>` with an already-ambiguous
  `width: 100%` is a plausible contributor to the remaining shrink.
  `ArchiveForm.tsx`'s own still-paired Starting/Ending Done date-range
  filter keeps the protection via the narrowed selector. **A reasoned
  hypothesis, not a confirmed fix** — flagged explicitly, since the first
  round's `display: block` fix only partially resolved the symptom and
  this is a second attempt at the same remaining iPhone-only issue.
  **Third retest, same day: no change at all** — ruling out `overflow:
  hidden` as a contributor. A real clue surfaced in Jim's own report:
  Due Time renders even narrower than Due Date, an asymmetry that
  shouldn't exist if both were correctly resolving `width: 100%` against
  the same `.fgroup` containing block — consistent instead with each
  input falling back to its own native, type-specific intrinsic width
  (a `type="time"` control's natural minimum being narrower than
  `type="date"`'s). Tried next: swapped `.ffloat`'s own wrapper tag from
  `<span>` to `<div>` in `DateTimeField.tsx` specifically (the class
  list and the global `display: block` rule are unchanged — a `<div>`
  is block by default anyway, making that rule redundant here but still
  needed for every other still-`<span>`-based `.ffloat` usage, e.g.
  `ArchiveForm.tsx`'s paired filter). Reasoning: every other working
  `.ffloat` usage in the app is either inside a `.frow` flex container
  (auto-blockified regardless of tag) or combined directly onto a
  `<div>` already (`.fgroup.ffloat` on one element, e.g. `/login`'s
  Email field) — this component is the first to rely on `display: block`
  alone, on a `<span>`, with no flex parent, to fully behave like a true
  block box around a nested replaced `<input>`; WebKit has a real history
  of edge cases in exactly that combination. **Also a hypothesis, not
  confirmed** — three attempts in, flagged to Jim that if this one also
  doesn't resolve it, the next step is likely a live Safari Web Inspector
  session (Mac + iPhone, Settings → Safari → Advanced → Web Inspector) to
  read the actual computed styles directly rather than continuing to
  guess from photos.
  **Fourth retest, same day: still no change — but Jim had no Mac, so a
  temporary on-screen diagnostic shipped instead of Web Inspector**, a
  small `getComputedStyle()`/`getBoundingClientRect()` readout rendered
  as plain text above Due Date for him to screenshot (removed once its
  job was done). The result was the real root cause: `.fgroup`/`.ffloat`
  were both correctly measuring full width (`402px`, `display: block`) —
  every fix above had actually worked on the wrapper — but the `<input>`
  itself reported `cssWidth: 95px`, `boxSizing: content-box`, neither of
  which this app's CSS ever set. iOS Safari's own UA stylesheet for
  `input[type="date"]`/`[type="time"]` was overriding the plain `.finput`
  rule entirely, confirmed definitively when a **more specific selector
  with `!important` on both properties also had zero effect** — a real,
  documented exception in the CSS cascade: user-agent `!important`
  outranks author `!important`. **First attempted fix: moved the visible
  box from the input onto its `.ffloat` wrapper** (border/background/
  padding on the div instead, input rendered bare at its own native
  width inside it, wrapper's own `onClick` opening the picker so the
  whole box stayed a real tap target) — a real, working pattern for this
  exact class of problem, confirmed with an Artifact mockup and Jim's
  go-ahead before building across both Date and Time. **Reverted the same
  day, before shipping** — Jim found the actual standard fix first:
  `-webkit-appearance: textfield` tells WebKit to stop using its special
  native-widget sizing algorithm for `type="date"`/`type="time"`,
  letting ordinary `width`/`box-sizing` apply like any other input, with
  no visual compromise (unlike the wrapper approach, which left the
  native-rendered text only filling its own narrow native width inside an
  otherwise-correctly-sized box). Scoped to iOS Safari only via the same
  `@supports (-webkit-touch-callout: none)` technique from the superseded
  paired-field wrap fix, so Android/desktop (already correct) are
  untouched. Judged low-risk before building: this app already supplies
  its own calendar/clock icon (`CalendarGlyph`/`ClockGlyph` in
  `DateTimeField.tsx`) rather than relying on the browser's native one,
  and opens the picker programmatically via `showPicker()` — neither of
  which `-webkit-appearance` should affect, since `type="date"`'s
  picker-on-focus behavior is independent of its appearance styling.
  `DateTimeField.tsx` reverted to its simpler, input-owns-the-box
  structure from before the wrapper experiment, keeping one genuine fix
  discovered along the way: `invalid` had been applied to the inner
  `.ffloat` div, but the existing global rule targets `.fgroup.is-invalid
  .finput` (matching the established `.fgroup.ffloat`-combined-class
  convention this component doesn't use) — Due Date's invalid-state red
  border was never actually working. Moved onto `.fgroup` to match.
  `npx tsc --noEmit`/`npm run lint` clean.
  **Fifth retest, same day: `-webkit-appearance: textfield` had zero
  effect — but a quick diagnostic re-check confirmed it genuinely
  applied** (`getComputedStyle` reported `appearance: textfield`, and
  `CSS.supports('(-webkit-touch-callout: none)')` confirmed the
  `@supports` block itself was matching) — width/box-sizing were
  byte-identical to the un-reset state regardless. Ruled out a dead
  `@supports` block or a stale deploy in one step; left `textfield` as a
  real negative result (a genuine appearance change, zero width effect)
  rather than an untested guess. **`-webkit-appearance: none` — the more
  aggressive version of the same idea, stripping all native chrome
  rather than switching to generic textfield chrome — was the actual
  fix**, Jim's own find from the same source he'd pulled `textfield`
  from. Confirmed via the same diagnostic: `cssWidth: 402px`,
  `boxSizing: border-box`, an exact match to the wrapper's own measured
  width — and separately confirmed the native iOS date-wheel picker
  still opens on tap and fills the field correctly from a real
  selection, the one functional risk `none`'s more thorough reset
  carried that `textfield` hadn't. **Fully resolved and confirmed on
  real hardware** — temporary diagnostic removed from `DateTimeField.tsx`
  now that its job is done. Net result of this whole saga: one CSS rule,
  `input[type="date"].finput, input[type="time"].finput { -webkit-
  appearance: none; appearance: none; display: block; width: 100%;
  min-height: 50px; box-sizing: border-box; }`, scoped to iOS Safari only
  via `@supports (-webkit-touch-callout: none)`, with zero effect on the
  already-correct Android/desktop rendering. `npx tsc --noEmit`/`npm run
  lint` clean.
- **Root cause of "the whole screen scales wider than the phone" finally
  identified by Jim: tapping the Contact lookup field — iOS Safari's own
  auto-zoom-on-focus-under-16px behavior (2026-10-08), no migration.**
  This is the SAME symptom flagged earlier (2026-10-08, first entry in
  this file's history today) that was investigated at length — viewport
  meta confirmed correct, no fixed-width CSS culprit found, and it
  "self-resolved" on its own — and left unexplained. Jim isolated the
  real trigger afterward: a well-documented, long-standing iOS Safari
  behavior where focusing ANY `<input>`/`<textarea>` with `font-size`
  under 16px makes the browser auto-zoom the whole page in to keep the
  text legible — not a layout/overflow bug at all, and not scoped to one
  field. It explains the earlier "self-resolved" report too: iOS zooms
  back out once the field blurs, so the symptom vanishes on its own with
  nothing in the code ever having been wrong in a way that would show up
  in a layout audit. `.finput`/`.ftextarea` — the single class used for
  nearly every text, lookup, and textarea field across the whole app —
  was set to 14px, well under the threshold. Swept the rest of the app
  for the same gap rather than fixing just the one field Jim happened to
  trigger it on: `.field` (Main Screen's own search box — likely the
  single most-tapped text field in the app — was at 11px),
  `.repeat-number`/`.stop-date-field` (RepeatControl's modal, 13px), and
  `.statfilterinput` (Admin Stats filters, 13px) all had the identical
  gap. All five bumped to 16px. `npx tsc --noEmit`/`npm run lint` clean.
  **Confirmed fixed by Jim on a retest, same day.**
- **Storage Management: "Exclude if 'Open'" filter + per-row Open tag
  (2026-10-09), no migration.** Jim: "the app was not distinguishing Open
  items when looking at attachments in Storage Management" — this screen
  (built 2026-09-03) always showed every attachment with no way to tell
  which Request/ToDo it belonged to was still Open vs. Done, and no way
  to filter by it. A still-open item's attachment is a worse deletion
  candidate than a Done item's, since the underlying task isn't finished
  — so a new checkbox, "Exclude if 'Open'", **defaults checked** (Jim's
  own explicit instruction), narrowing the default view to the
  safer-to-clean-up set. `app/api/attachments/owner-summary/route.ts`
  now also selects `done_date` on the owned-Requests query and derives
  `source.isOpen` from it (`!done_date`); the client filters
  `sortedAttachments` on it and shows a small "Open" tag (new `.opentag`
  CSS, same shape as the existing `.archtag` badge, own class since the
  two mean different things and could in principle both apply to one
  row) above the file name on any row that's still Open, whether or not
  the filter is currently hiding the rest. Empty-state message
  distinguishes "no attachments at all" from "filtered to nothing, try
  unchecking the filter." `npx tsc --noEmit`/`npm run lint` clean. No
  mockup update — built directly from Jim's own annotated screenshot of
  the live screen.
- **"Minutes before" reminder — architecture question answered, not yet
  built (2026-10-09).** Jim asked whether a fourth Reminders-until-Done
  option (alongside Day before/Day of/Day after), sending N minutes
  before the exact Due Date+Time, would need the existing reminder
  system rethought or could be added incrementally — with a mockup
  (Account Options default + ToDo Detail per-item checkbox+stepper) and
  a note that the wording referencing "Day before/of/after" throughout
  the app would need updating, the Account Options mockup would need
  duplicating for ToDos (same pattern `request_reminder_default_*`/
  `todo_reminder_default_*` already split 2026-08-23), and the new
  option's own word-wrap must not break between its checkbox, the
  minutes value, and its description. Answered directly rather than
  built: the **data model and UI are incremental** — a fourth
  `reminder_minutes_before_enabled`/`_value`/`_sent_at` column set
  follows the exact pattern already used three times. The **send
  mechanism is the real gap** — `app/api/cron/tick/route.ts` runs
  **hourly** (`vercel.json`, `0 * * * *`), which is precise enough for
  calendar-day events (Day before/of/after) but can't deliver a genuine
  "N minutes before": the best an hourly tick can do is fire sometime
  within the hour containing that moment, off by up to ~59 minutes. True
  minute-level accuracy needs either a materially more frequent cron
  (Vercel Pro likely supports it, not yet confirmed against Vercel's own
  current limits) or a different scheduling approach entirely (one
  scheduled callback per Request/ToDo rather than a periodic sweep) —
  flagged as a real addition, not just "add a fourth phase." Offered a
  cheaper middle ground, not yet chosen: keep the hourly cron and treat
  "minutes before" as best-effort/rounded-to-the-hour rather than
  literal. **Awaiting Jim's decision on precision vs. cost before any of
  this is built.**
- **"Minutes before" reminder — built end to end (2026-10-09) — migrations
  077/078 CONFIRMED RUN by Jim, 2026-10-09.** Supersedes the "awaiting Jim's
  decision" entry immediately above: Jim confirmed Vercel Pro supports
  cron down to once-per-minute with real per-minute precision (checked
  against Vercel's own current docs, not assumed), then proposed "for
  processing efficiency, could all 'minutes before' items created or
  changed be placed into a small table? then doing something against that
  table every minute would have a much smaller processing cost," plus
  5-minute increments starting at 0. Approved the resulting architecture
  verbatim ("please build it as recommended") and separately confirmed
  the default: "The default setting should be 10 minutes before."
  **Migration 077** adds `requests.reminder_minutes_before_enabled`/
  `_value`/`_sent_at` (same idempotency-column shape as the three existing
  Reminder types), four new `profiles` default columns split Request/ToDo
  per migration 044's own precedent
  (`request_reminder_default_minutes_before_enabled`/`_value`,
  `todo_reminder_default_minutes_before_enabled`/`_value`, defaults
  false/10), their four per-column grants, and a new table,
  `reminder_minutes_before_queue` (`request_id` primary key, `fire_at`,
  `created_at`, `sent_at`) — `service_role`-only grant, RLS enabled with
  no permissive policies (every access goes through the new cron route),
  plus a partial index on `fire_at where sent_at is null`. **Migration
  078** (same day, companion batch) exposes the new columns through the
  four existing SECURITY DEFINER functions the two recipient-facing
  Response screens already read/write — `get_request_by_token`/
  `get_received_request` (plain `create or replace`, jsonb return, no
  signature change) gain the three new fields read-only in their payload;
  `set_response_done_by_token`/`set_response_done_as_recipient` each gain
  two new trailing parameters (`p_reminder_minutes_before_enabled`/
  `_value`, both default null) — a genuine signature change, so both
  needed the drop-then-create treatment this file's own migrations
  069/070 already established for "a new parameter, not a RETURNS TABLE
  shape fight."
  New `app/api/cron/minutes-before/route.ts`, a separate route on its own
  Vercel Cron schedule (`vercel.json`, `*/5 * * * *`, alongside the
  existing hourly `/api/cron/tick`) — not folded into the hourly route,
  since Jim's own example (10 minutes for a call) could miss by up to 59
  minutes on an hourly check. Two passes each run: **Sync** upserts a
  freshly-computed `fire_at` (via a new `dueMomentUtc()` helper in
  `app/src/lib/cronTime.ts`, factored out of `hoursSinceLocalDateTime`'s
  own identical offset math, now shared by both) for every currently-
  eligible, not-yet-sent row (checkbox on, Due Date **and** Due Time both
  set — there's no exact moment to count back from with only a date — not
  Done, not archived, and for a ToDo, `profiles.todo_dates_enabled` on),
  then deletes any queue row that's no longer eligible. **Fire** selects
  queue rows whose `fire_at` has arrived, re-fetches each row fresh, sends,
  and on success marks the queue row's own `sent_at` (not an immediate
  delete — the next sync pass's cleanup step removes it once
  `requests.reminder_minutes_before_sent_at`, just set, makes it fail the
  eligibility query; matches the partial index's own "sent rows accumulate
  briefly, then get swept" assumption) plus the row's real idempotency
  column. Zone used to convert naive `due_date`/`due_time` into an absolute
  instant: the Recipient's own zone for a Request (falling back to the
  owner's), the owner's own zone for a ToDo — same convention the hourly
  route's own Recipient-facing vs. owner-facing phases already use.
  New email templates in `app/src/lib/email.ts` —
  `buildMinutesBeforeEmailSubject/Html/Text` (Request → Recipient) and
  `buildTodoMinutesBeforeEmailSubject/Html/Text` (ToDo → owner) — both
  reuse the existing `reminderNoticeLinkText`/`todoReminderLinkText`
  helpers for their CTA button (closing the same "...or to turn off
  notifications" conditional-wording gap fixed app-wide 2026-08-28/
  2026-09-28, rather than reopening it for a 4th template family) rather
  than inventing new button text. Deliberately doesn't claim exact-minute
  phrasing ("due in 10 minutes") — a send can trail the configured moment
  by up to this route's own 5-minute tick interval, so the body states the
  real Due Date/Time instead ("This is your requested reminder, 10 minutes
  before it is due. The Due Date and Time is..."). `ReminderSchedule`
  (used by the Initial Request email's own schedule sentence) gained a
  4th field, `minutesBefore`/`minutesBeforeValue` —
  `buildReminderScheduleSentence()` was rewritten from its old hard-coded
  0/1/2/3-active-day-branch shape to a generic phrase-list joiner, with
  every pre-existing (non-minutes) combination's exact output preserved
  byte-for-byte (verified by re-reading the old branches before
  replacing them) and new phrasing only for any combination that
  includes Minutes Before (e.g., "...Reminders: the day before and 10
  minutes before it is due."). `app/api/email/send-request/route.ts`'s
  own `reminderSchedule` construction (the one other call site) gained
  the two new fields, gated the same way `dayBefore` already is — only
  reported active if Due Time is actually set.
  UI: a 4th `.reminderitem` (checkbox + a `<select>` of 5-minute
  increments 0–120, "N minutes before") added to all six Reminders-
  until-Done screens — `CreateRequestForm.tsx`, `RequestDetailForm.tsx`,
  `ResponseDetailForm.tsx`, `RequestResponseForm.tsx` (built fully
  editable here too, matching the existing precedent that a recipient —
  signed-in or via the anonymous `/r/[token]` link — can already toggle
  Day before/of/after on their own view, not just the owner),
  `CreateTodoForm.tsx`, `TodoDetailForm.tsx` — each with its own
  eligibility gate (Due Date **and** Due Time both required, since
  there's no exact moment otherwise; same already-sent and
  archived/Done grey-outs the existing three checkboxes already have) and
  wired into each screen's own dirty-check/`hasChanges`/
  `remindersOnlyChanged` snapshot where one exists. Two new toggle+stepper
  rows added to `AccountForm.tsx`'s Requests (sent) and ToDos sections
  ("Default: Minutes-Before Reminder (`<select>` minutes)"), each reading/
  writing the matching default columns via a new `handleMinutesValueChange`
  helper (the numeric sibling of the existing `handleToggle`, same
  optimistic-update-reverted-on-failure shape). New `.reminderitem
  select`/`.checktext select` CSS (`app/globals.css`) explicitly set
  `font-size: 16px` — inheriting either parent's own smaller size (12.5px)
  would have reintroduced, on this one new control, the exact iOS Safari
  auto-zoom-on-focus bug fixed app-wide for every other field earlier in
  this same batch (see the entry above). `npx tsc --noEmit`/`npm run lint`
  clean across every file this batch touched. No mockup updated — none of
  the six Reminders-until-Done screens' static HTML models the banner at
  all (unchanged from every earlier entry in this family), and
  `AccountForm.tsx` has never had one.
- **Account Options' Minutes-Before default: wording/font follow-up, same
  day (2026-10-09).** Jim, from a screenshot: the `<select>`'s 16px font
  read oversized against the title's own bold 12.5px, and the minutes
  value sitting in a parenthetical after the title ("Default: Minutes-
  Before Reminder (10 minutes)") repeated the word "minutes." Both
  `AccountForm.tsx` call sites (Request and ToDo sections) reworded: the
  title is now plain "Default: Minutes-Before Reminder" with no
  parenthetical, and the `<select>` moved into the `.checknote` sentence
  itself — "Pre-fills the 'Minutes before' Reminder checkbox with `<select>`
  minutes when you create a new Request/ToDo...," so "minutes" appears
  exactly once. The select's own font-size stays 16px regardless of
  placement — required to avoid iOS Safari's auto-zoom-on-focus behavior
  (the same bug class fixed app-wide earlier this same day) — but now
  visually shrinks via a new `.minuteselect` CSS class
  (`transform: scale(0.8)`, with a small negative `margin-right` to close
  the layout gap the transform leaves behind) rather than reducing the
  real font-size, which would have reintroduced that bug. The six
  `.reminderitem select` controls on the Create/Detail screens are
  unchanged — Jim's report was specifically about this screen. `npx tsc
  --noEmit`/`npm run lint` clean.
- **Subscription pricing changed to `$39/1st yr (20% discount), `$49/yr
  thereafter, `$5/mo flat — across the whole product (2026-10-13), no
  migration.** Jim: "The WYP app pricing is modified to `$39/1st yr (a 20%
  discount), `$49/yr thereafter," with a brief same-message correction
  ("I was going to change it to `$36/1st yr - and mistakenly entered `$39 -
  but will stick with `$39") settling the final figure, and a separate
  later correction fixing the monthly companion price at a flat `$5/mo
  ("The month to month rate should `$5") — superseding an initial
  reasoned-but-unconfirmed `$5.99/mo placeholder (ratio-matched to the old
  `$2.95/mo vs. `$23.95/yr relationship) that was never Jim's own number.
  Replaces the `$17.95/yr flat price that had stood since v8.0 (2026-08-13's
  own history) and the `$23.95/yr-renewal/`$2.95/mo structure introduced
  2026-08-24/25/27 — the first time this product's pricing has changed
  since those two batches. `app/components/SubscriptionPanels.tsx` (the
  single source of truth since 2026-08-26 — `SUBSCRIBER_FEATURES`,
  `BecomeSubscriberPitch`, `PlanSummaryPanel`, `MySubscriptionSummary`) is
  the one live-component edit; `LandingPage.tsx` updates its own
  hand-duplicated pricing text (it imports `SUBSCRIBER_FEATURES` directly
  but never the dollar figures). `app/components/landing.css` was checked
  and deliberately left untouched — its one match is a dated historical
  comment narrating why `.subline` exists, using the *old* prices only as
  illustrative example text within that narration, not live content.
  Hand-synced per this project's own established convention (no import
  path exists from a static `.html` file to the live `.tsx` source):
  `design/marketing/WYP_landing_page.html`, `design/screens/
  WYP_subscribe_palette1.html`, `design/screens/WYP_about_palette1.html`,
  `docs/WYP onepager.html`. **Flagged, not fixed, while in
  `WYP_about_palette1.html`**: that mockup's own Free vs. Subscriber
  comparison table is missing the Receipt Confirmation/Data Retention rows
  added 2026-10-08 and still shows an odd "Support: Help files/Email" row
  with no live-app counterpart — a pre-existing, unrelated staleness, out
  of scope for this pricing-only pass. `docs/WYP Project Instructions.txt`
  (the Project-knowledge reference doc, separate from this file) had its
  one-line pricing summary updated to match.
  **`docs/WouldYouPlease_PRD_v12_10.docx` edited in place** — no python/
  pandoc/soffice/zip-CLI available in this sandbox (only `unzip`), so the
  `anthropic-skills:docx` skill's normal `merge_runs.py`/`validate.py`/
  visual-render workflow couldn't run; used PowerShell + .NET
  `System.IO.Compression.ZipArchive` instead, editing `word/document.xml`
  as a raw string and writing it back into the zip, with an
  `XmlDocument.LoadXml()` well-formedness check both before and after.
  Found the PRD had *always* used a single flat `$17.95/year` figure (zero
  occurrences of "23.95"/"25%"/"2.95" anywhere) — meaning it had never
  caught up to the 2026-08-24/25 two-tier restructure in the first place,
  a gap this same pass now closes along with the new 2026-10-13 price.
  Of 18 "`$17.95" occurrences found, 16 were live/current-fact mentions
  (Executive Summary, the Section 6 Monetization table, Section 6.2's
  Cost/Revenue Model narrative and its derived subscriber-revenue dollar
  figures, Section 9 base subscription, Section 9.6 My Phrases, Section 10
  Phased Roadmap, Section 13.2 Todoist/Asana competitor profiles, Section
  13.4 Market Gap) and were updated; 2 sit inside Section 15.1's own
  "Resolved (v7.0–v12.0 Owner Decisions)" table (the v8.0 "Annual
  subscription price?" row, the v12.0 "Billing period?" row) and were
  **left untouched**, same as this file's own Schedule-A-is-never-
  retroactively-rewritten convention applied to a second document — they
  correctly record what was decided at the time, and the v12.0 row's own
  "Monthly rejected" reasoning is already stale against the live app's
  2026-08-27 Monthly option in a way out of scope to reconcile here.
  **Section 6.2.3's revenue-table dollar figures were proportionally
  rescaled** to the new `$39 headline price (same per-subscriber ×
  price − Stripe-fee methodology the old flat-price model already used,
  just with the new constant) rather than left internally inconsistent
  with the updated headline price sitting right above them in the same
  section — Pilot/Year-1/Long-Term gross, net, and TOTAL cells all
  updated, plus the two Section 6.2.4 Findings bullets that quoted derived
  figures directly ("approximately breakeven" no longer holds at the new
  price, since Year-1 revenue now clearly exceeds infrastructure cost;
  the per-registered-user subscription-revenue figure moved from
  ~`$0.18/user/year to ~`$0.40). This is a straightforward rescale, **not**
  a rebuilt model — `docs/WYP_Hosting_Cost_Crossover_Model.xlsx` (the
  real, maintained cost/revenue workbook, 2026-08-24) remains the
  authoritative source and was not touched in this pass; said so
  explicitly in the new Schedule A entry below rather than silently
  leaving the two documents to drift apart on method. **New "v12.11"
  Schedule A entry appended** after the existing v12.10 entry (a plain
  `<w:p>` paragraph, not a table row — Schedule A turned out to be a flat
  sequence of paragraphs, simpler than the table-row structure assumed
  going in), documenting the price change, which sections were updated to
  match, which historical records were deliberately left alone and why,
  and that the revenue-table figures are a rescale, not a rebuild. No
  visual verification was possible (no headless browser/soffice/pdftoppm
  reachable in this sandbox, consistent with every other such limitation
  already noted in this file) — verified at the XML/text level only: the
  final file re-opened as a well-formed 25-entry ZIP with well-formed
  `document.xml`, the new v12.11 entry is present, both untouched
  historical entries were independently re-located and confirmed
  byte-identical, and the only remaining "`$17.95" occurrences (6 total)
  are the 2 Section 15.1 rows, the 2 Schedule A historical entries (v8.0,
  v12.0), and the new v12.11 entry's own 2 deliberate backward references
  to that history. One real-world snag along the way: the docx was
  transiently locked by a running `WINWORD.exe` process on the owner's own
  machine when the edited copy was first ready to write back — waited
  rather than forcing past it (never closes another program's open file
  without being asked), and the write succeeded once the lock cleared on
  its own. **The "WYP Tasks" part of Jim's own instruction is not yet
  resolved** — likely refers to the 2026-09-30 ToDo item tracking this
  exact sales-literature update, not yet confirmed or marked done; flagged
  for Jim rather than assumed. `app/src/version.ts` bumped by hand
  (`1.03.298`, matching `git rev-list --count HEAD`'s pre-commit value —
  `npm run build`'s own `prebuild` hook can't run in this sandbox, the
  known SWC-binary limitation noted elsewhere in this file). `npx tsc
  --noEmit`/`npm run lint` both clean across the whole batch. **Not yet
  committed or pushed** — awaiting Jim's own review of the full batch,
  per this project's own established practice of never committing
  unprompted.
- **Request Texting: SMS consent/verification flow built — migration 079
  confirmed run by Jim, 2026-10-13, new `twilio` npm
  dependency.** Jim is setting up Twilio for the eventual Request Texting
  feature (real Account SID/Auth Token/phone number now in
  `.env.local`/Vercel only — **never committed**; the Recovery Code was
  deliberately left out of any env file, since the app never calls Twilio
  with it — store it in a password manager instead). He hasn't finished
  Brand/Campaign registration and asked for exactly what's needed to get
  there: a carrier-compliant opt-in page, plus wording changes. Scoped
  deliberately narrow after discussion — **actual outbound SMS sending
  (texting Request notifications instead of emailing them) is explicitly
  deferred to a later phase**, once Campaign approval is in hand; this
  batch only builds the consent/verification side, which Twilio's own
  application process needs to see working first. Five open questions were
  asked and answered directly before building: `[User Name]`/
  `[requestor name]` in the consent text are the same person (the
  subscriber who owns the Contact); the page resolves identity via a
  durable, hashed, unguessable token (same pattern as `/r/[token]`), not a
  plain query param; the trigger is a one-time verification email sent
  when a subscriber first selects Text for a Contact, with an explanatory
  dialog on the chip click itself (Jim's own addition); STOP/HELP honored
  **both** ways — Twilio's own native keyword auto-reply (a console
  setting Jim still needs to configure, Messaging Service -> Integration
  -> Advanced Opt-Out) AND a web link, not link-only; consent lives as new
  columns directly on `contacts`, not a separate table, since it's 1:1
  with a Contact's own phone.
  **Migration 079** adds `contacts.sms_consent_token_hash`/
  `sms_consent_requested_at`/`sms_consent_given_at`/`sms_consent_phone`/
  `sms_opted_out_at`, plus five `SECURITY DEFINER` functions:
  `request_sms_consent` (owner-only, mints a token — same
  mint-fresh-never-recover-raw-token posture `issue_request_link` already
  established), `get_contact_for_sms_consent` (anon + authenticated,
  generic error for every failure, same posture as `get_request_by_token`),
  `set_sms_consent` (records approval, and — the recipient just confirmed
  the number is correct — overwrites the live `contacts.phone` too, not
  just the audit-trail `sms_consent_phone` column), `set_sms_opt_out`
  (the web-link Stop action, also reverts `send_by` to `'email'`), and
  `set_sms_opt_out_by_phone` (`service_role`-only, called from the inbound
  webhook, which only ever has a phone number, not a token — matches on
  `sms_consent_phone` specifically, not the plain `phone` column, so an
  unrelated Contact sharing a similar number can't be misattributed).
  **The one durable token drives two states once visited** — pending
  shows the opt-in form, already-consented shows a Manage/Stop screen —
  rather than minting a second token for the "manage" purpose.
  `sms_consent_phone` is stored E.164-normalized (+1, US-only — matching
  Add Contact's own single fixed +1 country code, whose own 2026-08-18
  header comment had already anticipated this exact need) by the app
  layer, not in SQL, so it matches Twilio's own inbound `From` format
  directly.
  New `app/textmessaging/page.tsx` + `TextMessagingForm.tsx` (no
  `RequireAuth` — the second anonymous-reachable route in the app besides
  `/r/[token]`; `useSearchParams()` for the `?token=` param, wrapped in
  `Suspense` same as `/login/page.tsx`'s own established precedent).
  Carrier-required disclosure wording is Jim's own literal spec
  (`docs/Twilio info.txt`, also saved by Jim himself as a reference file —
  **flagged**: it has the same real credentials in plaintext, untracked;
  never `git add` it). New `app/src/lib/email.ts` templates
  (`buildSmsConsentEmailSubject/Html/Text`) and
  `app/api/sms/send-consent-request/route.ts` (forwarded-JWT, no
  `service_role`, mirrors `send-request/route.ts`'s posture exactly —
  re-derives the Contact's own email and the owner's own display name
  server-side, never trusts the client for either). New
  `app/api/sms/inbound/route.ts` — Twilio's "A MESSAGE COMES IN" webhook
  (its URL needs configuring in the Twilio console, a Jim-side step);
  every request is signature-verified (`twilio.validateRequest`, HMAC over
  a deterministic `NEXT_PUBLIC_SITE_URL`-built URL + the form params,
  keyed by `TWILIO_AUTH_TOKEN`) and rejected outright (403) if invalid,
  since this endpoint is otherwise publicly reachable; matches STOP-family
  keywords itself and calls `set_sms_opt_out_by_phone` via `service_role`
  (the same narrow, already-established exception to "service_role never
  goes near the browser" that Attachments/cron already carved out — no
  session exists for RLS to scope an inbound webhook to), then always
  replies with an **empty** TwiML response so it never fights whatever
  Twilio's own console-level Advanced Opt-Out auto-reply sends.
  Both `AddContactForm.tsx` and `ContactDetailForm.tsx` unlock the Text
  chip for `tier === 'subscriber'` (previously `.is-locked` unconditionally,
  regardless of tier, since Text had zero wiring behind it at all before
  this batch) — clicking it opens a `.scrim`/`.modal` (§6.12) dialog
  explaining a verification email is about to go out; Confirm only stages
  `sendBy = 'text'`, the actual email fires on Save (mirroring every other
  staged-until-Save field in these forms). Contact Detail's status line
  (`.gatenote`, Jim's own screenshot wording) shows "Awaiting a text
  messaging approval for: ..." or "Contact-verified text-to number: ...",
  switching live off the loaded `sms_consent_*` columns. **No resend
  affordance yet** — a Contact stuck in "requested but never approved"
  can't currently be re-emailed from the UI; flagged as a follow-up, not
  built this batch. Footer buttons renamed app-wide via the one shared
  `AppFooter.tsx` ("Subscription Features and Options" ->
  "Subscription Features", "Privacy" -> "Terms and Privacy Policy") —
  confirmed this is genuinely one component, not duplicated across 9
  files as an earlier entry in this section had described (likely a later
  refactor this file's own history never caught up to). Privacy page
  retitled to match, gained a new Twilio sub-processor list entry (own
  judgment call, not explicitly asked — flagged rather than silently
  added) and Jim's own verbatim SMS Consent and Data Sharing paragraph.
  Landing page's own separate footer link and `WYP_about_palette1.html`'s
  mockup footer buttons updated to match for consistency (minor
  follow-through, not explicitly asked). **New `twilio` npm dependency**
  (webhook signature verification; the REST client for actual sending is
  unused so far, deferred to the next phase) — confirmed via
  `npm audit --omit=dev --json` that it introduces zero new vulnerable
  packages; the 9 pre-existing findings it was checked against (including
  a critical Next.js RCE advisory, on 16.2.12) are all unrelated to this
  batch and were not touched — worth a dedicated dependency-upgrade pass
  separately, flagged rather than bundled in here. `npx tsc --noEmit`/
  `npm run lint` both clean across the whole batch. No mockup — this
  feature family has none beyond Jim's own `docs/Twilio info.txt` spec.
- **Flagged, not built — invalidate a Contact's `sms_consent_token_hash`
  on opt-out (2026-10-13 campaign-registration conversation, same batch as
  migration 079 above).** Jim's own idea while sharing a real `/textmessaging?
  token=...` link as Twilio's requested opt-in proof: once a Contact opts
  out, the link should stop resolving at all. Not a live exploit today —
  `set_sms_opt_out`/`set_sms_opt_out_by_phone` already leave the link
  harmless (`TextMessagingForm.tsx`'s terminal "stopped" state has no
  Activate control, so the old link can't silently re-enable texting) —
  but it would reduce exposure, since there's no real reason an opted-out
  token should keep resolving to even a read-only status page. Deferred on
  Jim's own instruction ("flagged as a 'later' update"); if built, both
  `set_sms_opt_out(token)` and `set_sms_opt_out_by_phone(phone)` would
  need to clear `sms_consent_token_hash` alongside setting `sms_opted_out_at`
  — note this also means a future STOP-via-reply can no longer resolve a
  token to act through (fine, since `set_sms_opt_out_by_phone` matches on
  `sms_consent_phone`, not the token, so it's unaffected), but it also
  removes the one existing way a Contact could revisit the same link later
  to confirm their own stopped status — worth deciding at build time
  whether that status check is worth keeping a narrower, read-only-only
  token alive for, versus clearing it outright.
- **`/textmessaging?demo=1` — a stable public preview, built for Twilio's
  A2P 10DLC campaign review (2026-10-13, `TextMessagingForm.tsx`), no
  migration.** Twilio's automated opt-in checker couldn't follow the real
  token-gated link ("Your opt-in is collected in a chat widget or pop-up,
  so we couldn't verify it automatically") and their registration form has
  no file-upload field — their own stated fallback field asks for either a
  public URL (if the form is live) or, if it's "not live or is behind a
  login," two screenshots: the form itself, and what the customer sees
  after submitting. Rather than click through the real flow (which would
  have actually set `sms_consent_given_at` on one of Jim's real production
  Contacts just to produce a screenshot), `?demo=1` renders the identical
  markup/wording with fixed placeholder data (`DEMO_OWNER_NAME` = "Jane
  Smith," `DEMO_PHONE_DISPLAY` = a 555 number, never a real one) and
  short-circuits every handler — `handleActivate`/`handleStop` never call
  `set_sms_consent`/`set_sms_opt_out` in this mode, so clicking all the way
  through to the "Text Messaging is now active" confirmation screen (for
  the second required screenshot) writes nothing to the database. Fixed a
  small, real, pre-existing gap while wiring this up: the confirmation
  screen reads `data.phone`, which was never updated after a successful
  Activate — it showed the stale pre-fill value (or, in demo mode, nothing
  at all, since the placeholder data has no `phone`) instead of the number
  actually just submitted. Both the real and demo `handleActivate` branches
  now update `data.phone` to the submitted value before showing the
  confirmation screen. `npx tsc --noEmit`/`npm run lint` clean. No mockup —
  same as the rest of this feature family. **Not yet committed or
  pushed** — awaiting Jim's review.
- **`?demo=1` superseded same day by a dedicated `/textmessaging/demo`
  route (2026-10-13), after Twilio's automated opt-in checker kept
  returning the identical "we couldn't verify it automatically" message
  even once Jim submitted the new URL.** Root-caused rather than just
  resubmitted: `TextMessagingForm.tsx` (both the real token flow and the
  abandoned `?demo=1` mode bolted onto it) is a Client Component whose
  real content only exists after client JS runs — it starts in a `loading`
  state and sits behind the `Suspense` boundary `useSearchParams()`
  requires — so a crawler that doesn't execute JavaScript, or doesn't wait
  out a streamed Suspense fallback, would see nothing but "Loading…"
  regardless of which URL it was given. Jim's own suggestion (a dedicated
  path, not a query param) was the better fix anyway, and became the
  actual solution once combined with removing the Suspense/async
  dependency entirely: new `app/textmessaging/demo/page.tsx` is a plain
  Server Component (no `searchParams`, no `'use client'`, no Suspense) —
  nothing about deciding what to render is async or client-only, so its
  full markup is guaranteed present in the very first HTML response to
  any request. New `app/components/TextMessagingDemoForm.tsx` holds the
  actual form — a Client Component for the checkbox/Activate/Stop
  interactivity Jim still needs for his own click-through screenshots, but
  with plain synchronous `useState` only, no `useEffect`, so its first
  render (server and client alike) already shows the real content — no
  loading gate to hide behind. Still no Supabase import anywhere in this
  file, same `DEMO_OWNER_NAME`/`DEMO_PHONE_DISPLAY` 555-number placeholder
  data, same real-byte-for-byte consent wording. `TextMessagingForm.tsx`
  reverted to its original real-token-only state — the `isDemo` branches
  are gone, kept narrowly scoped to the one flow it was always meant for.
  `npx tsc --noEmit`/`npm run lint` clean. No mockup. **Not yet committed
  or pushed** — awaiting Jim's review, and awaiting confirmation this
  actually resolves Twilio's automated check once deployed (the
  JS-execution theory is a reasoned diagnosis from reading the code, not
  something confirmed against Twilio's own crawler behavior).
- **Twilio A2P 10DLC campaign reached "In Review" — not via the
  `/textmessaging/demo` route above (2026-10-14).** Jim: Twilio's own
  registration UI had real bugs (fields not clearing values, no working
  upload/paste for the screenshot their own guidance asked for) — he spent
  roughly six hours working with Google AI and ended up submitting the
  campaign via direct `curl` calls against Twilio's API rather than their
  web form. The `/textmessaging/demo` page built the day before may or may
  not have been what ultimately satisfied their opt-in-proof requirement —
  unconfirmed either way, since the campaign went through a different path
  in the end. **Small wording fix, same conversation**: the `/privacy`
  page's SMS Consent and Data Sharing paragraph dropped "is now or" —
  "No mobile information is now or will be shared..." → "No mobile
  information will be shared..." — a correction surfaced while finishing
  the campaign submission, not explained further by Jim. `npx tsc
  --noEmit`/`npm run lint` clean.
- **"Create your own Free Account" promo on `/r/[token]` now hides for a
  recipient who already has a WYP account — migration 080, confirmed run
  by Jim 2026-10-15.**
  Surfaced by Jim's own verification question (asking how the app presents
  this control and the "Copy to Create ToDo" button) rather than a bug
  report — confirmed the promo had shown unconditionally since it was
  built, even though `get_account_status_by_email()` (migration 076)
  already computes exactly this signal for the equivalent email-footer
  decision, just was never wired into the live page itself.
  `get_request_by_token` now also selects `ct.email` and calls
  `get_account_status_by_email()` internally, adding
  `recipient_account_status` (`'none' | 'free' | 'subscriber'`) to its
  jsonb payload — no new grant needed for `anon`/`authenticated`, since
  one `SECURITY DEFINER` function calling another executes at the outer
  function's own owner-level privileges, not the original caller's; no
  signature change, so a plain `create or replace` applies.
  `RequestResponseForm.tsx`'s `.promo` block ("Send it, Track it, Get it
  Done" / "Create your own Free Account") is now wrapped in
  `data.recipient_account_status === 'none'`, reusing the
  `RecipientAccountStatus` type already exported from `email.ts` rather
  than inventing a duplicate. `ResponseDetailForm.tsx` (the signed-in
  recipient's own screen) needed no change — it already has no such promo
  at all, by design, since that visitor obviously already has an account.
  **The "Copy to Create ToDo" button itself has no presentation rule** —
  confirmed via the same verification question: it always renders on
  Response Detail; only what the modal behind it offers varies (Category
  never offered there, Attachments only if the viewer is a subscriber and
  the source has one, Dialog only if the source thread isn't empty, and
  Mark-Done-vs-Archive-only depending on whether the Request is already
  Done) — this finding wasn't acted on, since there was nothing to fix.
  `npx tsc --noEmit`/`npm run lint` clean. No mockup — this feature family
  has none.
- **Two iPhones lost their signed-in state over a weekend — real root cause
  found via Supabase's own Auth Logs, `getCurrentUser()` retry helper built
  and swapped into 20 call sites across 14 files (2026-10-15), no
  migration.** Jim reported two iPhones (one Chrome, one Safari — both
  WebKit under Apple's own platform rules, which is why the identical
  symptom on both pointed away from a browser-specific cause) that had been
  signed in but sat untouched over a weekend, requiring a fresh login.
  Investigated methodically rather than guessed: ruled out an absolute
  session-length setting first (Supabase Dashboard → Authentication →
  Sessions: "Time-box user sessions" and "Inactivity timeout" both 0/
  "never"), then checked the refresh-token reuse-detection setting raised
  back on 2026-08-15 — found it's since been raised further, to 300
  seconds, Supabase's own maximum (no further headroom there either way).
  **Real evidence came from Jim pulling actual Auth Logs** around a short
  (~15-minute) version of the same symptom on 2026-10-13: every single
  `POST /token` in the whole log, at every timestamp, showed the identical
  routine `200 "token revoked: request completed"` + `login: Login`
  pairing — the normal success message for ordinary token rotation, not a
  distinct reuse-detection error anywhere — ruling that theory out
  completely. What the log actually showed: 15 straight minutes of
  `403 GET /user — token has invalid claims: token is expired`, in bursts
  of two or three roughly once a minute, with **no refresh ever attempted
  in between**, until something else eventually triggered one and it
  succeeded immediately.
  Root cause: `supabase.auth.getUser()` does a live round-trip against
  that exact `/user` endpoint and, unlike `getSession()`, does **not**
  auto-refresh an expired access token — it just fails. The 2026-08-18 fix
  only changed `app/page.tsx`/`RequireAuth.tsx` to `getSession()`; a grep
  found **14 other files still calling `getUser()` directly** —
  `AccountForm.tsx`, `AddContactForm.tsx`, `AppFooter.tsx`,
  `ArchiveForm.tsx`, `CalendarView.tsx`, `ContactDetailForm.tsx`,
  `CreateFreeAccountForm.tsx`, `CreateRequestForm.tsx`,
  `CreateTodoForm.tsx`, `MainScreen.tsx`, `PrivateCategoriesList.tsx`,
  `RequestDetailForm.tsx`, `SubscriptionForm.tsx`, `TodoDetailForm.tsx` —
  almost all grabbing the current user's own id for an insert, a
  legitimate use of `getUser()` (Supabase's own guidance recommends it
  over `getSession()` for exactly this trust-sensitive case, since it
  validates against the Auth server rather than a locally-cached token) —
  the actual bug was that none of them fell back to a refresh when it
  failed, just surfacing the raw failure every time. Compounds with
  ordinary browser behavior: a backgrounded tab's JS timers get throttled,
  which can stall Supabase's own proactive auto-refresh (normally renews a
  few minutes before the 1-hour access-token expiry) until the tab
  regains focus — so a long-idle tab's token can sit expired with nothing
  trying to fix it.
  **Fix**: new `getCurrentUser()` in `supabaseClient.ts` — wraps
  `getUser()` with exactly one retry: on any error, call `getSession()`
  (which checks expiry and refreshes internally, the same mechanism
  `app/page.tsx`/`RequireAuth.tsx` already rely on) and try `getUser()`
  once more; a genuinely signed-out visitor still fails the same harmless
  way afterward, so this only fixes the "token was merely stale" case.
  Swapped into all 20 call sites across the 14 files above via the same
  mechanical `sed` pass (import line + call-site text are byte-identical
  in every file, confirmed before the swap). `app/debug-session/page.tsx`
  deliberately left on the raw `supabase.auth.getUser()` call — it exists
  specifically to show that unretried behavior for diagnosis, swapping it
  would defeat its own purpose. `npx tsc --noEmit`/`npm run lint` clean.
  **Not yet confirmed against a real recurrence** — the only direct
  evidence is the 15-minute incident's own logs; the weekend-long case
  Jim originally reported is the same failure shape playing out over a
  much longer idle gap, not a separately-confirmed root cause of its own.
- **Migration 080 was documented out of order in `docs/Week6 - SQL
  history.txt` — found by Jim, fixed same day; new `docs/Week7+ - SQL
  history.txt` started for migration 081 onward (2026-10-15).** The `Edit`
  that added migration 080 anchored on `get_request_by_token`'s existing
  text and replaced it in place — which happened to sit physically before
  migration 079's own already-appended block, since migration 079 was
  added in a separate batch earlier that day. That silently violated this
  file's own "migrations are appended in creation order, never reordered"
  convention twice over: migration 080 landed before migration 079 in the
  file, and the edit overwrote migration 078's own documented function
  body in place rather than leaving it alone and redefining it later via a
  fresh `create or replace`, the pattern every other revising migration in
  this file already uses. Jim caught it by inspection ("migration 080
  seems to be located prior to migration 079"). Fixed by rebuilding the
  file from the last commit before migration 080 was ever added
  (`git show d2455ca:"docs/Week6 - SQL history.txt"`, which still has
  migration 078's original, unmodified function and migration 079 in its
  correct place) and re-appending migration 080's own header/function/
  grants/verify block at the true end of the file, after migration 079 —
  verified by diff that no content was lost or duplicated, only
  relocated. The database itself was never at risk — Jim runs migrations
  by copying the SQL he wants, not by replaying the file start to finish —
  this was a documentation-integrity bug only. Separately, Jim asked to
  start a new file for future migrations rather than keep extending
  Week6 (which had already grown past 8,000 lines, migrations 029-080,
  same way every earlier "WeekN" file outgrew its own literal week before
  it). New `docs/Week7+ - SQL history.txt` — empty of any real migration
  so far, with a header explaining the split and pointing back at Week6
  for migrations 001-080 — is now where migration 081 and onward belong.
- **Capacitor Android wrapper scaffolded (2026-10-16), per
  `WYP_Capacitor_Native_App_Strategy.md`'s own recommended build order's
  step 1 — Android chosen first per Jim's own request, since it has no
  Apple IAP/pricing dependency to resolve first. Nothing changed in the
  web app itself; this only adds a thin native shell around it.** New
  `@capacitor/core`/`@capacitor/android` (dependencies) and
  `@capacitor/cli`/`@capacitor/assets` (devDependencies) — confirmed via
  `npm ls sharp` that the one new transitive dependency flagged in `npm
  audit` (`sharp`) traces to Next.js itself, not Capacitor; no new
  vulnerable packages introduced by this batch. New `capacitor.config.ts`
  at the repo root (outside `app/`, per this file's own Repository-layout
  rule — Capacitor's project isn't something Next renders) — **remote
  content**, not bundled: `server.url` points at `https://
  www.wouldyouplease.com` (the canonical `www.` host directly, not the
  bare apex, which 308-redirects at the Vercel domain level — same
  redirect this file's own 2026-08-22 email-logo entry already traced),
  so the WebView loads the live, continuously-deployed site exactly like
  a browser would; ordinary web feature work needs no new app-store
  build or re-review, only a change to the native shell itself does.
  `capacitor-www/index.html` is a near-empty placeholder — Capacitor's
  CLI requires a `webDir` to exist on disk even in remote mode, but its
  content is never shown to a user with a working connection. New
  `android/` — the full generated Gradle project (`appId
  com.wouldyouplease.app`, `minSdkVersion 24`, `compileSdkVersion`/
  `targetSdkVersion 36`) — Capacitor's own generated `.gitignore` inside
  it already correctly excludes `local.properties` (the machine-specific
  SDK path), `.gradle/`, and `build/`; confirmed via `git add -n` that
  none of those would be staged. Real launcher icons and a splash screen
  were generated via `@capacitor/assets` from `assets/icon.svg` (a copy
  of the existing `public/icons/icon-source.svg` brandmark, kept in
  `assets/` as the source for future regeneration via the new `npm run
  cap:icons` script) — replacing Capacitor's own generic default
  placeholder icon; the splash screen is Capacitor's auto-generated
  default composition (icon centered on a plain background) and hasn't
  been otherwise art-directed, flagged as a follow-up, not a blocker.
  New `npm run cap:sync`/`cap:icons`/`android:open` scripts. `npx tsc
  --noEmit`/`npm run lint` both clean.
  **Cannot be built or run from this sandbox** — confirmed via direct
  checks (`java -version`, `$env:ANDROID_HOME`, common Android Studio/SDK
  install paths) that this Windows machine has no JDK, Android SDK, or
  Android Studio installed; same "built here, verified by Jim locally"
  posture this file's own `npm run build`/SWC-binary limitation has
  documented since Week 1. **Next step is Jim's own**: install Android
  Studio (which bundles a compatible JDK), open the generated `android/`
  folder in it, let Gradle sync, and run on an emulator or a USB-
  connected device — no Google Play Console registration or any other
  store step is needed for this. iOS (`npx cap add ios`, a matching
  `ios/` project) is deliberately not started in this batch, per Jim's
  own "Android first" — nothing above blocks adding it later.
- **Capacitor Android wrapper confirmed working end to end on real
  hardware — a Samsung Galaxy S24+ (2026-10-16), same day as the
  scaffolding above.** Jim built it himself in Android Studio (installed
  fresh, no JDK/SDK present on it before this) and ran it directly on his
  phone over USB rather than an emulator, after Windows' Memory
  Integrity/Core Isolation feature kept nagging the Android Emulator about
  a performance conflict — a known, harmless warning, not an error, but
  sidestepped by testing on the real device instead, which is arguably the
  more meaningful test anyway. Confirmed: the app installs as
  `com.wouldyouplease.app` (verified via Android Studio's Device Explorer
  → Processes, PID present and running independently of any USB/IDE
  connection — a built app needs Android Studio only to *push* a new
  version, never to launch an already-installed one), opens full-screen
  with no browser chrome, loads the real landing page, and — using the
  numeric sign-in **code** field rather than tapping the magic-link
  itself, per this file's own 2026-09-29 iOS-standalone precedent, since a
  native Android WebView has the identical storage-isolation problem a
  home-screen icon has on iOS (a tapped link opens Chrome, not the app,
  and the resulting session never reaches the app's own WebView storage)
  — signed in successfully and landed on the real Main Screen.
  **Two real native-wrapper gaps surfaced and flagged for later, not
  blocking**: (1) **Printing doesn't work** — Jim told the difference
  from a separate, pre-existing icon (the browser-installed PWA shortcut
  from 2026-08-18's `beforeinstallprompt` work, which happens to share the
  same name/icon artwork and is easy to tap by mistake) because that one
  runs inside Chrome itself, which natively implements `window.print()`,
  while Capacitor's own embedded WebView does not — printing from a
  WebView needs the host Android app to explicitly wire up Android's
  `PrintManager` (e.g. via `WebView.createPrintDocumentAdapter()` in a
  custom native handler, or a dedicated Capacitor print plugin), which
  this scaffolding batch didn't add. (2) **Native Add to Calendar** —
  already item 4 in `WYP_Capacitor_Native_App_Strategy.md`'s own
  recommended build order (replacing the client-side `.ics`-Blob-download
  path, unreliable on Android per this project's own earlier
  investigation, with a real native-calendar plugin), re-confirmed as
  wanted. Both deferred, per Jim: "We can do it later." No code changed
  in this entry — this is a verification/status log only.
- **Native print and native Add to Calendar both built for the Android
  wrapper (2026-10-16), closing the two gaps flagged the same day above.**
  Jim also asked whether printer choice (e.g. defaulting to "Save as PDF"
  when away from a home network printer) could be remembered for a
  session, in either the wrapper or the vanilla PWA — answered directly:
  that's OS/browser territory (Chrome's or Android's Print Spooler's own
  "last destination" memory), not something this app's JS can control or
  override in either path. Offered a real buildable alternative — a
  separate "Export as PDF" action bypassing the destination picker
  entirely — but via `AskUserQuestion` Jim chose the simpler, lower-risk
  option: standard native printing only, accepting whatever Android's own
  Print Spooler remembers or doesn't.
  **Native print** — new `android/app/src/main/java/com/wouldyouplease/app/
  NativePrintPlugin.java`, a local custom Capacitor plugin (not an npm
  package) registered in `MainActivity.java`. Reuses Android's own
  `WebView.createPrintDocumentAdapter()` (already knows how to render the
  current page to PDF — no custom rendering needed) wrapped in a thin
  delegating `PrintDocumentAdapter` whose only real job is learning the
  moment Android's print framework calls `onFinish()` — the one reliable
  "truly done" signal the framework gives an app, since
  `PrintManager.print()` itself returns the instant the dialog launches,
  well before the user has done anything with it. The plugin's own
  `PluginCall` is deliberately held open (not resolved until `onFinish()`)
  for exactly this reason: resolving early and immediately resetting the
  calling screen's `showPrint`/`afterprint` state could unmount the live
  `.print-report` DOM content Android's adapter is still asynchronously
  reading from. On the TypeScript side, this required changing **exactly
  one function** — `printWithExpandedWindow()` in `app/src/lib/platform.ts`,
  the one shared helper all 9 Print-button screens (MainScreen, Archive,
  Create Request, Request/ToDo Detail, Response Detail, Contacts, Private
  Categories, Calendar View) already funnel through — gaining a
  `Capacitor.isNativePlatform()` branch that calls the new plugin
  (`app/src/lib/nativePrint.ts`) and, once its Promise resolves, dispatches
  a synthetic `'afterprint'` DOM event so every one of those 9 screens'
  own existing `window.addEventListener('afterprint', ...)` reset logic
  keeps working completely unmodified. None of those 9 files needed any
  change at all.
  **Native Add to Calendar** — new `NativeCalendarPlugin.java`, same local-
  plugin pattern, using `Intent.ACTION_INSERT` against
  `CalendarContract.Events.CONTENT_URI` — the standard "hand off to the
  user's own Calendar app" pattern, needing **no** `WRITE_CALENDAR`/
  `READ_CALENDAR` runtime permission at all, since the Calendar app itself
  performs the actual write once the person reviews and taps Save there.
  Needed one new `AndroidManifest.xml` `<queries>` block (Android 11+
  package-visibility rules otherwise silently hide even an installed
  Calendar app from `Intent.resolveActivity()`). **Deliberate trade-off,
  flagged rather than silently decided**: the existing
  `AddToCalendarAlarmsDialog.tsx` (2026-09-17, lets a person pick RFC 5545
  VALARM reminder offsets embedded in the `.ics`) has no equivalent on this
  Intent — there's no public extra for pre-setting a reminder this way —
  so all four Add-to-Calendar call sites (`RequestResponseForm.tsx`,
  `ResponseDetailForm.tsx`, `TodoDetailForm.tsx`, and `CreateTodoForm.tsx`'s
  more involved stage-then-Save flow) skip that dialog entirely on native
  and call the plugin directly; whatever reminder the Calendar app itself
  defaults to applies instead, and the person can still add one manually
  before tapping Save there. New shared `buildCalendarEventFields()` in
  `app/src/lib/ics.ts`, extracted verbatim out of `buildIcsContent`'s own
  date/title/description computation (same derivation, two output shapes —
  an RFC 5545 VEVENT string for the existing `.ics`/web path, or plain
  JS `Date`/string values an Android Intent extra can carry directly for
  the native path) — `buildIcsContent` itself now calls this shared
  function rather than duplicating the logic, with byte-identical output
  confirmed by inspection before and after the refactor.
  **Also fixed in this batch**: `eslint.config.mjs` gained an
  `android/**` ignore — ESLint was picking up a generated build artifact
  (`android/app/build/.../native-bridge.js`, Capacitor's own bundled
  runtime, copied there by Jim's own earlier Gradle build) and reporting
  16 warnings against it; the native Android project is Java/Gradle, not
  JS/TS, and was never meant to be linted by this config at all. `npx tsc
  --noEmit`/`npm run lint` both clean across the whole batch. **Not yet
  built or tested** — same "written here, built and verified by Jim
  locally" posture as everything else in this Android effort; next step
  is pulling this batch and rebuilding in Android Studio.
- **iOS Capacitor wrapper scaffolded (2026-10-16), per Jim's own "we should
  probably do the iPhone Capacitor version next" — Jim has several active
  iPhone testers vs. one Android one.** A real, Mac-only constraint
  surfaced first: building an iOS app requires Xcode, which only runs on
  macOS — confirmed Jim's own spare hardware (a 2012 Mac Mini, A1347, 4GB
  RAM) can't do this, since it's officially capped at macOS Catalina
  (2019) and current Xcode needs Sonoma or later. Researched cloud Mac
  rental options at Jim's request (MacStadium, MacinCloud, AWS EC2 Mac,
  Scaleway, Codemagic) via live web search — MacinCloud's prepaid-block/
  hour-rounding billing and AWS's 24-hour-minimum-per-allocation (even a
  2-hour session bills a full day, ~$15-16) look like the likely source of
  the "expensive" Reddit reputation Jim had heard about; Scaleway came out
  as the best fit for WYP's actual usage pattern (occasional native
  changes, not constant) — confirmed directly against Scaleway's own
  pricing/docs pages, not secondhand: a modern M4 Mac mini (16GB RAM,
  10-core) at €0.22/hr or €149/mo, same 24-hour minimum lease as AWS but a
  much gentler one (~€5.28/session vs. AWS's ~$15-16), and monthly
  commitments can't be downgraded back to hourly (only the reverse), so
  hourly is the safer starting choice given how infrequent native changes
  have been so far.
  **Scaffolding itself succeeded from this Windows sandbox** — generating
  an Xcode project (`npx cap add ios`) needs no Mac/Xcode at all, only
  actually opening/building/running it does, same split as Android's own
  `npx cap add android` vs. Android Studio. New `ios/` — Capacitor 8.x
  defaults to **Swift Package Manager**, not CocoaPods, for this project
  (confirmed via the generated `ios/App/CapApp-SPM/` folder and
  `Package.swift`) — a real simplification over the older CocoaPods-based
  template: no separate Ruby/CocoaPods toolchain or `pod install` step
  needed at all, Xcode resolves Swift Package dependencies itself the
  moment the project is opened, the same "just open it and let the IDE
  sync" experience Android Studio already gave. Confirmed `appId`/
  `appName` from the existing `capacitor.config.ts` carried through
  correctly (`com.wouldyouplease.app` in `project.pbxproj`, "Would You
  Please" as `CFBundleDisplayName` in `Info.plist`) — same single config
  file now drives both platforms. Real launcher icons and a splash screen
  generated via `@capacitor/assets --ios` from the same `assets/icon.svg`
  source Android's own icons already use — one shared brandmark, two
  platforms. New `npm run cap:icons:ios`/`ios:open` scripts, mirroring
  the Android ones. `eslint.config.mjs` gained an `ios/**` ignore
  alongside the existing `android/**` one, pre-emptively (same reasoning
  as that one — Swift/Xcode, not JS/TS). Confirmed via `git add -n` that
  the generated `ios/.gitignore` (Capacitor's own template) already
  correctly excludes `Pods/`, `DerivedData`, and `xcuserdata` (Xcode's own
  local, machine-specific state, the direct equivalent of Android's
  `local.properties`) — nothing machine-specific would be committed. `npx
  tsc --noEmit`/`npm run lint` both clean. **Cannot be built, opened, or
  tested from here at all** — no Mac exists in this workflow yet; next
  step is Jim's own, once a Scaleway (or other) Mac session is actually
  running: open `ios/App/App.xcodeproj` (or the `.xcworkspace`, if SPM
  resolution creates one) in Xcode, let Swift Package Manager resolve,
  connect an iPhone or use the Simulator, and Run — same shape of
  first-run friction as Android (a code-signing/Apple ID prompt is the
  likely iOS-specific equivalent of Android's JDK-selection dialogs) is
  expected and not yet experienced firsthand. The native print/calendar
  plugins just built for Android (`NativePrintPlugin.java`/
  `NativeCalendarPlugin.java`) have **no iOS counterpart yet** — those
  would need their own Swift implementations, not yet started, flagged as
  the next real piece of native work once Mac access exists to build and
  test one.
- **Sign-in code failure message clarified for a real, previously-unflagged
  failure mode — John (private tester) reported it, 2026-10-17, no
  migration.** John's email flow: signed out, signed back in, got a
  sign-in email carrying both the magic link and the numeric code (same
  email, two redundant ways to complete the same OTP challenge). He
  tapped the **link** first (opened Chrome, same iOS link-vs-app-isolation
  behavior already documented for the 2026-09-29 code-fallback feature),
  then went back to the web app and typed the **code** — which failed with
  a bare "Token has expired or is invalid." Root cause, confirmed against
  Supabase's own `auth-js` error-codes source
  (`node_modules/@supabase/auth-js/.../error-codes.ts`): the link and the
  code both redeem one shared one-time challenge server-side — completing
  sign-in via either one invalidates the other, and Supabase's own
  `otp_expired` code/message doesn't distinguish "genuinely timed out"
  from "already used by its own sibling." `app/login/page.tsx`'s
  `handleVerifyCode` now checks `verifyErr.code === 'otp_expired'`
  specifically and shows a message naming both real causes ("This code is
  no longer valid. If you also clicked the link in that email, using
  either one uses up both — please request a new code or link below.")
  instead of the raw Supabase text — "below" correctly points at the
  existing "send it again" button a few lines down in the same screen.
  Any other `verifyOtp` error still shows Supabase's own message
  unchanged. **Separately answered, not a code change**: John also asked
  whether this was caused by the 2026-10-15 `getCurrentUser()` session-
  refresh fix — confirmed no, that fix only wraps `getUser()`/`getSession()`
  for an *already-established* session's token refresh, a completely
  separate code path from `signInWithOtp`/`verifyOtp`'s own one-time
  sign-in challenge. Also answered, not built: whether the Capacitor
  native app would resolve John's other complaint (an emailed link opening
  Chrome instead of "the app") — explained this needs its own deliberate
  setup (iOS Universal Links: an `apple-app-site-association` file hosted
  on the domain, plus the Associated Domains capability in Xcode, which
  needs a real paid Apple Developer Program membership) rather than being
  a side effect of the Capacitor wrapper merely existing, and even then
  only helps someone who already has the app installed — a first-time
  recipient with no account correctly falls through to Safari either way,
  since `/r/[token]` is deliberately the anonymous, no-account-needed
  path. `npx tsc --noEmit`/`npm run lint` clean. No mockup — this screen's
  own static HTML has no error-state JS to update.
- **Twilio A2P 10DLC campaign approved — confirmed by Jim, 2026-10-19,
  unblocking the real outbound-SMS phase migration 079 (2026-10-13)
  deliberately deferred.** Campaign status shows "Approved" in the Twilio
  Console (Trust Hub → Registrations → A2P 10DLC Campaigns), use case "Low
  Volume Mixed," Brand name "Would You Please." This is the same campaign
  Jim finished registering himself via direct `curl` calls against
  Twilio's API on 2026-10-14, after the registration UI's own bugs made
  the web form unusable — see that entry above. **Nothing built yet** —
  actually sending Request notifications via SMS instead of (or alongside)
  email is real, unscoped work: which notifications go by text vs. email,
  how a Contact's existing `send_by` preference interacts with it, the
  Messaging Service SID's own env var wiring, and reusing (or not) the
  existing `email.ts` template content for SMS's much shorter format are
  all open questions, not yet discussed with Jim. Flagged as the next
  real piece of Request Texting work, pending Jim's go-ahead on scope.
- **"Features Exposure" Stage 1 built — Repeat redesigned to a 3-concurrent
  cap, new "Show Add Repeat option" toggles for both Requests and ToDos,
  Account Options reordered/relabeled with squint-test keyword prefixes
  (2026-11-02) — migration 086 DRAFTED, NOT YET CONFIRMED RUN.** First of
  the staged build plan agreed for Jim's own "Features Exposure" design
  (per-Request/ToDo discoverability for optional features, discussed at
  length before any of it was built): shared infrastructure first, both
  Requests and ToDos at once, before the Features checkbox band itself
  (Stage 2/3, not started this batch).
  **Repeat's free-tier limit redesigned outright** — Jim, after being shown
  the old per-series 5-occurrence cap's real gap (a series set to Stops
  Repeating "Never" would silently stop generating at occurrence 6 with
  nothing telling the owner it happened): "I think the limit based on
  concurrent repeating Requests is sufficient, the repetition limit is not
  needed... let's switch it to 3 concurrently repeating Requests. I only
  want free account users to 'experience it', not fulfil all of their
  needs." `FREE_TIER_MAX_REPEAT_OCCURRENCES` (2026-08-27) is gone;
  `app/src/lib/repeatRule.ts` now exports `FREE_TIER_MAX_CONCURRENT_REPEATS
  = 3` and a shared `activeRepeatHeads()` reducer (the same "most recent
  occurrence per series" logic `MainScreen.tsx`'s own `repeatingHeadIds()`
  already used for its "Repeating" filter chip — kept as a separate copy
  there, consolidated here as the one shared home for every
  concurrent-cap consumer). `app/api/cron/tick/route.ts`'s Phase E no
  longer checks tier against an occurrence count at all — once admitted, a
  series now runs to its own Stops Repeating condition completely
  unconstrained. New behavior instead: when a series *does* reach its own
  natural stop, the cron job now clears `repeat_rule`/
  `repeat_occurrence_index` on that final row (same effect as the owner's
  own manual Remove) — this is what keeps "repeat_rule IS NOT NULL" an
  accurate signal of "still actively repeating" everywhere it's read,
  without it a naturally-stopped series would occupy a free-tier
  concurrent slot forever.
  **Enforcement moved entirely into `RepeatControl.tsx` itself** — no prop
  threading needed across any of the four call sites (Create Request,
  Request Detail, Create ToDo, ToDo Detail): the component fetches its own
  owner-scoped count (`requests` RLS already restricts reads to the
  signed-in owner, no explicit filter needed) whenever `tier === 'free'`,
  and greys its own Add Repeat button once at the cap — but only when
  adding a *new* Repeat (`rule === null`); editing or removing an
  already-repeating item never needs a free slot, it already has one. The
  greyed state shows real, always-visible explanatory text now (Jim,
  separately: "there is an explanatory text addition while the Add Repeat
  is greyed") rather than only a title-attribute tooltip, unreachable on a
  touch device — applies to every disabled reason (no Due Date yet,
  archived, and the new at-cap case), not just the new one. The at-cap
  note includes an underlined "Review/modify Repeats" link (`.linkbtn`)
  opening a new two-step dialog, built entirely inside RepeatControl.tsx:
  a list of the owner's 3 active series (type — Request or ToDo, derived
  from `contact_id` — plus a truncated description) each with its own
  Remove control, which opens a confirmation view (Jim's own spec: "a text
  view in a dialog of Date, Recipient, Last Due Date, Last Done Date,
  Description" — "Date" is the series' own `created_at`, "Last Due/Done
  Date" are the currently-active occurrence's own values, "Recipient"
  blank for a ToDo) before actually clearing that row's `repeat_rule`.
  Confirming closes the dialog outright — Jim: "just close, allow them to
  repeat the effort or move to something else" — no auto-continue into
  whatever action they were originally trying to take.
  **The already-live "Add Repeat requires a Contact" bug Jim reported
  turned out not to exist** — read all four call sites' actual `disabled`
  logic before touching anything; every one was already Date-only (plus
  archived on Detail screens), no Contact dependency anywhere in the
  current code. Flagged back rather than assumed and "fixed" blind.
  **Migration 086** adds `profiles.request_repeat_enabled`/
  `todo_repeat_enabled` (both off by default — Jim: "I expect that most
  free accounts users will not use it," same reasoning the `todo_time_enabled`/
  Private Category splits already used for a brand-new toggle), each with
  its own per-column grant to `authenticated`. Both gate whether
  `RepeatControl` renders at all on their respective Create/Detail
  screens — same "whether a feature is offered at all" precedent
  `request_category_enabled`/`todo_category_enabled` already established,
  not yet wired to any Features-band checkbox since that doesn't exist
  yet. All four call sites updated to read and gate on the new column
  (ToDo's own gate is `todoDatesEnabled && todoRepeatEnabled`, matching
  its existing Date dependency).
  **`AccountForm.tsx` reordered and relabeled** to match the Features chip
  order Jim's own mockups establish — Requests (sent): Time, Categories,
  Confirmation, Repeat, Reminders (+ its own sub-settings, then the two
  Notify Me toggles unchanged at the end); ToDos: Date, Time, Categories,
  Repeat, Reminders. New `.checkword` CSS (brand-blue, bold, 13.5px) gives
  each of the five primary toggle titles a single-word prefix matching its
  Features chip exactly — Jim's own "squint test": "whether or not they
  can squint and visually understand what is being presented." Only the
  five primary toggles get this — a sub-setting within a feature (Always
  show Send Reminder button, the Day Before/Of/After/Minutes-Before
  defaults) has no Features chip of its own to match, so those stay plain
  text, unprefixed. Confirmation's own title shortened to "Show optional
  Receipt Confirmation" (from "Optionally add a Receipt Confirmation to a
  Request") to fit on one line alongside its new prefix, per Jim's own
  mockup — still Subscriber-gated, unchanged. The new Repeat toggles'
  checknote text is adapted from Jim's own mockup wording to describe
  today's actual behavior (gates whether the Add Repeat band renders at
  all) rather than referencing the Features checkbox band directly, since
  that doesn't exist yet — flagged as a wording detail likely worth
  revisiting once Stage 2/3 actually builds the band.
  **Every "up to 5 occurrences" reference to the old cap swept and
  updated** to the new "up to 3 at once" / "up to 3 repeating at once"
  phrasing across the app and every hand-synced marketing copy: both Help
  topics (`CreatingRequestHelp.tsx`, `TodoFeaturesHelp.tsx`),
  `SubscriptionPanels.tsx`'s `FREE_TIER_ADVANCED_FEATURES`/
  `COMPARISON_ROWS` (the single source of truth Account Options, `/account/
  subscription`, and the live landing page all read from), and the three
  static files with no import path to that source
  (`design/marketing/WYP_landing_page.html`, `docs/WYP onepager.html`,
  `design/screens/WYP_about_palette1.html` — the retired
  `docs/onepager_2 - RETIRED.html` deliberately left untouched, per its
  own established "historical record" status).
  **Not built this batch, per the agreed staged plan**: the Features
  checkbox band itself on Create Request/Create ToDo (Stage 2/3 — build on
  Create Request first, review the look on a real phone, then port to
  Create ToDo); the Housekeeping-link deep-link-into-the-right-Account-
  Options-section behavior (small, saved for last once both sections are
  in their final shape); the retain/discard confirmation dialog for
  unchecking a Features checkbox with data staged underneath (applies once
  the band exists); and the website/landing-page "No App to install"
  wording Jim flagged as now actively discouraging the kind of iOS/Android
  native-app use the app now supports — deliberately deferred to the
  iOS/Android distribution conversation itself, since the right wording
  depends on what's actually publicly installable (TestFlight External
  Testing is invite-only, no Play Store listing exists yet) at the time
  it's written. `npx tsc --noEmit`/`npm run lint` both clean across the
  whole batch. No mockup updated — this feature family has none beyond
  Jim's own pasted Account Options/Create screen mockups.
- **Real Stripe billing — Sign Up, Cancel Renewal, and Buy Add'l Storage
  all wired end to end; a $19 private-tester 1st-year rate — migration 088
  CONFIRMED RUN by Jim, 2026-11-04. New `stripe` npm dependency (zero new
  vulnerable packages, checked via `npm audit`).** Jim: "perhaps we could
  hook up [the subscribe process] completely. The subscription should be a
  reduced rate — only $19.00 for testers — for the 1st year. some 'testor
  only' visible text explanation could be offered." Every prior "checkout
  isn't available yet" stub (`SubscriptionCheckoutButton`, Cancel Renewal,
  Buy Add'l — all since 2026-08-24/25) is now a real Stripe call. **Scoped
  via `AskUserQuestion` before building**: Jim had no Stripe account yet
  (though his CA C-Corp and bank account are already in place — nothing
  blocking him from creating one), so nothing in this batch could be
  tested end to end against a live key in this sandbox (no network route
  to Stripe's API, same limitation as every other external-service
  integration here); the $19 tester rate applies to anyone on
  `beta_allowlist`, shown directly on the Subscribe screen itself any time
  during testing — no separate "testing is wrapping up" trigger, Jim's own
  confirmed scope; and build-everything-at-once was confirmed only after
  Jim asked whether it costs more in Stripe fees — researched live
  (`WebSearch`, since fee schedules change and this is a real financial
  decision): Cancel Renewal has **zero** incremental cost (no transaction
  occurs), and Buy Add'l Storage bills at the exact same 2.9% + $0.30/charge
  rate Sign Up itself already pays, with Stripe Billing's 0.7%-of-recurring-
  volume cut already incurred by having any recurring subscription at all —
  so "Everything" introduces no new fee tier over "Sign Up only."
  **Pricing mechanism**: not two separate Price objects for "$39 1st
  year"/"$49 renewal" — one real recurring Price ($49/yr) plus a
  `duration: 'once'` Coupon that only ever discounts the very first
  invoice (`amount_off: 1000` = $10 off = $39.00 for the general public;
  a second coupon, `amount_off: 3000` = $30 off = $19.00, applied instead
  whenever the caller is a tester). Every renewal after the first bills
  the plain $49 with no coupon involved — Stripe's own standard "intro
  price" pattern, needing no cron job or scheduled price-switch on this
  app's side. Monthly ($5/mo) is a second, separate flat recurring Price
  with no discount ever, matching its existing "low-commitment
  alternative, not a cheaper path" framing. New `app/src/lib/
  subscriptionPricing.ts` — the dollar figures and the Buy Add'l six-
  months-out pricing rule, moved out of `SubscriptionPanels.tsx` (a 'use
  client' file, unimportable from a route handler) into a plain, import-
  anywhere module, so the price the UI *shows* and the price Checkout
  *charges* can never drift apart — the storage-addon route recomputes it
  server-side from the account's own `subscription_renewal_date`, never
  trusting a client-supplied dollar amount.
  **New `app/src/lib/stripe.ts`** (server-only — never imported from a
  'use client' file) wraps the Stripe SDK client plus `must()`-style env-var
  getters for the Price/Coupon ids `docs/stripe-setup.mjs` produces.
  **Four new routes under `app/api/stripe/`**: `create-checkout-session`
  (forwarded-JWT, decides the $19-vs-$39 coupon itself via `is_beta_tester()`
  — never trusts the client's own belief about tester status, same "the
  locked button is a courtesy" posture every other gated write in this app
  already takes), `create-storage-checkout-session` (forwarded-JWT, re-
  checks `tier === 'subscriber'` server-side), `create-portal-session`
  (forwarded-JWT — Cancel Renewal redirects to Stripe's own hosted Billing
  Portal rather than a custom cancellation screen: it already shows the
  renewal date, offers Cancel-at-period-end, payment-method update, and
  invoice history, all for free, so nothing custom needed building), and
  `webhook` (service_role — the one place profiles.tier/
  subscription_renewal_date/stripe_subscription_* actually get written for
  a real subscription; verifies Stripe's own signature over the **raw**
  request body before trusting anything in it). All three forwarded-JWT
  routes create-or-reuse a Stripe Customer per account, persisting the id
  back via a new narrow `set_stripe_customer_id()` RPC rather than a raw
  column UPDATE — deliberate, since the value happens to always be
  server-computed in this app's own code today, but a direct grant would
  make that an unenforced assumption instead of a structural guarantee.
  **Migration 088**: four new `profiles` columns
  (`stripe_customer_id`/`stripe_subscription_id`/
  `stripe_subscription_status`/`stripe_cancel_at_period_end`) — **three of
  them get no `authenticated` grant at all**, by design, matching the
  exact reasoning migration 035 already gave for revoking migration 024's
  own blanket `tier` grant: an unconditional column grant would let a
  client UPDATE its own subscription status directly, bypassing every gate
  the UI shows. Only the webhook (service_role, bypasses grants entirely)
  ever writes those three; `stripe_customer_id` goes through
  `set_stripe_customer_id()` instead of a grant, and that function itself
  refuses to ever overwrite an already-linked customer id. New
  `is_beta_tester()` (same `auth.uid()` → email → allowlist-membership
  shape as `can_toggle_tier()`, migration 035, just checking
  `beta_allowlist` instead of the narrower `tier_toggle_allowlist`) is the
  **only** thing that decides the $19 rate — granted to `authenticated`,
  since it's read-only and grants no capability beyond "which price do you
  see." New `stripe_webhook_events` table (service_role only) guards
  webhook idempotency — Stripe both can and does redeliver the same event
  (retries, dashboard resend), and without this a redelivered Buy Add'l
  Storage purchase would double-credit the storage grant.
  **Client wiring** (`SubscriptionPanels.tsx`, `SubscriptionForm.tsx`,
  `AccountForm.tsx`): `BecomeSubscriberPitch` gained an `isTester` prop
  (both call sites fetch it the same way they already fetch
  `canToggleTier`) and now shows the $19 price plus the tester-only
  explanatory italic note Jim asked for whenever it's true; a new, second
  "Or sign up monthly instead" link sits under the primary annual Sign Up
  button, since the Monthly plan is real now too. Every click (Sign Up,
  Cancel Renewal, Buy Add'l) goes through one shared `startStripeFlow()`
  helper — gets the caller's own access token, POSTs, and redirects the
  whole page to the URL the route returns; no Stripe.js or publishable key
  needed client-side at all, since every Checkout/Portal Session is
  created server-side. `/account/subscription` reads back
  `?checkout=success|cancelled` (Stripe's own `success_url`/`cancel_url`
  redirect targets) via `window.location.search` directly rather than
  `useSearchParams()` — safe here, unlike `/login`'s own earlier
  `?intent=signup` staleness bug, because this redirect is always a real
  top-level browser navigation from Stripe's hosted page, never a
  same-instance client-router reuse.
  **New `docs/stripe-setup.mjs`** — same "written here, run by Jim on his
  own machine" posture as `add-tester.mjs`/`seed-test-attachments.mjs`
  (this sandbox has no network route to Stripe's API at all): idempotently
  creates the Product, both real Prices, and both Coupons, then prints the
  six env vars (`STRIPE_PRICE_ANNUAL`/`STRIPE_PRICE_MONTHLY`/
  `STRIPE_COUPON_FIRST_YEAR`/`STRIPE_COUPON_TESTER_FIRST_YEAR`, plus
  `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` which the script itself
  can't produce — the webhook signing secret is only ever shown once, in
  the Dashboard's own Add Endpoint flow) to paste into `.env.local` and
  Vercel. Recommends starting in Stripe's test mode (card `4242 4242 4242
  4242`) and clicking through a real Sign Up before ever switching to live
  keys. **None of this is live yet** — migration 088 is run, but Jim still
  needs to actually create the Stripe account, run this script, register
  the webhook endpoint in the Dashboard, and add all six env vars to
  `.env.local`/Vercel before any Sign Up/Cancel/Buy Add'l click resolves
  to anything but a `server_misconfigured` error. `npx tsc --noEmit`/`npm
  run lint` both clean across the whole batch. No mockup — none of the
  three touched components has ever had one.

- **Additional Storage redesigned from a one-time purchase into a genuine
  recurring add-on (2026-11-04), same day Jim first tested the Stripe
  integration live.** Jim bought Monthly + storage and correctly noted
  there was no practical way to verify future billing would actually
  recur — investigation confirmed his instinct was right for the wrong
  reason: the "Buy Add'l" button built that morning was a one-time
  `mode: 'payment'` Checkout charge, permanently granting the GB with
  **no** recurring mechanism at all, while the live UI copy claimed it was
  "added to your annual subscription renewal cost" — a real discrepancy,
  not just a missing disclosure (and doubly wrong for a Monthly
  subscriber, who has no "annual renewal" to add to). A dialog explaining
  future billing would have described a charge that was never going to
  happen.
  Resolved via two rounds of `AskUserQuestion` into a real restructure,
  not a copy fix: storage is now a **second Stripe Subscription Item**
  riding the same subscription and billing cycle as the base plan —
  $1/mo per 5 GB block on a Monthly plan, $12/yr per 5 GB block on
  Annual — rather than a separate purchase. Jim's own words: "That way
  the period doesn't matter and there are no periodic incremental
  charges - there is just a higher rate." For the old "$6 if ≤6 months
  remain" wrinkle, Jim chose **Stripe's own native day-by-day proration**
  over hand-rolling a flat 2-tier rate — simpler to build correctly and
  more accurate. His own just-completed one-time purchase was left alone
  as a permanent bonus (his choice), never reconciled into the new model.
  Mid-build, Jim added one more requirement via a mid-turn message:
  **reduction is allowed, but never below whatever storage is actually in
  use** — so this shipped as a full "target total" stepper (both grow and
  shrink), not a one-directional increment, superseding the initial
  "growing-only for now" scope from the first round of questions.
  Two new recurring Stripe Prices (`STRIPE_PRICE_STORAGE_MONTHLY` $1/mo,
  `STRIPE_PRICE_STORAGE_ANNUAL` $12/yr, both per 5 GB unit) added to
  `docs/stripe-setup.mjs`, same product, same idempotent-by-metadata
  pattern as the two base plan prices — **not yet run by Jim**, so these
  two env vars don't exist yet; `app/src/lib/stripe.ts` gained
  `getStorageMonthlyPriceId()`/`getStorageAnnualPriceId()`.
  `app/api/stripe/create-storage-checkout-session/route.ts` (that
  morning's one-time-Checkout route) is deleted outright, replaced by
  `app/api/stripe/update-storage/route.ts` — no Checkout redirect at all,
  since the customer already has a payment method on the existing
  subscription: it reads the live subscription via
  `stripe.subscriptions.retrieve()`, identifies cadence by which base
  price (`STRIPE_PRICE_ANNUAL`/`_MONTHLY`) the subscription's own item is
  on, then creates/updates/deletes the storage item via
  `stripe.subscriptions.update()` with `proration_behavior:
  'always_invoice'` (charges or credits the proration immediately,
  rather than deferring it to the next regular invoice) and
  `payment_behavior: 'error_if_incomplete'` (a declined card fails the
  call synchronously — no async/incomplete-payment state to poll for).
  The floor for a reduction — `minAllowedStorageGb()`, new in
  `subscriptionPricing.ts` — rounds the account's real
  `getOwnerStorageStatus().usedBytes` (the same function `upload/
  route.ts`'s own quota check already reads) up to the next whole 5 GB
  block, never trusted from the client; a new lightweight
  `app/api/attachments/usage/route.ts` lets the UI show that floor
  before the account tries a reduction, deliberately separate from the
  heavier `owner-summary` route (which also returns `usedBytes`, but
  additionally lists every attachment with signed URLs — wasted work
  just to show one number on a screen that renders every time Account
  Options does).
  `webhook/route.ts`'s `handleSubscriptionUpsert` now also resyncs
  `subscription_storage_gb` from the subscription's own live item
  quantity on every `customer.subscription.updated` event (catches a
  change made directly in the Stripe Dashboard, not just through the
  app) — but only ever **raises** the stored value, never lowers it
  (`Math.max` against what's already there), specifically so this
  passive resync can never claw back Jim's historical one-time bonus;
  an explicit reduction through `update-storage/route.ts` already wrote
  the lower value directly and synchronously, so by the time this event
  arrives the two numbers already agree. The storage-price-id lookup is
  wrapped in its own try/catch (not the throwing `must()`-backed getters
  directly) so a webhook event — tier/renewal-date updates included —
  can never fail outright just because the two new price ids aren't in
  the environment yet. The now-dead one-time `storage_addon` Checkout
  branch is removed from `handleCheckoutSessionCompleted` outright, not
  left as unreachable code.
  `AttachmentStoragePanel` (`SubscriptionPanels.tsx`) rebuilt as a −/+
  5 GB stepper + "Update Storage" button (replacing the old "5 GB / 10
  GB" chip pair + "Buy Add'l ($price)" one-time button), with a
  confirmation line stating the actual new recurring total ("Storage
  updated to 15 GB. Your Monthly subscription is now $7/mo.") — directly
  answering Jim's original ask for a way to verify what he'll actually be
  billed. Gained a new `onStorageUpdated` callback prop, threaded up
  through `MySubscriptionSummary` to both call sites' own existing
  `setStorageGb` (`AccountForm.tsx`, `SubscriptionForm.tsx`) — keeps
  "Current: X Gigabytes" in sync immediately after a successful update
  without a page reload, and was also the fix for a real
  `react-hooks/set-state-in-effect` lint failure the first draft hit (an
  effect re-syncing local `target` state from the `storageGb` prop on
  every change) — same lint rule this file's history already hit
  several times before (`CreateRequestForm.tsx`'s `voiceSupported`,
  `MainScreen.tsx`'s `installGuidance`). Pricing copy
  ("$10 per 5 GB per year") corrected to "$1/mo or $12/yr per 5 GB,
  matching your plan" everywhere it appeared — `SUBSCRIBER_FEATURES` (the
  single source of truth for Account Options/`/account/subscription`/the
  live landing page) plus the three hand-synced static files with no
  import path to it (`docs/WYP onepager.html`, `design/marketing/
  WYP_landing_page.html`, `design/screens/WYP_subscribe_palette1.html`)
  — `docs/onepager_2 - RETIRED.html` deliberately left untouched, per its
  own established retired-file status. No schema change — everything
  derives from the existing `subscription_storage_gb` column and live
  Stripe subscription state, so no new migration. `npx tsc --noEmit`/
  `npm run lint` both clean across the whole batch. No mockup — this
  feature has never had one. **Not yet committed, not yet tested
  end-to-end** — the two new storage Price env vars don't exist in
  Stripe or Vercel yet; a real test (increase, decrease toward the usage
  floor, and a decrease attempt below it) still needs to happen once
  they're added.

- **Six fixes from Jim's first live Stripe test (2026-11-05), no migration.**
  Jim confirmed the storage redesign worked end to end (real proration on a
  Monthly subscription), then reported six real problems from using it.
  (1) **Testers blocked from real storage purchases outright** — Jim's own
  mid-fix redirect: "maybe the testers should not have access to additional
  storage - and only allow them to set the MBs instead (and just grey the
  5GB out)." `AttachmentStoragePanel` gained a `realPurchaseDisabled` prop
  (both call sites pass their already-fetched `canToggleTier`) that greys
  the −/+/Update Storage controls and swaps the explanatory paragraph for
  one pointing at the existing "Test Storage Cap (MB, testing only)" field
  instead — `update-storage/route.ts` independently refuses the same
  request server-side via `can_toggle_tier()`, never trusting the greyed
  button alone. (2) **Duplicate real Stripe subscriptions** —
  root-caused: unchecking "Subscribed? (testing only)" only ever flipped
  the local tier flag, so the real Sign Up button reappeared and nothing
  stopped a second (or third) real Checkout from creating another live
  subscription alongside whichever one was already there, while the app
  only ever tracks one `stripe_subscription_id` — explains both the
  orphaned subscriptions in Jim's own Stripe Dashboard screenshot and the
  "cancellation doesn't seem to stick" report (he was likely canceling one
  while others stayed live). Fixed at the root in
  `create-checkout-session/route.ts`: before creating a Checkout session,
  lists the customer's active/trialing subscriptions and refuses with
  `already_subscribed` if any already exist, directing the account to
  Cancel Renewal instead. (3) **"Subscribed? (testing only)" now does a
  real reset when unchecked** — new `app/api/stripe/testing-downgrade/
  route.ts` (re-verifies `can_toggle_tier()` server-side), called from both
  `AccountForm.tsx`'s and `SubscriptionForm.tsx`'s `handleTierToggle` in
  place of the plain `set_tier_for_testing` RPC on the uncheck direction
  only (checking it back on is still pure local state, no Stripe
  involved): cancels *every* active/trialing/past_due/unpaid subscription
  for the account's Stripe customer immediately (not at period end — this
  is testing cleanup, not a real customer's own choice), and resets
  `subscription_storage_gb`/`subscription_renewal_date`/
  `stripe_subscription_id`/`stripe_subscription_status`/
  `stripe_cancel_at_period_end` to a clean slate. Also implements Jim's own
  described guard: if real usage exceeds the 100 MB Free cap, the downgrade
  is refused outright with a message pointing at Storage Management, rather
  than silently leaving the account over its new limit. **This same route
  is what cleans up the handful of orphaned subscriptions already sitting
  in Jim's own Stripe Dashboard** — no separate one-off script needed,
  unchecking the box once more now sweeps all of them. (4) **Navigation
  loop after returning from Stripe** — root cause: a Stripe Checkout/
  Billing Portal redirect is a real top-level browser navigation, breaking
  the history continuity `router.back()` depends on; `/account/
  subscription`'s Close button could land back on a blank or timed-out
  Stripe page instead of the app. Fixed narrowly: `checkoutStatus` (already
  captured once at mount, before the existing `router.replace()` strips the
  query string) now also drives `handleClose` — if set, Close pushes to `/`
  instead of calling `back()`; the normal in-app-entry case is unchanged.
  (5) **Plan Summary simplified for an already-subscribed account** — Jim's
  own pasted mockup, explicitly inviting a redesign ("I haven't come up
  with a redesign but would like to make the presentation... easier"): the
  old `PlanSummaryPanel` unconditionally listed all three plan options
  (Annual 1st-year/Renews-at/Monthly) even once already subscribed to one
  of them. New `app/api/stripe/plan-summary/route.ts` (+ a small shared
  `resolveSubscriptionCadence()` helper in `app/api/stripe/_shared.ts`,
  factored out of `update-storage/route.ts`'s own identical lookup rather
  than duplicated a third time) reads which base plan the account's real
  subscription is actually on; `PlanSummaryPanel` now shows just that one
  plan's real price plus a real storage-add-on line (only when extra GB is
  actually purchased), falling back to the old three-row list only when no
  real subscription is on file at all (the common case for a pure
  testing-toggle "subscriber"). Also fixed in the same batch: the storage
  stepper's current-value line now breaks down "(5 GB included, N GB
  additional)" when extra storage is owned, and the "− 5 GB" button reads
  "N/A" instead of staying labeled as a disabled action once target
  reaches the usage floor. (6) **Vertical spacing bug** — the checkbox
  row's `marginTop: tier === 'subscriber' ? 0 : 14` predated the Manage
  Storage button now sitting above it; collapsed to a flat `marginTop: 14`
  regardless of tier. `npx tsc --noEmit`/`npm run lint` both clean across
  the whole batch. Committed and pushed (`7a9780b`) at Jim's request —
  confirmed live.

- **`profiles.tier`'s column default reverted from `'subscriber'` back to
  `'free'` — migration 089, DRAFTED, NOT YET CONFIRMED RUN (2026-11-05).**
  Surfaced while answering a plain question about Statistics' tester count:
  asked what state a brand-new tester's account is in before the hourly
  provisioning cron runs, the honest answer was "already Subscriber tier,
  immediately" — because migration 052 (2026-09-06, "Please change the
  Subscribed (for testing) to be 'On' by default") made that the column
  default for every new profile row, and neither `handle_new_user()` nor
  `CreateFreeAccountForm.tsx` ever writes `tier` explicitly, so the column
  default is the only thing deciding it. Flagged directly to Jim: this
  default doesn't distinguish a tester from a future real public signup —
  only the Private Testing signup gate (`app_settings.signup_gate_enabled`)
  currently prevents a real stranger from also getting free Subscriber
  access the instant they sign in. Jim's own call, rather than wait until
  opening public signup to fix it: "We could even turn it on for testers
  since going in and out of subscription mode is so easy. The email could
  explain that" — testers can trivially re-grant themselves Subscriber
  access via the existing "Subscribed? (testing only)" checkbox whenever
  they actually want to test a paid feature, so starting Free costs them
  nothing. Non-destructive, same posture migration 052 itself used — only
  changes the default for accounts created from now on, no existing row's
  `tier` touched. `provision_pending_testers()` (migration 087) needs no
  code change: it already explicitly sets `tier = 'subscriber'` itself when
  `add-tester.mjs`'s `grant_subscriber` flag is true, independent of the
  column default, so a tester added that way still ends up Subscribed once
  the hourly cron runs — just without the extra (premature) head start the
  stale default was giving them in the gap before that tick. **Real side
  effect, previously silently broken, now fixed as a byproduct**: a tester
  added with `grant_subscriber = false` had always still ended up
  `'subscriber'` anyway, since that function's own `else` branch never
  touches `tier` at all and so just inherited whatever the column default
  was; with the default now `'free'`, `grant_subscriber = false` finally
  does what its name says. `AccountForm.tsx`'s own checkbox help text
  flipped in the same commit ("New accounts start Free (Off by default)"),
  matching migration 052's own discipline of keeping the copy and the real
  default in sync. `npx tsc --noEmit`/`npm run lint` both clean. **Migration 089
  confirmed run by Jim, 2026-11-05.**
- **Testing reset also detaches duplicated test payment methods
  (2026-11-05, `app/api/stripe/testing-downgrade/route.ts`), no migration.**
  Jim: the test `4242` card listed 5 times in Stripe's own Payment Methods
  for his test customer. Root cause: a Stripe Checkout Session in
  subscription mode attaches a *new* PaymentMethod to the Customer on every
  completion, even for an identical card number — Checkout has no way to
  know "this is the same card as last time" unless it's picked from the
  customer's own saved list, and repeated Sign-Up/reset test cycles each
  attached one more while canceling the subscription never detached the
  card it was billed on. The "Subscribed? (testing only)" uncheck reset
  (built earlier the same day, 2026-11-05) already cancels every
  subscription as a "full reset" — extended to also list and detach every
  `type: 'card'` payment method on the customer, wrapped in its own
  try/catch so a detach failure (unlikely) never blocks the rest of the
  reset. Best-effort cleanup only; a real customer who genuinely
  resubscribes after canceling would see the same minor duplication, but
  that's a one-time, cosmetic Stripe Dashboard artifact, not something
  this app's own data depends on. `npx tsc --noEmit`/`npm run lint` both
  clean.
- **Plan Summary's tester fallback brought up to the current wording
  (2026-11-05, `SubscriptionPanels.tsx`), no migration.** Jim: the
  "additional storage is disabled for testing accounts" note was written
  against "the prior format of that area," now "missing the more recent
  wording changes to storage space and plan summary." Real gap: a tester
  (`can_toggle_tier()`) with no real Stripe subscription on file has no
  cadence for `PlanSummaryPanel` to resolve, so it fell back to
  `GenericPlanOptionsPanel` — the pre-redesign 3-row sales pitch ("Subscriber
  — 1st year... billed today $39") — even though that same tester's account
  already reads as Subscribed via the testing checkbox, and the Storage
  Space note right above it already explains real billing doesn't apply.
  New `TestingPlanSummaryPanel`, shown instead whenever a new `testingOnly`
  prop (threaded from `MySubscriptionSummary`'s existing
  `realStoragePurchaseDisabled`, the same flag `AttachmentStoragePanel`
  already uses) is true and no real cadence resolved — matches the current
  heading+subtitle tone instead of price-pitch rows, states plainly there's
  no real plan/billing to summarize, and still shows "What's included."
  `GenericPlanOptionsPanel` now only fires for a genuinely rare case (a
  *real* subscriber whose cadence Stripe couldn't resolve for some other
  reason). The storage-disabled note itself also now points at Plan Summary
  explicitly, closing the loop between the two. `npx tsc --noEmit`/`npm run
  lint` both clean.
- **Attachment Storage Capacity: four real-Stripe-testing/wording/layout
  fixes from Jim's own pasted mockup (2026-11-05).** (1) **Real bug**: the
  stepper's N/A and +5 GB buttons (`.btn-secondary`) stayed visually blue/
  active even when disabled for testing accounts — `.btn` has always had its
  own `:disabled` rule (greys to `#A8B7D6`), but `.btn-secondary` never did,
  so a disabled instance kept its normal border/text with no visual change
  beyond the cursor. New `.btn-secondary:disabled` rule in `app/globals.css`
  (Strip background, `--ink-soft` text, `--rule` border) — applies app-wide,
  since every other `.btn-secondary` usage already expects "disabled reads
  as disabled" the same way `.btn` does. (2) "Update Storage" renamed
  "Update Capacity"; "Attachment Storage Space" renamed "Attachment Storage
  Capacity" everywhere it appears (the panel heading, the Plan Summary line
  item). (3) **Manage Storage relocated** — previously a standalone button
  `AccountForm.tsx` rendered below the whole shared
  MySubscriptionSummary/BecomeSubscriberPitch block; moved into
  `SubscriptionPanels.tsx` itself as a new `ManageStorageButton`/
  `StorageCapacityTitleRow`, right-aligned with "Attachment Storage
  Capacity"'s own title row — for both real subscribers and testers, per
  Jim's own pasted example. Since this is the shared file both
  `AccountForm.tsx`'s embedded Subscriber section and `/account/subscription`
  (`SubscriptionForm.tsx`) render through, the button now also reaches the
  full-page screen, which never had a Manage Storage link of its own before.
  (4) **New Free Account Users panel** — `FreeAccountStorageCapacityPanel`,
  rendered at the top of `BecomeSubscriberPitch`'s own box: the identical
  title-row-with-Manage-Storage-button shape, "Current: 100 MB," and
  "Additional capacity is available with a subscription." — Free accounts
  previously had no storage-capacity summary anywhere in the pitch, only the
  since-removed standalone button below it. `npx tsc --noEmit`/`npm run
  lint` both clean.
- **"Notify Me When Requests Are Marked Done" default flipped to Off —
  migration 090, DRAFTED, NOT YET CONFIRMED RUN (2026-11-06).** Jim: "The
  Account Options, Requests, 'Notify Me When Requests Are Marked Done'
  should be 'Off by default.'" Reverses migration 066's own "on by default"
  choice (2026-09-13). `profiles.notify_owner_on_done`'s column default
  changes to `false`, non-destructively — only affects a profile row
  created from now on, no existing account's stored value is touched, same
  posture every prior default-only migration here uses (089's own `tier`
  revert). Every client/server fallback updated to match, so the copy and
  the real default stay in sync: `AccountForm.tsx`'s `useState` initializer,
  its `data?.notify_owner_on_done ?? true` load fallback, and the
  checknote's own "On by default." text (now "Off by default."); and
  `send-request-update-to-owner/route.ts`'s own `?? true` fallback (now
  `?? false`) plus its two explanatory comments. `npx tsc --noEmit`/`npm
  run lint` both clean.
- **Add Private Tester — a real in-app screen replaces running
  `docs/add-tester.mjs` from a terminal; Housekeeping's "Statistics" chip
  renamed "Admin" — migration 091, DRAFTED, NOT YET CONFIRMED RUN
  (2026-11-06).** Jim, after a real run of that script: "The entry of the
  time zone is really awkward, the Grant Subscriber access is not required
  (I think all testers can grant themselves Subscriber status). Perhaps we
  could add this to the Statistics tab, rename the tab Admin and add an
  'Add Private Tester' choice for an easier-to-use screen or dialog." New
  `app/components/AdminAddTesterForm.tsx` + `/admin/testers/new`
  (`RequireAdmin`-gated, same as every `/admin/stats/*` screen), reached
  from a new "Add Private Tester" row at the top of the renamed Admin tab
  (`MainScreen.tsx` — internal `hkTab` value stays `'statistics'`, same
  label-only-rename precedent the Help chip's `'videos'` value already
  set). Time Zone is now the same typeahead lookup Add Contact/Contact
  Detail already use (`app/src/lib/timeZones.ts`) instead of a blind text
  prompt — optional, valid blank or an exact pick from the real IANA list,
  never a value that silently fails later the way `"america/l"` did in
  Jim's own screenshot. **Confirmed via `AskUserQuestion`**: "Grant
  Subscriber access?" is dropped entirely — every tester added this way is
  now *always* given self-toggle access (`tier_toggle_allowlist`), with
  nobody auto-set to Subscriber tier at first sign-in; a tester who wants
  to test paid features flips Account Options' own "Subscribed? (testing
  only)" checkbox themselves. This makes Jim's own stated belief ("I think
  all testers can grant themselves Subscriber status") genuinely true going
  forward — it wasn't actually true before this migration, since only
  accounts explicitly added to `tier_toggle_allowlist` (previously just
  Jim's own seeded row, migration 035) could self-toggle.

  New `admin_add_private_tester(p_email, p_display_name, p_time_zone)` —
  one `SECURITY DEFINER` call doing everything the script's own two steps
  did (the immediate `beta_allowlist`/`tier_toggle_allowlist` inserts, plus
  queuing `pending_tester_setup`, migration 087, for the hourly cron's own
  "after sign-up" half), re-checking `is_admin` itself — the same posture
  every `admin_stats_*` RPC already uses (migration 053 on) — so this needs
  no `service_role` and no new API route; called via a forwarded-JWT
  `supabase.rpc()` straight from the new screen. Idempotent the same way
  the script already is — `ON CONFLICT DO NOTHING` for the two allowlists,
  `ON CONFLICT DO UPDATE` (resetting `provisioned_at` back to null) for
  `pending_tester_setup`, so correcting a typo'd name/time zone before
  someone has signed in yet re-queues cleanly. The screen deliberately
  stays put after a successful add (reset-and-stay, not navigate-away) —
  Jim adds testers one after another in a real session, the same
  repeatable shape as re-running the script per person.

  `docs/add-tester.mjs` itself is updated in the same commit to match,
  rather than left to drift from the new screen's behavior — kept working
  as a command-line fallback (e.g. no network route to the app itself), not
  removed, but no longer the primary path: drops its own "Grant Subscriber
  access?" prompt, always inserts `tier_toggle_allowlist`, always queues
  `grant_subscriber: false`, and now validates a typed Time Zone against
  `Intl.supportedValuesOf('timeZone')` (showing close matches on a miss)
  instead of accepting anything. `docs/delete-tester.mjs` needed no
  change — it never referenced `grant_subscriber`. No mockup — this
  feature family has none. `npx tsc --noEmit`/`npm run lint` both clean.

- **Account Status — the "Subscriber" section redesigned into three distinct
  states (Private Tester / Free / Subscriber); Admin > Test Stripe
  Payments; Monthly storage changes now defer to the next billing cycle,
  with a confirm dialog; a Stripe billing audit trail — migration 092
  confirmed run by Jim, 2026-11-06.** Jim, with a 3-page PDF
  mockup: the existing single "Subscriber" section stacked the real Stripe
  pitch (Sign Up button, Cancel Renewal) directly against the testing-only
  "Subscribed?" checkbox and Test Storage Cap field — "to simplify its use
  for respective users, I renamed the page/section 'Account Status' instead
  of 'Subscriber'... and redesigned it to be three pages, one for testers
  which does not offer the Stripe payment option... one for Free Accounts,
  and one for Subscribers." Naming confirmed via `AskUserQuestion`:
  **"Private Tester,"** not his own suggested "Product Tester" — matches
  every existing reference in this codebase (the Private Testing signup
  gate, the Housekeeping "Private Tester" menu, `beta_allowlist`, etc.).
  Confirmed scope: applies to **both** call sites — Account Options' own
  embedded section (`AccountForm.tsx`) and the full-page `/account/
  subscription` (`SubscriptionForm.tsx`, reached via the shared
  `AppFooter.tsx`'s "Subscription Features" button).

  New `AccountStatusSection` (`SubscriptionPanels.tsx`) is the one shared
  entry point both call sites (and the new Admin screen below) now render
  through, replacing the old exported `BecomeSubscriberPitch`/
  `MySubscriptionSummary` pair and each caller's own tier-only branch.
  Three states, chosen in order: (1) **Private Tester** —
  `is_beta_tester()` true — informational only, no live Stripe control
  anywhere on the page; the self-toggle "Subscribed? (testing only)"
  checkbox and Test Storage Cap field (migration 051) move here, still
  gated on `can_toggle_tier()`. (2) **Subscriber** — real tier (or a
  testing-toggle "subscriber"). (3) **Free** — the real Sign Up pitch,
  substantively unchanged. A new `forceRealVariant` flag (Admin > Test
  Stripe Payments, below) skips state 1 even when `is_beta_tester()` is
  true.

  **Subscriber state simplified per Jim's own explicit confirmation** —
  asked directly whether the dynamic "Your Plan Summary" (stated which
  cadence you're on, Annual vs. Monthly, plus any storage add-on cost)
  should survive alongside the new static "Subscription Details" reference
  box his mockup draws identically on all three pages; Jim: "a text
  paragraph states their subscription type, renewal date, and offers a
  cancellation option. The current storage capacity is shown under
  Attachment Storage Capacity with the ability to modify. I prefer this new
  presentation method." So `PlanSummaryPanel`/`GenericPlanOptionsPanel`/
  `TestingPlanSummaryPanel` are gone outright — the status paragraph itself
  now reads "Thank you for being {an annual|a monthly} Would You Please
  subscriber. Your Renewal Date is: `<date>`. If you wish to do so, you can
  Cancel anytime...", fetching cadence once via the same `/api/stripe/
  plan-summary` route the old panel used, purely to pick the one word. Every
  state's "Subscription Details" box now shows the identical static
  Subscriber Features/Comparison toggle + flat reference pricing
  (`$39`/`$49`/`$5`/mo) — the Private Tester and Subscriber states always
  show the plain price, never the `$19` tester rate, confirmed against
  Jim's own mockup (his own Tester page shows `$39`, not `$19` — "what it
  costs for real," not a pitch); only the real Free pitch still shows the
  tester-discounted price when applicable (relevant only via the Admin
  preview below, since an ordinary real Free user is never a tester under
  this routing).

  **Cancel is now a quiet inline text link** inside that same status
  sentence (new `CancelRenewalLink`, `.linkbtn`) — the old standalone
  `RenewalDatePanel` (a full-width `.btn`) is gone. Jim's own stated trigger
  for this whole redesign: "One of the first things that got me going down
  this path is the current 'Cancel Renewal' button being such a prominent
  feature of a Subscriber's page."

  **New Admin > Test Stripe Payments** (`/admin/stripe-test`,
  `AdminTestStripeForm.tsx`, `RequireAdmin`-gated) — Jim: "That leaves the
  need to have a path to testing Stripe while in a Private Testing mode...
  add a 'Test Stripe Payments' menu choice to the Admin menu... It would
  present the Free Account or Subscriber Account Status page based on the
  currently checked or unchecked [tier]. The results of the Stripe
  interaction should be written back to the Product/Private Tester page."
  Renders `AccountStatusSection` with `forceRealVariant`, against the
  admin's own real account — no separate write-back plumbing needed, since
  it's the same `profiles` row: a real Sign Up here is simply the account's
  real tier the next time the ordinary (non-forced) Account Status screens
  are opened, which the Private Tester state's own checkbox already
  reflects directly (`checked={tier === 'subscriber'}`). `isBetaTester` is
  still read and passed through here (not hardcoded false) so the Free
  pitch's price matches what `create-checkout-session/route.ts` will
  actually charge the admin's own tester account. Stripe's own success/
  cancel redirect targets are unchanged (still hardcoded to `/account/
  subscription`, not back to this Admin screen) — landing on the ordinary
  page afterward, now showing the real result, is "written back to the
  Private Tester page" taken literally. New Admin tab row, "Test Stripe
  Payments," alongside "Add Private Tester."

  **Monthly storage-capacity changes corrected to defer billing to the next
  cycle** (`update-storage/route.ts`) — Jim, mid-build, twice: "I specified
  that monthly account storage capacity changes would apply to the
  following month" / "I meant 'Charges', not changes." The route had always
  used `proration_behavior: 'always_invoice'` for both cadences (an
  immediate prorated charge) — Jim's own mockup text says otherwise for
  Monthly ("the $1 charge per additional 5 GBs is applied to the next month
  and each month thereafter"). Fixed: Annual keeps `'always_invoice'`
  (prorated and charged now); Monthly now uses `'none'` (Stripe updates the
  item's quantity immediately but generates no proration invoice — the next
  regular invoice simply bills the new quantity). `AttachmentStoragePanel`'s
  explanatory text and its post-update confirmation message both rewritten
  to state this distinction plainly.

  **Confirm-before-charging dialog added**, same conversation — Jim: "Since
  there will not be an immediate Stripe interaction for a monthly
  subscription incremental Attachment capacity - there should be a dialog
  confirming the additional storage and additional charge." Clicking Update
  Capacity now opens a `.scrim`/`.modal` (§6.12) confirmation instead of
  charging immediately, for both cadences — states the real target GB and,
  once cadence is known (fetched the same way the status sentence fetches
  it), the real resulting price and timing (charged now vs. next billing
  date). Purely a client-side preview (`computeStoragePreviewTotal`) — the
  server always recomputes for real and is the only thing that actually
  charges anything.

  **New `stripe_billing_audit` table (migration 092)** — Jim, right after:
  "There should be an audit file posted for all Stripe charges (and the
  prior dialog confirmation)." Records two kinds of rows: real, settled
  charges (new `invoice.paid` webhook case — the authoritative "money
  changed hands" signal, since a Monthly storage change now produces no
  invoice at all until its own next renewal — plus `checkout.session.
  completed` for the initial Sign Up, and `customer.subscription.deleted`
  for cancellations), and confirmed-but-not-yet-charged intents (`update-
  storage/route.ts` logs `storage_update_confirmed` the moment a request
  arrives, which only happens after the dialog above was accepted — the
  only record of "the user confirmed this" for a Monthly change). Hit a
  real SDK-version wrinkle building the webhook case: this `stripe` package
  version (23.1.0, a post-2025-03-31 API version) moved `Invoice.
  subscription` under `invoice.parent?.subscription_details?.subscription`
  — no top-level field anymore; found via reading the installed package's
  own `.d.ts` rather than assumed from memory. `service_role`-only, by
  design — same deny-all posture as `stripe_webhook_events` (migration
  088); `update-storage/route.ts` reuses the service-role client it already
  holds for its own storage-usage floor check, rather than a new SECURITY
  DEFINER function. **No viewing UI built** — Jim asked only that this be
  "posted" (recorded); an admin screen to browse it is a natural, easy
  follow-up once he wants one, not assumed here. **Migration 092 confirmed
  run by Jim, 2026-11-06.**

  **Mock ad for a Free-account Private Tester**, same conversation — Jim:
  "I would like to see a mock ad presented when a tester is working with a
  free account version. Besides fitting where it would normally be placed,
  it could be as simple as a colored background with a title of 'This is
  where product advertisements will appear after Would You Please private
  testing is completed.'" Found the real `.adslot` placeholder lives in one
  shared place already, `AppFooter.tsx` (confirmed genuinely shared, not
  duplicated across screens, resolving an earlier CLAUDE.md entry's own
  flagged uncertainty about this) — so this needed changing in exactly one
  file. `AppFooter.tsx` now fetches `is_beta_tester()` (only when `tier`
  resolves to `'free'`, so a real subscriber or non-tester never pays for
  the extra round trip) and swaps to a new, wider, auto-height variant
  (`.adslot-preview`/`.adbox-preview`, colored `--strip` background,
  `--brand-blue` text) instead of the plain fixed-size dashed "AD —
  320×50 RESERVED" box — Jim's own placeholder sentence doesn't fit that
  box's dimensions, so this is a distinct shape, not the same box with
  longer text. Wording extended same-session per Jim's own follow-up
  ("extend the wording 'will appear' to 'will appear for Free Accounts'")
  to read "...will appear for Free Accounts after Would You Please private
  testing is completed." A real (non-tester) Free account still sees the
  original plain placeholder, unchanged.

  No mockup updated for any of this — Jim's own PDF (the 3-page Account
  Status redesign) and plain chat messages (the rest) are the only
  references; `design/README.md` not touched. `npx tsc --noEmit`/`npm run
  lint` both clean across the whole batch.

- **Account Status routing bug fixed: a real gating mix-up between
  `is_beta_tester()` and `can_toggle_tier()`; a JSX spacing bug on the
  Cancel link (2026-11-07).** Jim, immediately after deploy: "I am being
  shown as a subscriber, instead of a tester with the Subscription check
  box checked. And, there is a spacing issue after the Cancel link." A
  screenshot confirmed it: "My Status: Subscriber" was showing, with
  Attachment Storage Capacity's "Real storage purchases are disabled for
  testing accounts" note underneath it — proving `canToggleTier` was true
  (the checkbox/Test Storage Cap machinery works) while the page still
  routed to the Subscriber state instead of Private Tester. Root cause:
  `AccountStatusSection`'s top-level gate used `isBetaTester`
  (`is_beta_tester()`, `beta_allowlist`, migration 088) to decide the
  Private Tester state, but the owner's own account was only ever seeded
  into `tier_toggle_allowlist` (migration 035, "so this doesn't lock him
  out of Attachments testing") — never into `beta_allowlist`, since the
  Private Testing signup gate (migration 015) never needed it for an
  account that already existed. The two lists overlap going forward for
  any tester added via migration 091's Add Private Tester screen (which
  grants both together), but are not the same population, and the owner's
  own account is the clearest case where they diverge. Fixed by gating on
  `canToggleTier` instead — the actual population that needs the
  testing-only checkbox/Test Storage Cap and shouldn't see live Stripe
  buttons, matching Jim's own original framing of the Private Tester state.
  `isBetaTester` still drives the $19-vs-$39 tester pricing inside
  `FreeStatus`, unaffected by this fix — that's a genuinely separate
  concept (sign-up/pricing eligibility, not self-toggle ability). As a
  side effect, `AttachmentStoragePanel`'s/`SubscriberStatus`'s
  `realPurchaseDisabled`/`realStoragePurchaseDisabled` plumbing is now
  unreachable from either live call site (a `canToggleTier`-true account
  never reaches `SubscriberStatus` anymore, and `AdminTestStripeForm.tsx`
  never passes a real `canToggleTier` value in its `forceRealVariant`
  case) — left in place rather than stripped out, since it's harmless and
  still a reasonable defensive fallback if a future caller combination
  needs it. Separately, "Cancel`anytime`" (no space) was a classic JSX
  whitespace-collapse bug: the literal space between
  `<CancelRenewalLink />` and `anytime` sat at the start of the text
  node's own first line from the JSX compiler's perspective and got
  trimmed away, even though it reads as mid-line in the source — fixed
  with an explicit `{' '}` between the component and the following text,
  the same established fix this codebase has used for this exact class of
  bug before (e.g. the 2026-09-01 `.deletewarn` missing-space fix). `npx
  tsc --noEmit`/`npm run lint` both clean.

- **Storage-capacity reduction floor's wording clarified, same day
  (2026-11-07, `AttachmentStoragePanel`).** Jim, from Test Stripe Payments'
  real Subscriber state: "the sentence you added 'A reduction can't go
  below what's already in use (5 GB right now).' could easily be
  misunderstood — the 5 GB is not really 'in use'. For example, for my
  account the Storage Management screen says '11.1 MB of 5120.0 MB
  used'." Correct: `minAllowedStorageGb()` (`subscriptionPricing.ts`)
  returns the *greater* of the plan's base {STORAGE_BLOCK_GB} GB
  allowance and real usage rounded up to the next block — at low usage
  (Jim's own account) the floor is just the base allowance, not a
  reflection of actual bytes consumed, so "already in use" was a real
  mischaracterization, not just loose wording. Split into its own
  paragraph (Jim: "add a modified version of that sentence and a
  description of the Manage Storage button/ability as a separate
  paragraph," with a pasted rough mockup) explaining the floor is the
  greater-of-two-things computation, plus a Manage Storage
  download/delete-attachments sentence. Checked for the "5GB" (no space)
  instance Jim flagged as a consistency nit — found no literal
  no-space occurrence anywhere in `SubscriptionPanels.tsx`'s source (every
  existing `{STORAGE_BLOCK_GB} GB` interpolation already has the space);
  wrote the new/changed text with "5 GB" throughout regardless, and
  flagged back to Jim that the exact spot wasn't found rather than
  silently guessing which one he meant. `npx tsc --noEmit`/`npm run lint`
  both clean.

- **Real root cause of the "5GB" bug found via Next's own SWC compiler, not
  reasoning — a genuine JSX whitespace footgun distinct from the Cancel-link
  one two entries above; Subscription Details' narrow-width bug also fixed
  (2026-11-07, same day).** Jim, from a new screenshot, after the paragraph
  split above shipped: "There are now two '5GB' instances..." — both inside
  the brand-new floor-explanation paragraph. Source inspection showed a
  literal space between every `{number}` expression and its following " GB"
  text, so this looked wrong. Rather than guess further, loaded this
  project's own bundled `next/dist/build/swc` transform and ran the exact
  extracted paragraph source through it directly — confirmed Next's real
  compiler (not Babel, which handles the identical source correctly per a
  side-by-side test) drops the leading space on two of the three `{number}
  GB` junctions in that specific paragraph, while a third, structurally
  similar one compiles fine, and every occurrence in the unaffected first
  paragraph also compiles fine — no pattern simple enough to state as a
  rule was found (line count, parent-child position, and content-before-
  the-expression were all ruled out by direct comparison), so this is
  logged as a confirmed, reproducible SWC quirk rather than explained.
  Fixed by eliminating the ambiguity outright: rewrote the floor sentence
  as a single JS template-literal string passed as the paragraph's only
  child (`{`A reduction can't currently go below ${minGb} GB — ...`}`) —
  immune to JSX text-node whitespace handling entirely, since the whole
  sentence is one JS string, not JSXText interleaved with expressions —
  and moved the Manage Storage sentence into its own separate, purely
  static paragraph (no adjacent expressions, so no risk there either).
  Re-verified via the same SWC harness before shipping: the compiled output
  is a plain `.concat()` chain with every space correct. **Any future text
  in this file (or elsewhere) that interleaves a short dynamic value with a
  literal unit/word across a wrapped source line should use this same
  template-literal pattern, or test it through SWC directly, rather than
  trust that explicit `{' '}` markers alone are sufficient** — they fixed
  the Cancel-link case two entries above but did not reliably fix this one.
  **Separately, Jim reported the Subscription Details box reading narrower
  than the text above it, "the same for all 3 pages"** — confirmed via
  globals.css: `.promo` already carries its own `margin: 4px var(--pad)
  12px` (horizontal margin), and `PrivateTesterStatus`/`SubscriberStatus`/
  `FreeStatus`'s own outer wrapper div (new 2026-11-06) also pads itself
  `0 var(--pad)` — two independent sources of horizontal inset stacking on
  the Subscription Details box alone, since every other element in these
  three states only has the wrapper's single inset. Fixed by zeroing
  `.promo`'s own left/right margin inline at its three call sites
  (`marginLeft: 0, marginRight: 0` alongside the existing `marginTop: 14`)
  rather than touching the shared `.promo` class itself, which other,
  differently-nested screens (e.g. Request Response's own "Free Account
  Features" box) still rely on for its own margin. `npx tsc --noEmit`/`npm
  run lint` both clean.

- **Private Tester page's own double horizontal margin fixed, same day
  (2026-11-07) — the real, separate bug underneath the "narrow Subscription
  Details" report above.** Jim, once the internal-consistency fix above
  shipped: "The element/text widths are consistent for the two Stripe
  presentation pages. The Testor page element/text widths are consistent,
  but seem to have a double width left and right margin." Root cause: each
  of `AccountStatusSection`'s three state wrapper divs
  (`PrivateTesterStatus`/`SubscriberStatus`/`FreeStatus`) carried its own
  `padding: 0 var(--pad)`, written on the assumption the whole section sits
  directly in `.scroll` — true for `/account/subscription`
  (`SubscriptionForm.tsx`) and Admin &gt; Test Stripe Payments
  (`AdminTestStripeForm.tsx`), both of which render it with no further
  wrapper. Account Options' own embedded call site (`AccountForm.tsx`) does
  not: its Account Status `.subcard`/`.subbody` (same shared shell every
  other collapsible Account Options section uses — confirmed by checking
  Requests (sent)/ToDos' own `.checkrow` content, which sits directly in
  `.subbody` with no extra padding wrapper of its own) already supplies
  12px of its own horizontal padding, so `AccountStatusSection`'s own
  `var(--pad)` stacked a second, redundant layer on top of it — visible
  only on the Private Tester state, since that's the only one a testing
  account (`can_toggle_tier()` true) ever reaches from the ordinary,
  non-forced Account Options path; Free/Subscriber, only reachable there
  via a real tier change, were never actually compared side by side in
  that same embedded context before this report. Fixed by moving padding
  ownership out of `AccountStatusSection` entirely (its three states now
  carry vertical margin only) and into the two screens that actually need
  it — `SubscriptionForm.tsx` and `AdminTestStripeForm.tsx` each gained a
  `padding: '0 var(--pad)'` wrapper div directly around their own
  `<AccountStatusSection>` call; `AccountForm.tsx` needed no change, since
  `.subbody`'s existing padding is now the section's only horizontal
  inset, matching every sibling section's own convention. The `.promo` box
  fix immediately above (zeroed left/right margin) stays necessary
  regardless of which layer supplies the general padding — `.promo`'s own
  CSS margin would double up against whichever single inset layer
  surrounds it, wherever that layer now lives. `npx tsc --noEmit`/`npm run
  lint` both clean.
- **Android APK install page rewritten as explicit numbered steps; sign-in
  code's Paste button gets visible failure feedback; the email's copy hint
  reworded (2026-11-07), no migration.** Jim, testing an install on his
  wife's Android phone (a separate install, on his son's phone a few days
  earlier, had succeeded unwatched): "with the wouldyouplease.com/android
  URL it only opened a WYP Chrome session - did not prompt for or install
  the app... both the copy and the paste Code icons did not work... at one
  time while I tried it - it did not allow me to even manually select the
  Code to copy - I had to remember it to enter it manually." Three
  distinct reports, addressed separately. **(1) `/android`'s own
  instructions** (`app/android/page.tsx`, built 2026-11-02) never actually
  installs anything just by being visited — real installation needs two
  separate taps (Download, then open the resulting "Download complete"
  notification or Downloads/Files entry to trigger Android's own install
  prompt), and the original prose buried that second tap inside a sentence
  about the "unknown sources" warning rather than naming it as its own
  step — exactly the kind of easy-to-miss step that reads as "nothing
  happened" to someone who only ever did the first one. Rewritten as
  explicit "Step 1"/"Step 2" paragraphs, plus an opening sentence stating
  plainly that opening the page alone installs nothing. **(2) The sign-in
  code's Paste button** (`app/login/page.tsx`, built 2026-11-03) swallowed
  every failure silently by design — correct in spirit (a missed paste is
  only ever a convenience, not an error worth alarming the user over), but
  silence reads identically to "broken," and Android's own clipboard-read
  permission can be refused outright with no visible prompt at all on some
  OEM builds/versions, which is the likely cause here. New `pasteNote`
  state shows a muted (`.subnote`, not `.ferror` — still not a real error)
  explanation on both failure paths — nothing usable on the clipboard, or
  the browser blocked the read — each ending by pointing back at the field
  to type the code manually; cleared on the next keystroke, same pattern
  `verifyError` already uses. **(3) The email's own 📋 hint** (`email.ts`'s
  `signInCodeBox()`) was never a real button — a plain-text emoji, since
  virtually every email client strips the script a clickable copy-to-
  clipboard control would need — but its wording, "📋 Copy this code," read
  as an instruction to tap the icon itself, which does nothing on any
  client; most likely what "the copy... icon did not work" actually
  describes. Reworded to "📋 Copy the code above," pointing at the
  selectable digits rather than the icon, so there's no tap target that
  silently fails. **The third report — unable to even manually select the
  code text in the email at one point — isn't addressed by any of this**;
  nothing in `wrapEmailHtml`/`signInCodeBox`'s HTML blocks selection (no
  `user-select:none`, no wrapping `<a>` around the code span), so this
  reads as a specific mail app's own WebView/rendering quirk rather than
  something this codebase's own markup is doing — flagged rather than
  guessed at further; worth asking which email app was used if it recurs.
  `npx tsc --noEmit`/`npm run lint` both clean. No mockup — none of these
  three surfaces has ever had one.
- **Four more findings from the same Android install, same day's follow-up
  (2026-11-08), no migration.** Jim finished installing on his wife's
  phone and reported four more things. **(1) Confirmed Gmail specifically**
  is the mail client that can't select/copy the sign-in code — closing the
  prior entry's open question. Nothing in `wrapEmailHtml`/`signInCodeBox`
  sets `user-select` or wraps the code in a tap target, so this is treated
  as a Gmail-Android rendering quirk outside this codebase's reach, not
  something fixed by changing the HTML further. What *is* controllable:
  `signInCodeBox()` (`app/src/lib/email.ts`) now displays the code split
  into two halves with a visible gap (new `groupCodeForDisplay()`, e.g.
  "1234 5678") — purely cosmetic, since both the Paste button
  (`handlePasteCode`) and the field's own `onChange` already strip every
  non-digit character, so the grouping space is harmless whether pasted or
  typed — matching the common OTP-code convention specifically to make a
  code that has to be memorized and typed by hand (the fallback when
  copy/select both fail) easier to hold in mind than one unbroken digit
  string. `buildSignInEmailText`'s plain-text alternative groups the same
  way, for a client that renders that part instead. The copy hint's
  wording also widened from "📋 Copy the code above" to "📋 Copy the code
  above, or just type it in" — stating outright that typing is a fine
  fallback, rather than only ever implying copying is the intended path.
  **(2) "The resolution is lower than my Android... the bottom two footer
  buttons are over/under"** — `AppFooter.tsx`'s `.subbanner-row`
  (Subscription Features / Terms and Privacy Policy) already wraps
  cleanly via `flex-wrap: wrap` rather than overlapping, so this wasn't
  broken, just a real width-dependent difference: those two buttons' text
  at the existing padding/font-size sits right at the edge of fitting a
  common ~360px-wide Android viewport, a narrower width than Jim's own
  phone reports. New `@media (max-width: 380px)` rule in `globals.css`
  trims the row's `gap` and the buttons' own `padding`/`font-size` slightly
  under that width, making them more likely to stay on one line on a
  narrow phone too, with zero effect above that breakpoint. **(3) "No
  desktop icon [my son has one from his install]"** — confirmed this isn't
  something an APK can request or control: some phones/launchers place a
  newly-installed app's icon straight on the Home Screen, others only add
  it to the App Drawer and leave placing it on the Home Screen to the
  person — a per-device/launcher setting, not an install-time flag. Added
  as a new Step 3 on `app/android/page.tsx` explaining exactly that, so a
  tester who doesn't see a new Home Screen icon knows to check the App
  Drawer instead of assuming the install failed. **(4) "It stepped me to a
  Google/Chrome/Android setting which I turned off - it did not work - I
  had to separately unlock a 'block' on installing non-store apps and
  allowed it to revert after 30 minutes"** — the page's old Step 2
  described only the first of two separate Android checks on a sideloaded
  app (the per-source "install unknown apps" permission); Google Play
  Protect can block the same install a second time on top of that, with
  its own "More details -> Install anyway" override and its own
  short-lived, auto-reverting exception — none of which the old copy
  mentioned, leaving exactly the stuck, "I had to find this myself"
  experience Jim described. Step 2 rewritten to name both checks
  explicitly and to say the reverting-after-a-while behavior is normal,
  not something to re-disable by hand. `npx tsc --noEmit`/`npm run lint`
  both clean. No mockup — none of these three surfaces has ever had one.
- **Five more findings (2026-11-08), no migration.** (1) **Footer buttons
  dead on Android, working on iOS/Windows** (`app/globals.css`) — root
  cause: `.app-footer` is the last `flex: 0 0 auto` child of `.app`, which
  itself fills the full device height (`.frame-none`'s 100vh/100dvh), so
  the footer's own buttons sit with their bottom edge flush against the
  literal bottom edge of the screen — the exact same root cause already
  diagnosed and fixed for `.updatebanner` (2026-11-02), just reached by
  normal flow instead of `position: fixed`. On a device that draws
  edge-to-edge (the Capacitor Android app), that's Android's own
  gesture-navigation swipe-up zone, which reads a tap there as a system
  gesture and never hands it to the page at all — not something
  `:active`/pointer-events can fix. iOS's equivalent zone (the
  home-indicator swipe) doesn't swallow a single tap the same way, and
  Windows has no such zone, matching exactly which platforms worked.
  Fixed with `padding-bottom: env(safe-area-inset-bottom)` on
  `.app-footer`, same mechanism as the `.updatebanner` fix. (2) **Main
  Screen: a filter-chip click could strand the Done sort with no active
  column shown** (`MainScreen.tsx`) — "if All or Done chip is selected
  and the sort selection is by done date and then the open chip is
  selected, no sort selection is shown - it should revert to the default
  sort for that list." Done's own `ColSort` column is disabled (greyed,
  no active pill) for any chip other than All/Done (2026-09-02), and the
  stored sort key was deliberately left alone so it "resumes when
  All/Done is reselected" — but with no other column active either, the
  list was left visibly sorted by nothing. New
  `selectSentFilter`/`selectReceivedFilter`/`selectTodoFilter` wrapper
  functions (replacing the chips' direct `setSentFilter`/etc. calls)
  revert a stranded "done" sort to that list's own default
  (`SENT_SORT_LIST_DEFAULT`/`RECEIVED_SORT_LIST_DEFAULT`/
  `TODO_SORT_LIST_DEFAULT`, new named constants replacing the inline
  `{ key: 'due', dir: 'desc' }` literals `readStoredSort`'s own fallback
  already used) whenever the newly-selected chip would disable Done.
  Archive has no equivalent status chips (only Record Type/Action), so
  this bug and fix are Main-Screen-only. (3) **Repeat info hidden by the
  "Show Add Repeat option" account toggle even when an item is actually
  repeating** (`RequestDetailForm.tsx`, `TodoDetailForm.tsx`) — "if an
  item is set to repeat, the repeat information should be shown -
  regardless of the options setting." `<RepeatControl>` was wrapped
  entirely in `{requestRepeatEnabled && (...)}` / `{todoDatesEnabled &&
  todoRepeatEnabled && (...)}` (migration 086, 2026-11-02) — turning the
  account option off after a Request/ToDo was already set to repeat hid
  that fact outright, a real violation of this file's own Entitlements
  doctrine ("gates govern adding, never viewing"). Fixed by widening both
  conditions to `|| repeatRule !== null` — `requestRepeatEnabled ||
  repeatRule !== null` and `todoDatesEnabled && (todoRepeatEnabled ||
  repeatRule !== null)` (`todoDatesEnabled` stays a hard requirement
  either side, since there's no Due Date field left on screen for Repeat
  to anchor to once it's off). Request Response/Response Detail already
  gated their own read-only repeat display on `data.repeat_rule` alone,
  never on the account toggle, so neither needed a change. (4) **"14
  days" tester-checklist wording removed for Android/iPhone/Windows; iOS
  wording updated** (`TesterChecklistForm.tsx`) — "Android testers are
  not all part of the '14 days' - that is yet to be started... there is
  no 14 day strategy with Apple... also for Windows, there is no 14 day
  strategy." The literal 12-tester/14-day window is a real Google Play
  closed-testing *track* requirement (see `MainScreen.tsx`'s own
  Feedback-dialog comment), but not yet the track today's Android testers
  are actually on (they're on the direct-APK-sideload path,
  `app/android/page.tsx`), and never applicable to iOS/Windows at all —
  any platform-specific duration belongs in whatever channel recruits
  that round of testers, not hardcoded here. Dropped "Fourteen days" from
  all four `PLATFORM_INTRO` entries (Android/iOS/Mac/Windows — Mac
  touched too, for consistency, though not named in the report). iOS's
  own wording also updated: no longer claims "the dedicated iPhone app is
  still being built" — TestFlight External Testing is real and already
  in use (see the Features-Exposure history, 2026-11-02), so a tester
  reaching this screen's iOS branch may already be running that app, not
  only Safari. (5) **Mic icon covering the last-typed text in a long
  Description/Dialog field** (`app/globals.css`) — "sometimes part of the
  text is visually under the mike icon... I could not tell if the last
  character of a word was typed." Worst on an auto-growing Description
  (Request Detail/ToDo Detail's own `.ftextarea-autosize`) — the box
  keeps growing while typing, and the mic icon, pinned to `.descwrap`'s
  own bottom-right corner, tracks right along with it, sitting exactly
  where the cursor's current line is; a plain fixed-height `.ftextarea`
  (Create Request/Create ToDo's Description, every Dialog Text field) has
  the same risk whenever its own last visible line reaches that corner. A
  `<textarea>` can't shape-wrap text around a circular cutout the way
  inline content can, so rather than the owner's literal "wrap the area"
  phrasing, this reserves the whole bottom strip instead: new rule
  `.descwrap:has(.micbtn) .ftextarea { padding-bottom: 48px; }` pushes the
  usable text area up so no line can ever reach that corner, whether the
  field is actively growing or just scrolled to its end — scoped via
  `:has()` to only the textareas that actually have a mic button next to
  them (no prior `:has()` usage in this file; degrades harmlessly, same
  as before this fix, in a browser old enough not to support it), so no
  JSX changes were needed at any of the 11 `.descwrap`/`.micbtn` call
  sites across the six affected screens. `npx tsc --noEmit`/`npm run
  lint` both clean across the whole batch. No mockup — none of these
  surfaces has ever had one.
- **Persistent session-event log, new `app/src/lib/sessionDiagnostics.ts`;
  sign-in code's data-detector fix on iPhone (2026-11-09), no migration.**
  (1) Jim: opening the app on his iPhone after several days away required
  a fresh sign-in, with "a way to set some local or server values that
  can be tested later to clarify why this behavior occurs." The existing
  `/debug-session` (2026-09-22) only ever shows a *live* snapshot — useful
  only if caught in the act, before signing back in destroys whatever the
  stored session's own state actually was. New `sessionDiagnostics.ts`
  keeps a small, persistent (`localStorage`, survives the exact multi-day
  gaps this is trying to explain) ring buffer (`wyp.sessionLog`, capped at
  80 entries) of two kinds of event: every `supabase.auth.onAuthStateChange`
  firing (`INITIAL_SESSION`/`SIGNED_IN`/`SIGNED_OUT`/`TOKEN_REFRESHED`/etc.,
  with `hasSession`/`expiresAt`) and every time the app/tab returns to the
  foreground (`visibilitychange` → visible, logging a fresh
  `getSession()` read plus an idle-gap figure computed against
  `wyp.sessionLastSeen`). Both are wired in once from
  `supabaseClient.ts`'s own `getSupabase()` — attached alongside the
  client's one-time creation, the same existing guard, so it's always
  recording regardless of which screen happens to be mounted when a real
  event fires, rather than duplicated per-page. `/debug-session` gained a
  new "Session Event Log" section (reverse-chronological, with a Clear Log
  button) so the *next* occurrence has a trail to look back at — e.g.
  whether the last known expiry had already passed, whether a refresh was
  ever attempted, how long the device actually sat idle beforehand —
  without needing to reproduce the bug live. Structure/metadata only, same
  posture as `/debug-session` itself, never a raw token value. Jim's own
  separate ask to "develop a more formal way to document and track the
  sign-in code interaction processes" is explicitly deferred, per his own
  words ("I am travelling for two days... we should *subsequently*
  develop") — not built this batch. (2) Jim, iPhone: holding down on the
  sign-in code to copy it (now shown grouped, "1234 5678",
  2026-11-08) offered "Call" first — iOS's own Data Detectors reading the
  spaced digit run as a phone number — before, after several tries,
  finally surfacing a "Copy" option; pasting afterward correctly dropped
  the grouping space, confirming the grouping itself isn't what breaks
  pasting. Jim's own two suggestions — drop the space, or drop the
  copy hint entirely if email clients keep defeating it — are logged as
  the fallback if this doesn't hold, but the fix actually shipped targets
  the real mechanism instead: a new `<meta name="format-detection"
  content="telephone=no, date=no, address=no, email=no">` in
  `wrapEmailHtml`'s now-added `<head>` (every other mail client simply
  ignores a meta tag it doesn't recognize, so this is safe to apply to
  every email this app sends, not just the sign-in code) plus
  `x-apple-data-detectors="false"` directly on the code `<span>` in
  `signInCodeBox()` as a second, Apple-Mail-specific layer scoped to just
  the code itself. Keeps the grouping space, since removing it doesn't
  reliably avoid phone-number detection either (an unspaced digit run can
  still match) while giving up the memorization/typing benefit it exists
  for. `npx tsc --noEmit`/`npm run lint` both clean. No mockup — neither
  surface has one.
- **Both sign-in-code "copy" icons removed outright, same day (2026-11-09),
  no migration — the fallback flagged in the entry just above, now
  actually taken.** Jim: the email's 📋 icon "looks like it can be clicked
  to effect a copy - but since that does not 'copy', it should not be
  shown... The same is true in all other environments, including the icon
  on the right in the text field for the sign-in code - that also does
  not work and should be dropped." (1) `signInCodeBox()`
  (`app/src/lib/email.ts`) drops the 📋 character from in front of "Copy
  the code above, or just type it in" — the sentence itself stays, still
  accurate advice on any client, only the icon implying a tap target is
  gone. (2) The in-app Paste button on `/login`'s sign-in-code field
  (`app/login/page.tsx`, built 2026-11-03) is removed entirely —
  `PasteIcon()`, the `pasteSupported`/`pasteNote` state, and
  `handlePasteCode()` are all gone; the input goes back to a plain
  `.finput` with no paste affordance. Matching `.fpaste`/`.finput-paste`
  CSS removed from `app/globals.css`. The field itself is unaffected —
  typing the code in by hand was always the fallback this button only
  ever supplemented, and still works exactly as before. `npx tsc
  --noEmit`/`npm run lint` both clean. No mockup — neither surface has
  one.

- **"Test Stripe Payments" added to the Private Tester menu, open to any
  real tester, not just the admin account; new `RequireTester.tsx` gate
  (2026-11-09), no migration.** Jim: "place the 'Test Stripe Payments'
  choice on the Private Tester menu... if testers wanted to use it they
  could do so (I think we could give them the '4242...' card
  information)." The screen itself (`AdminTestStripeForm.tsx`,
  `/admin/stripe-test`, built 2026-11-06) was `RequireAdmin`-wrapped —
  happened to work for Jim's own account (seeded into
  `tier_toggle_allowlist`, migration 035) but would refuse every other
  private tester outright. New `app/RequireTester.tsx` mirrors
  `RequireAdmin.tsx`'s exact shape, checking `can_toggle_tier()` instead of
  `profiles.is_admin` — the same allowlist that already gates the
  "Subscribed? (testing only)" checkbox and Test Storage Cap field, so
  nothing new to grant; every tester added via Admin &gt; Add Private
  Tester (migration 091) already qualifies. `app/admin/stripe-test/page.tsx`
  now wraps with `RequireTester` instead; the URL itself is left as
  `/admin/stripe-test` rather than renamed, to avoid touching every
  existing link into it for a cosmetic-only change. A third button,
  **Test Stripe Payments**, was added to the `testerMenuOpen` dialog
  (`MainScreen.tsx`) between Checklist and Cancel, routing to the same
  screen — left on the Admin tab too, same "reachable two ways" precedent
  Storage Management/Archive/Install already set, rather than moved
  outright. `npx tsc --noEmit`/`npm run lint` both clean. No mockup — this
  feature has never had one.

  **Researched alongside this, per Jim's own request — Apple In-App
  Purchase (Guideline 3.1.1) and the Stripe `4242...` test-card question.**
  Neither changed any code; both are flagged for Jim's own awareness.

  *Stripe test card:* confirmed via Stripe's own documented behavior —
  test cards like `4242 4242 4242 4242` only work against TEST-mode API
  keys; used against LIVE keys, Stripe cleanly declines with "Your request
  was made in live mode, but used a known test card" rather than silently
  succeeding or charging anything. So handing testers the `4242...` number
  carries no risk of an accidental real charge either way — worst case it
  simply doesn't work. Confirmed locally that `.env.local`'s
  `STRIPE_SECRET_KEY` is prefixed `sk_test_` (test mode) — this sandbox has
  no way to inspect Vercel's own copy of that variable for the live
  deployment, so Jim was pointed at the new Test Stripe Payments screen
  itself as the definitive check (Stripe's own Checkout page visibly marks
  sandbox mode, no Vercel access needed). **Confirmed by Jim the same day**
  — his own screenshot of a real Sign Up click-through on production shows
  the **"Sandbox"** badge next to the business name, **"Would You Please
  Inc sandbox"** subtitle, and the saved card itself labeled **"Test ••••
  4242"** — Stripe's current UI uses "Sandbox" rather than the older
  orange "TEST MODE" ribbon, same meaning. Production is confirmed running
  on test keys; the `4242...` card is safe to hand out broadly as planned.

  *Apple In-App Purchase:* Guideline 3.1.1 requires Apple's own In-App
  Purchase for unlocking digital features/content from *within* an app —
  WYP's Subscriber features (Attachments, Repeat, Voice Dictation, Receipt
  Confirmation, etc.) are squarely the kind of thing this rule targets if
  purchased through the native iOS app. A real, confirmed exception: in
  May 2025 Apple updated the **US** App Store Review Guidelines (3.1.1/
  3.1.3) to permit external purchase links/buttons/calls-to-action with no
  IAP entitlement and no commission on that path — a direct result of the
  Epic v. Apple litigation. The nuance that matters for WYP's own
  implementation: that exception is generally understood to cover a link
  that sends the person *out* of the app (the system browser, or Apple's
  own `ExternalPurchaseLink` StoreKit API/entitlement) — not a third-party
  checkout rendered *inside* the app's own UI. WYP's Capacitor iOS wrapper
  loads the real site in one WebView (`capacitor.config.ts`'s `server.url`),
  and Sign Up's own `startStripeFlow()` navigates that *same* WebView to
  Stripe's hosted Checkout page rather than opening an external browser —
  closer to an embedded third-party payment flow than a qualifying
  external link, on the research found so far, though this wasn't tested
  against Apple's own current guideline text directly. **Genuinely
  unsettled, not just under-researched**: Epic v. Apple remains in active
  litigation (a cited, unverified source mentions a Supreme Court appeal
  being taken up mid-2026), and the EU's own alternative-payment terms are
  being replaced outright on 2026-10-01 — this is a moving target right
  now, not a one-time fact to confirm and forget. Found no source
  distinguishing TestFlight **Beta** App Review's scrutiny of this from
  the full App Store Review that applies to a real public listing;
  anecdotally beta review tends to be lighter-touch (crashes/basic
  functionality), but that's this agent's general understanding, not
  something today's research actually confirmed — showing the real Stripe
  flow to testers or a Beta reviewer during the current private-testing
  period is very likely fine in practice, but **this needs real,
  dedicated attention — ideally from someone who tracks Apple policy
  directly, not just search results — before any plan to submit the iOS
  app to the full public App Store**, not something to treat as settled
  by this pass.

  **Follow-up the same day, prompted by Jim sharing a Gemini-researched
  commission breakdown (30% standard / 15% Small Business / the evolving
  US external-link situation / EU DMA's bifurcated rates) — one line in
  that answer surfaced the real open question, separate from the
  commission-percentage debate:** "Direct in-app third-party payment forms
  remain prohibited in the US." That's a *mechanism* requirement, not a
  fee-rate one — whether something qualifies as an exempted "external
  link" at all, before any commission percentage even applies. Pushed on
  this specifically and found real, unresolved disagreement across
  sources: several guides state the external URL must open in **Safari
  (the system browser)**, not an in-app web view; one Apple-adjacent
  EU-specific source instead says the destination may be reached "outside
  the app or via a web view that appears in the app," suggesting the
  Safari-vs-webview rule may differ between the US entitlement and the EU
  terms, or may have shifted over time. **This is directly load-bearing
  for WYP's current implementation, independent of whatever commission
  rate eventually applies**: the Capacitor iOS wrapper navigates the
  *same* WebView to Stripe's hosted Checkout page rather than handing off
  to Safari — if the "must open the system browser" reading governs the
  US storefront, that's the detail needing to change before a real App
  Store submission, not the commission math. Not resolved — needs a direct
  read of Apple's own current StoreKit External Purchase Link
  documentation (not third-party summaries) when this becomes live rather
  than hypothetical.

- **New `.testernote` CSS — deliberately off-brand "testing only" look for
  two to-tester messages (2026-11-10), no migration.** Jim, with his own
  pasted mockup screenshots: "I would like to have a clearly-not-part-of-
  WYP look for the to-tester messages we provide in the Account Options and
  Test Stripe Payments... the final does not need to be exactly what I
  laid-out — it just needs to not look like the rest of the app." New
  `.testernote` in `app/globals.css`: sharp corners (`border-radius: 0`,
  Palette 1 never uses this anywhere), a 2px dashed black border, a plain
  grey (`#f2f2f2`) background, and a monospace font stack — none of which
  reuses any `--brand-blue`/`--strip`/`--ink` token, so it reads as foreign
  on sight rather than as a themed component. Two descendant rules
  (`.testernote .checktext`/`.checknote`) repaint those spans' text black +
  monospace specifically when nested inside one, at higher specificity than
  their own base color rules. Applied to two places: (1) Account Options'
  "Subscribed? (testing only)" checkbox (`SubscriptionPanels.tsx`'s
  `PrivateTesterStatus`) — `className="checkrow testernote"`, text
  unchanged, visual treatment only; (2) Test Stripe Payments'
  explanatory paragraph (`AdminTestStripeForm.tsx`) — replaces the old
  `.noticeband` entirely, with Jim's own rewritten wording (used near-
  verbatim, only an obvious stray-space/lowercase-sentence-start typo
  corrected) that now actually states the `4242 4242 4242 4242` test-card
  details, which the prior copy never did. `npx tsc --noEmit`/`npm run
  lint` both clean. No mockup — Jim's own screenshots are the only
  reference.

- **Free-account mock ad recolored, full-bleed, shorter wording
  (2026-11-10), no migration.** Jim: "I am not seeing the placeholder 'ad'
  when using the app as a free account. There should probably be a colored
  background," with his own pasted mockup. Checked the actual logic first
  (`AppFooter.tsx`'s tier/`is_beta_tester()` fetch, `TodoDetailForm.tsx`'s
  own `tier` state) — no bug; it really was rendering. The real problem was
  exactly Jim's own diagnosis: `.adbox-preview` (built 2026-11-06) used
  `--strip`/`--brand-blue` — the same pale, light-blue palette every other
  informational band in the app already uses
  (`.noticeband`/`.linkband`/`.checkrow`) — so it blended straight into the
  rest of the screen instead of reading as a distinct ad slot. Recolored to
  a solid, muted, deliberately off-brand `#5B7A5B`/white (Jim's own
  mockup — "obviously its own (not part of WYP), but avoided it being as
  garish as it may actually be in real life"), neither value reused
  anywhere else in Palette 1; `.adslot.adslot-preview`'s own padding
  dropped to 0 so the color now runs full-bleed edge to edge like a real
  banner ad, rather than inset like the rest of the app's content.
  `AppFooter.tsx`'s copy shortened to Jim's own mockup wording, "For Free
  Accounts, ads will appear in this location." — replacing the longer
  original sentence. The real, plain `.adbox`/`.adslot` shown to a
  non-tester Free user (the "AD — 320×50 RESERVED" dashed placeholder) is
  untouched — this only affects the Private Tester preview variant. `npx
  tsc --noEmit`/`npm run lint` both clean. No mockup file — Jim's own
  screenshot is the only reference.

- **Mock ad shown to every Free account (not just registered testers);
  recolored darker green, same conversation (2026-11-10), no migration.**
  Jim cross-tested two different accounts — same unchecked "Subscribed?"
  status on both — and found Android/Windows showed the plain "AD —
  320×50 RESERVED" placeholder while iPhone showed the colored preview,
  which traced to the real, as-built scoping: the preview had only ever
  shown for an `is_beta_tester()` account (registered in `beta_allowlist`),
  not every Free account — the Android/Windows account there simply wasn't
  on that list. Jim: "simplify now" — during private testing essentially
  every real account is a tester in spirit even when it predates
  `beta_allowlist` specifically, so showing the explanatory preview only
  to a formally-registered subset was adding a distinction not worth
  keeping right now. `AppFooter.tsx` no longer calls `is_beta_tester()` or
  branches on it at all — the preview now renders for any `tier === 'free'`
  account. The real `.adbox` "AD — 320×50 RESERVED" placeholder and its
  CSS are left in place, just unreferenced, for when the tester/public
  distinction is worth reinstating closer to actual public launch.
  Separately, Jim: "the background color of the 'ad' could be a little
  darker - this version of green is not preferred" — `.adbox-preview`'s
  background darkened from `#5B7A5B` to `#3F5940`. `npx tsc --noEmit`/`npm
  run lint` both clean.

- **Receipt Confirmation: SMS link clicks never actually confirmed receipt
  — real bug, fixed (2026-11-10), no migration.** Jim: "not updated when
  a link is clicked in a text message." Traced to `app/src/lib/sms.ts`'s
  own Initial Request/Reminder SMS templates (migration 081, 2026-10-19) —
  every call site already computed and passed an `offerReceiptConfirmation`
  flag, driving the "Please click to confirm receipt." sentence
  (`confirmReceiptClause`), but the link itself was always the bare
  `/r/[token]` URL. Every email equivalent (`email.ts`'s
  `showReceiptConfirmButton`) appends `?confirm=1` specifically so
  `RequestResponseForm.tsx` auto-confirms receipt the moment the page
  opens — the SMS path never did, so a recipient clicking the texted link
  alone never actually confirmed anything, even though the message told
  them to. New `confirmLinkFor()` in `sms.ts` mirrors the email gate
  exactly, applied before `shortenSmsLink()` (confirmed the `/s/[code]`
  short-link redirect does a plain `Response.redirect` to whatever full
  URL — including any query string — was shortened, so the fix survives
  the shortening step). Applied at all five SMS call sites:
  `send-request/route.ts` (Initial Request), `send-reminder/route.ts`
  (manual Send Reminder), and `cron/tick/route.ts`'s three automated
  Reminder phases (day-before, day-of, day-after/overdue). `npx tsc
  --noEmit`/`npm run lint` both clean.

  Jim's second point, "there are no longer two links provided in the
  email - the text was updated to state that accurately," reads as
  context for the bug above (the email's own wording already correctly
  promises one combined link that both confirms and opens the Response
  screen, migration/change 2026-10-08 — the SMS fix above is what makes
  the *SMS* link actually live up to that same promise) rather than a
  second, separate defect — searched Create Request's own checkbox note,
  every Help topic, and `email.ts` itself for any remaining "two links"
  wording and found none; everything already describes a single link.
  Flagged for Jim to confirm, since "[see pasted-in]" in his own message
  didn't come through with any actual pasted content attached.

- **Three-way post-Send banner wording on both recipient-facing screens
  (2026-11-10), no migration.** Jim: the generic "Response sent. Your
  update has been recorded." undersold what actually happened when Receipt
  Confirmation was involved — "if no changes were made, it would be better
  to be more explicit 'Receipt confirmation sent.' and if changes were
  made, it could say 'Receipt confirmation sent and your update has been
  recorded.'" New `sentHadRealChanges` state on both
  `RequestResponseForm.tsx` and `ResponseDetailForm.tsx`, set from the same
  `changedFieldLabels` list `handleSend` already computes for the owner's
  own "UPDATED:" change-notification email (Done Date/Time, Dialog,
  Attachments — Reminder-toggle-only changes don't count as a "real
  update" here either, matching that email's own scoping). The post-Send
  `.noticeband` is now a three-way branch: `receiptConfirmed &&
  !sentHadRealChanges` → "Receipt confirmation sent."; `receiptConfirmed`
  alone → "Receipt confirmation sent and your update has been recorded.";
  neither → the original "Response sent."/"Response saved." wording,
  unchanged for the ordinary case where Receipt Confirmation was never
  involved at all. `npx tsc --noEmit`/`npm run lint` both clean.

- **Response Detail's Close/Cancel/Archive-this all navigate straight to
  Main Screen instead of `router.back()` (2026-11-10), no migration.**
  Jim: "after the response is sent, the screen has nowhere to go — even
  though it is 'in the app' the only screens available are the two footer
  buttons and a return to this screen... could an enter key take the user
  to the main screen - or maybe change the greyed 'Send' button (after
  being used) to a 'Close' button to go to the Main screen. Of course if
  the recipient was not an account holder, the normal 'have to kill the
  screen' would apply." Root cause: `ResponseDetailForm.tsx`'s own
  Close/Cancel (and `handleArchiveThis`) used `router.back()` on the
  original assumption — stated explicitly in this file's own header
  comment — that it's "only ever reached by clicking a row on Main
  Screen," same as Request Detail/ToDo Detail/Contact Detail. That's false
  for this one screen specifically: it's at least as often reached by a
  signed-in account holder clicking "Open Request..." straight out of an
  email or text message, opening a fresh browser context with no in-app
  history at all — `router.back()` then has nowhere to go and silently
  does nothing, exactly the stranded state Jim described. All three call
  sites (`handleCancel`, used by both Close and Cancel; `handleArchiveThis`)
  switched to an unconditional `router.push('/')` — trades away restoring
  Main Screen's exact scroll position for the (less common) in-app-click
  arrival, in exchange for this control always actually working regardless
  of how the screen was reached. Deliberately scoped to this one screen,
  per Jim's own explicit carve-out — Request Detail/ToDo Detail/Contact
  Detail keep `router.back()` unchanged, since those really are only ever
  reached by an in-app row click. The anonymous `/r/[token]` path
  (`RequestResponseForm.tsx`) already has no Cancel button at all, removed
  2026-08-20 for the identical underlying reason (no prior in-app history
  for an anonymous visitor) — this is the signed-in account holder's own
  equivalent fix. The Enter-key idea wasn't built separately — once Close
  reliably navigates, a second input path to the same destination wasn't
  judged necessary. `npx tsc --noEmit`/`npm run lint` both clean.

- **Ad-flash-on-open bug: four screens defaulted their own tier state to
  'free' before the real fetch resolved, passing that straight through to
  AppFooter — fixed everywhere it actually mattered (2026-11-10), no
  migration.** Jim: "when opening the WYP app, it now flashes the ad even
  though the user is set as a subscriber (I suspect it has to look up the
  account status - but it would be better to 'add the ad' if needed)" —
  his own diagnosis was exactly right. Audited all ten `<AppFooter
  tier={...} />` call sites: six (`AccountForm.tsx`, `ContactDetailForm.tsx`,
  `StorageManagementForm.tsx`, `ResponseDetailForm.tsx`,
  `RequestDetailForm.tsx`, `TodoDetailForm.tsx`) already gate their entire
  render behind a full-page `if (loading) return (...)`, so by the time
  `AppFooter` ever mounts, the same load effect that fetches the record has
  already resolved the real tier too — no flash possible there. Four
  (`MainScreen.tsx`, `AddContactForm.tsx`, `CreateTodoForm.tsx`,
  `CreateRequestForm.tsx`) have no such gate — their forms render
  immediately, with supporting data (contacts, categories, tier/account
  prefs) loading in the background — so `AppFooter` mounted right away
  using each file's own `useState<'free' | 'subscriber'>('free')` default,
  flashing the ad for a real Subscriber for the brief window before the
  fetch resolved. `MainScreen.tsx` is literally what shows right after
  sign-in/app launch, matching Jim's own "when opening the WYP app"
  framing exactly; the other three share the identical bug shape, fixed
  for consistency even though not specifically reported.

  `AppFooter.tsx`'s own `tier` prop widened to `Tier | null` — `null` now
  means "a caller that fetches its own tier but hasn't resolved it yet,"
  distinct from omitting the prop (which still triggers this component's
  own self-fetch fallback for the six screens that never pass it at all).
  No internal logic change was needed: `tier = providedTier ?? loadedTier`
  already collapses `null` the same way `undefined` would, since
  `loadedTier`'s own `useState` initializer runs the identical `??` once
  at mount — this was a type-only widening to let a caller pass `null`
  honestly instead of lying with `'free'`. All four affected files'
  `tier` state changed from `useState<'free' | 'subscriber'>('free')` to
  `useState<'free' | 'subscriber' | null>(null)` — audited every other
  usage of `tier` in each file first (SMS/Text unlock gates, voice
  dictation gates, the "100 MB total" note, `RepeatControl`'s own `tier`
  prop) and confirmed every `=== 'subscriber'`/`!== 'subscriber'` check
  behaves identically for `null` as it did for the old `'free'` default,
  so nothing else in any of these forms changed behavior — the only
  exception, `RepeatControl`'s own `tier` prop (optional, treats
  `undefined` as "skip the free-tier cap check," not typed for `null`),
  so its two call sites (`CreateTodoForm.tsx`, `CreateRequestForm.tsx`)
  pass `tier ?? undefined` instead. `MainScreen.tsx`'s own `tier` state
  turned out to have no other consumer at all besides `AppFooter` — the
  safest possible case. `npx tsc --noEmit`/`npm run lint` both clean.

- **Receipt Confirmation SMS wording — flagged, not changed, pending a
  retest (2026-11-10), no migration.** Jim: the SMS's "Please click to
  confirm receipt" implies arriving at the page alone doesn't finish
  confirming ("which it does not"), and proposed "To confirm receipt,
  please click this link and then click Send," matched in the email too.
  Pushed back rather than making the change: by design, `?confirm=1`
  confirms receipt server-side as a side effect of the very `get_request_
  by_token`/`get_received_request` read call that loads the page — fully
  complete by the time the page finishes loading, no Send required (the
  owner's own original spec for this feature, 2026-09-24: "the user should
  not need to additionally click the Send button"). Changing the copy to
  require a Send click would make it describe something false. Asked
  whether this was tested via email or text, and whether before or after
  the same day's SMS `confirmLinkFor()` fix (above) — confirmed: **text
  message**, matching that bug exactly (a texted link never carried
  `?confirm=1` before the fix, so arriving via SMS genuinely didn't confirm
  anything). No wording change made; flagged for Jim to retest with a
  freshly-sent text once the fix deploys — a message already in hand still
  carries the old, un-fixed link.

- **The "nowhere to go after Send" fix two entries above targeted the wrong
  screen — real fix landed in `RequestResponseForm.tsx` instead
  (2026-11-10), no migration.** Jim retested: "I was able to get to the
  main screen with an enter key [the first click]. However, when I clicked
  the link a second time, the Request Response came up, but I could not
  get to the main screen." Band title "Request Response" was the tell —
  that's `RequestResponseForm.tsx` (the `/r/[token]` link), not
  `ResponseDetailForm.tsx` (only ever reached via Main Screen's own
  Received list, never by clicking an emailed/texted link at all). Wrong
  premise in the earlier fix: an "account holder" and a genuinely
  anonymous recipient both land on the *identical* `/r/[token]` screen —
  there was never a second, account-holder-specific screen reached by
  clicking that link, so the owner's own distinction ("For an account
  holder... Of course if the recipient was not an account holder, the
  normal 'have to kill the screen' would apply") was always about
  conditional behavior on *this one screen*, keyed on whether the current
  visitor happens to be signed in — not about which screen they land on.
  Confirmed via code: this screen had zero session-awareness anywhere
  (`currentUserId={null}` hardcoded for `AttachmentsPanel`) and no
  Close/Cancel button at all, removed outright 2026-08-20 for having no
  purpose for a visitor with nothing to navigate back to.

  New `isSignedIn` state (`supabase.auth.getSession()`, checked once on
  mount — a plain read for a navigation convenience, not a trust-sensitive
  write, so `getSession()` rather than `getCurrentUser()`). The band's
  Send button is now conditional: when `isSignedIn && !hasUnsentChanges &&
  !sending` — nothing left to send, whether from a Send that already
  succeeded or from `?confirm=1` alone already seeding that state — it
  becomes an enabled **Close** button (`router.push('/')`) instead of the
  disabled Send button, matching Jim's own suggested fix almost verbatim
  ("change the greyed 'Send' button... to a 'Close' button to go to the
  Main screen"). For a genuinely anonymous visitor (`isSignedIn` false),
  nothing changes at all — Send is still the band's only button, exactly
  as before. The previous entry's `ResponseDetailForm.tsx` fix
  (`router.back()` → `router.push('/')`) is **not reverted** — it's a
  real, separate robustness fix for that screen's own distinct reachable-
  via-external-link path, just not what this specific report turned out
  to be about. Jim's own "got to Main Screen with Enter the first click"
  remains unexplained by anything in this codebase (no Enter-key handler
  exists anywhere on this screen, before or after this fix) — most likely
  an unrelated browser-level action, not a WYP behavior; not chased
  further, since the actual, reproducible gap (second click, no account-
  holder navigation at all) is what the new Close button now closes. `npx
  tsc --noEmit`/`npm run lint` both clean.

- **Universal Links / App Links — real work already exists (seven commits,
  2026-10-21 through 2026-11-02) that was never recorded here; corrects a
  wrong in-session claim that it was "not yet configured" (2026-11-10).**
  Confirmed via a live `curl`: both `public/.well-known/assetlinks.json`
  (Android) and `public/.well-known/apple-app-site-association` (iOS) are
  served correctly in production right now (200, correct `Content-Type`,
  no redirect). `AndroidManifest.xml` has a real `autoVerify` intent-filter
  (www host only — the apex redirects and that alone broke verification
  for both hosts, fixed `cc66008`); `App.entitlements` has the real,
  correct Associated Domains entitlement (Team ID `4G59NPT4P2`, corrected
  once from a wrong value, `995d9dd`); `PWAProvider.tsx` already has a
  platform-agnostic `appUrlOpen` listener routing an intercepted link to
  the actual tapped path. **Still unconfirmed**: whether Android
  verification is actually succeeding end-to-end today (the commit trail
  ends right after the apex-host fix with no recorded successful retest;
  `assetlinks.json`'s fingerprint is specifically a debug-keystore one,
  which silently stops matching if the installed APK was ever rebuilt with
  a different debug keystore). **Confirmed not working, expected**: iOS —
  the entitlement/AASA scaffolding was explicitly left "ready for the
  first TestFlight archive" and has never actually been compiled, still
  blocked on the same Mac/Xcode access gap documented elsewhere in this
  project's iOS history. Full write-up, diagnostic steps, and open
  questions in `docs/WYP_Universal_Links_Plan.md` — fold that doc's
  findings back into a real entry here once the Android diagnostic
  (`adb shell pm get-app-links com.wouldyouplease.app`) lands on an
  answer, rather than leaving this as a separate file indefinitely.

- **Android App Links diagnostic resolved — verification is confirmed
  working; the real gap was in-app navigation, not deep linking; a real
  Android hardware-back-button fix shipped (2026-11-10), no migration.**
  `adb shell pm get-app-links com.wouldyouplease.app` (run from `adb.exe`
  at its default Android Studio SDK location, `%LOCALAPPDATA%\Android\
  Sdk\platform-tools\adb.exe` — not on PATH by default) reported
  `www.wouldyouplease.com: verified` — the installed APK's signing
  fingerprint matches `assetlinks.json` and Android genuinely opens a
  `wouldyouplease.com` link in the native app rather than a browser tab.
  This reframes every symptom from yesterday's end-of-day testing: "the
  Request Response became the app's only page, the other prior instance
  (main screen) no longer existed" wasn't App Links *failing* — it was App
  Links *succeeding*, landing the tapped link inside the already-running
  app exactly as designed. The actual bug was downstream of that.

  Root cause, confirmed by reading `PWAProvider.tsx`'s own `appUrlOpen`
  listener: it does `window.location.href = event.url` — a real, hard page
  navigation (the file's own comment already said as much), not a
  client-side route change. That's necessary (there's no other way to
  land on an arbitrary path from a native-side URL), but it means Main
  Screen's live React state is gone the instant the link is tapped. The
  real missing piece, confirmed via a repo-wide grep (`backButton`, zero
  matches): **nothing anywhere in this codebase ever listened for
  Android's hardware back button.** A plain `location.href =` assignment
  pushes a new entry onto the WebView's session history rather than
  replacing the current one, so Main Screen was never actually gone from
  history — there was simply no control wired to go back to it. Jim's own
  "Enter key got me to Main Screen" was presumably an unrelated default
  browser/WebView behavior, not anything this app defines.

  Fixed with a second `appUrlOpen`-style effect in `PWAProvider.tsx`,
  using `@capacitor/app`'s own `backButton` event (the plugin was already
  a dependency, already imported in this file for `appStateChange`) —
  `history.back()` when `canGoBack` is true, `CapacitorApp.exitApp()`
  otherwise, matching the platform's own expected behavior for a back
  press at an app's root screen. Gated on `Capacitor.isNativePlatform()`,
  same convention as every other native-only effect in this file (iOS has
  no hardware back button to wire regardless, so this is a no-op there by
  design, not an oversight). **Needs no Android rebuild at all** —
  Capacitor's `server.url` config (`capacitor.config.ts`) means the
  installed app loads this live site remotely, so a JS-only fix like this
  one is live for Jim the moment it's pushed, the same as any other code
  change in this project.

  `docs/WYP_Universal_Links_Plan.md` is superseded by this entry and was
  deleted — both of its own "next steps" (confirm which platform was
  tested; run the Android diagnostic) are now answered. iOS remains
  unchanged from that doc: scaffolding exists, never compiled, blocked on
  Mac/Xcode access. `npx tsc --noEmit`/`npm run lint` both clean.

  **Confirmed fixed end to end by Jim, same day, both platforms, with the
  app fully closed (not just backgrounded) beforehand**: on Android,
  tapping a text message's link opened Request Response with a real
  Close button shown, and Close correctly landed on Main Screen — closes
  the "still genuinely open" question this entry originally flagged about
  `isSignedIn` timing; it resolves reliably, nothing further to chase. On
  iPhone, tapping an email link produced the identical working result —
  but almost certainly via the ordinary browser (Safari/Chrome), not the
  native iOS app, since iOS Universal Links have never been compiled into
  a real build (see immediately above). It worked because that browser
  already held a signed-in session from earlier normal use, so
  `isSignedIn`/Close/navigation all behaved exactly as they would on any
  website — a fine outcome, but not evidence the native iOS app itself
  handles these links yet. That remains blocked on real Mac/Xcode access,
  unchanged.

- **Correction: the iOS "blocked on Mac/Xcode access" claim above was
  wrong — the real iOS build already exists, has been running for two
  weeks, and Universal Links are confirmed working end to end
  (2026-11-10). Second time this exact mistake happened — trusting an old
  CLAUDE.md entry instead of checking git log first, same failure mode as
  the original "not yet configured" error this whole thread started
  from.** Jim corrected it directly: "xCode is fully installed... We have
  already built the iPhone Capacitor wrapper for iOS." `git log -- ios/`
  confirms a real, substantial build history from 2026-10-16 through
  2026-10-31 — native Swift plugins for Print and Add to Calendar
  (mirroring Android's own, `baadca4`), a real on-device bug fix for
  "Print/Calendar UNIMPLEMENTED" traced to the SceneDelegate bypassing
  MainViewController (`473a6ce` — the kind of bug only a running build on
  a real device surfaces), Voice Dictation iterated against a real
  microphone and AVAudioSession three times in one day (`ef57ce2`,
  `bb1181a`, `1a0b163`), and a build-version-stamp fix for a number Jim
  himself was watching tick on a live running app (`f522393`). The
  earlier "two Mac Minis" confusion traced to conflating two different
  machines — the 2012 Mac Mini (A1347, 4GB RAM, capped at Catalina,
  genuinely can't run current Xcode) is not the machine any of this iOS
  work was ever done on; Jim's working Mac is a separate M1 Mac Mini
  (2020, 16GB RAM, a current macOS), fully capable, already set up with
  Xcode.

  Checked `ios/App/App/SceneDelegate.swift` directly: `scene(_:continue:)`
  correctly forwards `NSUserActivity` into
  `SceneDelegateProxy.shared.scene(scene, continue: userActivity)` —
  Capacitor's own native-side hook for Universal Links, which is what
  fires the `appUrlOpen` JS event `PWAProvider.tsx` already listens for
  (the same handler fixed for Android two entries above). Universal Links
  scaffolding itself (`App.entitlements`, the hosted
  `apple-app-site-association`, the real Team ID `4G59NPT4P2`) was already
  correctly recorded in the first entry in this thread — only the
  "never compiled" conclusion drawn from it was wrong.

  **Confirmed by Jim, live test, real device**: "The app is opened for a
  Receipt Confirmation link click when it is otherwise not open, and the
  Request Response has a close button that takes the user to the main
  screen." App fully closed beforehand, link tapped, native app launched
  directly (not Safari/Mail's browser), landed on the correct screen,
  Close correctly navigated to Main Screen — the identical end-to-end
  result already confirmed on Android. **iOS Universal Links are
  confirmed working, full stop.** The one paragraph above describing the
  iPhone test as "almost certainly via the ordinary browser... not the
  native iOS app" was itself wrong, superseded by this entry rather than
  edited in place, so the mistake and its correction both stay visible in
  the record rather than silently vanishing.

  Nothing left outstanding on either platform's deep-linking now. The
  only remaining native-iOS item anywhere in this project's history is
  getting a build onto TestFlight for Jim's other testers (not just his
  own device) — a distribution step, not a functionality gap; nothing
  about today's findings blocks it.

- **Missing-space bug on Test Stripe Payments' `.testernote` paragraph,
  same family as every other documented JSX-whitespace footgun in this
  file (2026-11-10).** Jim: "paragraphis" rendered instead of "paragraph
  is" — the space between `</b>` and the following text, though present
  in the source on the same line, didn't survive compilation. Fixed the
  same proven way the earlier Cancel-link bug was: an explicit `{' '}`
  between the closing tag and the following text in
  `AdminTestStripeForm.tsx`, rather than trusting the plain source space.
  `npx tsc --noEmit`/`npm run lint` both clean.

- **Stripe checkout opens in Safari, not this app's own WebView, on native
  iOS — the Apple IAP concern from the earlier research is now resolved,
  not just parked (2026-11-10), no migration.** New `@capacitor/browser`
  dependency (`^8.0.5`, matching every other Capacitor 8 package in this
  project; confirmed via `npm audit` to introduce no new vulnerable
  package). `startStripeFlow()` (`SubscriptionPanels.tsx`, shared by Sign
  Up and Cancel Renewal — Buy Add'l Storage never redirects to Stripe at
  all, see its own 2026-11-04 entry) now branches on
  `Capacitor.getPlatform() === 'ios'`: native iOS calls
  `Browser.open({ url })` instead of the plain `window.location.href =`
  redirect every other platform still uses. This is the deliberate
  resolution of the open question this file's own 2026-11-09/11-10 Apple
  IAP research entry flagged and left unresolved pending "close to going
  live" — submitting for TestFlight External Testing is that moment,
  since Apple's reviewer is about to click through Sign Up directly.
  `Browser.open()` presents Safari (`SFSafariViewController`) as a real,
  separate browser context from the app's main WKWebView, with its own
  "Done" control to return — matching the stricter of the two readings
  found in that earlier research, so this is no longer a gamble on which
  interpretation of Guideline 3.1.1's external-link exception applies. A
  one-time `browserFinished` listener reloads the page once the visitor
  returns, replacing the role the old same-WebView redirect's own return
  trip used to play (picking up whatever tier/subscription change Stripe
  just made). **Android deliberately untouched** — WYP isn't on the Play
  Store yet (direct APK sideload only, see `/android`), so no Play Store
  review exists to second-guess here.

  `npx cap sync ios` ran cleanly from this Windows sandbox with no Xcode
  needed — this project's iOS side uses Swift Package Manager, not
  CocoaPods, so syncing a new plugin is a plain file write
  (`ios/App/CapApp-SPM/Package.swift` gained the `CapacitorBrowser`
  package/product pair) rather than anything requiring real Xcode/macOS
  tooling. Jim's own next Xcode open should pick this up automatically
  via SPM dependency resolution — no manual Xcode step beyond what he'd
  do for any other rebuild. `npx tsc --noEmit`/`npm run lint` both clean.
  **Not yet tested on a real device** — this needs a real build/run on
  Jim's Mac to confirm the Safari handoff and return actually work as
  designed before submitting for review.

- **Real app-launch freeze found and fixed, unrelated to the Stripe
  change above — `AppDelegate.swift`'s AVAudioSession activation was
  blocking the main thread (2026-11-10), no migration.** Jim ran the app
  on a real device for the first time in a while and it froze on launch;
  Xcode's own "AVAudioSession Hang Risk" static-analysis warning pointed
  straight at `session.setActive(true)` inside
  `application(_:didFinishLaunchingWithOptions:)` — a synchronous call on
  the main thread, exactly the kind of thing that can block the UI from
  ever appearing if audio-session activation takes real time (e.g.
  negotiating Bluetooth HFP routing with a connected headset). This is
  the 2026-10-30 Voice-Dictation-launch-warmup code (see that commit's own
  comment, preserved in the file) — pre-existing, not something this
  session's Stripe/Safari change touched or could have caused; confirmed
  by checking `NativeAudioSessionPlugin.swift`'s own `ensureActive()`,
  which already re-activates the session before every *real* Voice
  Dictation attempt, so the launch-time call was only ever a warm-up for
  the very first one — nothing depends on it finishing before the UI can
  render. Fixed by wrapping the identical setup code in
  `DispatchQueue.global(qos: .userInitiated).async { ... }` instead of
  running it synchronously — `didFinishLaunchingWithOptions` returns
  immediately, the session still gets configured in the background well
  before a user could navigate anywhere and tap the mic button. No change
  to `NativeAudioSessionPlugin.swift`, which is unaffected either way.
  **Not yet verified on a real build** — can't run `tsc`/`eslint` against
  Swift, and this sandbox has no Xcode; Jim needs to Stop the current
  (frozen) run, Run again fresh, and confirm both this fix and the
  Stripe-in-Safari change together before submitting for TestFlight
  review.

- **`@capacitor/browser`'s CAPBrowserPlugin never auto-registered with the
  native bridge — explicit manual registration fixes it, after a long
  elimination process (2026-11-10), no migration.** The Stripe-in-Safari
  fix (above) consistently threw `"'Browser' plugin is not implemented on
  ios"` (`{"code":"UNIMPLEMENTED"}`) on a real device, confirmed live via
  Safari's Web Inspector connected to the phone — the fetch to create the
  Stripe Checkout session worked perfectly (a real 200, a real checkout
  URL), the failure was entirely in `Browser.open()` itself. Methodically
  ruled out every normal explanation before landing on the real fix: (1)
  stale cached JS — ruled out, confirmed via fresh trace logging after a
  genuine force-quit-and-relaunch that the error happens on current code,
  not an old cached bundle; (2) missing `node_modules` on the owner's own
  Mac (this dependency was added and `npm install`ed only in this session's
  own Windows sandbox, and `node_modules` isn't tracked in git) — ruled
  out, confirmed the owner ran `npm install` on his Mac with the package
  actually downloading; (3) Xcode's package-resolution cache — ruled out,
  Reset Package Caches ran clean; (4) stale compiled build output — ruled
  out, Clean Build Folder didn't fix it; (5) a leftover `DerivedData`
  cache spanning every project on the machine — ruled out, a full
  `rm -rf ~/Library/Developer/Xcode/DerivedData` and fresh rebuild still
  hit the identical error. Also directly compared `@capacitor/browser`'s
  own `Package.swift` and Swift source (`CAPBrowserPlugin.swift`) against
  `@capacitor/app`'s — byte-for-byte parallel structure, same
  `packageClassList`-based auto-registration convention, and `AppPlugin`
  demonstrably already works via that exact mechanism — so this isn't a
  code or manifest problem either.

  Given every caching/staleness explanation was exhausted and the two
  plugins are structurally identical, stopped trying to explain *why*
  auto-discovery fails for this one plugin specifically and just bypassed
  it: `MainViewController.swift` (already hand-registers this app's own
  four custom plugins, since local Swift-file plugins were never eligible
  for `packageClassList` auto-discovery in the first place) now also
  explicitly calls `bridge?.registerPluginInstance(CAPBrowserPlugin())`
  after importing `CapacitorBrowser` — the same proven, already-working
  registration path, just applied to one more plugin. **Not yet confirmed
  working** — needs a rebuild and retest; if this doesn't resolve it
  either, the next step would be checking whether `AppPlugin`'s own
  auto-registration is genuinely working via `packageClassList` or is
  itself silently relying on some other mechanism not yet identified.

- **Stripe checkout button stuck on "Starting checkout…" forever on native
  iOS — real, confirmed bug in the Stripe-in-Safari fix itself
  (2026-11-10), no migration.** Jim tested Sign Up on a real device after
  a long evening of unrelated connection/keyboard troubleshooting (see the
  AppDelegate freeze fix and the still-open keyboard/Safari-jump issue,
  both this same day) — clicked "1st Year Discount," button stayed stuck
  on "Starting checkout…," confirmed no Safari view ever appeared. Real
  bug found on inspection: both `SubscriptionCheckoutButton`'s
  `handleClick` and `CancelRenewalLink`'s own copy left `busy` permanently
  `true` on a successful `startStripeFlow()` call, with a comment
  justifying it ("the page is already navigating away"). That reasoning
  was correct for the old same-WebView `window.location.href` redirect
  (true page unload, component unmounts, so a stuck `busy` state never
  mattered) but stopped being true the moment this same evening's earlier
  fix made native iOS call `Browser.open()` instead — the screen stays
  mounted while Safari opens separately, so a permanently-`true` `busy`
  state now means the button visibly never recovers. Fixed by always
  calling `setBusy(false)` after `startStripeFlow()` resolves, success or
  failure, in both components — harmless on web/Android, where the page
  really is about to unload anyway. **Does not by itself explain why
  Safari never appeared at all** — that's still open; this fix only
  guarantees the *button* recovers correctly regardless of what actually
  happened underneath. If Safari still doesn't open after this deploys,
  the next step is watching it live via Safari's own Web Inspector
  connected to the device (Settings → Safari → Advanced → Web Inspector,
  then Safari on the Mac → Develop menu), not more guessing from
  descriptions. `npx tsc --noEmit`/`npm run lint` both clean.

  **Confirmed, same evening: the button fix alone didn't resolve it** —
  Safari still never opens on a retry. Before sending Jim down the Web
  Inspector path, checked whether it would even show anything: confirmed
  via grep that no `isInspectable` setting exists anywhere in `ios/`. Since
  iOS 16.4, `WKWebView` content is only reachable from Safari's own Web
  Inspector if the WebView explicitly opts in — without it, turning on
  the device's own Web Inspector setting still shows nothing for this
  app's content, only ordinary Safari tabs, which would have sent Jim
  through the whole setup for nothing. Added `webView?.isInspectable =
  true` to `MainViewController.swift`'s `capacitorDidLoad()`, guarded by
  `if #available(iOS 16.4, *)`. Debug convenience, not a runtime behavior
  change — safe to leave in, including in a future TestFlight build,
  since it still requires the device's own Web Inspector toggle to be on
  before anything is actually reachable. **Needs a real rebuild** (native
  Swift change, can't ship as a remote JS fix) before Web Inspector will
  show the app's content at all.

- **CapacitorBrowser build failures resolved; a real Stripe-return bug found
  and fixed; build succeeded and the real flow confirmed working on a real
  device (2026-11-10/11), no migration.** Continues the Browser.open() saga
  immediately above. Two separate, previously-undiscovered root causes, hit
  in sequence once Jim's Mac was confirmed to actually be on current code
  (his earlier `git pull` had silently been blocked by an unrelated local
  `project.pbxproj` change, so every fix that evening up to and including
  the explicit `CAPBrowserPlugin` registration had never actually reached
  his machine — once `git stash` + `git pull` got him current, the *first*
  real build attempt against current code surfaced genuinely new errors).
  (1) **"Unable to resolve module dependency: 'CapacitorBrowser'"** — a
  structural gap in `ios/App/App.xcodeproj/project.pbxproj`: only
  `CapApp-SPM` was ever linked to the App target as an explicit package
  product (confirmed via direct grep); `CapacitorBrowser` resolved fine at
  the project/package-graph level (visible in Xcode's own Package
  Dependencies list, since it's a transitive dependency of `CapApp-SPM`'s
  own `Package.swift`) but was never an explicit product dependency of the
  App target itself, which `MainViewController.swift`'s own `import
  CapacitorBrowser` (added for the explicit `CAPBrowserPlugin()`
  registration) needs. Fixed by hand-editing `project.pbxproj` directly —
  not through Xcode's GUI, which repeatedly failed to open the actual
  Project/Target settings editor for reasons never fully diagnosed (single-
  click, double-click, and switch-away-then-back on the project icon all
  left the editor pane stuck showing either the raw `.pbxproj` text or
  whatever file was previously open) — following the exact precedent this
  same file already uses for its hand-added custom plugin files
  (`AA1111111111111111111111`-style placeholder IDs): added a new
  `XCLocalSwiftPackageReference` for CapacitorBrowser (pointing directly at
  `node_modules/@capacitor/browser`, the same way `CapApp-SPM` is linked,
  rather than trying to reference it indirectly through `CapApp-SPM`'s own
  nested dependency), plus the matching `XCSwiftPackageProductDependency`,
  `PBXBuildFile`, and Frameworks-phase/target entries. Committed directly
  and had Jim `git pull` rather than fight the GUI further — consistent
  with how the custom plugin files themselves were apparently added in an
  earlier session. (2) **"No such module 'CapacitorBrowser'"** — a real,
  different error that surfaced once the target-linking fix above actually
  took effect (confirmed via `Resolve Packages` running clean with no error
  icon). Root cause: `@capacitor/browser`'s own `Package.swift` wraps a
  single Swift target named **`BrowserPlugin`** (`ios/Sources/
  BrowserPlugin/`, confirmed by listing the actual `.swift` files and
  grepping for the `CAPBrowserPlugin` class declaration) inside a library
  **product** named `CapacitorBrowser` — Swift's `import` always resolves
  the compiled *module* (target) name, never the *product* name wrapping
  it, so `import CapacitorBrowser` could never succeed regardless of how
  correctly the product itself was linked to the App target. Fixed by
  changing `MainViewController.swift`'s import to `import BrowserPlugin`
  (the class name used to instantiate it, `CAPBrowserPlugin`, is unchanged
  and still resolves correctly from that module). **Confirmed: build
  succeeded** once both fixes were in place. (3) **Real bug, found
  immediately on the first live test**: Sign Up completed a genuine test
  subscription correctly, but returned to a blank-email sign-in screen
  instead of the app's own Account Status page. Root cause: `Browser.open()`
  presents Stripe Checkout in a genuinely separate browsing context (its
  own storage, no shared Supabase session with the app's main WKWebView) —
  Stripe's `success_url` redirect landing directly on `/account/
  subscription` hit that route's `RequireAuth` wrapper with no session and
  bounced to `/login`, inside what reasonably read as "the app." Confirmed
  `/account/subscription` isn't in the Universal Links path list
  (`public/.well-known/apple-app-site-association` only covers `/r/*` and
  `/textmessaging/*`), so there was no guarantee a *programmatic* (non-
  tapped) redirect landing on that path would be intercepted back into the
  real, already-signed-in app the way a tapped link already reliably is —
  rather than depend on that less-certain case, built a dedicated,
  unauthenticated landing page instead. New `app/stripe-return/page.tsx`
  (no `RequireAuth`) is now the one redirect target for every Stripe hand-
  off (`create-checkout-session`'s `success_url`/`cancel_url`,
  `create-portal-session`'s `return_url`, both updated) — it checks the
  session itself and branches: signed in (the ordinary same-window web/
  Android case, where this always worked) replaces straight to `/account/
  subscription?checkout=...` exactly as before; signed out (the separate-
  context iOS case) shows a plain, form-free confirmation ("You're all
  set." / "No changes were made." + "You can close this and return to the
  Would You Please app.") instead of a sign-in prompt, since the real app
  already picks up the change itself via `Browser.open()`'s own
  `browserFinished`-triggered reload the moment that view closes. No
  mockup — built directly, same precedent `/privacy` already set for
  plain-prose utility screens with no Palette-1 form/button components.
  Also removed the temporary `[stripe-debug]` trace logging from
  `startStripeFlow()` (`SubscriptionPanels.tsx`) once the Safari hand-off
  was confirmed working end to end — kept a plain `try`/`catch` around
  `Browser.open()` itself rather than removing it outright, since neither
  caller (`SubscriptionCheckoutButton`, `CancelRenewalLink`) wraps that
  call in its own `try`/`catch`, and an uncaught rejection would have
  reintroduced the "stuck on Starting checkout…" bug fixed earlier the
  same evening. `npx tsc --noEmit`/`npm run lint` both clean across every
  `.tsx`/`.ts` change in this entry (Swift changes aren't typecheckable
  from this sandbox). **Not yet retested after the `/stripe-return` fix**
  — awaiting Jim's next live Sign Up/Cancel Renewal attempt to confirm it
  actually lands on the plain confirmation screen instead of `/login`.
  **Confirmed working, same conversation**: Sign Up completed correctly and
  the `/stripe-return` fix landed on the plain confirmation screen as
  intended — Jim separately noted he bounced back to Stripe once more
  closing the Account Status page from Private Tester state and had to
  return again, flagged as something to document more precisely through
  further testing before it needs a fix, not acted on in this batch.

- **"Renew Subscription" once Cancel Renewal has been used — new
  `/api/stripe/renew-subscription`, no migration (2026-11-11).** Jim, after
  the Stripe-in-Safari flow was confirmed working end to end: once
  `cancel_at_period_end` is set, `SubscriberStatus`'s status line should
  read "My Status: Subscriber (until `<date>`)" and its paragraph's Cancel
  link should become a Renew link instead — his own exact wording for both
  — un-scheduling the cancellation rather than opening a new Checkout. He
  flagged the real open question himself: "I am not sure if this has to be
  a Stripe transaction with a $0 charge or just a confirmation dialog and
  an api call to update Stripe." It's the latter —
  `cancel_at_period_end: true` only ever un-schedules an already-live
  subscription's own end-of-period non-renewal; the subscription itself
  never stopped, so reversing it is a plain `subscriptions.update(id, {
  cancel_at_period_end: false })`, no Checkout/payment involved at all
  (same distinction Stripe's own Billing Portal already makes when Cancel
  is clicked there). New `app/api/stripe/renew-subscription/route.ts`
  (forwarded-JWT, same posture `update-storage/route.ts` already
  established) does exactly that, writes the flag back directly (not a
  wait-for-the-webhook race — same reasoning `update-storage`'s own
  identical comment gives, since the webhook's `customer.subscription.
  updated` handler will write the same value again moments later,
  harmlessly), and logs a `subscription_renewed` row to
  `stripe_billing_audit` (migration 092, already exists — free-form
  `event_type text`, no new column or migration needed). New
  `RenewSubscriptionLink` (`SubscriptionPanels.tsx`) is `CancelRenewalLink`'s
  own counterpart — a quiet inline text link, but with its own small
  `.scrim`/`.modal` confirm dialog first (matching
  `AttachmentStoragePanel`'s own confirm-before-charging precedent), since
  reversing a deliberate cancellation is a real billing-affecting action
  and, unlike Cancel, has no Stripe-hosted page of its own to confirm it.
  `profiles.stripe_cancel_at_period_end` (already kept in sync by the
  webhook's existing `customer.subscription.updated` handler, migration
  088 — no new write path needed) is now read and threaded through all
  three `AccountStatusSection` call sites — `AccountForm.tsx`,
  `SubscriptionForm.tsx`, `AdminTestStripeForm.tsx` — each via a new
  `cancelAtPeriodEnd` state and `onRenewed` callback, mirroring the
  existing `storageGb`/`onStorageUpdated` pair exactly.
  **A real bug caught and fixed via Next's own SWC transform, not just
  code inspection** — the same tool and reasoning this file's own
  2026-09-02/09-03 "5GB"/Cancel-link investigations already established as
  necessary for this exact class of bug: compiling the new status
  sentence showed two of its three text/expression junctions silently
  dropped their leading space (the Cancel branch's own `<CancelRenewalLink
  />` immediately followed by `"anytime"` with no space at all, despite a
  clear literal space in the source on the same line) — an unpredictable,
  no-simple-rule SWC quirk, not something that correlates with line
  wrapping or any pattern found so far. Fixed by making every text segment
  in both branches a full `{'...'}` string-literal expression rather than
  relying on literal JSX text adjacency to a component or another
  expression, then reverified by re-running the fixed source through the
  same SWC transform and confirming the compiled output's string literals
  now carry the correct leading/trailing spaces in all three spots (the
  "(until ...)" title suffix included). `npx tsc --noEmit`/`npm run lint`
  both clean. No mockup — this feature family has never had one. **Not yet
  tested live** — awaiting Jim's next Cancel Renewal / Renew round trip on
  a real device to confirm the wording and the actual Stripe un-cancel
  both work end to end.
- **Three small fixes to the Account Status redesign (2026-11-11), no
  migration.** (1) The two "Subscription Details" toggle buttons
  (SubscriptionFeaturesAndCost, `SubscriptionPanels.tsx`) shortened —
  "Subscriber Features" → "Features," "Free vs. Subscriber Comparison" →
  "Free vs. Subscriber" — so both fit more comfortably on a phone width.
  (2) **Real bug, owner-reported**: "private tester Stripe session returns
  to Account Options instead of to the private tester 'account' screen."
  `create-checkout-session`/`create-portal-session`'s own `success_url`/
  `cancel_url`/`return_url` had always hardcoded `/stripe-return` straight
  through to `/account/subscription`, regardless of which of the three
  `AccountStatusSection` call sites (Account Options `/account`,
  `/account/subscription`, Admin's Test Stripe Payments `/admin/
  stripe-test`) actually started the flow — so a Sign Up/Cancel Renewal
  click from the Private Tester menu's own Test Stripe Payments screen
  always bounced back to Account Options instead of back to where it
  started. New `STRIPE_RETURN_PATHS`/`sanitizeStripeReturnPath()`
  (`app/src/lib/subscriptionPricing.ts` — already client-and-server-safe,
  already imported from both sides) is a small allowlist of exactly the
  three real paths; a new `returnPath` prop threads from each of the three
  callers through `AccountStatusSection` → `FreeStatus`/`SubscriberStatus`
  → `SubscriptionCheckoutButton`/`CancelRenewalLink` → `startStripeFlow()`'s
  POST body → the two route handlers (which re-validate server-side rather
  than trust the client, same posture every other gated write in this app
  already takes) → the `success_url`/`cancel_url`/`return_url` they hand to
  Stripe as a `?returnTo=` query param → `/stripe-return/page.tsx`, which
  re-validates again before using it as its own `router.replace()` target
  (falls back to `/account/subscription` on anything not on the
  allowlist — the old universal default, never removed, just no longer
  the only option). `AccountForm.tsx` passes `"/account"`,
  `SubscriptionForm.tsx` passes `"/account/subscription"`,
  `AdminTestStripeForm.tsx` passes `"/admin/stripe-test"` — each call site's
  own real route. (3) Jim: "drop the 'Not overridden...' paragraph in
  account options" — the Private Tester state's Test Storage Cap
  explanatory `<span>` (`PrivateTesterStatus`, same shared component, so
  this also affects `/account/subscription`'s identical Private Tester
  state) no longer states anything in the ordinary not-yet-overridden case;
  it still shows a short one-line note ("Overriding your real storage cap
  with ... for testing.") once an override is actually set, since that's
  genuinely useful state to see, just shortened — the old trailing
  "Replaces the account's real Attachment storage allowance..." sentence
  is dropped either way. `npx tsc --noEmit`/`npm run lint` both clean
  across the whole batch. No mockup — none of these three screens has
  ever had one.
- **Quick-Done buttons relabeled and made to actually finish the action —
  "Done, Send" on the two Request screens, "Done, Save" on the two ToDo
  screens (2026-11-10), no migration.** Jim: modify the Done button and
  wording "to be a 'Done, Save' button — and function accordingly," then,
  mid-task, corrected the Request side to "Done, Send" instead (Requests
  use Send throughout the app, ToDos use Save). Scoped to the four screens
  that actually have a quick-Done band: `RequestResponseForm.tsx` (the
  anonymous `/r/[token]` path) and `ResponseDetailForm.tsx` (the signed-in
  recipient's own screen) both relabel to **"Done, Send"**;
  `CreateTodoForm.tsx` and `TodoDetailForm.tsx` both relabel to **"Done,
  Save."** `RequestDetailForm.tsx` (the owner's own screen) and
  `CreateRequestForm.tsx` were left untouched — neither has ever had a
  quick-Done button at all, only a plain editable Done Date field, so
  there was nothing to relabel there. The donenote wording on all four
  screens already said "click Done and Send"/"click Done and Save"
  (unchanged since this family was first built, 2026-08-10) — only the
  button's own label was still the plain, inherited "Done"; both notes'
  wording tightened to "click Done, Send"/"click Done, Save" to match the
  button exactly.
  **Real behavior change, not just a label swap**: previously, clicking
  Done only filled Done Date (and, on the two Request screens, Done Time)
  locally — Send/Save was always a required separate second click. Now
  clicking the button does both in one action. The two Request screens'
  `handleSend`/`computeChangedFieldLabels` were each split so the actual
  write (renamed `performSend`) takes explicit `effectiveDoneDate`/
  `effectiveDoneTime` parameters, defaulting to the live `doneDate`/
  `doneTime` state for the ordinary Send button's own call site;
  `handleQuickDone` on both screens now calls `performSend` directly with
  today's date/time, rather than relying on `doneDate`/`doneTime` state a
  `setDoneDate`/`setDoneTime` call moments earlier in the same handler
  wouldn't have updated yet. Same shape of fix on the ToDo side:
  `CreateTodoForm.tsx`'s `doSubmit()` and `TodoDetailForm.tsx`'s
  `handleSubmit()` (split into a thin wrapper plus a new `doSave()`) both
  gained an optional `doneDateOverride` parameter for the identical
  reason; each screen's `handleQuickDone` now calls through with today's
  date and otherwise mirrors its own Save button's existing
  validate()/repeat-carry-forward-gate sequence, so clicking Done, Save
  behaves exactly as if Done Date had been set by hand and Save clicked
  — including `TodoDetailForm.tsx`'s own `router.back()` on success.
  Both ToDo screens' quick-Done button now also disables while
  saving (matching the main Save button's own "Saving…" label); both
  Request screens' quick-Done button disables while sending ("Sending…").
  `npx tsc --noEmit`/`npm run lint` both clean. No mockup — this feature
  family has never had one.
- **Same-day follow-up: Send (and "Done, Send") now navigates away on
  success, matching the ToDo screens' own Save (2026-11-10).**
  Jim-reported, testing the batch above: clicking "Done, Send" on a
  Request only greyed out the Done/Send buttons and left Close as a
  separate required click — unlike the ToDo screens, where Save/"Done,
  Save" leaves the screen on its own. This was never a bug in the Done,
  Send batch itself — the plain Send button had always worked this way
  on these two screens (confirm-and-stay, Close as its own click) — but
  confirmed, Jim wanted both Send and Done, Send to behave like the ToDo
  screens' Save instead. Added to the end of each screen's `performSend`
  (shared by Send and Done, Send, so neither needed a second change):
  `ResponseDetailForm.tsx` (the signed-in recipient's own screen, always
  reachable from a real account) now unconditionally calls
  `router.push('/')` after a successful write — the same destination its
  own Close/Cancel button already uses (2026-11-10's earlier "nowhere to
  go" fix, since this screen is also reachable with no prior in-app
  history via an emailed/texted link, ruling out `router.back()`).
  `RequestResponseForm.tsx` (the anonymous `/r/[token]` path) only
  navigates when `isSignedIn` is true — an anonymous visitor has no
  account or Main Screen to go to, and was never offered a Close button
  either, so they still just see the confirmation banner and stay; a
  signed-in visitor now gets the identical `router.push('/')`. `npx tsc
  --noEmit`/`npm run lint` both clean.
- **Account Status merged into one screen; storage Increase/Decrease UI
  rebuilt with exact proration; Private Tester moved onto its own
  Housekeeping chip — no migration (2026-11-11).** Jim's own "WYP dev
  changes" doc: "I have continued to struggle with how we present the
  account options and payment testing methods with 3 screens... I have
  come up with just two screens (perhaps only one — with the bottom part
  presented in alignment with subscriber/free status — including
  switching it on-the-fly related to the 'Subscribed?' check box)." A
  design discussion preceded the build (recommendation → two follow-up
  rounds of clarifying answers), all reflected below.
  **`AccountStatusSection` (`SubscriptionPanels.tsx`) rebuilt from three
  mutually-exclusive states into one additive stack**: a dashed-border
  `PrivateTesterBox` (`can_toggle_tier()` true — unchanged allowlist)
  renders ABOVE the real `SubscriberStatus`/`FreeStatus` content, never
  instead of it — the real Sign Up/Cancel/storage controls are now
  always the genuine ones, available to a private tester exactly like
  anyone else. This retires the whole reason Admin > Test Stripe Payments
  existed (a separate screen whose only job was bypassing the old
  exclusive Private Tester branch) — **`AdminTestStripeForm.tsx`,
  `app/admin/stripe-test/page.tsx`, and `RequireTester.tsx` are all
  deleted outright**, and `'/admin/stripe-test'` dropped from
  `subscriptionPricing.ts`'s `STRIPE_RETURN_PATHS` allowlist.
  `PrivateTesterBox`'s own content was stripped down to just the
  explanatory paragraphs + Test Storage Cap field + checkbox (no longer
  duplicating its own "My Status"/Attachment Storage Capacity/
  Subscription Details — those belong to the real state underneath now)
  and reordered to match Jim's own mockup verbatim: explanatory
  paragraph, Stripe test-card paragraph, Attachment Storage Capacity
  testing field, **then** the Subscribed? checkbox last (previously
  first) — wording copied from his doc near-verbatim.
  **Real distinguishing signal added**: a tester with no real Stripe
  subscription still can't touch Increase/Decrease (there's no real
  subscription item to modify), but a tester who HAS actually subscribed
  for real (the test-only card) now gets fully real storage controls —
  directly answering Jim's own closing question from the first round
  ("even the increased storage capacity for an annual subscription could
  be available to private testers... Your thoughts?"). This needed a
  real new signal, since the old gate (`canToggleTier` alone) conflated
  "is a tester" with "has no real subscription": new
  `hasRealSubscription` prop (`profiles.stripe_subscription_id != null`,
  added to `AccountForm.tsx`'s and `SubscriptionForm.tsx`'s own profile
  selects, reset to `false` on the testing-downgrade path alongside
  `renewalDate`/`storageGb`) threads down to `SubscriberStatus`, which
  now computes `realStoragePurchaseDisabled = canToggleTier &&
  !hasRealSubscription` — deliberately NOT derived from the `cadence`
  fetch (`/api/stripe/plan-summary` "deliberately degrades to cadence:
  null on anything short of a clean answer," including a transient
  Stripe error, per that route's own header comment — the wrong signal
  for an all-or-nothing gate). **Real pre-existing bug fixed as part of
  this**: `update-storage/route.ts` had always blocked ANY
  `can_toggle_tier()` account outright, regardless of whether they had a
  real subscription — meaning even the OLD Admin "Test Stripe Payments"
  screen's own real storage purchases would have silently failed
  server-side the whole time this was live. Fixed to only block when
  `stripe_subscription_id` is absent.
  **Heading made cadence-specific**: Jim, same-day follow-up — "I just
  realized that the 'My Account Status: Subscriber' should be more
  specific, e.g., 'My Account Status: Annual Subscriber' or '...Monthly
  Subscriber'." `cadence` is now fetched unconditionally in
  `SubscriberStatus` (previously skipped whenever storage purchases were
  already known to be disabled) and passed down to `AttachmentStoragePanel`
  as a prop instead of that component fetching its own second copy. Both
  "My Status: Subscriber"/"My Status: Free Account" headings renamed "My
  Account Status: ..." for consistency.
  **Storage Increase/Decrease UI rebuilt per Jim's own spec** (§ "Modified
  increase/decrease storage capacity UI"): the action button's own label
  now names the pending result ("Increase Capacity to 10 GB"/"Decrease
  Capacity to 5 GB") or reads "Awaiting Increase/Decrease" (disabled) when
  nothing is pending, replacing the old static "Update Capacity" text.
  **A real annual increase's confirm dialog now states the exact prorated
  dollar amount** that will be charged right now — Jim: "Yes, please for
  an annual subscription capacity increase calculate it to advise the
  user what the charge will be... if it is easier to exactly calculate it
  - that is fine." New `app/api/stripe/preview-storage-update/route.ts`
  calls a genuine Stripe invoice preview
  (`stripe.invoices.createPreview` with the same
  `subscription_details.items`/`proration_behavior: 'always_invoice'`
  `update-storage/route.ts` would actually apply) rather than a
  hand-rolled day-count estimate — this is the one number on this screen
  that has to exactly match what Stripe is about to charge. Only called
  for an annual increase; an annual decrease only ever credits (never
  charges) under `always_invoice`, and a monthly change is
  `proration_behavior: 'none'` either direction (no charge today) — both
  already fully known from the existing recurring-rate math. Guarded by a
  `previewRequestIdRef` so a stale response from an abandoned click can't
  clobber a newer one. New `formatDollarAmount()` shows a whole dollar
  plainly ("$49") and a real cents-level proration with two decimals
  ("$8.50") rather than risking a dropped trailing zero.
  **Disabled-purchase mode no longer greys the controls or shows a
  special paragraph** — Jim's own follow-up: "To keep the above statement
  accurate 'what you see is a normal Free/Subscriber page', when only the
  'Subscriber?' was checked, the same dialog could present for each of
  the three buttons as 'Modify Capacity is only available when the
  test-only credit card is used to subscribe...'." All three buttons
  (Increase, Decrease, the action button) now render and behave exactly
  like a real subscriber's page; clicking any of them when
  `realPurchaseDisabled` instead opens a small explanatory dialog with
  Jim's own wording verbatim, rather than disabling anything. The three
  educational paragraphs below the buttons are now always shown (the old
  `realPurchaseDisabled`-only special paragraph is gone) — the server
  (`update-storage/route.ts`, `preview-storage-update/route.ts`)
  independently refuses the real write regardless of what the UI shows
  either way, same "the locked button is a courtesy" doctrine this app
  already applies everywhere else.
  **Dialog wording built as flat template-literal strings, not JSX text
  interleaved with `{expressions}`** — this file's own history
  (2026-09-02/09-03 entries) documents a real, confirmed Next/SWC
  compiler bug that can silently drop a space at exactly this kind of
  number+word junction when it wraps across source lines, with no simple
  rule for which junctions it hits; these sentences state real dollar
  amounts during live Stripe testing, so the established mitigation was
  applied from the start rather than risking the same bug a fourth time.
  **Private Tester moved off a standalone button onto its own
  Housekeeping chip** (`MainScreen.tsx`), per Jim's own follow-up: "a
  'cleaner' approach would be to add a chip for 'Private Tester' and show
  the two remaining options as menu items as are offered in Tasks/Help...
  I wanted to be sure Private Testers realize these options are not part
  of the normal application - but the title does that and the current
  button location does not look good." The old `testerMenuOpen` modal
  (Feedback/Checklist/Test Stripe Payments) is gone; a fourth "Private
  Tester" chip sits beside Tasks/Help/Admin (unconditional, matching the
  old button's own availability — not `isAdmin`-gated like Admin), and
  selecting it shows two plain rows, same shape as every other
  Housekeeping tab: Feedback (`openFeedbackDialog()`) and Checklist
  (`/testers/checklist`). Test Stripe Payments isn't moved here — it's
  gone outright, per the merge above. `hkTab`'s type gained `'tester'`
  everywhere it's threaded (local state, `MainChipPrefs`, `readStoredChip`,
  the restore-from-profile branch — unconditional, same as `'tasks'`/
  `'videos'`, not gated like the admin-only `'statistics'` restore). The
  Housekeeping band's own second row (previously just this one button) is
  gone, back to a single title+Log Out row.
  `npx tsc --noEmit`/`npm run lint` both clean across the whole batch;
  `npm run build` not run (known sandbox SWC-binary limitation) — ask Jim
  to confirm a real `npm run build` locally before this is treated as
  fully verified. No mockup — this feature family has none beyond Jim's
  own "WYP dev changes" doc.
- **Four fixes to the merged Account Status screen from Jim's first real
  test (2026-11-11), no migration.** (1) **Test Storage Cap's Clear button
  couldn't reset unsaved typed MBs** — it was `disabled` whenever
  `storageOverrideBytes` was still `null` (nothing ever saved), so typing a
  number and changing your mind had no way back short of saving it first.
  `handleClearStorageOverride` (`AccountForm.tsx`, `SubscriptionForm.tsx`)
  now resets the field immediately regardless, and only hits the
  `set_storage_limit_override` RPC when there's a real saved override to
  actually clear; `SubscriptionPanels.tsx`'s Clear button is now enabled
  whenever either a saved override or unsaved input exists. (2)
  **Attachment Storage Capacity rebuilt to match Jim's own pasted mockup.**
  "Manage Storage" renamed **"Manage Use"** (the shared button plus its two
  textual mentions). A new **"Modify Capacity"** subtitle (smaller,
  `--ink-soft`, distinct from the brand-blue "Attachment Storage Capacity"
  heading above it) now sits right after the "Current: ..." line. The two
  small buttons dropped their "− 5 GB"/"+ 5 GB" labels for plain
  **"Decrease"/"Increase"**, and the "xx GB" text that used to sit between
  them is gone — the action button already states the target. The action
  button itself changed from "Increase/Decrease Capacity to X GB" to
  **"Modify Capacity to X GB"** (plain "Modify Capacity" when nothing's
  pending) — Jim's own reasoning: "I see a problem with the words
  Increase/Decrease being used both for the 'modify' and 'buy' buttons...
  The action 'buy' button could use 'Modify' instead," which also shortens
  the button so it stops wrapping onto a second line. The two trailing
  explanatory paragraphs (the real floor, and reducing it via Manage
  Use/Storage) are merged into the single paragraph the pasted mockup
  showed. (3) **Real bug, not just wording: the "Awaiting..." action button
  read as a normal clickable blue button instead of greyed** — Jim:
  "the 'Awaiting...' version of the button should be greyed." Root cause:
  Decrease's floor state and the action button's "nothing changed" state
  both had their `disabled` condition gated behind `!realPurchaseDisabled`
  — meaning a private tester with no real Stripe subscription
  (`realPurchaseDisabled`) never saw either button actually disabled,
  regardless of whether there was anything to do, which directly
  contradicted this same screen's own stated design goal ("what you see is
  a normal Free/Subscriber page"). A real Subscriber page disables Decrease
  at the floor and the action button with nothing changed no matter what —
  fixed by dropping the `!realPurchaseDisabled &&` guard from both disabled
  checks entirely; `realPurchaseDisabled` now only ever intercepts a click
  that would otherwise be genuinely enabled (Increase always, Decrease off
  the floor, or the action button once something's changed), matching the
  three `handle*Click` functions' own existing logic. This incidentally
  fixes the identical issue on Decrease's own "N/A" floor state, which
  Jim's report didn't call out directly but shared the same root cause. (4)
  **Flagged, not a code change: Cancel opened Stripe's own hosted Billing
  Portal with no Cancel option at all** — Jim: "there was no option to
  cancel, only 'Return to Would You Please sandbox.'" `create-portal-
  session/route.ts` only ever calls `stripe.billingPortal.sessions.create`
  with the customer id and a return URL — which buttons/features the
  resulting Portal page actually shows (Cancel subscription, update payment
  method, invoice history) is governed entirely by the Customer Portal's
  own active configuration in the Stripe Dashboard (Settings → Billing →
  Customer portal), not by anything this route passes. Recommended Jim
  check that configuration in the sandbox/test-mode account and confirm
  "Cancellations" is turned on there (set to cancel at period end, matching
  this app's own "stays active through the end of the period you've
  already paid for" copy) — nothing in the code restricts or hides it.
  `npx tsc --noEmit`/`npm run lint` both clean across items 1–3. No mockup
  changes beyond what Jim's own pasted image already specified.
  **Item 4's Stripe Dashboard check confirmed harmless** — Jim found
  Cancellations already correctly configured (on, at end of billing
  period). Investigated live with him instead: his Supabase `profiles` row
  had a real, correctly-synced `stripe_customer_id`/`stripe_subscription_id`
  with status `active`, and retrying Cancel against that same state worked
  — Stripe's own Billing Portal showed "Current Subscription" with a real
  "Cancel subscription" button, exactly as designed. His original attempt
  most likely hit the portal while our `profiles` row still pointed at an
  earlier test cycle's subscription that was no longer active in Stripe at
  that moment (the Subscriptions page showed 8 already-canceled test
  subscriptions from earlier the same day) — the portal correctly shows no
  Subscriptions section at all when there's nothing active to manage. Not a
  code bug; no fix needed for this specific symptom.
- **Account Options' own Close button never had Stripe checkout-redirect
  awareness at all — real, 100%-reproducible bug, fixed; same hardening
  ported into `/account/subscription` for a refresh edge case
  (2026-11-11), no migration.** Jim, subscribing via Stripe from Account
  Options (not the standalone `/account/subscription` screen): "it returns
  me to the Account Status screen showing Subscribed checked, when I click
  'Close' it returns me to the Stripe Checkout and says 'You're all done
  here...'" Root cause: `SubscriptionForm.tsx`'s own `handleClose` was
  fixed for exactly this symptom back on 2026-11-05 (`checkoutStatus`
  captured from `?checkout=` at mount, Close pushes to `/` instead of
  `router.back()` when set) — but that fix was only ever built into the
  standalone `/account/subscription` page. `AccountForm.tsx` (Account
  Options' own embedded Account Status section) never got it: it had zero
  `?checkout=` awareness, no stripped-query effect, no banner, and its own
  `handleClose` was unconditionally `router.back()` — meaning every single
  Sign Up completed from Account Options landed the browser's Back
  history on the now-completed Stripe Checkout page itself (Stripe's own
  "You're all done here" confirmation for a revisited finished session),
  100% of the time, not an edge case. Ported the identical mechanism from
  `SubscriptionForm.tsx` into `AccountForm.tsx`: `checkoutStatus` state,
  a query-stripping `useEffect`, the same two "Thanks — your payment was
  received"/"Checkout was cancelled" `.noticeband`s at the top of
  `.scroll`, and `handleClose` now pushes to `/` when `checkoutStatus` is
  set, same as `SubscriptionForm.tsx`.
  **Also hardened both files against a real refresh edge case** found
  while reasoning through the fix: `checkoutStatus` was only ever captured
  once, from the URL, at the component's first mount — a genuine page
  refresh after the query-stripping effect has already removed
  `?checkout=` from the address bar (e.g. prompted by this same banner's
  own "refresh if it still shows Free" wording) would remount the
  component with no `?checkout=` to read, silently losing the signal and
  falling back to the exact same `router.back()`-onto-Stripe bug. Both
  files now also mirror the real value to a `sessionStorage` key
  (`wyp.stripeCheckoutStatus`) the moment it's read from the URL, fall back
  to that key on a remount with no `?checkout=` present (reading and
  clearing it in the same step, so a later, unrelated visit never
  mistakenly inherits it), and clear it again on a normal unmount (Close
  navigating away without ever needing the refresh fallback). Not yet
  confirmed which of the two screens Jim actually used — flagged as likely
  Account Options given the symptom was 100% reproducible rather than
  refresh-dependent, but both are fixed regardless. `npx tsc --noEmit`/
  `npm run lint` both clean.
- **Cancel rebuilt as a direct in-app action, mirroring Renew exactly — no
  more Stripe Billing Portal hand-off; `create-portal-session/route.ts`
  deleted — (2026-11-11), no migration.** Jim, after actually canceling
  through Stripe's own hosted Portal: "it stops at 'Don't cancel
  subscription' and at the top has in small print 'Return to Would You
  Please sandbox.' It would be a better UI to just return to the app with
  a dialog confirming the cancellation." Asked first whether this would
  undermine the Safari/external-browser strategy the Sign Up and real
  storage-capacity-increase flows depend on for Apple's Guideline 3.1.1
  External Purchase Link exception — it doesn't: that exception only
  governs flows that actually collect payment/complete a purchase, and
  Cancel (same as Renew, already built as a direct in-app action earlier
  the same day) collects no payment and charges nothing at the moment it
  runs — `cancel_at_period_end: true` only schedules a future non-renewal,
  the subscription itself keeps running through the already-paid-for
  period exactly as before. New `app/api/stripe/cancel-subscription/
  route.ts` is an exact mirror of `renew-subscription/route.ts`'s own
  shape (forwarded-JWT, `stripe.subscriptions.update(id, {
  cancel_at_period_end: true })`, a direct write to `profiles.
  stripe_cancel_at_period_end` rather than waiting on the webhook, and a
  `stripe_billing_audit` row — `event_type: 'subscription_cancel_
  scheduled'`, deliberately distinct from the webhook's own
  `subscription_canceled` full-deletion event type). `CancelRenewalLink`
  (`SubscriptionPanels.tsx`) rebuilt into the same `.scrim`/`.modal`
  confirm-dialog shape `RenewSubscriptionLink` already uses — "Cancel Your
  Subscription?" / "Your Subscriber features will stay active through
  `<date>`... You won't be charged again after that unless you Renew
  first." / Keep Subscription / Cancel Subscription — instead of a
  `startStripeFlow` redirect; gained a new `onCanceled` callback prop
  (`AccountStatusSection` → `SubscriberStatus` → `CancelRenewalLink`,
  threaded the identical way `onRenewed` already was) so
  `AccountForm.tsx`/`SubscriptionForm.tsx` flip their own
  `cancelAtPeriodEnd` state to `true` the instant the call succeeds — no
  webhook round-trip dependency for this path going forward.
  `create-portal-session/route.ts` had exactly one caller (this link) and
  is deleted outright now that it's gone, per this file's own "dead code
  never stays in `app/`" rule — its one other incidental benefit, a path
  to Stripe's own payment-method-update/invoice-history screens, has no
  replacement yet; flagged, not silently dropped, in case that's ever
  actually needed later. **A separate, still-open question from the same
  report**: whether `profiles.stripe_cancel_at_period_end` (and therefore
  the Cancel-vs-Renew wording) ever correctly flipped to show "Renew"
  after Jim's earlier Portal-based cancellation — Jim: "I recall seeing
  the 'Renew' at one point, but not recently," not a clear confirmation
  either way. Going forward, Cancel's own direct write makes this moot for
  that one path (no webhook dependency at all), but the underlying
  question of whether the webhook's `customer.subscription.updated`
  handler reliably syncs this flag for *other* paths (a cancellation made
  directly from the Stripe Dashboard, say) is unverified — worth checking
  if a similar stale-Cancel-wording symptom recurs from a path other than
  this app's own two buttons. `npx tsc --noEmit`/`npm run lint` both
  clean. **Not yet tested live** — awaiting Jim's own confirmation that
  the new in-app Cancel dialog/flow works end to end.
- **New `.spinner` CSS component — a real rotating activity indicator for
  the storage-increase confirm dialog's brief "Calculating…" state
  (2026-11-11), no migration.** Jim: the "Increase Attachment Storage
  Capacity?" dialog's loading text ("Calculating the exact charge…") gets
  overwritten moments later by a much longer sentence once the real Stripe
  preview resolves — "too quick to read, but seems to indicate that it is
  'working on it'" — and asked whether a platform spinner (citing iOS's
  own `UIActivityIndicatorView`/SwiftUI `ProgressView`) could make that
  clearer. This is a web app rendered in a WebView even inside the
  Capacitor wrapper, not native Swift UI, so the actual equivalent is a
  small CSS-animated spinner rather than a native API call — built one:
  `.spinner` (`app/globals.css`), a 14px rotating ring using the existing
  `--rule`/`--brand-blue` tokens (no new color), reusable anywhere else a
  brief async wait could use the same "working on it" signal. Shown only
  for the `needsExactPreview && previewLoading` branch of
  `AttachmentStoragePanel`'s confirm dialog (`SubscriptionPanels.tsx`) —
  every other branch is unchanged, still a single flat template-literal
  string per this file's own established SWC-whitespace-bug mitigation.
  `npx tsc --noEmit`/`npm run lint` both clean.
- **The same day's sessionStorage hardening for the checkout banner reverted
  outright — it caused a real, worse bug: the "Thanks — your payment was
  received" banner stuck permanently (2026-11-11), no migration.** Jim: the
  banner "is stuck at the top of Account Options" — surviving Close,
  reopening the screen, and a reload several minutes later, regardless of
  unchecking Subscribed? and re-subscribing again in between. The earlier
  fix this same day (the "Account Options' own Close button" entry above)
  had added a `sessionStorage` fallback to `checkoutStatus` specifically to
  survive a manual page refresh after the query-stripping effect had
  already removed `?checkout=` from the address bar — meant as a narrow
  defensive improvement, it introduced a real way for the flag to persist
  indefinitely across normal navigation instead. Rather than keep chasing
  exactly which unmount/remount timing assumption was wrong, reverted the
  mechanism outright in both `AccountForm.tsx` and `SubscriptionForm.tsx` —
  `checkoutStatus` is read once from the URL at mount only again, with no
  `sessionStorage` persistence at all (the original 2026-11-05 design,
  which never had this symptom) — and the unmount-cleanup effects that
  existed only to maintain that persistence are removed along with it. A
  banner that occasionally doesn't survive a manual refresh is a far
  smaller cost than one that can get stuck forever.
  **Also added, as a direct safety net regardless of root cause**: both
  "Thanks — your payment was received"/"Checkout was cancelled" banners, on
  both screens, now carry a small "×" dismiss button
  (`checkoutBannerDismissed` state) — so any future edge case that leaves
  one showing has an immediate, foolproof way to clear it without needing
  a code fix or a guess about navigation timing. `npx tsc --noEmit`/`npm
  run lint` both clean. **Not yet confirmed fixed live** — awaiting Jim's
  own retest. Same-day follow-up, Jim asked what exactly "take a few
  seconds to show below" referred to (the Subscribed? checkbox, Cancel, or
  the status display — it's all three at once, since they all read the
  one `profiles.tier` value the webhook writes asynchronously): wording
  tightened to "show **as Subscribed** below" on both screens, to name the
  actual thing that updates.
- **Four more Account Status items — label shortening for Android, a new
  Admin "Stripe Audit" screen, a real root-cause fix for a stray-credit
  bug, and Monthly → Annual upgrade built end to end — migration 093
  confirmed run by Jim, 2026-11-12.** Jim's own four-part
  message, each addressed in order.
  **(1) Label shortening for a narrower Android screen.** "My Account
  Status:" → **"Status:"** (the section's own band title already says
  "Account Status," so the repetition was never load-bearing) in both
  `SubscriberStatus` and `FreeStatus`. The "Increase"/"Decrease" small
  buttons (renamed from "+ 5 GB"/"− 5 GB" only the day before, 2026-11-11)
  reverted back to **"+ 5 GB"/"− 5 GB"** — the word-collision reason for
  that rename (both the small buttons and the action button used
  Increase/Decrease) no longer applies now that the action button says
  "Modify Capacity to X GB," so the shorter labels are safe again and fit
  on one line together with the action button on Jim's phone.
  **(2) Admin "Stripe Audit" screen.** Jim: "create an audit of purchase/
  cancel/reduction transactions that can be tied to Stripe by some form of
  a 'transaction ID' and expose it as a view under the Admin chip." The
  data already existed — `stripe_billing_audit` (migration 092) — just
  `service_role`-only with no client read path and no single normalized
  "transaction ID" field (each event type's own `detail` jsonb uses a
  slightly different key: `stripe_invoice_id`/`stripe_checkout_session_id`/
  `stripe_subscription_id`/`subscription_id`/`invoice_id`, depending on
  which route logged it). New `admin_get_stripe_audit()` (migration 093,
  same `is_admin`-checking posture every `admin_stats_*` RPC already uses)
  is a pure read-side derivation — `coalesce()` across every key shape in
  use — rather than a schema change touching six existing insert call
  sites and backfilling old rows. New `app/components/
  AdminStripeAuditForm.tsx` (`/admin/stripe-audit`, `RequireAdmin`-gated)
  lists every row as a plain `.panel` card (Date/Type/User/Amount/Txn ID,
  reusing `.metarow`/`.mlabel`/`.mval` — the app's own existing label:value
  convention) — no chart, just a reverse-chronological list; a new
  Housekeeping row under the Admin tab, right after Add Private Tester.
  **(3) "$0 charge then $5/mo" on a Monthly Sign Up — real root cause
  found and fixed.** Jim: "for monthly subscriptions the Stripe interaction
  incorrectly shows '$0 charge then $5/mo.'" Audited every coupon
  application point in the codebase first — confirmed the Monthly Checkout
  Session (`create-checkout-session/route.ts`) never applies any coupon at
  all, ruling out a leaked discount in this app's own code. Root cause:
  `testing-downgrade/route.ts`'s immediate `stripe.subscriptions.cancel()`
  (the "Subscribed? (testing only)" uncheck reset) never passed `prorate:
  false` — Stripe's own default on an immediate cancel is `prorate: true`,
  which generates a negative "unused time" invoice item that doesn't
  vanish with the canceled subscription; it sits as a **pending invoice
  item on the Customer** until the next invoice for that customer picks it
  up — which, after a later test Sign Up creates a brand-new subscription,
  is that new subscription's own first invoice. A large leftover credit
  from canceling an earlier Annual test silently zeroed out (or deeply
  discounted) the next Monthly plan's first charge — exactly the reported
  symptom, and given how many Sign-Up/reset test cycles this account has
  been through, very likely already sitting as a stray pending item on
  Jim's own test customer. Fixed with `prorate: false` on the cancel call
  (testing cleanup has no reason to generate this credit at all) plus a
  belt-and-suspenders sweep — every pending (not-yet-invoiced) invoice item
  on the customer is now deleted as part of the same reset, clearing out
  any stray credit left over from BEFORE this fix, not just preventing new
  ones. Both best-effort, matching the existing payment-method cleanup in
  the same route — cosmetic/preventive, never worth failing the whole
  reset over.
  **(4) Monthly → Annual upgrade, built end to end.** Jim: "when an account
  is on a monthly subscription there is currently no way to buy an annual
  subscription — so, add 'Upgrade to 1st year discount' button [instead
  of] 'Sign up for a 1st year discount'... do not show the 'Or sign up for
  monthly instead' button — start the annual period on the day of the
  upgrade and provide a discount for the unused portion of the paid-for
  month [with] an intermediate dialog... 'Credit for unused monthly
  subscription'... 'The 1st year annual subscription cost of $39 will be
  reduced by $x.xx for the unused remainder of your monthly subscription -
  resulting in a $xx.xx charge.' with Continue and Cancel buttons." New
  `UpgradeToAnnualButton` (`SubscriptionPanels.tsx`) — a full-width primary
  button shown in `SubscriberStatus`'s own Subscription Details box only
  when `cadence === 'monthly'` (which, per `plan-summary/route.ts`'s own
  gate, can only ever be true for a REAL subscription — so a tester with
  the checkbox alone, no real card, never sees it; no secondary "sign up
  monthly" link is shown beside it, matching Jim's own instruction). New
  `app/api/stripe/preview-upgrade-to-annual/route.ts` computes the exact
  numbers via a genuine Stripe invoice preview (never hand-rolled day-count
  math, same reasoning `preview-storage-update/route.ts` already
  established) — switches the subscription's base item from Monthly to
  Annual, resets `billing_cycle_anchor` to `{ type: 'now' }` (Jim's own
  "start the annual period on the day of the upgrade"), and applies the
  same first-year coupon a brand-new annual Sign Up gets ($39 public rate,
  $19 tester rate via `is_beta_tester()`, never trusted from the client).
  `creditAmount` is derived from the preview's own negative proration
  line(s) (the real unused-time credit Stripe is actually crediting), not a
  subtraction from the displayed first-year price — if the account also
  carries an Additional Storage item, that gets switched to its own Annual
  price in the same preview/update, so the final charge can be higher than
  "$39 minus the credit" alone in that case; the dialog states both real
  numbers rather than implying they're the only two components. New
  `app/api/stripe/upgrade-to-annual/route.ts` executes the identical
  change for real (`findBaseSubscriptionItem()`/`findStorageSubscriptionItem()`,
  new shared helpers in `_shared.ts`, factored out so the preview and the
  real write can never disagree on which item is which) — writes the new
  `subscription_renewal_date` directly rather than waiting on the webhook
  (same established pattern every other Stripe-mutating route here already
  uses) and resets `cancel_at_period_end` to false (upgrading implies
  continuing, not canceling). Threaded a new `onUpgraded` callback the same
  way `onStorageUpdated`/`onCanceled` already are — `AccountForm.tsx`/
  `SubscriptionForm.tsx` update their own `renewalDate`/`cancelAtPeriodEnd`
  state immediately from the route's own response, no reload needed for
  the common case.
  **Also, per Jim's own follow-up instruction**: "we should not allow
  month-to-month subscribers to add storage capacity [since it] further
  complicates the switch to an annual subscription... treat that in a
  similar way to the Private Tester not having used a credit card
  subscription" — `AttachmentStoragePanel`'s old boolean `realPurchaseDisabled`
  prop is now `disabledReason: 'tester' | 'monthly' | null`, computed in
  `SubscriberStatus` as `canToggleTier && !hasRealSubscription ? 'tester' :
  cadence === 'monthly' ? 'monthly' : null` — the exact same
  all-three-buttons-intercepted mechanism as the existing tester case,
  with a different dialog message pointing at the new Upgrade button
  instead of Sign Up, per Jim's own exact wording: "Modify Capacity is
  only available for annual subscriptions. If you choose to 'Upgrade to
  1st year discount' with the button below, this feature will be
  available." `update-storage/route.ts` independently refuses a Monthly
  write server-side regardless of what the UI shows, same "the locked
  button is a courtesy" doctrine as the existing tester check.
  **Same-day wording follow-up** (sent mid-batch): the Attachment Storage
  Capacity explanatory paragraph's old two-cadence wording ("On an Annual
  plan... On a Monthly plan...") is now Annual-only, matching the new
  Monthly restriction above — "Subscribers are provided 5 GB of storage
  space for Attachments. For Annual subscribers, additional storage
  capacity can be added in increments of 5 GB for $1/month. The change is
  prorated for the remainder of your current year and charged now, then
  $12/yr per 5 GB each year thereafter." — Jim's own exact replacement
  text, used verbatim.
  `npx tsc --noEmit`/`npm run lint` both clean across the whole batch. No
  mockup — this feature family has none beyond Jim's own chat messages.
  **Migration 093 confirmed run by Jim, 2026-11-12.** **Not yet tested
  live** — awaiting Jim's own confirmation that the Upgrade flow, the
  Stripe Audit screen, and the stray-credit fix all work end to end.
- **Migration 094 — fixes a real bug in migration 093's
  `admin_get_stripe_audit()`, found immediately on first live use
  (2026-11-12). Confirmed run by Jim, 2026-11-12.** Jim opened the new
  Stripe Audit screen and hit `column reference "id" is ambiguous.` Root
  cause: `returns table (id bigint, ...)` makes `id` an implicit PL/pgSQL
  variable throughout the *whole* function body, not just inside the
  final `RETURN QUERY` — so the admin check's own `select is_admin into
  v_is_admin from public.profiles where id = auth.uid();` had an
  unqualified `id` Postgres couldn't tell apart from the OUT parameter,
  even in a completely separate statement earlier in the function. Every
  reference inside the actual query (`a.id`, `u.id`) was already
  correctly qualified with a table alias — this one bare `id` was the
  only gap. Fixed with a plain `create or replace function` (no signature
  change, so no grant/drop needed) — the admin check now reads `select
  p.is_admin into v_is_admin from public.profiles p where p.id =
  auth.uid();`. `docs/Week7+ - SQL history.txt`'s own migration 093 entry
  is left as originally written (CLAUDE.md's own convention never edits a
  past entry's quoted history) — migration 094 is appended after it
  instead.
- **Migration 095 — fixes a second, different real bug in
  `admin_get_stripe_audit()`, surfaced the moment migration 094 cleared
  the first one: `structure of query does not match function result
  type` (2026-11-12). Confirmed run by Jim, 2026-11-12** (after one
  false start — the first retest still showed the error because the
  migration hadn't actually been run yet, confirmed via
  `pg_get_functiondef`, then re-run for real). The `RETURN QUERY
  SELECT` list's column count and order already matched `returns table
  (...)` exactly, so this is a type mismatch, not a missing/extra/
  reordered column — the prime suspect is `u.email` (Supabase's own
  `auth.users.email` is `character varying(255)`, not `text`), though
  RETURN QUERY's automatic coercion should normally handle varchar->text
  without complaint, so it isn't fully certain that's the only culprit
  with no direct database access to confirm it. Fixed by casting every
  selected column explicitly to its declared OUT type (`a.id::bigint`,
  `u.email::text`, `a.amount_cents::integer`, etc.) — guarantees the row
  Postgres actually returns matches `returns table` byte-for-byte
  regardless of what the real underlying column types turn out to be,
  now or later.
- **Stripe Audit gains Export .xlsx + Close buttons matching the other
  Admin reports, and a From/To date-range filter — migration 096
  confirmed run by Jim, 2026-11-12.** Jim: "modify the Stripe Audit to
  show the Export.xlsx and Close buttons as on the other Admin reports,"
  then "Please also add a filter for From and To dates - as in the other
  activity reports." `AdminStripeAuditForm.tsx`'s band now matches
  `AdminContactsStatsForm.tsx`'s own exactly — `.bandcluster` holding
  `.btn-secondary` "Export .xlsx"/"Exporting…" then `.btn` "Close" —
  instead of its original single plain Close button. New From/To filter
  bar reuses `AdminStatsShared.tsx`'s existing `defaultFromMonth`/
  `defaultToMonth`/`monthToFromDate`/`monthToToDate` helpers and the same
  `.statfilters`/`.statfiltergroup`/`.statfilterlabel`/`.statfilterinput`
  classes every other report's filter bar uses — built inline rather than
  reusing `AdminStatsFilterBar` itself, since that component's
  Granularity/Cohort chips don't apply here: this screen has no per-period
  aggregation or account-cohort concept, only a flat, date-bounded
  transaction list.

  **Migration 096** adds `p_from date, p_to date` to `admin_get_stripe_
  audit()`, ahead of the existing `p_limit` (which has a default and so
  has to stay last) — the same `a.created_at::date between p_from and
  p_to` idiom `admin_stats_contacts()`/etc. already use for their own
  `e.at::date between p_from and p_to` filter. A genuine parameter-list
  change, so (unlike migrations 094/095, which only touched the function
  body) this needed the established drop-then-create treatment for a
  signature change, not a plain `create or replace`.

  **Export route** (`app/api/admin/stats/export/route.ts`) gained a new
  `entity === 'stripe_audit'` branch and `exportStripeAudit()` — mirrors
  `exportSummary()`'s own shape (forwarded-JWT client, re-checks
  `auth.getUser()`, lets the RPC's own `is_admin` check be the real
  authority) but calls `admin_get_stripe_audit()` directly rather than
  `ENTITY_CONFIG`'s shared per-period shape, since this is a flat
  transaction list, not an aggregated table. One sheet, one row per
  transaction, the same Date/Type/User/Amount/Txn ID columns the
  on-screen cards show — `STRIPE_EVENT_TYPE_LABEL` duplicated from
  `AdminStripeAuditForm.tsx`'s own `EVENT_TYPE_LABEL`, per this codebase's
  established per-file-duplication convention. `npx tsc --noEmit`/`npm
  run lint` both clean. No mockup — this feature has none beyond the
  other Admin reports' own live screens as the reference.
- **Root-caused via the Stripe Dashboard, not a code bug: a real Annual
  storage-capacity charge was missing its own `Invoice Paid` row in
  Stripe Audit (2026-11-12).** Jim confirmed (via Stripe's own Payments/
  Invoices tabs) two genuine $12.00 charges had succeeded for two storage
  increases, yet the app only ever logged the `Storage Update` row for
  each — no corresponding `Invoice Paid` row. Traced to the live webhook
  endpoint itself (`upbeat-excellence`, `/api/stripe/webhook`) via its own
  **Event deliveries** log (Dashboard → Developers → Webhooks → the
  endpoint): it was only ever subscribed to `checkout.session.completed`,
  `customer.subscription.created`, and `customer.subscription.deleted` —
  never `invoice.paid`, and never `customer.subscription.updated` either
  — so Stripe never even attempted to send either event; our webhook
  code (`handleInvoicePaid`/`handleSubscriptionUpsert`) was never given
  the chance to run. **`docs/stripe-setup.mjs`'s own printed setup
  instructions had a real, matching gap** — they list `checkout.session.
  completed`/`customer.subscription.updated`/`customer.subscription.
  deleted` but never mentioned `invoice.paid` at all, an oversight dating
  from before migration 092 (the Stripe Audit trail) was added, never
  updated afterward; fixed by adding `invoice.paid` to that printed list,
  so a future re-setup gets the complete one. **No application code
  needed changing** — the actual fix was entirely in the Stripe
  Dashboard: Jim added `invoice.paid` (and `customer.subscription.
  updated`) to the endpoint's subscribed-events list. Confirmed fixed —
  a subsequent storage increase now logs a real `Invoice Paid $12.00
  USD` row with its own real Txn ID. The two already-paid invoices from
  before this fix were never retroactively logged (Stripe doesn't
  redeliver past events to a newly-subscribed event type) — a one-time,
  harmless gap in the audit trail for those two test charges only.
- **WYP logo now links to Main Screen, app-wide — no confirm dialog
  (2026-11-12), no migration.** Jim: should the logo navigate to Main
  Screen, and does any screen need a confirmation prompt first? No —
  every screen with real at-risk unsaved data (Create Request's staged
  Dialog/Attachments, Create ToDo, etc.) already lets its own Close/
  Cancel navigate away immediately with zero confirmation; the dynamic
  Close-vs-Cancel label (2026-08-20) was built *instead of* a confirm
  step, not alongside one. The logo now follows that same precedent.
  `WypHeader.tsx` (shared by nearly every screen, signed-in and
  anonymous alike) wraps the logo `<svg>` in a `next/link` `<Link
  href="/">` — Main Screen when signed in, the public landing page
  otherwise, same destination `/` already resolves to everywhere else.
  Dropped the old `aria-hidden="true"` (no longer purely decorative) for
  a real `aria-label`. New `.logo { text-decoration: none; }` in
  `app/globals.css`, defensive only (no text inside the link to
  underline). `npx tsc --noEmit`/`npm run lint` both clean. No mockup —
  none of this app's 17 `design/screens/*.html` mockups has interactive
  header JS to update.
- **Main Screen's "Date" column heading renamed "Created"; new Advanced
  Search Filters dialog — section chips reflect the search and revert on
  Clear, Category added (2026-11-13/14), no migration.** Jim: "the column
  heading on the Main screen for 'Date' should be 'Created'" — a straight
  rename across every on-screen/printed occurrence that actually means
  creation date: Main Screen's and Archive's three/two `ColSort` labels
  and matching print-colbar spans, plus ToDo Detail's single-item print
  header (9 occurrences total, 3 files). `RequestDetailForm.tsx`/
  `ResponseDetailForm.tsx` needed no change — their single-item print
  reports never had a Date column at all (the `.detail3`/`.detail2`
  shape, 2026-08-18).

  **Advanced Search Filters** — a third "Advanced" chip beside All/Dates
  on Main Screen's own Search band, opening a dialog (reusing the app's
  own `.scrim`/`.modal` §6.12 pattern, new `.advsearch-modal` modifier for
  the extra height/scroll none of this app's other modals have needed)
  instead of an inline field set, per Jim's own mockup, refined across
  several rounds of confirmed answers before building: Date Range
  (Created/Due/Done, ANY-checked-type OR logic — entering a date with
  none checked is a validation error), Status (single-select All/Open/
  Overdue/Done, "Override" in the mockup confirmed a typo for "Overdue"),
  Text (Dialog/Description, same OR logic — same validation if text is
  typed with neither checked), Requests (checkbox cascading to a nested
  Contact Type To/From pair — To maps to Sent, From to Received,
  confirmed — plus Contact Name, validated the same way if typed with
  neither direction checked), and ToDos (plain checkbox; validated that
  at least one of Requests/ToDos must stay checked). Dropped the mockup's
  resize handle and mic icon on the Description field, per Jim's own
  stated lean (exact-match search risks silent zero-result mismatches
  from a mis-transcription, unlike every other Description field in the
  app, which a person reads). It's a draft until Search is clicked —
  editing fields has no effect until then, Cancel discards everything,
  and all three validation cases show as inline `.ferror` text inside the
  same dialog rather than a second stacked dialog (flagged as a reading
  of Jim's word "dialog," not confirmed literally). Dialog-text matching
  reuses the existing Print feature's own `loadOwnedPrintDetail`/
  `loadReceivedPrintDetail` functions verbatim (new shared
  `fetchAdvancedDialogText`) — fetched once, only when Search is clicked
  with real text typed and Dialog checked, never per keystroke. Survives
  the Detail-screen round trip and gets cleared by Clear Search or by
  switching to All/Dates, via one new JSON-serialized `AdvancedSearchFilter`
  sessionStorage key (`wyp.mainSearchAdvanced`) rather than several
  separate scalar keys, since it's one structured value.

  **Same-day follow-up, two more items from Jim**: (1) "The section chips
  need to reflect the setting in the search and be changed to the prior
  settings upon clearing the search." The per-section status chip row
  (All/Open/Overdue/Done) now shows instead of the "Search Results"
  notice while an Advanced search is active — pre-set from the dialog's
  own Status choice (seeded once into `sentFilter`/`receivedFilter`/
  `todoFilter` directly, via `handleAdvancedSearch`) and then genuinely
  live/adjustable afterward: clicking a different chip re-narrows that
  section without reopening the dialog, same as at rest, and the Done
  column's sortability follows the identical "disabled unless All or
  Done" rule it already uses there. A new `advPriorFiltersRef` snapshots
  each section's own chip value once, right before an Advanced search
  first overwrites it — not re-snapshotted on a later re-edit of an
  already-active search — and `clearSearch()` restores from it. Caught
  and fixed a real edge case while building this: clicking Repeating
  during an active Advanced search would otherwise have silently hidden
  every row, since status-matching rejects `'repeating'` outright —
  special-cased in `filteredSent`/`filteredTodos`'s advanced branch the
  same way the "at rest" branch already handles it, via `repeatingSentIds`/
  `repeatingTodoIds`. (2) "I meant to, but forgot to add Category (if it
  is used by the account holder)." New `category` field on
  `AdvancedSearchFilter`, placed between Date Range and Status per Jim's
  own mockup — shown only when `sentCategoriesEnabled || todoCategoriesEnabled`
  (migration 073's independent Requests/ToDos split), narrowing each type
  independently rather than gating a whole section's participation the
  way Contact Type does (no paired "is Category relevant" checkbox to
  cascade from). Built as a plain substring-match text field, same
  convention as Contact Name, not a lookup dropdown — flagged, since the
  mockup's icon could be read either way. Never applies to Received (PRD
  §2.3, no Category there at all).

  `npx tsc --noEmit`/`npm run lint` both clean across the whole batch. No
  mockup — this feature has none beyond Jim's own pasted images.
- **Advanced Search Filters redesigned for vertical space and real lookup
  fields, same day (2026-11-14), no migration.** Jim pasted real Windows
  and Android screenshots of the just-shipped dialog alongside a
  "Suggested" redesign mockup: each section's own label ("Date Range"/
  "Text"/"Contact Type") sat on its own row above its checkboxes, and
  Status's four radios stacked vertically — both cost more phone screen
  than needed. New `.advlabelrow`/`.advrow-label` (`app/globals.css`) put
  a section's bold-blue label inline with its own checkbox row instead of
  stacking it above — applied to Date Type (renamed from "Date Range"),
  Text Type (renamed from "Text"), and Contact Type; a new
  `.stopgroup.advstatus-inline` modifier lays Status's radios out
  horizontally in one row instead of stacked, reusing `.stopgroup`/
  `.stoprow` as-is (RepeatControl.tsx's own Stops Repeating modal keeps
  its stacked layout, untouched) rather than a second pair of classes.
  Dialog title shortened to "Advanced Search," matching the mockup.
  **Category and Contact Name converted to real lookup fields** — Jim:
  "the Contact Name and Category should interact as is done on the
  Create Request and Create Todo - with a pull-down and/or lookup."
  Reuses `CreateRequestForm.tsx`'s own Recipient/Category pattern
  verbatim (`.ffloat`/`.flabel`/`.lookup-results`/`.lookup-item`, the
  "exact match shown as `.selected`" convention, focus-shows-full-list-
  until-first-keystroke `*Browsing` behavior) via a new shared
  `LookupGlyph()` icon function and two new lazily-fetched lists
  (`advContacts`/`advCategories`, fetched once on first dialog open, not
  on every Main Screen mount) — **a pure UI/interaction change, not a
  matching-semantics one**: picking a row just fills the field with that
  exact name; the underlying search is still the same plain substring
  match against `advDraft.contactName`/`category` as before, so a
  partial, free-typed name with no exact pick still works. `npx tsc
  --noEmit`/`npm run lint` both clean. No mockup file — Jim's own pasted
  screenshots are the only reference.
- **Three more fixes to the same dialog, from a real Android screenshot
  (2026-11-15), no migration.** (1) **Dates search wrapping bug**: the
  FROM/TO date fields in the main search band's own "Dates" scope could
  render truncated ("11/" instead of a full date) — root cause was
  `.searchbar`'s own `flex-wrap`: Clear Search and the magnifying-glass
  icon were two separate flex children, so a wrap could split them —
  Clear Search staying on the FROM/TO line (squeezing the date fields)
  while only the icon dropped to a second line below. Jim's own diagnosis
  was exactly right: "If the 'Clear Search X'... was forced to the next
  line if the magnifying glass breaks to the second line - the dates
  would display correctly." Fixed by grouping both into one new
  `.searchbar-actions` flex child (`app/globals.css`) — a nested flex
  container can't be split by its parent's own wrap decision, so the pair
  now always wraps together, leaving `.daterange-fields` the whole line
  (and its own `flex-grow`) to itself whenever they don't both fit.
  (2) **Advanced Search Filters dialog positioned too high on phones** —
  Jim: "The Windows Advanced Search dialog displays with space above it.
  The Android and iOS are both too high... under the camera on iOS - on
  Android the dialog title is only half-shown... under the camera."
  `.modal`'s own `top: 34%` + `translate(-50%, -50%)` centers around a
  fixed point regardless of the modal's actual height — fine on Windows'
  much taller viewport, but on a phone this particular dialog (tall
  enough to brush its own `max-height: 80vh`) had its top edge pushed
  above y:0, under the status bar/camera cutout. `.advsearch-modal` now
  overrides `top`/`transform` to anchor from the top instead of
  centering, using the same `env(safe-area-inset-top)` pattern `.hdr`
  already established (2026-10-29) — the title can never land under the
  unsafe area again, regardless of how tall the dialog's content turns
  out to be. (3) **Title reverted to "Advanced Search Filters"** — Jim:
  "The Edit Advanced Filters button is a good idea - but to match that,
  the dialog should be titled 'Advance[d] Search Filters.'" Supersedes
  the prior day's shortening to "Advanced Search" (done to match the
  "Suggested" mockup's own wording) — the Search band's "Edit Advanced
  Filters" button wins as the more important consistency to match. `npx
  tsc --noEmit`/`npm run lint` both clean.
- **Same-day follow-up: Text Type sat too close to the Status box above it
  (2026-11-15), no migration.** Jim: "the vertical spacing for the Text
  Type should match the Contact Type - it is a little too close to its
  'above' field." Root cause: `.stopgroup`'s own base rule sets
  `margin-bottom: 4px` and wins the cascade over `.fgroup`'s 12px (equal
  specificity, defined later in the file) — so Status's box (`.fgroup
  stopgroup advstatus-inline`) only ever contributed a 4px gap below it,
  while Contact Type sits below a plain `.checkrow` (`margin-bottom: 14px`)
  instead. `.stopgroup.advstatus-inline` now sets its own `margin-bottom:
  14px`, specific enough to win without touching `.stopgroup` itself —
  RepeatControl.tsx's Stops Repeating modal still uses that class
  unmodified. `npx tsc --noEmit`/`npm run lint` both clean.
- **CVC → CVV typo fixed in the Private Tester Stripe test-card copy
  (2026-11-16), no migration.** Jim: he'd written "CVC code" instead of
  "CVV code" in the testing-only Account Status wording
  (`SubscriptionPanels.tsx`, 2026-11-10 batch). One-word fix, no other
  occurrence found anywhere else in the live app.
- **Ad impressions/clicks report — answered, nothing built.** Jim asked
  whether an Admin "Ad Activity" report (impressions/clicks by date, with
  week/month totals) needs a real ad integration first, floating his own
  idea of a "For testing" Product/Service ad-destination page linked to
  the mock ad. Answered directly: the mock ad preview (`AppFooter.tsx`,
  built 2026-11-06, recolored 2026-11-10) is a static, non-clickable
  placeholder with no click handler and nothing logging an impression
  anywhere — there's currently zero data for a report to show. His own
  "For testing" destination-page idea is a workable path that doesn't
  require a real ad network: render the mock ad as a real link to a new
  placeholder page, log an `events`-table row (or a small dedicated table)
  on each render (impression) and each click, then build the report off
  that. Not started — flagged as a real, buildable follow-up pending Jim's
  go-ahead, not assumed in scope for this batch.
- **Real bug: a Category search matched every record instead of none when
  Private Category is hidden for that record type (2026-11-16), no
  migration.** Jim: "I did a Category search [the Show Categories is off
  in acct options for requests] - but the unexpected result was to select
  all requests - none of which matched the Category value in the search."
  Root cause in `MainScreen.tsx`'s Advanced Search matching
  (`filteredSent`/`filteredTodos`): the old guard was
  `if (sentCategoriesEnabled && cat && !matches) return false` — when the
  feature is off, the whole condition is `false` regardless of `cat`, so a
  typed Category value never excluded anything, the opposite of every
  other hidden-field precedent in this same function (e.g. a ToDo's own
  hidden Due Date, which is excluded from ever matching, not auto-passed).
  Fixed as part of the same-day Any/All rewrite below — a hidden Category
  field can now never satisfy a typed value, matching that precedent.
- **Any/All match-mode combinator for Advanced Search's four value
  criteria (Date Range, Category, Text, Contact Name); Advanced Search
  Filters dialog redesigned again per Jim's own pasted "modified mockup"
  (2026-11-16), no migration.** Jim: "I realized it would be helpful to
  offer a single choice of and/or logic for search values [as Any=OR,
  All=AND]," with four specific layout changes. New
  `AdvancedSearchFilter.matchMode: 'any' | 'all'` (default `'any'`, per
  Jim's own instruction — a real behavior change from the prior implicit
  AND-everywhere matching). New `combineAdvancedValueChecks()` governs
  four of the dialog's fields — Date Range, Category, Text
  (Dialog/Description), Contact Name — each only contributing a check when
  the owner actually entered something for it; with `'any'`, a record
  matches if it satisfies at least one entered value, with `'all'`, every
  one entered. Status, Requests/ToDos participation, and Contact Type
  (To/From) stay hard, always-enforced gates outside this combinator —
  flagged as a judgment call rather than silently assumed, then
  **confirmed correct by Jim the same day** ("You are correct, the Status
  needs to be and-gated."). Status in particular already lives on as the
  section's own live filter chip after the dialog closes (2026-11-13's own
  "the dialog's own Status choice only ever seeds that chip once" design),
  not a one-shot snapshot this combinator could cleanly fold in. New
  validation, Jim's own proposed wording verbatim:
  Search is refused with "Please set at least one filter value." when
  every one of Date Range/Category/Status/Text/Contact Name is at its
  default (previously an entirely-empty search silently returned
  everything with no feedback).
  **Layout, from Jim's own pasted mockup**: (a) new `.advmatchmode` band at
  the very top — Any/All `.chips` pair + an adjoining caption that
  switches wording live ("Match Any/All of the selected values") —
  `var(--row-tint)` light grey, deliberately distinct from every "value"
  section's own Strip-blue (`--strip`) box, per Jim's own description ("a
  light grey intended to match what is currently used for headings in the
  app"). (b) Date Type now sits inside the same Strip-blue box
  (`.stopgroup`) Status/Requests/ToDos already use, From/To nested inside
  it — new `.stopgroup.advdate-group` modifier, same margin-cascade fix
  `advstatus-inline` already needed. (c) Status's radios became chips —
  reuses `.chips`/`.chip`/`.chip.sel`/`.chip.over`/`.chip.done` verbatim,
  the exact component Main Screen's own Sent/Received/ToDos filter rows
  already use, per Jim's own "for app consistency." (d) The plain Search
  text field now gets the same `.opt` Row-Tint-while-empty treatment
  Category/Contact Name already had, so every text entry field in the
  dialog reads consistently as optional. `npx tsc --noEmit`/`npm run lint`
  both clean. No mockup file — Jim's own pasted image is the only
  reference.
- **Same-day follow-up: Advanced Search Filters reordered per a second
  pasted mockup; Any/All caption reworded (2026-11-16), pure layout, no
  migration.** Jim: "None of the logic changes, but the pasted-in layout
  and a slight AND/OR wording change will more accurately reflect what is
  being offered... by having the optional Private Categories located
  where shown, the alternating blue background and having the 'Requests'
  and 'ToDos' with blue backgrounds remain consistent." Section order is
  now Status (Strip-blue) → Any/All (grey) → Category (plain) → Date Type
  (Strip-blue) → Text Type (plain) → Search text → Requests (Strip-blue) →
  Contact Type (plain) → Contact Name → ToDos (Strip-blue) — a pure JSX
  reorder, confirmed by re-running `npx tsc --noEmit`/`npm run lint` clean
  with zero changes to `matchesAdvancedDateRange`/`matchesAdvancedText`/
  `combineAdvancedValueChecks`/`handleAdvancedSearch` or any state hook.
  Any/All's own caption changed from "Match Any of the selected values" to
  "Match Any of the values below," since the values it governs now
  visibly follow it in the dialog rather than sit above it.
- **Real bug: the Category-search fix above (filteredSent/filteredTodos)
  never got applied to Requests Received (2026-11-16), no migration.**
  Jim: "The Requests Received did not get the fix which was applied to
  Requests Sent for Categories selection with the Requests Show Categories
  option turned off." `filteredReceived`'s own Any/All combinator never
  contributed a Category check at all — Received genuinely never has a
  Category (PRD §2.3), so there was nothing to match against — but that
  meant a Category search with no other active criterion saw zero checks
  in the combinator and matched every Received row vacuously, the exact
  same symptom the Sent fix closed. Fixed by pushing a hard `false` into
  the combinator whenever a Category value is typed, since a Received row
  can never satisfy it either way — same "a hidden/nonexistent field can
  never satisfy a typed value" rule, just with no toggle to check since
  Received has no Category concept at all to turn on. `npx tsc --noEmit`/
  `npm run lint` both clean.
- **A real, accurately-sized sample ad; new `/ad-landing` destination page —
  new (2026-11-15), no migration.** Jim: "The app should accurately
  represent the intended size in live use - for the ads... We should
  create a dummy landing page for an ad... and link the ad to that page...
  I also attached the images used for the bottom of the app... and an
  image for the ad link landing page." Supersedes the auto-height,
  full-width "For Free Accounts, ads will appear in this location."
  explanatory banner (`.adslot-preview`/`.adbox-preview`, built 2026-11-06,
  simplified 2026-11-10) as what every Free account now sees in
  `AppFooter.tsx` — that banner was a deliberately non-320x50 placeholder
  ("the example I created earlier was from the copy/paste of a placeholder
  section I saw on an app screen"); this is a genuine, clickable 320x50
  (the IAB mobile-banner size the original dashed `.adbox` "AD — 320x50
  RESERVED" placeholder was always sized for) ad, built from the two
  images Jim supplied: a circular, transparent-background photo crop as
  the ad's own icon (`public/ads/sample-ad-icon.png`, resized to 160x160
  with `sharp` from his original) and the same photo's full rectangular
  crop as the hero on its destination (`public/ads/ad-landing-hero.jpg`,
  resized to 1200x675 and re-encoded as a compressed JPEG). New
  `app/ad-landing/page.tsx` + `ad-landing.css` — no `RequireAuth`, same
  posture as `/privacy`/`/login`: a link standing in for a real ad's
  destination has to open for anyone who clicks it, same as a real
  external advertiser's site would. Reuses the standard
  `.frame-none`/`.app`/`.scroll`/`.band` shell every other screen uses (not
  `/privacy`'s own wider reading-width layout), since this is reached from
  inside the app's own mobile frame. Content is explicit placeholder —
  "Sunset River Outfitters" is sample copy, not a real business, and the
  page says so in its own `.noticeband`; the "Learn More" button is inert,
  with its own fineprint saying there's nothing further to link to yet.
  `.adslot-preview`/`.adbox-preview` (and the older dashed `.adbox` before
  it) are left in `globals.css`, unreferenced, same precedent each already
  set for the one it itself superseded. **Answering Jim's own closing
  question — what's still missing for a genuinely "live" ad**: there is no
  real ad network behind this (one hardcoded creative, no bidding/
  rotation), no impression or click tracking anywhere (the Admin "Ad
  Activity" report idea raised 2026-11-16 has no data to read yet — this
  batch doesn't build that either, just the one real ad+destination pair
  it would eventually measure), and no `is_beta_tester()`/real-public
  gating (every Free account sees the same one ad, matching the preview
  banner's own already-simplified behavior). This batch is scoped to
  exactly what was asked: an accurately-sized, genuinely clickable ad
  linking to a real destination page. `npx tsc --noEmit`/`npm run lint`
  both clean. No mockup — built directly from Jim's own two supplied
  photos.
- **Ad impression/click tracking + new Admin "Ad Activity" report —
  migration 097, confirmed run by Jim, 2026-11-15.** Jim:
  "please build the tracking," closing the gap the same-day sample-ad
  entry above flagged ("no impression or click tracking exists yet").
  New `public.ad_events` table (`id`, `at`, `user_id`, `kind` —
  `'impression'`/`'click'` — `ad_slug` default `'sample-ad'` so a future
  second real creative never needs a schema change) — same deny-all
  posture as `public.events`/`stripe_billing_audit`: RLS on, no policies,
  every write goes through the one new `log_ad_event(p_kind, p_ad_slug)`
  `SECURITY DEFINER` function (granted to `authenticated` only, never
  `anon` — the ad slot only ever renders for a signed-in Free account, so
  there's no anonymous-caller case; `auth.uid()` is read server-side, the
  client never supplies its own user id). `AppFooter.tsx` now fires one
  `log_ad_event('impression')` per real mount where the ad actually
  renders (guarded by a ref against React's dev-only Strict Mode double-
  invoke, fire-and-forget so a failed/slow log never affects what's on
  screen) and one `log_ad_event('click')` on the ad link's own `onClick`.
  New `admin_get_ad_activity(p_from, p_to, p_granularity, p_cohort,
  p_profile_id)` mirrors `admin_stats_contacts()`'s own Sunday-week/
  calendar-month bucketing almost exactly, letting the new Admin "Ad
  Activity" screen reuse the existing shared `AdminStatsFilterBar`/
  `StatTable` primitives and the generic `ENTITY_CONFIG` export path
  (`/api/admin/stats/export`, one new `ad_activity` entry) rather than a
  bespoke flat-list exporter the way Stripe Audit's own shape needed.
  Cohort here means "whose impressions/clicks count" — `'free'`/
  `'subscriber'` are meaningless (every ad viewer is Free by construction,
  since the slot never renders for a Subscriber) and so are left out of
  the on-screen filter's own `cohortOptions={['all', 'beta', 'profile']}`,
  though the RPC still accepts them for schema-shape parity with the other
  three `admin_stats_*` functions. New `app/components/
  AdminAdActivityForm.tsx` (`/admin/ad-activity`, `RequireAdmin`-gated,
  same wrapper shape as `/admin/stripe-audit`) adds a Click-Through-Rate
  figure above the table (computed client-side from the same rows the
  table renders, never a separate query) and a new Admin Housekeeping row,
  "Ad Activity," right after "Sum and Averages." `npx tsc --noEmit`/`npm
  run lint` both clean. No mockup — this feature family has none beyond
  the other Admin reports' own live screens as the reference.
- **Advanced Search Filters dialog trimmed for Android, no logic change
  (2026-11-16).** Jim, from a real Android screenshot: Windows and iPhone
  show the whole dialog, but Android has to be vertically scrolled. No
  reliable CSS way to single out Android, so this trims real vertical cost
  everywhere instead (harmless on the platforms that already fit) and
  gives the dialog more room to grow into: dropped the redundant "Status"
  label above the already-self-explanatory status chips, shortened the
  Any/All caption ("Match Any of the values below" -> "Match Any values
  below"), and renamed "Date Type" -> "Date" (`MainScreen.tsx`). `.advsearch-
  modal`'s own `max-height` raised 80vh -> 92vh and its `top` anchor
  lowered (`globals.css`) so a short Android viewport has more room before
  it has to scroll at all. `npx tsc --noEmit`/`npm run lint` both clean. No
  mockup update — none of this feature's own history has one either.
- **Delete My Account — real in-app account deletion, new
  (2026-11-16, no migration).** Jim: "it seems the app is ready for an
  Apple External Tester TestFlight evaluation, any concerns?" — flagged two
  real gaps; Jim asked for this one built now. Apple App Store Review
  Guideline 5.1.1(v) requires any app that lets a person create an account
  to also let them initiate deleting it from inside the app — `/privacy`
  previously only offered "contact us" for that, which doesn't satisfy it.
  New `app/api/account/delete/route.ts` (forwarded-JWT to verify identity,
  service_role for the parts that need it — same narrow, already-
  established exception this app's history already carves out for
  Attachments/cron/Stripe routes) does, in order: (1) cancels any real
  Stripe subscription immediately (`prorate: false`, the exact sequence
  `testing-downgrade/route.ts` already established 2026-11-05/12) — unlike
  that route, a genuine cancellation failure here **blocks** the whole
  deletion (502), since a deleted account has no screen left to ever
  cancel a zombie subscription from; pending-invoice-item/payment-method
  cleanup stay best-effort, same as that route; (2) removes the real
  Storage objects for every file Attachment on a Request/ToDo the caller
  owns (service_role, same bucket/column names `delete-cascade/route.ts`
  already uses) — the DB rows cascade away for free in step 4, but
  `storage.objects` lives outside the FK graph entirely, so skipping this
  would leave real files behind forever; deliberately scoped to the
  caller's own Requests/ToDos only, not a file they merely uploaded onto
  someone else's Request (`uploaded_by`/`author_user_id` are both
  `on delete set null`, never cascade — that attachment or Dialog comment
  stays as part of the OTHER owner's own record, just no longer attributed
  by name, the same way deleting your own account has always left your
  Dialog comments on someone else's thread alone); (3) logs one best-effort
  `events` row (`subject_type: 'profile'`, `action: 'deleted'`) before the
  row `actor_user` points at is gone; (4) `supabase.auth.admin.
  deleteUser(userId)` — confirmed by reading every `create table` across
  `docs/Week1` through `Week7+` SQL history before writing this route, not
  assumed, that `profiles`/`contacts`/`requests`/`categories` all cascade
  from `auth.users(id) on delete cascade`, and `dialog`/`attachments`/
  `request_links`/`reminder_minutes_before_queue` all cascade a second
  time from `requests` itself — nothing in that graph is `on delete
  restrict` against a row this touches, so the admin call can't fail on an
  unexpected FK violation. `events`/`ad_events`/`stripe_billing_audit` all
  keep their own rows with just the user reference nulled, unchanged — an
  account's audit trail was never meant to vanish with the account itself.
  `beta_allowlist`/`tier_toggle_allowlist`/`pending_tester_setup`/
  `app_settings` are email-keyed, not a FK to `auth.users`, and are
  deliberately left alone — harmless if the same email ever signs up
  again. New "Delete My Account" control in `AccountForm.tsx`'s Account
  Options screen — always visible, no Show/Hide chip (unlike the four
  collapsible sections above it, this is one serious control, not a group
  of settings to tuck away), reusing `.actsummary`/`.btn-danger` verbatim
  from Contact Detail's own 2026-09-01 Delete Contact (the closest
  existing precedent for a serious, irreversible, user-initiated delete) —
  same Cancel/Confirm modal shape, with a plain-language recap of exactly
  what's removed and what isn't. On success, signs out locally
  (`supabase.auth.signOut()`) and redirects to `/login`, same destination
  Log Out already uses. `/privacy`'s Data retention and Your choices
  sections updated to describe this real control instead of "contact us."
  `npx tsc --noEmit`/`npm run lint` both clean. No mockup — this control
  has none.
- **Apple reviewer sign-in — answered, nothing built (2026-11-16).** Jim
  asked whether a special token-based sign-in could stand in for a real
  email for Apple's TestFlight reviewer. Recommended against building a
  bypass — this app's whole Auth posture (CLAUDE.md's own Auth section:
  "There are no passwords anywhere in this product") is built around the
  idea that the only way in is a real emailed link/code; a standing,
  permanently-known bypass credential sitting in production is exactly
  the kind of secret that eventually leaks and gets abused, for a problem
  that doesn't need one. The standard, zero-code answer: create a
  dedicated mailbox (same Hostinger setup already used for
  `notifications@wouldyouplease.com`, e.g. `appreview@wouldyouplease.com`),
  add that email via Admin &rarr; Add Private Tester (migration 091) so
  it clears the signup gate, then in App Store Connect's own "App Review
  Information" (Sign-In Required = Yes) give Apple that email plus the
  webmail URL/credentials for that one mailbox and a short note explaining
  the passwordless flow (enter the email on `/login`, open the mailbox,
  use either the link or the numeric sign-in code). Nothing in this
  codebase needed to change for this — it's App Store Connect metadata
  plus one Admin &rarr; Add Private Tester call, not a build task.
- **Open signup + a real Private Testing free trial, with a committed
  30-day close notice — migration 098, confirmed run by Jim, 2026-11-16.**
  Jim's own follow-up on the Apple-reviewer-sign-in
  question above: the shared-mailbox plan was "awkward" — Apple's
  reviewer would have to check a foreign webmail UI. His fix, refined
  over two more messages: drop the invite-only signup gate entirely so
  anyone (Apple's reviewer included) can sign up with their own real
  email and check it the normal way, framed to new signups as a free
  Private Testing trial of every Subscriber feature. First proposed a
  fixed date ("January 15th"); his own final instruction superseded
  that: "commit to a 30-day notice for closing Private Tester status" —
  no date picked in advance, just a standing promise that whenever the
  trial does close, every current trial account gets emailed the exact
  date at least 30 days before it happens.

  New `profiles.trial_subscriber_granted_at timestamptz` — set once, at
  signup, only when `handle_new_user()` (originally migration 002,
  idempotently recreated by migration 014) finds no close date scheduled
  yet, or today is still before it; in that case the new `profiles` row
  is inserted with `tier = 'subscriber'` instead of the plain insert that
  lands on the column's own `'free'` default (migration 089). NULL for
  every other account — Jim's own manually-added testers (Admin &rarr;
  Add Private Tester, migration 091, never touches this column), a real
  paying subscriber, or any signup after the trial has actually closed.
  This is the one column the automatic revert keys off of, deliberately
  NOT inferred from "`tier = 'subscriber'` with no real subscription"
  alone — that same shape already describes a private tester's own
  "Subscribed? (testing only)" self-toggle (migrations 035/051), which
  must never be swept by this.

  New `app_settings_date` table (key/value, deny-all RLS, a plain sibling
  to `app_settings` since that table's own `value` column is a strict
  `boolean`, which can't hold a date) holds one row, `trial_close_date`,
  absent entirely until an admin schedules a close — absent means "open-
  ended," not "closed." `schedule_trial_close(p_close_date date)` is the
  only way to set or change it: admin-gated (same `is_admin` check every
  `admin_stats_*` RPC already uses), and enforces the 30-day floor itself
  (`p_close_date >= current_date + 30`, or `null` to cancel the schedule
  outright with no validation and no email). `get_trial_close_date()` is
  the read-only counterpart, granted to `anon`+`authenticated` — harmless
  public info, lets both signed-out and signed-in screens show the real
  date. `admin_get_trial_subscriber_count()` (admin-gated) lets the new
  Admin screen show how many accounts a close would actually affect
  before committing to a date.

  New `app/api/admin/schedule-trial-close/route.ts` — the only thing that
  sends the actual notice email, since SQL can't call out to SMTP: calls
  `schedule_trial_close()` with the caller's own forwarded JWT (that RPC
  is the real gate; this route never duplicates the check), and only when
  a real date was set (not a cancel), uses service_role to find every
  account currently on the trial (`trial_subscriber_granted_at` set,
  `tier = 'subscriber'`, no real `stripe_subscription_id` — the same
  three conditions the count RPC checks), resolve each one's real account
  email (`auth.admin.getUserById`), and email them the exact closing date
  via two new templates in `email.ts` (`buildTrialClosingNoticeSubject/
  Html/Text`) — the same branded `wrapEmailHtml()` shell every other
  outbound email already uses. Rescheduling later re-notifies everyone
  with the new date, per Jim's own "even if that had to be modified, we
  could advise users by email"; canceling sends no email at all (a
  deliberate, flagged scope decision — nobody's losing anything on a
  cancel, so nothing urgent to notify).

  New Phase G in `app/api/cron/tick/route.ts` enforces the date once it
  actually arrives — reads `app_settings_date`'s own value and, once
  today's (UTC) date has reached it, reverts every row still matching the
  same three trial-grant conditions back to `tier = 'free'`. Self-
  limiting via its own WHERE clause (a reverted row stops matching), so
  running this every hour forever costs nothing once the sweep is done —
  no separate "already processed" marker needed. The 30-day notice email
  itself is never sent from here — only once, by the admin route above,
  the moment the close is scheduled.

  New Admin &rarr; **Private Testing Close** screen (`AdminTrialCloseForm.tsx`,
  `/admin/trial-close`, `RequireAdmin`-gated) — a date field (client-side
  `min` mirrors the 30-day floor as a courtesy; the real gate is server-
  side), the live trial-subscriber count, the currently scheduled date
  (or "None — open indefinitely"), and Schedule/Cancel buttons. New
  Housekeeping row under the Admin tab (`MainScreen.tsx`), alongside Add
  Private Tester/Stripe Audit/Ad Activity.

  **Client-side trial messaging, two places**: `CreateFreeAccountForm.tsx`
  (every brand-new account's own first-run welcome screen) shows a
  `.noticeband` the moment `trial_subscriber_granted_at` comes back set,
  naming the real close date if one's scheduled or the 30-day-notice
  promise if not. `SubscriptionPanels.tsx`'s `SubscriberStatus` (read via
  two new optional props, `onTrial`/`trialCloseDate`, threaded through
  `AccountStatusSection` from both `AccountForm.tsx` and
  `SubscriptionForm.tsx` — the two screens that render it) swaps its
  whole renewal-date-oriented status line and paragraph (which assumes a
  real Stripe subscription that a trial grant never has) for trial-
  specific wording, and skips Cancel/Renew entirely — there's no real
  subscription for either to act on. The Attachment Storage Capacity
  panel and Subscription Details box underneath are left exactly as-is —
  both already correctly treat a no-real-subscription account as
  modify-disabled (the same `storageDisabledReason === 'tester'` path a
  self-toggled private tester already hits), and `cadence` naturally
  stays `null` for a trial grant, so `UpgradeToAnnualButton` never shows
  either.

  `/privacy`'s own "How we use your information" bullet on transactional
  email now explicitly names account/service notices, including this
  trial's own 30-day close notice — Jim asked directly whether the
  policy already covered the right to send that kind of email; it didn't
  explicitly, now it does.

  **The migration itself does not open signup** — that's the separate
  `update app_settings set value = false where key =
  'signup_gate_enabled';` the migration's own "Managing this day to day"
  comment block gives the exact statement for. **Both confirmed run by
  Jim, 2026-11-16** — signup is genuinely open now; anyone (Apple's
  TestFlight reviewer included) can create an account with their own
  real email. `npx tsc --noEmit`/`npm run lint` both clean across the
  whole batch. No mockup — this feature family has none beyond Jim's own
  chat messages.
- **`/login` itself now shows the trial close date too, before an account
  even exists (2026-11-16, same day).** Jim: "What about sign-ups after
  the 30-day notice, can we let them know the free-tester closing date
  as they are signing up?" `CreateFreeAccountForm.tsx`'s own notice
  (above) only ever shows AFTER the account's already been created; this
  adds the same information to the one screen a prospective signer-upper
  sees first. `app/login/page.tsx` now fetches `get_trial_close_date()`
  on mount (anon-callable, works before any email is even typed) and
  shows a `.noticeband` with the real date, scoped to `isSignupIntent`
  (the "Start Free Account"/"Sign In for Free Account" entry points,
  `?intent=signup`) so a returning user just signing back in doesn't see
  trial copy aimed at a brand-new signup. Shows nothing when no close
  date is scheduled yet — the open-ended case has no specific date to
  promise. `npx tsc --noEmit`/`npm run lint` both clean.
- **Migration 098's auto-grant reverted the same day — migration 099,
  DRAFTED, NOT YET CONFIRMED RUN (2026-11-16).** Scoping "how will an
  Apple tester see the Stripe process" surfaced the real problem: a
  brand-new signup landing as `tier = 'subscriber'` never sees
  `FreeStatus`'s own Sign Up pitch (only renders for `tier === 'free'`)
  — so nobody signing up during the open trial, Apple's reviewer
  included, could ever reach the real Stripe Checkout flow to test it.
  Jim's own fix: "Perhaps we should set the status of these sign-ups to
  be Free Account." `handle_new_user()` reverts to the plain
  insert (migration 002's original body) — a new signup now lands on
  the column's own `'free'` default (migration 089) like any other
  account, `trial_subscriber_granted_at` staying null. Anyone wanting the
  real Stripe/Subscribe experience sees it immediately and can go
  through it with the `4242...` test card, exactly as before migration
  098 ever existed.

  **Everything else migration 098 built stays in place, now dormant
  rather than removed**: `app_settings_date`, `get_trial_close_date()`,
  `schedule_trial_close()`, `admin_get_trial_subscriber_count()`, the
  Admin &rarr; Private Testing Close screen, cron Phase G's revert sweep,
  and the two client-side notices (`CreateFreeAccountForm.tsx`, `/login`)
  all still exist and still work correctly — they simply have nothing to
  act on going forward, since no new signup ever sets
  `trial_subscriber_granted_at` again. Left in place deliberately rather
  than torn out — harmless, fully reversible, and a future real trial or
  timed promotion could reuse this exact scaffolding; flagged here for
  Jim to decide whether to actually remove it once the trial idea is
  clearly shelved for good, rather than silently deleted now. The open
  signup itself (`signup_gate_enabled = false`) is unchanged and
  unaffected — that decision stands on its own, independent of whether a
  new signup also gets a free trial grant. Migration 099's own header
  comment gives the one-line cleanup SQL for the handful of accounts
  (most likely just Jim's own test signup) that already picked up the
  migration-098 grant before this reversal ran.
- **Delete My Account's own heading relabeled "Account Removal"
  (2026-11-16), no migration.** Jim: "I have added a word to the account
  deletion - from 'Account' to 'Account Removal'." The `.actsummary-label`
  above the Delete My Account button (`AccountForm.tsx`, built 2026-11-16)
  read plain "Account" — changed to "Account Removal" to read as a section
  label for the control beneath it rather than a vague, unscoped word.
- **`PrivateTesterBox`'s "Subscribed? (testing only)" checkbox replaced with
  a single highlighted toggle button (2026-11-16), per Jim's own pasted
  mockup, no migration.** New `.testertoggle` CSS (`app/globals.css`) — a
  plain warning-yellow box (`#fff3cd`), same deliberately off-brand
  reasoning as the surrounding `.testernote` panel it sits inside, not a
  Palette 1 token. The button's label is dynamic and states the next
  action directly — "Temporarily switch to Subscriber status" when Free,
  "Switch back to Free Account status" when Subscriber — calling the same
  `onTierToggle?.(next)` callback the old checkbox already used, just with
  `next = tier !== 'subscriber'` instead of reading `e.target.checked`; no
  other plumbing changed. The box's own static sentence ("After the close
  of Private Testing, normal sign-up options apply.") now carries the
  "this ends after testing" messaging alone — dropped from the old
  checknote text under the control itself, so it's stated once, not twice.
  `npx tsc --noEmit`/`npm run lint` both clean. No mockup file — Jim's own
  pasted screenshot is the only reference.
- **Document-level scrollbar jitter fixed; sign-in code's `otp_expired`
  message reworded; Getting Started wording (2026-11-16, commit
  `eb63636`).** Owner-reported: navigating to the new ad landing page and
  back caused the whole centered `.frame-none` card to visibly shift left
  as a window-edge vertical scrollbar appeared, on a screen (Create
  Request) with nowhere near enough content to need one. Root cause:
  `html, body` had no `overflow` rule at all, so a hairline mismatch
  between `100vh`/`100dvh` and the real viewport was enough to make the
  whole document technically scrollable. Every screen already has its own
  internal `.scroll` region sized to the fixed-height shell (confirmed via
  this file's own 2026-08-13 history — `window.scrollY` was never read by
  any screen's own scroll-position logic), so the document itself was
  never meant to scroll at all — fixed with `html, body { overflow:
  hidden; }` in `app/globals.css`, with a matching `@media print`
  override (`height: auto; overflow: visible;`) so a printed report can
  still run past one screen's height. Separately, `app/login/page.tsx`'s
  sign-in-code failure message still explained a "clicked the link in
  that email" scenario that stopped being possible once the sign-in email
  went code-only (2026-11-03, no link at all) — reworded to a short "That
  code is no longer valid." with a new inline "Send a fresh code" button
  (`codeExpired` state) right under the error, and the dead code now
  clears automatically on that failure or a successful resend, instead of
  inviting a retry of the same failure. `GettingStartedHelp.tsx`'s lead
  paragraph corrected to say Requests can be sent **or received**, not
  only sent.
- **`.testertoggle` button overflow on narrow Android fixed (2026-11-16,
  commit `82d8017`).** Owner-reported: the "Temporarily switch to
  Subscriber status"/"Switch back to Free Account status" button (built
  earlier the same day) only showed its left portion on a narrow Android
  screen, while the explanatory paragraph above it wrapped fine. Root
  cause: `.btn`'s own base `white-space: nowrap` sized the button to its
  full text width regardless of the container; the overflowing right
  portion was clipped by `.scroll`'s own `overflow-x: hidden`. Fixed by
  making `.testertoggle .btn` full-width and wrap-capable
  (`display: block; width: 100%; white-space: normal;`).
- **Stale trial-access banner on `/login` dropped; private testers can now
  reach a real Stripe sign-up without losing their "temporarily
  subscribed" toggle state (2026-11-16, commit `70673f2`).** The
  pre-signup banner on `/login` ("New accounts get full, free Subscriber
  access through `<date>`...") had been unconditionally wrong since
  migration 099 reverted the auto-subscriber-grant at signup — removed,
  along with its now-unused `get_trial_close_date()` fetch; Create Free
  Account's own equivalent notice is unaffected, since it checks the real
  `trial_subscriber_granted_at` column and already correctly stays silent.
  Separately: a private tester who flips "Subscribed? (testing only)" on
  had no way to reach the real Stripe sign-up flow at all —
  `SubscriberStatus` hides it the same way it would for a real subscriber,
  by design ("what you see is a normal Free/Subscriber page"). New
  `TestStripeSignupLink` (`SubscriptionPanels.tsx`), shown only when
  `canToggleTier && !hasRealSubscription` (the same condition
  `storageDisabledReason === 'tester'` already uses): a quiet line + a
  `.scrim`/`.modal` dialog whose confirm button, "Switch to Free Account
  and return," flips `tier` back to Free via the same `onTierToggle`
  callback the toggle button already uses — `AccountStatusSection`
  re-renders the screen as `FreeStatus` in place, no navigation needed.
  Also fixed two stale "uncheck the 'Subscribed?' check box" references
  left over from the checkbox-to-button change earlier the same day.
- **Signup gate re-closed; the open-signup/auto-trial experiment's
  scaffolding deliberately kept, not removed (2026-11-16).** Jim: "during
  the Private Tester period, all sign-ups should run through Admin → Add
  Private Tester" — run directly against the live database (`update
  app_settings set value = true where key = 'signup_gate_enabled';`, no
  code change, no redeploy; this is the same toggle migration 015/098's
  own "Managing this day to day" comment has always documented). Every
  sign-up now has to go through Admin → Add Private Tester again, same as
  before migration 098 ever opened signup.
  **A real miscommunication followed, caught and corrected the same
  day**: asked to "restate the user sign-up steps/options," Jim then said
  "I don't see us going back to prior login / free account methods - yes,
  clean up old code/notes" — read (wrongly) as "the whole Private Testing
  free-trial mechanism is abandoned, not just open signup," and acted on
  by deleting the Admin → Private Testing Close screen, cron `tick/
  route.ts`'s Phase G revert sweep, the trial email templates, every
  `onTrial`/`trialCloseDate` prop across `SubscriptionPanels.tsx`/
  `AccountForm.tsx`/`SubscriptionForm.tsx`/`CreateFreeAccountForm.tsx`,
  and drafting migration 100 to drop the backing schema (commit
  `0bed91c`, migration 100 never run). Jim corrected this directly:
  "where we were in functionality prior to these last edits was where we
  wanted to be — a trial period method for all users — and that the
  'cleanup' was for unused code/notes... you seem to have made more
  changes than that." The actual intent was only ever the signup-gate
  re-closure — the trial-grant mechanism itself was never meant to be
  abandoned. **Reverted in full the same day** (`git revert 0bed91c` →
  commit `9e2453c`; nothing in the database was ever touched, since
  migration 100 was only drafted, never run) — confirmed `npx tsc
  --noEmit`/`npm run lint` clean both before and after. Jim: "maybe you
  can 'store' the work. after the trial period it will be needed" — the
  exact cleanup (both the app-code diff, pointed at by commit `0bed91c`,
  and the migration 100 SQL) is now written up as a standalone, runnable
  reference, **deliberately not applied**: `docs/
  WYP_Trial_Period_Decommission_Plan.md`. Revisit it only once the trial
  mechanism itself (not just open signup) is genuinely done being used.
- **Open signup settled as the standing policy — supersedes this same
  day's earlier "all sign-ups should run through Admin → Add Private
  Tester" instruction (2026-11-17), no code change.** Scoping an Apple
  TestFlight submission surfaced a real, structural conflict: Apple's
  review process has no live back-and-forth with Jim, so a reviewer can
  only ever use whatever sign-in instructions are typed into App Store
  Connect ahead of time, cold — there is no way to add their own real
  email to `beta_allowlist` on the fly once review starts. With the
  signup gate re-closed (same day's earlier entry), the only way to let
  a reviewer sign in with their own email is either a pre-provisioned
  shared-mailbox account (the original "awkward webmail" problem this
  whole open-signup idea was built to avoid, 2026-11-16) or reopening
  the gate for the review window and closing it again afterward. Jim's
  own call once that tradeoff was laid out: "I want option 2 to be the
  way private testers participate... Worst case, we get a lot more
  testers than expected (which is not really a problem - it is an
  opportunity)." So open signup (`app_settings.signup_gate_enabled =
  false`) is now the permanent, standing state, not a one-time Apple-
  review accommodation — run directly against the database, no app code
  touched. The two allowlists this doesn't change: `tier_toggle_allowlist`
  (the "Subscribed? (testing only)" toggle, test-card hint, Test Storage
  Cap) and `beta_allowlist`'s own $19-vs-$39 tester price are both
  independent of the signup gate and still require Admin → Add Private
  Tester — a self-service signup lands as an ordinary Free account and
  only gets those extras if explicitly added. This is a genuine reversal
  of the morning's own re-closure, not a misunderstanding on Jim's part —
  recorded here so the two same-day, opposite-direction entries both
  stand as a record of how the decision actually evolved, per this file's
  own convention of never rewriting a past entry.
- **Every self-service sign-up is now a full Private Tester automatically
  — migration 100, confirmed run by Jim, 2026-11-17, same-day
  follow-up to the entry above.** Jim, clarifying further: "I do not want
  to do anything to tweak access manually for private testers - anyone
  who signs up for a Free Account during the Private Testing Period is a
  full private tester. If they toggle to Subscriber, they will know it is
  a temporary setting. We are not actively promoting the app... so I am
  not worried about having to accommodate a LOT of users at this stage -
  and will only do promotion after the private testing period." The
  previous entry's "open signup, but Private Tester extras are still
  curated manually via Admin > Add Private Tester" reading was itself
  superseded within the same conversation — those two allowlists
  (`tier_toggle_allowlist`, the self-toggle/test-card hint/Test Storage
  Cap; `beta_allowlist`, the discounted tester price and
  `is_beta_tester()` signal) are now granted automatically by
  `handle_new_user()` on every brand-new signup, not just unlocked by a
  separate admin step. Deliberately still does **not** set `tier =
  'subscriber'` directly — a brand-new account still lands on the real
  `'free'` default and has to actively flip the toggle, which is exactly
  Jim's own "they will know it is a temporary setting" distinction;
  re-granting that automatically is the migration-098 mistake this file's
  history already walked back once, not something to repeat. Migration
  100 also backfills both allowlists for every account that already
  exists, so this applies retroactively, not only to future signups.
  Admin → Add Private Tester itself is unchanged and still useful for
  pre-provisioning a known person before they ever sign in — this is a
  second, automatic path onto the same two tables, not a replacement.
  No app code touched — purely a `handle_new_user()` trigger change plus
  a one-time backfill, both in `docs/Week7+ - SQL history.txt`.
- **Admin "Ad Activity" report showed zero rows despite genuine
  impressions/clicks as a Free user — root cause unconfirmed, but
  `log_ad_event()` calls now surface any future failure instead of
  swallowing it silently (2026-11-17, no migration).** Jim: real
  impressions/clicks happened while he was signed in as a Free account,
  yet Admin &rarr; Ad Activity (migration 097) showed none. Reviewed
  `admin_get_ad_activity()`'s own SQL directly — no bug found there; the
  report reads exactly what's in `ad_events`. The real gap was upstream:
  both `log_ad_event()` calls in `AppFooter.tsx` (the impression-tracking
  effect and `handleAdClick()`) were fire-and-forget with no `.catch()`/
  error check at all — a Supabase RPC call resolves `{data, error}` rather
  than rejecting on failure, so a failing call was completely invisible,
  with nothing in the console to confirm or rule it out. Added
  `.then(({ error }) => { if (error) console.error(...) })` to both calls.
  Jim then ran `select * from ad_events order by at desc limit 20;`
  directly via the SQL editor (bypassing RLS/app-layer ambiguity
  entirely) and got "Success. No rows returned" — confirming the calls
  really were never reaching the table, not a report-query problem.
  **Resolution, not fully root-caused**: after that direct SQL check (and
  possibly a retry with the new logging in place), Jim confirmed "The ad
  is creating counts as expected now." Most likely explanation, not
  independently confirmed: a stale PostgREST schema cache — `log_ad_event()`
  was created directly via the SQL editor on 2026-11-15, and PostgREST
  doesn't always pick up a brand-new function immediately unless something
  triggers a schema reload, which one of Jim's own diagnostic SQL calls
  may have done as a side effect. The error-logging fix stays in
  regardless — if this (or a similar silent-RPC-failure class of bug)
  recurs on any other fire-and-forget `supabase.rpc()` call elsewhere in
  the app, it's worth applying the same pattern there too. `npx tsc
  --noEmit`/`npm run lint` both clean.
- **Lookup/type-ahead dropdowns (Contact, Private Category, Time Zone) left
  almost no room on a phone once the keyboard was up — fixed app-wide,
  everywhere a dropdown appears (2026-11-17, new `app/src/lib/
  lookupField.ts`, no migration).** Jim, on Create Request/Create ToDo: the
  keyboard plus AppFooter (ad/buttons/copyright) still occupying its own
  space meant only a couple of lines were left to show the dropdown below
  whichever field happened to be focused — worse if a data row was already
  visible above the field too. A tester with 14 Private Categories reported
  being unable to reach the end of that list at all except by carefully
  scrolling the whole page by hand while the keyboard was up. Confirmed via
  `AskUserQuestion` this applies everywhere a lookup field exists, not just
  the two screens tested — approved fixing it app-wide in one pass. Two
  pieces, both gated on a new `isKeyboardDevice()` (touch/mobile UA check,
  same "never a security decision, worst case shows the wrong behavior"
  posture as `platform.ts`'s own detectors — deliberately a self-contained
  copy here rather than importing `platform.ts`, to avoid pulling its
  Capacitor/NativePrint import chain into every file that has a lookup
  field): (1) `scrollLookupFieldToTop()` — on focus, scrolls the whole
  labeled field (its `.fgroup` wrapper, not just the bare `<input>`) to the
  top of its nearest scrollable ancestor via the browser's own
  `scrollIntoView({ block: 'start' })`, so whatever's below it (the
  dropdown) gets the most room the remaining visible area can offer —
  delayed 300ms, same reasoning as the existing Description-field
  `handleFieldFocusScroll` precedent (2026-09-16), so it corrects after the
  native keyboard-open auto-scroll settles rather than racing it. (2) a new
  `hidden` prop on `AppFooter.tsx` — when true, the footer unmounts
  entirely (not just visually hides), freeing its own space back to
  `.scroll`'s flex-basis; each caller passes `isKeyboardDevice() &&
  <its own dropdown-is-open boolean>`. The impression-tracking effect
  (2026-11-15/17) now also gates on `hidden`, so an ad that's hidden the
  instant it would have mounted is never counted as a false impression.
  Wired into both parts of the behavior on every lookup field in the app:
  Contact + Private Category on Create Request; Private Category on Create
  ToDo, Request Detail, ToDo Detail; Time Zone on Add Contact, Contact
  Detail, Create Free Account (no `AppFooter` on this screen, so
  scroll-to-top only), Admin → Add Private Tester (same, no footer); the
  Recipient/Requestor filter on Archive; and Contact Name/Category inside
  Main Screen's own Advanced Search Filters modal (scroll-to-top only —
  that dropdown already scrolls within the modal's own `overflow-y: auto`,
  and the modal already sits above `AppFooter` in the stacking order, so
  hiding the footer underneath it would have had no visible effect either
  way). `npx tsc --noEmit`/`npm run lint` both clean across all 10 touched
  files. No mockup — none of this app's static-HTML mockups has interactive
  lookup-dropdown JS to update. **Not yet confirmed on a real phone** —
  awaiting Jim's own retest, including the 14-category case the original
  report was about.
- **Two same-day follow-ups to the batch above, from Jim's own first retest
  on a real iPhone (2026-11-17), no migration.** (1) **Browse-on-focus
  threshold raised 12 → 18.** With 14 Private Categories, focusing the
  field still showed nothing until a key was pressed — the pre-existing
  §6.24 "show the whole list on focus if it's short enough" rule
  (2026-08-07) had always gated on a flat `LOOKUP_BROWSE_THRESHOLD = 12`,
  independent of this batch's own fix. Jim's own proposed rule: "if the
  list length is not more than 3 times the length of the allotted
  scrollable list... the user may prefer to just scroll." `.lookup-results`'
  own `max-height: 220px` fits ~6 `.lookup-item` rows at a time (its own
  `9px 12px` padding + 13.5px font), so 3x that is 18 — raised every
  `LOOKUP_BROWSE_THRESHOLD`/`ADV_LOOKUP_BROWSE_THRESHOLD` duplicate
  (`CreateRequestForm.tsx`, `CreateTodoForm.tsx`, `RequestDetailForm.tsx`,
  `TodoDetailForm.tsx`, `MainScreen.tsx`'s Advanced Search modal) from 12
  to 18 — comfortably covers the 14-category case and nearly the entire
  range up to the existing 20-category hard cap (`CATEGORY_CAP`). Contact/
  Time Zone/Recipient-filter lookups were never threshold-gated at all
  (always browsable on focus regardless of count), so unaffected — this
  was specifically a Category-list gap. (2) **Real regression in the
  2026-11-17 batch above, found on the same retest**: "as soon as I typed
  the first letter of the Category, the Private Category field shifted
  down on the screen." Root cause: with 14 categories now needing a
  keystroke to become browsable (before fix #1 above), AppFooter's own
  `hidden` prop flips true at that exact keystroke (dropdown just
  appeared) — AppFooter unmounting grows `.scroll`'s own clientHeight,
  which, if the document was already scrolled near its end, makes the
  browser clamp `scrollTop` back down so there's nothing left to scroll
  past; visually that reads as everything shifting toward the bottom of
  the document, i.e. the just-focused field appearing to drop down the
  screen at the exact moment the footer disappeared. Fixed with a new
  `scrollActiveLookupFieldToTop()` (`app/src/lib/lookupField.ts`) — reads
  `document.activeElement` (reliable here, since a dropdown can only be
  open while its own field still has focus) and reuses the same
  `scrollLookupFieldToTop` correction. Each of the 7 files with
  footer-hiding logic (the four Category screens above, plus
  `AddContactForm.tsx`/`ContactDetailForm.tsx`'s Time Zone field and
  `ArchiveForm.tsx`'s Recipient/Requestor filter) now lifts its own
  `hidden={...}` expression into a named `footerHidden` const and pairs it
  with `useEffect(() => { if (footerHidden) scrollActiveLookupFieldToTop()
  }, [footerHidden])`, re-asserting the field's top position the instant
  the footer actually hides rather than only once, on focus. `npx tsc
  --noEmit`/`npm run lint` both clean across all 9 touched files. **Not
  yet confirmed on a real phone** — awaiting Jim's next retest.
- **Browse-on-focus length gate removed entirely for Category/Contact
  lookups — superseded the 2026-11-17 threshold raise outright, same day
  (2026-11-18), no migration.** Jim added the maximum 20 Private
  Categories and still hit the keystroke-before-list-shows wall, even at
  the raised threshold of 18: "Maybe the simpler solution is to always
  show the first x entries of the pulldown list (whatever the pulldown
  displays). We are only dealing with categories and contacts. Even for
  contacts, if someone were to have 100+ (which is unlikely), they could
  scroll it if desired - without needing to enter a keystroke." Dropped
  the whole `LOOKUP_BROWSE_THRESHOLD`/`ADV_LOOKUP_BROWSE_THRESHOLD`
  length-gating mechanism (and the `*Browsable`/`show*Dropdown` variables
  built around it) rather than raising the number again — an empty-query
  focused Contact/Category field now always shows the full list
  unconditionally, relying entirely on `.lookup-results`'s own existing
  `max-height: 220px`/`overflow-y: auto` to show the first ~6 rows and let
  the rest be scrolled to, exactly as Jim described. Applied to every
  lookup field this threshold ever gated: `CreateRequestForm.tsx`
  (Contact + Category), `CreateTodoForm.tsx`/`RequestDetailForm.tsx`/
  `TodoDetailForm.tsx` (Category), and `MainScreen.tsx`'s Advanced Search
  modal (Contact Name + Category). Each file's own `footerHidden`
  computation (2026-11-17, unmounts `AppFooter` while a dropdown is open)
  simplified in step — it no longer needs to also check the now-deleted
  dropdown-visibility flag, just whether the field has focus at all
  (`showContactResults`/`showCategoryResults`). Time Zone (Add Contact,
  Contact Detail, Create Free Account, Admin → Add Private Tester) and
  Archive's Recipient/Requestor filter were out of scope for this message
  — Jim's own "we are only dealing with categories and contacts" — and are
  untouched; neither had ever had its own threshold gate in the first
  place (Time Zone's own browse-on-focus rule, §6.16, predates and is
  independent of `LOOKUP_BROWSE_THRESHOLD`). `npx tsc --noEmit`/`npm run
  lint` both clean across all 5 touched files. **Not yet confirmed on a
  real phone** — awaiting Jim's next retest, including the 20-category
  case this message was about.
- **Private Categories gain an Inactive status; the 20-category cap
  removed entirely — migration 101, DRAFTED, NOT YET CONFIRMED RUN
  (2026-11-18).** Same conversation as the threshold-removal entry just
  above: Jim added the maximum 20 categories to test the new unlimited
  browse behavior and, with his own pasted Edit Category mockup, flagged
  a real downstream problem — a construction-business use case where
  active projects are named by street address, which would otherwise make
  the Category pulldown grow unbounded over time unless finished ones can
  be retired from it. Agreed this is a better fix than any cap (asked for
  a recommendation first, per this app's own exploratory-question
  convention, then built it once he said "Yes"). **Migration 101** adds
  `categories.is_active boolean not null default true` — `categories`
  already carries full owner-scoped RLS (migration 003) and predates the
  2026-10-30 Data-API auto-grant cutoff (grandfathered), so the plain
  `alter table add column` needed no new grant. `CATEGORY_CAP` (always
  app-layer only, never a DB constraint) is removed outright from every
  Add Category modal that had one — `CreateRequestForm.tsx`,
  `CreateTodoForm.tsx`, `RequestDetailForm.tsx`, `TodoDetailForm.tsx`,
  `PrivateCategoriesList.tsx` — Inactive is the real fix for unbounded
  growth now, so a fixed ceiling on top of it has nothing left to
  protect against.
  **Browse-list filtering**: in all four Create/Detail screens' own
  Category lookup, the empty-query/browse-on-focus list (already changed
  to show-everything-unconditionally earlier the same day) now filters to
  `is_active` only; a typed query still searches every category, active
  or not — matching Jim's own dialog text verbatim: "If Inactive is
  checked, this Category will not display for selection in a Request or a
  ToDo pull-down list of Categories — unless it matches what is typed for
  a search." **Deliberately not applied to Main Screen's Advanced Search**
  modal's own Category picker — flagged as a considered, not
  uncontroversial, call: that field is a search criterion, not something
  being newly assigned, and an Inactive category is exactly the kind of
  thing someone is most likely searching to find again, so hiding it from
  browse there would work against the feature's own purpose.
  **`PrivateCategoriesList.tsx`** (the management screen) gained the real
  Edit Category UI from Jim's own mockup: a `.checkrow` "Inactive"
  checkbox with his exact explanatory `.checknote` text, placed between
  Category Name and the existing "In use: N ToDos N Requests"/Delete
  Category block — `handleEditSave`'s own no-op short-circuit (previously
  "name unchanged, nothing to do") now also checks whether the Inactive
  state changed, and saves `{ name, is_active }` together in one update
  when either did. Each row in the on-screen list now shows a small
  "INACTIVE" badge (new `.cattag` class, same shape as the existing
  `.archtag`/`.opentag` badges, own class since this means something
  different again) before an inactive category's name; the print report
  gained a matching Status column (blank for active, "Inactive"
  otherwise — new `.pcat-status`/`.pcat-c-status` CSS, `.pcat-colbar`/
  `.pcat-row`'s grid widened from 3 to 4 columns). The Add Category modal
  (in every file that has one) is unchanged — a brand-new category is
  always created active, matching Jim's own mockup, which only draws the
  checkbox on Edit.
  **A real type gap found and fixed along the way**: `RequestDetailForm.tsx`'s
  and `TodoDetailForm.tsx`'s own existing-item load effects construct
  `selectedCategory` from an embedded `categories(name)` join on the
  `requests`/`id` select, not from the separately-fetched `categories`
  list — both joins widened to `categories(name, is_active)` (and their
  local `Row` type's `categories` field to match) so a Request/ToDo
  already assigned an Inactive category reads that correctly rather than
  defaulting the value. No mockup updated beyond Jim's own pasted Edit
  Category image. `npx tsc --noEmit`/`npm run lint` both clean across all
  7 touched files (5 `.tsx`, `globals.css`, the SQL history file). **Not
  yet confirmed on a real device** — awaiting Jim's own retest, and
  awaiting migration 101 being run.
- **Migration 101 confirmed run by Jim, 2026-11-19 — Inactive Categories
  confirmed working on a real device.** An Inactive category is findable
  via typed search but correctly excluded from the default/browse-on-focus
  pulldown list on Create Request/Create ToDo/Request Detail/ToDo Detail —
  both halves of the feature behave exactly as designed; no follow-up
  needed.
- **Advanced Search Filters reorganized a third time — Requests/ToDos
  moved to the top, status chips joined them, every section besides
  Any/All went Strip-blue (2026-11-19, `MainScreen.tsx`, `app/globals.css`).**
  A private tester, testing the 2026-11-16 layout, was confused: he
  expected data fields under the ToDos checkbox, and expected
  Requests/ToDos to sit together — instead Requests sat mid-dialog and
  ToDos was the very last control, with the tester's own two checkboxes
  split apart by every data section in between. Jim, with his own pasted
  mockup, agreed and redesigned it himself: "I have elevated the
  ToDos/Requests choice to the top (if Requests is unchecked, the Request
  Type and Contact Name on the bottom would be dropped) and have included
  the status chips in the same blue panel at the top. I also used a blue
  panel for all data elements and related qualifiers which is visually
  better than the earlier alternating blue/white backgrounds (with the
  exception if the All/Any choice panel - and for that one added a black
  border...)." Requests and ToDos checkboxes now sit together in one new
  top `.stopgroup.adv-panel`, alongside the Status chips (previously their
  own standalone panel) — `.advstatus-inline`'s own CSS rule is now
  unreferenced, left in place per this file's own "leave an unreferenced
  class" precedent rather than deleted. **Real behavior change, not just
  layout**: Contact Type/Contact Name now fully unmounts when Requests is
  unchecked, replacing the old greyed `.is-disabled` state — "dropped,"
  per Jim's own wording — so `.adv-contacttype.is-disabled`'s CSS is also
  now unreferenced, same treatment. The Contact-Name validation check
  (`Please select To and/or From...`) is now gated on `d.requests` too, so
  a stale, hidden Contact Name value can't block a ToDos-only search once
  Requests is unchecked — a real, if minor, bug the unmount-instead-of-grey
  change would otherwise have introduced. Category, Date, Text Type, and
  Contact Type all share a new `.stopgroup.adv-panel` CSS modifier (14px
  margin-bottom, the same every section already had piecemeal). Any/All
  keeps its distinct light-grey (`--row-tint`) fill but gains a `2px solid
  var(--ink)` border, since the grey alone stopped reading as its own
  panel once every section around it also went Strip-blue — Jim's own
  explicit reasoning ("the very light grey did not set it off as a panel
  very well"), choosing the border over his own floated alternative (a
  darker grey fill) to keep the explanatory caption text just as readable.
  **Same-day follow-up, from Jim's own screenshot of the live result**:
  the Contact Type section's label read "Request Contact Type" in his
  mockup, not the app's existing "Contact Type" — relabeled to match.
  `npx tsc --noEmit`/`npm run lint` both clean. No mockup — this dialog
  has never had one.
- **Same-day follow-up: Advanced Search Filters' Contact Name dropdown was
  clipped by the dialog's own bounded scroll region, on desktop too, not
  just mobile (2026-11-19, `app/src/lib/lookupField.ts`,
  `MainScreen.tsx`).** Jim, from a real Windows screenshot: focusing
  Contact Name showed only 2 of the matching rows, visibly cut off by the
  bottom edge of `.advsearch-modal`, with that dialog's own scrollbar
  sitting right there unused — "preferably, upon focus the Contact Name
  would be scrolled up far enough to display the pulldown choices." Root
  cause: `scrollLookupFieldToTop()` (2026-11-17) is deliberately gated on
  `isKeyboardDevice()` — built to reclaim space from an on-screen mobile
  keyboard, so it never runs at all on a desktop/mouse session. That's the
  wrong gate for this dialog specifically: `.advsearch-modal`'s own
  `max-height: 92vh; overflow-y: auto` (2026-11-15) is a bounded scroll
  region a desktop user hits exactly as much as a phone does, independent
  of any keyboard. New optional `{ force: true }` second argument skips
  that gate (and the 300ms keyboard-settle delay, since there's no
  keyboard animation to wait out inside a modal) — `scrollIntoView` itself
  already finds and scrolls whichever ancestor is actually scrollable, so
  no DOM math was needed, just reaching the function at all. Applied only
  to this dialog's own Category and Contact Name focus handlers (the two
  lookup fields with any real risk of sitting near the modal's own bottom
  edge); every other `scrollLookupFieldToTop` call site across the app
  (Add Contact, Contact Detail, Create Request/ToDo, Request/ToDo Detail,
  Archive, Admin → Add Private Tester, Create Free Account) is untouched
  and stays mobile-only, since none of those sit inside a bounded,
  independently-scrolling `.modal`. `npx tsc --noEmit`/`npm run lint` both
  clean. No mockup — this dialog has never had one.
- **Same-day second fix: the `force` fix above was itself wrong on a real
  phone — two real root causes, both fixed (2026-11-19,
  `app/src/lib/lookupField.ts`).** Jim: "I was too quick to say it worked.
  I had retested on Windows. I just tested on the iPhone and see the
  pasted-in layout when I focus on the Contact Name field - it only shows
  the Contact Type. The Android is better, but could be scrolled up more
  to show all of the pulldown choices." Two distinct bugs in the first
  fix: (1) `force: true` skipped the keyboard-settle delay outright (0ms,
  unconditionally) — correct for the desktop/Windows case this fix was
  built for, wrong on a phone, where the dialog is *also* a keyboard
  device: the forced scroll raced the real iOS/Android keyboard-open
  animation, exactly the race this function's own original comment
  already warns against, and lost — the iPhone screenshot showed the
  field scrolled to where it would land *before* the keyboard's final
  height was known, leaving the dropdown hidden behind the keyboard
  rather than above it. Fixed by keying the delay on `isKeyboardDevice()`
  itself rather than on `force` — a forced scroll on a real keyboard
  device now waits the same 300ms every non-forced mobile caller already
  does; only a forced scroll on a non-keyboard device skips the wait.
  (2) The scroll target, `field.closest('.fgroup')`, is the *whole*
  "Request Contact Type" panel in this one dialog (label row + To/From
  checkboxes + the field) — not just the field's own wrapper, the way
  `.fgroup` is everywhere else in the app — so scrolling it to the top
  wasted room on that header row, leaving less of the dialog's own
  bounded height for the dropdown below. This is what the Android report
  was actually describing. Narrowed to prefer `.closest('.frow')` first
  (falling back to `.fgroup`, then the field itself) — `.frow` wraps just
  the labeled field everywhere it's used app-wide, so this is a strictly
  tighter, equally-safe target for every existing mobile caller too, not
  only this dialog's force-mode ones. `npx tsc --noEmit`/`npm run lint`
  both clean. **Not yet confirmed on a real device** — awaiting Jim's own
  retest on iPhone and Android.
- **Confirmed fixed on Windows, Android, and iOS, same day** — "The
  pulldown presentation for the Contact Name in Advanced Search is correct
  for Windows, Android, and iOS." Closes out the dropdown-clipping fix
  above for good.
- **Real bug, same test: a Contact Name search matched every ToDo instead
  of none (2026-11-20, `MainScreen.tsx`).** Jim searched Contact Name =
  "Brett Jackson" and got the one matching Sent row correctly, but every
  ToDo too — "I understand that 'technically ToDos do not have Contact
  Names' and that is probably why they were included." Exactly right:
  `filteredTodos`'s own Any/All combinator never pushed a check for
  Contact Name at all (its own comment said so explicitly — "a ToDo has no
  Contact at all"), so with Contact Name the only thing typed, `checks`
  came back empty for every ToDo, and `combineAdvancedValueChecks` treats
  zero active checks as "nothing to narrow by" (`if (checks.length === 0)
  return true` — deliberate, for the case where no value criteria are
  entered at all) and matched everything. The same class of bug Category
  already hit twice before (Sent with Show Categories off, 2026-11-16;
  Received, same day) — a real, active filter value a given row type can
  never satisfy has to push a hard `false`, not be omitted, exactly the
  "hidden field can never satisfy a typed value" rule Received's own
  Category handling already established. Fixed by pushing `false` for
  ToDos whenever Contact Name is typed, same pattern. Under Any (OR) mode
  this correctly still lets a ToDo match via a different satisfied
  criterion (e.g. Category); under All (AND) mode it correctly excludes
  every ToDo once Contact Name is one of the entered criteria, since no
  ToDo can ever satisfy it. `npx tsc --noEmit`/`npm run lint` both clean.
  No mockup — this dialog has never had one.
- **`ITSAppUsesNonExemptEncryption` added to the iOS Info.plist, ahead of
  the first TestFlight External Testing submission (2026-11-20,
  `ios/App/App/Info.plist`).** Jim, prepping to submit: confirmed this key
  was missing entirely — without it, App Store Connect/Transporter prompts
  the Export Compliance question interactively on every single upload,
  rather than it being answered once. Checked the native iOS project for
  any custom cryptography first (`grep` across `ios/` for `CryptoKit`/
  `CommonCrypto`/`AES`/`RSA`/`SecKey`/`encrypt` — none found) — WYP only
  ever talks HTTPS to Supabase/Stripe/its own Vercel API routes, no
  app-level encryption of its own, so `false` (exempt — standard/OS-
  provided encryption only) is the correct value, not a guess. Same
  posture this file's own history already takes on everything
  iOS-build-related: written here, needs Jim's own next `npx cap sync
  ios`/Xcode rebuild to actually apply — not verifiable from this
  sandbox (no Xcode/macOS access). Confirmed well-formed XML via a direct
  parse before committing.
- **iOS build number (`CURRENT_PROJECT_VERSION`) was hardcoded to `1`,
  never bumped between archives — found and fixed, same day
  (2026-11-20, `ios/App/App.xcodeproj/project.pbxproj`).** Jim archived a
  second build in Xcode Organizer and it still showed `1.0 (1)` —
  identical version+build to the first (Oct 31) archive. Confirmed via
  grep: `CURRENT_PROJECT_VERSION = 1` was hardcoded in both the Debug and
  Release `XCBuildConfiguration` blocks, with nothing anywhere bumping it
  — unlike the web app's own `app/src/version.ts` (stamped automatically
  by `npm run build`'s `prebuild` hook), this native project has no
  equivalent auto-increment mechanism, so it's been stuck at `1` since the
  project was scaffolded. App Store Connect requires a unique build number
  per app version, so a second upload at `1.0 (1)` would very likely be
  rejected as a duplicate. Bumped both configs to `CURRENT_PROJECT_VERSION
  = 2`, matching the archive Jim had just made (his most recent local
  build is now the one that will actually upload cleanly). **No
  auto-increment was built** — this is a manual bump, same as `MARKETING_VERSION`
  itself (still `1.0` in both configs, untouched); flagged for Jim that
  every future archive meant to go to TestFlight/App Store needs this
  number bumped by hand first (Xcode → App target → Build Settings →
  search "Current Project Version," or edit `project.pbxproj` directly,
  same two lines), or it'll collide with whatever was uploaded last. Not
  verifiable from this sandbox beyond the raw text edit — needs Jim's own
  next Archive/Distribute cycle to confirm Xcode picks it up correctly
  (`1.0 (2)`) and that App Store Connect accepts the upload.
- **Add to Calendar on the anonymous `/r/[token]` path now explains, per
  platform, how to actually get the downloaded `.ics` onto a calendar —
  new (2026-11-20), no migration.** Jim: a "WYP non-account" recipient
  clicking Add to Calendar in a browser just gets a file download, with no
  explanation that it needs a further step to actually land on a calendar,
  and asked whether a platform-tailored dialog could cover that, plus
  mention that installing the app makes it smoother. Confirmed the real
  mechanics before building, since the original framing overstated them: a
  Free Account used in an ordinary browser tab gets the identical `.ics`-
  download behavior as no account at all — only the *installed native app*
  (Android APK sideload or the iOS TestFlight build) hands the event
  straight to the device's own Calendar app, via `handleAddToCalendar`'s
  existing `Capacitor.isNativePlatform()` branch (2026-10-16) — so the new
  copy says the app "connects directly" to the calendar rather than
  promising anything "automatic."
  `AddToCalendarAlarmsDialog.tsx` (the reminder-alarm picker that already
  opens on every non-native "Add to Calendar" click, 2026-09-17) gained an
  optional `guidance?: ReactNode` prop, rendered as a `.checknote`
  paragraph above the existing reminder-alarm note — `undefined` for every
  other caller (`ResponseDetailForm.tsx`, `CreateTodoForm.tsx`,
  `TodoDetailForm.tsx`, all reached only by a signed-in account holder who
  already knows the drill), so none of them changed. `RequestResponseForm.tsx`
  (the one anonymous-recipient screen) is the only caller that passes one,
  via new `calendarSavingGuidance()` — branches on the existing
  `isIOSDevice()`/`isAndroidDevice()` helpers from `app/src/lib/platform.ts`
  (iOS: check the download banner or Files app's Downloads folder, tap the
  file; Android: tap the "Download complete" notification or the Files
  app; desktop/anything else: open it from the Downloads folder, usually a
  double-click), each ending with the "installing the app connects this
  directly" line except the desktop branch, where there's no installed-app
  path to mention. Safe to call these UA-sniffing helpers directly in
  render rather than behind a mount effect — the dialog itself returns
  `null` whenever `open` is false, true on both the server render and the
  very first client render, so there's no hydration mismatch; by the time
  `open` ever flips true the component is already purely client-side.
  `npx tsc --noEmit`/`npm run lint` both clean. No mockup — this dialog has
  never had one.
- **AddToCalendarAlarmsDialog's "1 hour before"/"At the scheduled time"
  checkboxes hidden for a no-Due-Time item; "Day of" shown instead — same
  day (2026-11-20), no migration.** Jim: when a Request has no Due Time,
  the reminder prompt should reflect that — those two options describe a
  specific clock moment that doesn't exist once the event becomes an
  all-day (`VALUE=DATE`) one (see `buildCalendarEventFields`'s own
  `allDay` field, `ics.ts`) — and "there would be an option in this
  circumstance displayed for the 'Day of' instead." New required
  `hasDueTime: boolean` prop (deliberately required, not optional, so a
  caller can't silently fall through to the time-bearing set by
  forgetting to pass it) drives a new `alarmOptionsFor()` branch: with a
  Due Time, the existing three options are unchanged; without one, "1 hour
  before" drops out and "At the scheduled time" is relabeled "Day of" —
  both the kept option and the renamed one still use the *same* `IcsAlarmOffset`
  values (`'1day'`/`'attime'`) and the same zero-offset `attime` TRIGGER
  under the hood, since firing "at DTSTART" already means "the day
  itself" once there's no time component — only the label changes to
  describe what that actually means. Applied to all four callers, each
  passing its own real due-time state: `RequestResponseForm.tsx`/
  `ResponseDetailForm.tsx` (`!!data?.due_time`),
  `TodoDetailForm.tsx`/`CreateTodoForm.tsx`
  (`todoDatesEnabled && todoTimeEnabled && form.dueTime.trim() !== ''`,
  the same expression each file's own `due_time` write/native-calendar
  path already uses). **Checked, not built**: Jim's parenthetical "even if
  the defaults for the account included those reminders" doesn't apply to
  anything live — this dialog has never had an account-level default for
  its own alarm checkboxes (confirmed via the file's own 2026-09-17
  header comment and by reading all four call sites); it has only ever
  started every open fully unchecked, so there's no default to override
  here — the fix is simply that a hidden checkbox can never be selected in
  the first place. `npx tsc --noEmit`/`npm run lint` both clean. No mockup
  — this dialog has never had one.
- **AddToCalendarAlarmsDialog now warns when WYP's own Reminders-until-Done
  are still going to fire, independent of whatever calendar alarm is
  chosen — same day (2026-11-20), no migration.** Jim: "if the requestor
  had already set reminder options, the calendar reminder dialog should
  show that, otherwise the user may be surprised or unhappy about what
  subsequently occurs." Real gap: the Reminders-until-Done banner
  (`reminder_enabled`/`reminder_day_of_enabled`/`overdue_reminder_enabled`/
  `reminder_minutes_before_enabled`) sends its own emails/texts completely
  independent of whatever VALARM alarm this dialog's own checkboxes embed
  in the downloaded `.ics` — and since migration 045 deliberately decoupled
  "Show Reminders" from whether sending actually happens, those can still
  fire even when `data.owner_request_reminders_enabled` is hiding the
  banner itself on the very screen the recipient is looking at. New
  optional `reminderSummary?: string` prop, rendered as another
  `.checknote` paragraph alongside `guidance`. `RequestResponseForm.tsx`/
  `ResponseDetailForm.tsx` are the only two callers that pass one, via a
  new `calendarReminderSummaryText()` in each — reuses the exact same
  `reminderDisabled`/`dayOfDisabled`/`overdueReminderDisabled`/
  `minutesBeforeDisabled` flags `reminderBanner()`'s own checkboxes already
  compute, so a reminder that's ineligible, already sent, or moot (Done,
  or on `ResponseDetailForm.tsx`, Archived) is correctly left out rather
  than falsely promised — this reports what will actually still happen,
  not just which boxes are currently checked. Returns `undefined` (so the
  dialog renders nothing extra) when nothing is actually still scheduled.
  Singular/plural-aware, matching `email.ts`'s own `changedFieldsSentence()`
  convention: "This Request already has a reminder scheduled: Day before.
  It's separate from any calendar alarm you add below." / "...has these
  reminders scheduled: Day before, Day of. They're separate...". Built as
  one complete template-literal string, never JSX text interleaved with
  `{expressions}`, per this file's own established SWC-whitespace-bug
  mitigation (2026-09-02/09-03, reconfirmed 2026-11-07/11). **Not extended
  to `CreateTodoForm.tsx`/`TodoDetailForm.tsx`** — on a ToDo the person
  adding the calendar entry is the same person who set its own Reminders
  moments earlier on the same screen, with no separate "requestor" to
  genuinely be surprised. `npx tsc --noEmit`/`npm run lint` both clean. No
  mockup — this dialog has never had one.
- **About screen's "Send Feedback" now opens the same real Feedback dialog
  the Private Tester chip already offers, instead of a bare `mailto:` link
  (2026-11-20), no migration.** Jim: "The same Feedback dialog should be
  presented in the About screen as is provided under the Private Tester
  chip, Feedback." `AboutForm.tsx` previously only had a plain `<a
  href="mailto:...">` — now a real button calling a new, duplicated
  `openFeedbackDialog()`/`handleSendFeedback()` pair (same per-file
  convention this codebase already uses for `MicIcon()` and other small
  shared pieces, rather than extracting a shared component), sending
  through the same `/api/feedback/send` route (forwarded-JWT, Subject
  dropdown, Dialog-style voice dictation via `useSpeechDictation`) built
  for MainScreen.tsx's own dialog (2026-10-21) — identical wording,
  identical `.scrim`/`.modal` markup. The plain "or email
  feedback@wouldyouplease.com" fallback text stays, in case a tester has
  no session for the dialog's own forwarded-JWT send to work with. `npx
  tsc --noEmit`/`npm run lint` both clean. No mockup — neither screen's
  own Feedback control has ever had one.
- **Create Request: "Day of" and "Minutes before" Reminder checkboxes no
  longer require a Contact — real bug, fixed (2026-11-20),
  `CreateRequestForm.tsx`, no migration.** Jim: "the Minutes Before
  setting is not allowed after a Date and a Time are entered unless the
  Contact is selected. The presence of a selected Contact should only be
  verified upon a Send (which it is)... The Day Before and Day After are
  allowed to be set if only a Date is entered, but the Day Of also
  requires a Contact name selection - which it should not." Confirmed via
  `validate()` (already required before Send regardless) that gating
  either checkbox on Contact too was pure redundancy with no real
  benefit — `dayOfPrereqsMissing` dropped its `|| !selectedContact` clause
  (now just `form.dueDate.trim() === ''`) and
  `minutesBeforePrereqsMissing` dropped the same clause (now
  `dueDate.trim() === '' || dueTime.trim() === ''`), matching "Day
  before"/"Day after"'s own existing Contact-independent gating. Both
  tooltips reworded to drop "select Contact and" accordingly. `npx tsc
  --noEmit`/`npm run lint` both clean. No mockup — this feature family has
  none.
- **ToDo Detail's Due Date now shows red/bold when overdue, matching
  Request Detail — real gap, closed (2026-11-20), `TodoDetailForm.tsx`, no
  migration.** Jim, with a paired screenshot of Request Detail (red/bold
  Due Date) beside ToDo Detail (plain): "If past the Due Date on a ToDo,
  it should in ToDo Detail show the Due Date as red and bolded - which is
  done for Requests." `RequestDetailForm.tsx`'s own `isOverdue` (2026-08-22,
  `.finput.overdue-date` CSS already shared in `app/globals.css`) was
  simply never ported to this screen when `DateTimeField.tsx` unified both
  files' Due/Done Date+Time markup (2026-10-08) — `dateClassExtra` already
  exists on the shared component for exactly this purpose, just unused
  here. Added the identical calendar-date-only comparison (`archivedAt ===
  null && form.doneDate.trim() === '' && form.dueDate.trim() !== '' &&
  form.dueDate < todayISODate()` — this file's own existing `todayISODate()`
  helper is byte-identical to Request Detail's `todayIso()`) and passed
  `dateClassExtra={isOverdue ? 'overdue-date' : ''}` to the Due Date
  `DateTimeField` call, matching Request Detail's own call exactly. Done
  Date is unaffected, same as Request Detail. `npx tsc --noEmit`/`npm run
  lint` both clean. No mockup — this fix has none, same as Request Detail's
  own 2026-08-22 original.
- **"Private Tester"/"Private Testing" renamed "Pre-Release Tester"/
  "Pre-Release Testing" throughout the app's user-facing text and outbound
  email; LandingPage's gating dialog rebuilt from a blocking "email us"
  dead end into a real Continue-to-signup prompt (2026-11-21), no
  migration.** Jim turned on TestFlight's public link ("I turned on the
  public TestFlight link... please modify our wording throughout the app
  from 'Private Tester' to 'Pre-Release Tester' - and modify wording during
  sign-up to match the new approach of public access to 'Pre-Release
  Tester' status") and pasted his own mockup of a "Pre-Release Testing"
  dialog with an iPhone/Android/Windows platform picker before Continue,
  asking for a review ("maybe it would be better to not require a platform
  selection... haven't thought it all the way through... Your thoughts?").
  Scoped the rename to what a user (or a tester reading an email) actually
  sees — JSX render text, dialog titles, aria-labelled headings, the
  Privacy Policy, and the trial-closing-notice email template — rather than
  every dated, historical code comment that narrates a past decision using
  "Private Tester" as the name current at the time; rewriting those would
  misrepresent what was actually said/built then, the same reasoning this
  file's own entries are never rewritten after the fact. Files touched:
  `AboutForm.tsx` (heading, explanatory paragraph, "You're a ... Tester,"
  Feedback dialog title), `MainScreen.tsx` (Housekeeping chip, "Add ...
  Tester"/"... Testing Close" row titles, Feedback dialog title + subnote),
  `AdminAddTesterForm.tsx`/`AdminTrialCloseForm.tsx` (band titles, the
  Admin screens' own explanatory/result text), `CreateFreeAccountForm.tsx`
  (the dormant trial-notice banner), `SubscriptionPanels.tsx` (the
  Pre-Release Tester box's explanatory text, the dormant free-trial status
  line/paragraph), `login/page.tsx` (the gated-signup screen's title/body —
  effectively a dead path now that the signup gate is permanently off, but
  renamed in case it's ever re-enabled), `privacy/page.tsx` (two real
  policy sentences), `email.ts` (the trial-closing-notice subject/HTML/
  text), `TesterChecklistForm.tsx` (a checklist item's own visible text),
  and `app/android/page.tsx` ("the direct install file for ... testers").
  **AboutForm's own "Pre-Release Testing" paragraph was also corrected for
  accuracy while in there, not just renamed** — its old text ("every
  available feature is open to you... Private Testers will be given 30
  days' notice") described the migration-098 auto-subscriber-trial-grant
  mechanism, which migration 099 reverted the same day it shipped
  (2026-11-16); current reality is that a new Free Account is automatically
  enrolled as a Pre-Release Tester (migration 100's `tier_toggle_allowlist`/
  `beta_allowlist`) but stays on Free tier until the account itself flips
  "Subscribed? (testing only)" — rewritten to say that instead of repeating
  a now-false claim.
  **LandingPage.tsx's own "Private Testing" dialog got a real behavior
  change, not just new words** — its premise (migration 015's invite-only
  gate: "send an email to request access") stopped being true the moment
  signup opened permanently (2026-11-17) and auto-enrollment shipped
  (migration 100, 2026-11-17) — there was nothing left to request, yet the
  dialog still dead-ended at a mailto link with only a Close button. Now a
  plain heads-up ("Anyone can join — continue below...") with a real
  **Continue** action (`<Link href="/login?intent=signup">`, styled `.btn`)
  alongside **Cancel** (`.btn-secondary`), plus the existing "Already a
  Pre-Release Tester? Sign In" link, unchanged in mechanism. **Jim's own
  platform-picker mockup was not built** — flagged back as an open
  recommendation in the dialog's own new header comment and in chat rather
  than assumed: skip the picker, auto-detect the visitor's platform (this
  app's own `isIOSDevice()`/`isAndroidDevice()`/etc. in
  `app/src/lib/platform.ts` already exist for this) and show one
  platform-appropriate link by default with small text fallbacks for the
  other two, rather than adding a selection step and the risk of someone
  picking the wrong one for their own device. `npx tsc --noEmit`/`npm run
  lint` both clean. No mockup file updated — none of this feature's
  surfaces have one beyond Jim's own pasted screenshots.
- **Pre-Release Testing dialog's Continue is now platform-aware, same-day
  follow-up (2026-11-21) — auto-detect built, no separate "TestFlight
  prerequisite" email built.** Jim confirmed the recommendation above
  ("The auto-detect is a better strategy") and asked a follow-up: "Should
  we send an email to Apple users which steps them through the TestFlight
  installation prerequisite?" `LandingPage.tsx` gained `detectedPlatform`
  (`isIOSDevice()`/`isAndroidDevice()`, `app/src/lib/platform.ts`,
  microtask-deferred in a mount effect — same pattern `MainScreen.tsx`'s
  own `installGuidance` already uses) and both the dialog's body text and
  its Continue action now branch on it: **iOS** opens the real public
  TestFlight join link (`TESTFLIGHT_PUBLIC_LINK`, a new constant —
  `https://testflight.apple.com/join/k3pMpXd3`, the same link Jim turned
  on this conversation) in a new tab, rather than the web sign-up — the
  whole point of this batch was driving real TestFlight installs, not web
  signups; **Android** goes to the existing `/android` direct-APK
  instructions page instead; **desktop/unrecognized** keeps the original
  `/login?intent=signup`, since there's no separate native app for that
  case. Recommended against a dedicated prerequisite email and explained
  why rather than building it: Apple's own public join link already
  detects whether TestFlight is installed and walks a visitor through
  installing it (redirect to the App Store, then back into TestFlight)
  with zero help needed from this app; an email would only re-explain that
  before the link is even tapped. The one sentence actually worth saying —
  you'll need the free TestFlight app first — is said inline, in the
  iOS branch of the dialog's own body text, at the moment it's relevant,
  matching the precedent `/android`'s own two-step instructions already
  set (explain the prerequisite on the page itself, not in a separate
  message). Noted that a one-off recruiting email to specific people Jim
  reaches out to directly is a different, legitimate use case — but that's
  a template he'd send himself, not an app feature. `npx tsc --noEmit`/
  `npm run lint` both clean. No mockup file updated.
- **One-time Welcome dialog for a brand-new Pre-Release Tester, plus a
  re-view link on the About screen — new shared `WelcomeDialog.tsx`
  (2026-11-21), no migration.** Jim: "We should have a one-time Welcome
  dialog that thanks the tester for being part of the Pre-Release Testers
  community, encourges feedback by email (directs them to Housekeeping,
  Pre-Release Testers, Feedback), and suggests that they create a Request
  and send it to themselves - so they can see how the application is seen
  by others," then, mid-build: "Maybe add a button or underlined link on
  the About screen to 'See the Would You Please app Welcome message.'"
  **"One-time" needed no new column or flag** — `CreateFreeAccountForm.tsx`
  is itself already only ever reached once per account
  (`profiles.display_name` still null, the existing `/auth/callback`
  routing rule, see that file's own header comment), so showing the dialog
  right after a successful Save there is already guaranteed one-time with
  nothing new to track. Its old `router.push('/')` on save success became
  `setWelcomeDialogOpen(true)` instead, with the dialog's own "Go to Main
  Screen" button carrying that same navigation forward.
  New `app/components/WelcomeDialog.tsx` (title, copy, and a "Create a
  Request" button that routes to `/requests/new`) is shared between
  `CreateFreeAccountForm.tsx` and `AboutForm.tsx` rather than duplicated —
  a deliberate exception to this codebase's usual per-file-duplication
  convention, same reasoning `AttachmentsPanel.tsx`/`RepeatControl.tsx`
  already established: identical content reused by two genuinely different
  screens. Only `dismissLabel`/`onDismiss` are each caller's own, since the
  two screens want different things from dismissing it — continue on to
  Main Screen (Create Free Account, first-run) vs. just close and stay put
  (About, a revisit). `AboutForm.tsx` gained a new `.linkbtn` ("See the
  Would You Please app Welcome message") under its own Pre-Release Testing
  section, same underlined-link-button component `RepeatControl.tsx`/
  `DateTimeField.tsx` already use, rendered as a standalone element with no
  wrapping `<p>` (`DateTimeField.tsx`'s own "+ Add Time" link is the
  existing precedent that this needs no extra markup). **Placement bug
  caught and fixed before shipping**: the dialog's `<WelcomeDialog>` must
  render inside `.app`, not after it closes — `.scrim`/`.modal` are
  `position: absolute` and `.app` (not `.frame-none`) is this app's one
  positioned ancestor (`globals.css`, the 2026-08-06 Add Category modal
  comment) — a first draft placed it as a sibling after `.app` in
  `CreateFreeAccountForm.tsx`, which would have anchored it wrong (the
  exact class of bug `LandingPage.tsx`'s own 2026-11-10 "modal off-screen"
  fix was about, there because that page has no `.app` ancestor at all);
  caught by checking globals.css directly rather than assuming, moved
  inside `.app` before shipping. `npx tsc --noEmit`/`npm run lint` both
  clean. No mockup — neither screen's own static HTML has this.
- **Pre-Release Testing dialog's Continue button fixed to white text
  (2026-11-22), `landing.css`.** Jim, from a screenshot: Continue read dark
  navy on its own blue background instead of white — Cancel (a `.btn-
  secondary` `<button>`) looked correct right beside it. Root cause:
  Continue is a `<Link>`/`<a>` styled with the plain, shared `.btn` class
  (the dialog reuses `globals.css`'s app-wide modal button, not one of this
  page's own `.btn-tint`/`.btn-white` variants), and `landing.css`'s own
  `.wyp-landing a { color: inherit; }` has higher CSS specificity (one
  class + one element) than `.btn`'s `color: #fff` (one class alone) — so
  it inherited the modal's dark ink text instead. New
  `.wyp-landing .modal .btn { color: #fff; }` override, placed right next
  to the existing `.wyp-landing .modal` positioning override this same
  dialog already needed (2026-08-28). `npx tsc --noEmit`/`npm run lint`
  both clean (CSS-only change). No mockup.
- **Real, structural bug found and fixed: signing in with the numeric code
  skipped Create Free Account (and the new Welcome dialog) entirely, for
  any account — `app/page.tsx` (2026-11-22), no migration.** Surfaced
  chasing the hotmail Welcome-dialog report: Jim reset
  `profiles.display_name` to null for `jimgillon@hotmail.com`, confirmed it
  via a direct SQL query, then signed in fresh in a new incognito window
  and landed straight on Main Screen again — with the row still showing
  `display_name` null afterward, ruling out "the account already had a
  profile" as the explanation this time. Traced it to a real design gap,
  not a one-off: `app/auth/callback/page.tsx` is the *only* place that ever
  checked `profiles.display_name` before deciding `/` vs `/account/new` —
  but that route is only ever reached by the emailed magic-link flow (its
  `emailRedirectTo` target). The numeric-code flow
  (`app/login/page.tsx`'s `handleVerifyCode`, built 2026-09-29 for the iOS-
  standalone-icon case but usable from any browser, including a plain
  desktop incognito window) calls `router.replace('/')` directly, never
  touching `/auth/callback` at all — and `app/page.tsx` itself only ever
  asked "is there a valid session," never "is this profile actually
  complete," so any authenticated session rendered `MainScreen`
  unconditionally. The same hole also covered the cross-tab
  `onAuthStateChange` broadcast (2026-08-18, an already-open `/` tab
  picking up a session established elsewhere) and `app/login/page.tsx`'s
  own "someone already signed in has no business on this screen" redirect
  — every path that could land a session on `/` shared the identical gap.
  **This means any real Pre-Release Tester who signed in with the code
  instead of the link has been landing on a blank Main Screen with no
  name, no time zone, and no Welcome dialog ever shown** — not limited to
  this one test account.
  Fixed by moving the profile-completeness check into `app/page.tsx`
  itself — the one screen that actually decides whether to render
  `MainScreen` — rather than patching every individual call site that
  might ever do `router.replace('/')`. New `resolveAuthedState(userId)`
  (inside the existing session-check effect) runs once a session is found,
  by either the initial `checkSession()` loop or the `onAuthStateChange`
  subscription, and redirects to `/account/new` via `router.replace()`
  whenever `profiles.display_name` is still null, instead of ever setting
  `status('authed')` for an incomplete profile. `app/auth/callback/page.tsx`
  is unchanged — it already does the right thing for the one flow that
  reaches it; this is a second, independent enforcement of the same rule
  at the one place every flow actually converges. `npx tsc --noEmit`/`npm
  run lint` both clean. No mockup — this is routing logic, not a screen.
  **Not yet confirmed fixed live** — Jim can retest with
  `jimgillon@hotmail.com` (already confirmed `display_name` null, no
  further SQL needed) once this deploys; should now land on Create Free
  Account and, on Save, the Welcome dialog.
- **`app/page.tsx` routing fix confirmed live, and a diagnostic query
  confirmed no real tester was ever actually affected (2026-11-22).** Jim
  retested with `jimgillon@hotmail.com` and this time got the Create Free
  Account form (not skipped) and saw the Welcome dialog on Save. A
  follow-up query (`select ... from auth.users u join public.profiles p on
  p.id = u.id where p.display_name is null`) across every account came
  back with exactly one row — that same hotmail test account — confirming
  this bug, while real, had not yet actually hit any genuine Pre-Release
  Tester before the fix shipped.
- **Welcome dialog's first-shown trigger moved from Create Free Account to
  Main Screen's own first load — migration 102, confirmed run by Jim,
  2026-11-22.** Jim, after testing the dialog himself and admitting
  he dismissed it with "Go to Main Screen" without reading it carefully:
  "it seems more natural to add it in the app for the 1st time it is
  opened - since it is then part of the app instead of part of the
  installation. I realize that may require a migration." Right — shown as
  the last step of Create Free Account, it read as one more step of
  account *setup* rather than a real welcome to the app, and (by his own
  admission) got clicked straight through. It does need a migration: Create
  Free Account's own guaranteed-one-time property (only reached while
  `profiles.display_name` is null) is what let the original placement skip
  a dedicated flag entirely — that stops working once the trigger point is
  Main Screen, which is visited forever after sign-in.
  New `profiles.welcome_dialog_shown_at timestamptz` (nullable, no
  default — same "null means not yet" idiom every other one-time/
  idempotency column in this schema already uses, e.g.
  `trial_subscriber_granted_at`/`reminder_sent_at`, rather than a plain
  boolean that would throw away *when* it first happened). `MainScreen.tsx`'s
  existing `loadPrefs()` effect (the same one-time round trip that already
  reads `main_chip_prefs`/`tier`/`is_admin`/etc. on mount) now also selects
  this column, opens the dialog when it's null, and immediately writes the
  current timestamp back — fire-and-forget, same posture `ad_events`' own
  impression logging already uses — so a person who closes the tab before
  ever dismissing the dialog still can't see it twice. `CreateFreeAccountForm.tsx`
  reverted to its original plain `router.push('/')` on Save, with the
  `WelcomeDialog` import/state/JSX removed entirely — its own header
  comment now points to `MainScreen.tsx` for the real mechanism.
  `WelcomeDialog.tsx` itself needed no interface change at all — both call
  sites (the new `MainScreen.tsx` one, dismiss label "Got it," and the
  existing `AboutForm.tsx` re-view link, dismiss label "Close") already
  only ever differed in `dismissLabel`/`onDismiss`, confirming the shared-
  component design from the day before was the right call. `npx tsc
  --noEmit`/`npm run lint` both clean. No mockup — this dialog has none.

- **Four small fixes from real-device screenshots (2026-11-25), no
  migration.** (1) An overdue Due Date (not Done, date passed) on Response
  Detail and Request Response now shows red/bold, matching Request Detail
  and ToDo Detail -- the `Due:` metarow's date+time is wrapped in a span
  using the existing `.overdue-date` rule, widened to also match
  `.mval .overdue-date`. (2) The "Minutes before" Reminder checkbox on
  ToDo Detail and Create ToDo is now hidden entirely (not just greyed)
  until the ToDo actually has a Due Time. (3) ToDos' sortable Category column
  heading on Main Screen and Archive reads "Ctgry" only on a narrow screen
  (max-width 440px) and only while Priority is the active sort -- on
  Android Priority's pill pushed "Category" into "Created." Everywhere else
  it stays "Category" (ColSort's new `shortLabel` prop + `.lbl-full`/
  `.lbl-short` CSS). Print headings unchanged. (4) The Add/Edit Repeat dialog
  sat too high on Android: new `.repeat-modal` (`globals.css`) centers it
  at 50% with a safe-area-aware max-height and internal scroll, applied in
  `RepeatControl.tsx`. `npx tsc --noEmit`/`npm run lint` clean.
- **Admin > Add Pre-Release Tester removed, with its pending-provisioning
  machinery — migration 106, confirmed run by Jim (2026-11-25).** Step 1
  showed three never-signed-in queued rows (Matt Kavanaugh, two Eric
  Gillon entries, one a typo'd `.comcom`) — their pre-filled names were
  dropped; Create Free Account will ask if they ever sign up.
  Jim: "does it have any use now?" -> "yes, go ahead and remove it." Open
  signup plus `handle_new_user()`'s automatic allowlist grants (migration
  100) left it only pre-filling a name/time zone that Create Free Account
  already asks for. Removed `AdminAddTesterForm.tsx`, `/admin/testers/new`,
  the Admin Housekeeping row (`MainScreen.tsx`), cron/tick's Phase F
  (`provision_pending_testers()` call + `testersProvisioned` count),
  `docs/add-tester.mjs`, `docs/delete-tester.mjs`, and
  `docs/add-private-tester.sql`; `docs/tester-management-snippets.sql`
  trimmed to the snippets that still apply. Migration 106 drops
  `admin_add_private_tester()`, `provision_pending_testers()`, and
  `pending_tester_setup` — deploy the app change first so the hourly cron
  stops calling the dropped function. Same session: orphan
  `beta_allowlist`/`tier_toggle_allowlist` rows (emails with no account)
  were deleted by Jim directly, and `jimgillon@hotmail.com` re-added to
  both after an earlier tester removal had dropped it from the Beta
  cohort. `npx tsc --noEmit`/`npm run lint` clean.
- **Tester Checklist is now fully automatic — no manual checkboxes
  (2026-11-27), no migration.** Jim: "we keep track of what features you
  have used and mark them accordingly... show the checkboxes for the 17
  features checked or unchecked as appropriate but as disabled
  checkboxes." Every row in `TesterChecklistForm.tsx` is now a disabled,
  read-only checkbox. Real gap closed along the way: migration 104 had
  been logging all 13 `TrackedFeature` values since 2026-11-23, but
  `FEATURE_ITEM_ID` only ever mapped `dialog_entry`, so the other 12 never
  auto-checked — now all 13 are mapped. The four rows with no
  `feature_usage` counterpart use device-local localStorage markers
  instead (Jim: "the usage information can stay in their browser"), via
  new `markLocalChecklistUsage()`/`readLocalChecklistMarks()` in
  `featureUsage.ts` (key `wyp.checklistLocalMarks`): `feedback_sent` (a
  successful Feedback send from MainScreen.tsx or AboutForm.tsx — checks
  all three "How to report something" rows), `tier_toggled` (a
  successful Free/Subscriber testing switch in either direction,
  AccountForm.tsx/SubscriptionForm.tsx), and `link_opened_app` (the
  Android-only "Confirm links open the app" row, set in PWAProvider.tsx's
  `appUrlOpen` listener). The old manual-checkmark key
  (`wyp.testerChecklistChecked`) is no longer read, since a hand-ticked
  box can't be told apart from real use. Wording, Jim's own: the
  per-platform intro sentences are gone, replaced by one paragraph ("Work
  through this at your own pace. To make this really easy, we keep track
  of what features you have used and mark them accordingly..."); the title
  still names the platform. "Respond to a Request" became "Respond to a
  Request you send to yourself" ("Find it under Received and mark it
  Done. This provides you with a full view of the whole Request/Response
  process."). The stale Free vs. Subscriber detail (claimed accounts start
  as Subscriber, pointed at a "Subscribed?" checkbox) now points at
  Account Options → Account Status's testing-only switch, and the
  "Subscribe won't charge you" quirk now explains Stripe test mode and the
  4242 4242 4242 4242 test card (the other card values can be made up).
  `npx tsc --noEmit`/`npm run lint` clean.
- **Help gains a Features Usage Checklist and a normal-user Feedback dialog;
  both checklists get a Subscriber Features section and tier-aware progress
  (2026-11-28), no migration.** Jim's own doc ("Add a new version of the
  checklist and a new version of Feedback"). New `/help/features-checklist`
  renders `TesterChecklistForm.tsx` with `variant="user"`: Jim's own intro,
  title "Features Usage Checklist", no Compare Free vs. Subscriber / Android
  link row / Known quirks / Pre-Release feedback steps, plus one "Send
  Feedback" row (checked by the same `feedback_sent` local mark). In both
  variants Voice Dictation, Receipt Confirmation and Request Texting moved to
  a new bottom "Subscriber Features" group, dropped "Try," and are left out
  of a Free account's count (with a "See Subscription Features" link); the
  progress line reads "Progress for a Free Account:"/"Progress for a
  Subscriber:" from `profiles.tier` -- user list 11/14, tester list 14/17
  (15/18 on Android). Tester intro reworded to Jim's text ("...A version of
  this is provided to normal users under Help."). `MainScreen.tsx`'s single
  Feedback dialog now has a `feedbackMode` (`tester`/`user`): Help ->
  Feedback opens the user flavor (title "Feedback," Jim's intro, Subjects
  Comment/Suggestion/Problem/Other defaulting to Comment, placeholder "Your
  feedback..."). The tester dialog's intro (MainScreen and AboutForm) now
  ends "...a Feedback version is available for normal users under Help."
  `/api/feedback/send` accepts a `source` and validates each source's own
  Subject list; email subjects read "WYP Feedback:" vs. "WYP Tester
  Feedback:". `useFeedbackImages.ts`: Windows hint now "...so you can click
  in the message text area and then just paste it (Ctrl+V)," and the button
  there reads "Attach from file" (new `attachLabel`); the Mac hint was
  corrected from Cmd+Shift+4 (saves a file) to Cmd+Ctrl+Shift+4 (copies to
  the clipboard). `npx tsc --noEmit`/`npm run lint` clean.
- **Done late shows red app-wide (2026-11-28), no migration.** Jim: "The
  Done Date when later than the Due Date should show as red text throughout
  the app (including printed reports)." Previously only Main Screen's
  Sent/Received rows did this (`.row.done .dn.late`). New shared
  `app/src/lib/lateDone.ts` (`isDoneLate(due, done)`, calendar-date only,
  same as Overdue) now drives: Main Screen ToDo rows; Archive Sent/Received/
  ToDo rows; the Done Date field (`dateClassExtra='overdue-date'`) on
  Request Detail, Response Detail, Request Response, ToDo Detail, and Create
  ToDo; and every print report's Done column (Main Screen x3, Archive,
  Request/Response/ToDo Detail single-item prints) via a new
  `.prow .pdn.late` rule (a Done Time printed inside it inherits the red).
  ToDos only flag when Due/Done Dates are shown (`todo_dates_enabled`).
  Calendar View left unchanged (it colors whole events). `npx tsc
  --noEmit`/`npm run lint` clean.
- **Checklist: unchecked feature titles in brand blue; screenshot note
  (2026-11-28), no migration.** Jim: color each unchecked item's title the
  same blue as the "Features worth trying" heading. `TesterChecklistForm.tsx`
  (both the tester and Features Usage variants) sets `color:
  var(--brand-blue)` on an unchecked title in the features group, and in
  the Subscriber Features group only for a Subscriber (a Free account's
  Subscriber items stay plain); a used item reverts to normal ink. The
  tester list's "Say what happened and what you expected" detail gained "Up
  to 3 screenshots can be attached." The Features Usage Checklist's own
  "Send Feedback" row got the same sentence (same day). `npx tsc --noEmit`/`npm
  run lint` clean.
- **Create Request and Create ToDo: Reminders/Repeat grey-out rules made
  identical, with inline explanations (2026-11-30), no migration.** Jim's
  own mockup. Add Repeat's disabled reason shortened to "(Due Date must be
  selected.)" on both screens. "Day after" now greys out until a Due Date
  is entered (it was always enabled on Create Request). "(Due Date must be
  selected.)" shows beside the "Reminders until Done" heading while Due
  Date is empty (new `.reminderbanner-hint`, `globals.css`). "Minutes
  before" is always shown on both screens, greyed with "(Due Time must be
  selected.)" until a Due Time is entered, and enables on Due Time alone
  even before a Due Date -- Create Request's Send already requires a Due
  Date; Create ToDo's `validate()` now refuses Save with "Please select a
  Due Date for the Minutes-before Reminder." in that case (Due Date is
  optional on a ToDo). On Create ToDo this supersedes the 2026-11-25
  hide-until-Due-Time rule; it also stays greyed while the ToDo Time option
  is off. Both hints clear as soon as the Due Date/Due Time is entered.
  Request Detail/ToDo Detail unchanged. `npx tsc --noEmit`/`npm run lint`
  clean.
- **California sales tax via Stripe Tax, added on top of the price —
  migration 107 confirmed run by Jim, 2026-12-01.** California SB 122 makes
  SaaS taxable for subscription periods paid on or after 2027-01-01; as a
  California company WYP likely collects from its first California customer
  (Jim to confirm with his accountant). Jim's decisions: tax is added on top
  ($39 + tax), and Stripe Tax calculates and charges it. `create-checkout-
  session/route.ts` sets `automatic_tax: { enabled: true }`, collects the
  billing address, and saves it to the Stripe Customer
  (`customer_update`), so renewals are taxed too. `webhook/route.ts` writes
  the Checkout billing country/ZIP to new `profiles.billing_country`/
  `billing_postal_code`/`billing_location_updated_at` (migration 107 — no
  `authenticated` grant, webhook-only, same posture as migration 088's
  Stripe columns, so nobody can edit their location to avoid tax) and
  records the tax amount in `stripe_billing_audit`. `docs/stripe-setup.mjs`
  marks all four prices `tax_behavior: 'exclusive'` (re-run once to convert
  existing prices — Stripe allows that change once per price) and, in test
  mode only, sets the product tax code to SaaS personal use
  (`txcd_10103000`), since Jim couldn't find that setting in the sandbox
  Dashboard. Jim's Dashboard setup: live has Stripe Tax on, SaaS default
  code, tax added on top, California registration starting 2027-01-01;
  sandbox has a California registration starting now. The script has been
  re-run against the sandbox. `SubscriptionPanels.tsx`'s Subscription Cost
  text now ends "Prices do not include sales tax, which is added at
  checkout where applicable." **Not done, open for Jim**: subscriptions
  created before this aren't taxed until the person signs up again.
  `npx tsc --noEmit`/`npm run lint` clean. **Same-day follow-up**: the
  Annual storage-increase and Monthly-to-Annual upgrade confirm dialogs
  now show the real tax — `preview-storage-update`/`preview-upgrade-to-
  annual` routes pass `automatic_tax` to `invoices.createPreview` (only
  when the subscription itself has it on, since an older one has no saved
  address and the preview would fail) and return `taxAmount` from
  `total_taxes`; the dialogs add "including $X sales tax" when it's above
  zero. The renewal figures in those dialogs stay pre-tax. The landing page,
  its mockup and the one-pager gained the same "Prices do not include sales
  tax..." sentence after the month-to-month line.
- **Profile screen — new (2026-12-01), no migration; push notifications
  planned.** Jim asked whether WYP can honor Android/iPhone notification
  settings (it sends no push yet; once it does, the phone applies them
  automatically) and for a Profile screen. New `docs/WYP_Notifications_
  Plan.md` covers push: categories (Reminders, Overdue, Request Activity,
  New Requests, Daily Summaries, Account), notification content (title =
  what's due and when, subtitle = whose item, body = the Description,
  tap opens the item), lock-screen privacy, detecting notifications turned
  off (the app reports its state on open; the server falls back to email),
  and a technical outline (`device_tokens` table, `profiles.notify_via`/
  `push_scope`). Jim's decisions: push is free; App notifications come as
  "Reminders" (Overdue included) or "All"; **no Text option for the
  account holder** (Twilio cost/campaign update not worth it while push
  covers Reminders — Request Texting to Contacts is unaffected); build
  starts with Profile. Mockup `design/screens/WYP_profile_palette1.html`
  (approved; its "Reach me by" section, proposed §6.50 `.fsection`/
  `.subchoice`/`.sublabel`, is shown only in the installed app and waits
  for push). Built: `app/components/ProfileForm.tsx` + `/account/profile`
  (`RequireAuth`) — read-only Email, First/Last/Display Name, Time Zone
  (Add Contact's lookup and footer-hiding), dirty-check Save (disabled
  until a change) with Close/Cancel, UPDATE with `.select('id')` to catch
  zero rows, `router.back()` on success. Reached from a new Housekeeping
  Tasks row ("Profile — your name and time zone," after Private
  Categories) and a "Your name and time zone are on your Profile." link at
  the top of Account Options. `npx tsc --noEmit`/`npm run lint` clean.
  **Same-day follow-up**: Create Free Account's unused optional Phone field
  and Notify Me By chips (Email / locked Text) removed from
  `CreateFreeAccountForm.tsx`; it no longer reads or writes
  `profiles.phone`/`notify_by` (columns left in place). Removed from its
  mockup, `WYP_create_free_account_palette1.html`, too (the now-unused
  `.phone-row`/`.ccode`/chip CSS left in its `<style>`).
- **Push notifications, step 2: ToDo Reminders and Overdue — migration 108
  confirmed run by Jim, 2026-12-01.** Full write-up in the "Push, as built"
  section of `docs/WYP_Notifications_Plan.md`. `@capacitor/push-notifications`
  8.1.3 added; Android `POST_NOTIFICATIONS` permission (Firebase Gradle
  plugin activates once `android/app/google-services.json` exists); iPhone
  `aps-environment` entitlement (`development`; Xcode re-signs for
  distribution), AppDelegate forwards the device token, plugin registered
  explicitly in `MainViewController.swift` like `CAPBrowserPlugin`
  (module is `PushNotificationsPlugin`, product `CapacitorPushNotifications`),
  package hand-linked in `project.pbxproj` (`CC1111…`/`CC2222…`/`CC3333…`
  ids). `capacitor.config.ts` shows notifications in the foreground on
  iPhone. Migration 108: `device_tokens` (owner select/delete; writes only
  via `register_device_token()`, which reassigns a token to the caller on a
  shared phone, and `unregister_device_token()`), plus
  `profiles.notify_via` (email/push) and `push_scope` (reminders/all).
  `app/src/lib/pushNotifications.ts` (client): six Android channels,
  register + report permission on launch/foreground/`SIGNED_IN`
  (`PWAProvider.tsx`), tap opens `data.path`, Log Out unregisters first
  (`MainScreen.tsx`). `app/src/lib/push.ts` (server): APNs over HTTP/2 with
  an ES256 .p8 JWT (production first, sandbox on `BadDeviceToken`,
  remembered in `apns_environment`) and FCM HTTP v1 with a service-account
  RS256 JWT — no new npm packages; only devices with permission `granted`
  seen in 14 days; dead tokens deleted; `wantsPush()` applies Reach me by
  and Reminders/All. `cron/tick` Phases A2/A2b/A3 and `cron/minutes-before`'s
  ToDo branch try push first ("Due tomorrow — MM/DD", "Due today", "Overdue
  — was due MM/DD", "Due at 2:00 PM"; subtitle "ToDo · Category"; body =
  Description to 180 chars), else email. Profile gains "Reminders and
  Notifications" (installed app only, new `.fsection`/`.sendrow.stacked`/
  `.subchoice`/`.sublabel` CSS, §6.50 PROPOSED): choosing App notifications
  asks permission first and stays Email if refused; "This device" line.
  Privacy Policy lists Apple/Google push. **Waiting on Jim**: Firebase
  project + `google-services.json` + `FCM_SERVICE_ACCOUNT_JSON`; APNs key →
  `APNS_KEY_P8`/`APNS_KEY_ID`/`APNS_TEAM_ID`; native rebuilds of both apps.
  **Not yet**: Requests sent to you, the other four categories, Mark Done.
  `npx tsc --noEmit`/`npm run lint` clean; native code not compiled here.
  **Confirmed working on Android (Jim's Galaxy S24+), same day** — two
  test ToDos produced notifications. Gotcha found while testing: the phone
  had both the real app and the Chrome web app (WebAPK, "downloaded from
  Chrome") installed, and the Chrome one never shows the notifications
  section; `adb shell dumpsys activity activities | grep topResumedActivity`
  tells them apart. **Confirmed working on iPhone too, same day** (Xcode
  Run build, so Apple's sandbox push service; push needs only Wi-Fi + an
  Apple ID, no phone number). Run `git pull`/`npm install` in Mac Terminal
  from the project folder before rebuilding in Xcode. **Profile wording and
  layout, same day (Jim)**: "Reach me by" → **"Send by"**, now a 12px
  `.sublabel` inside the blue panel left of the chips (new `.sendline`
  CSS); "App notifications" → **"Device Notification"**; "Notify me about"
  → **"Send Notifications for"**. Mockup and plan updated to match. Real
  bug fixed along the way: `.lockrow` (the explanatory line under a field)
  existed only in the mockups, never in `globals.css`, so those lines on
  Profile and Create Free Account rendered at full default size — added
  (12px, `--ink-soft`). Profile now shows the section with the error text if
  the permission check fails, instead of hiding it. **ToDo Detail follow-up,
  same day**: a ToDo that already has a Due/Done Time now shows it even with
  "Time — Show Due/Done Time" off (`timeShown = todoTimeEnabled ||
  storedHasTime`, `TodoDetailForm.tsx`) — the option governs adding a time,
  never hiding one already set, same rule as Repeat; previously the
  Reminder notification named a time the screen hid.
- **Delivery choices: Sending Messages / Overrides for Receiving Messages,
  Text for account holders — migration 109 confirmed run by Jim,
  2026-12-02; screens built, senders not yet switched.** Jim's own mockups
  (Profile, Contact Detail), refined over several rounds; full rules and
  build plan in `docs/WYP_Notifications_Plan.md` ("Delivery choices").
  Supersedes the 2026-12-01 "no Text for account holders" and Reminders/All
  decisions. Rules: a Contact has **Requests by** (`send_by`, unchanged
  name) and **Reminders by** (new `contacts.reminder_send_by`), Email/Text,
  pre-filled on Add Contact from Profile's **Sending Messages** defaults
  (`profiles.default_request_send_by`/`default_reminder_send_by`). Profile's
  **Overrides for Receiving Messages** (`receive_requests_by`/
  `receive_request_reminders_by`/`receive_todo_reminders_by`, null = "None"
  chip = sender's choice stands, email for ToDos) override the sender
  whenever the recipient has a WYP account, judged by the **recipient's own
  tier** — a deliberate exception to "rights come from the issuer": how you
  are reached is your own subscription's benefit. Text and Device
  Notification are Subscriber-only, except ToDo Reminders by Device
  Notification (free). No Device Notification as a sending choice (moot,
  since a WYP recipient's own override decides). A trigger silently refuses
  a *new* Subscriber-only choice from a Free account but never clears an
  existing one (lapsed settings return on resubscribe; send time falls back
  to email). Account holder's own number: `profiles.sms_phone` + consent
  columns, written only via `request_my_sms_confirmation()`; Profile shows
  Mobile Phone + a consent checkbox only once Text is chosen, Save calls new
  `/api/sms/confirm-own-phone` which texts "reply YES," and `sms/inbound`
  now also calls `confirm_profile_sms_by_phone()`/
  `set_profile_sms_opt_out_by_phone()`. Server-only
  `get_recipient_delivery(email)` (service_role) finds a Contact's account
  settings without exposing them to the sender. New
  `app/src/lib/delivery.ts` resolver (`planTodoReminderDelivery`,
  `planRequestDelivery`, `lookupRecipientDelivery`) — **not yet called by
  any sender**; until step 3, Profile also writes `notify_via` so ToDo push
  keeps working. Screens: Profile (First/Last Name on one row, the two
  sections, locked chips for Free), Add Contact/Contact Detail ("Send
  Messages to this Contact," two rows; first Text on either row opens the
  approval dialog), Contacts list (Text if either row is Text). New CSS:
  `.dlvrow`, `.sectnote`, `.textblock`; `.is-invalid` now also applies on
  `.ffloat`/`.phone-row`. **Jim to do**: confirm the Twilio campaign covers
  texts to account holders who opt in on Profile. `npx tsc --noEmit`/`npm
  run lint` clean; not yet tried in a browser. **Senders switched over,
  same day**: Initial Request (`send-request`), "UPDATED:" notice
  (`send-request-update`, previously email-only — now follows Requests by),
  manual Send Reminder (`send-reminder`), `cron/tick` Phases A1/A1b/B
  (Request) and A2/A2b/A3 (ToDo), and both branches of
  `cron/minutes-before` (the Request branch previously email-only) all call
  `planRequestDelivery`/`planTodoReminderDelivery` + `sendByPlan`
  (`delivery.ts`), with the existing email as the fallback. The
  user-triggered routes get a service-role client only for
  `get_recipient_delivery` and push (`getDeliveryServiceClient()`). Contact
  texting now also requires the sender to still be a Subscriber (lapsed =
  email). New SMS bodies in `sms.ts`: `minutes_before` kind,
  `buildUpdatedRequestSmsBody`, `buildTodoReminderSmsBody`. The cron no
  longer reads `notify_via`/`push_scope`; `wantsPush`/`contactSmsNumber` are
  now unused (left in place). **Wording, same day**: new "Receiving
  Messages Control" Subscriber feature and comparison row (Free: "Email
  (ToDo Reminders also by Device Notification)"; Subscriber: "Email, Text or
  Device Notification") in `SubscriptionPanels.tsx` plus the four
  hand-synced copies (landing mockup, `docs/WYP onepager.html`, Subscribe
  and About mockups); Request Texting now reads "Requests and Reminders."
  Privacy Policy gains a "How you want to be reached" data item and updated
  Twilio/push entries; four Help topics mention Profile delivery choices.
- **New Twilio A2P 10DLC campaign approved — covers Contact texting and
  account-holder texting from Profile (2026-12-02/03), no migration.** Only
  failed or suspended campaigns can be edited, so the migration-109 account-
  holder texting needed a whole new campaign. Approved 2026-12-02: Campaign
  SID `CM870ef4ed1f0001a273e4370d2c1fcc74`, use case Low Volume Mixed, on
  Messaging Service `MGa78418453f479a8aac05dc4f220b4b1b` (Brand "Would You
  Please"). That SID is not the one in `.env.local`, so it's a new Messaging
  Service: the phone number has to be moved into it, and
  `TWILIO_MESSAGING_SERVICE_SID` changed in Vercel (and `.env.local`), before
  the app sends on the new campaign. The new service also needs its own
  inbound webhook (`/api/sms/inbound`, POST). Twilio rejected the submission
  several times; each fix shipped to production:
  - **Opt-in proof, no screenshot upload**: new public
    `/textmessaging/demo/profile` (`ProfileTextDemoForm.tsx`, Server
    Component page, no auth/Suspense/Supabase, so a crawler sees the full
    form) replicating Profile's "Overrides for Receiving Messages" Text
    opt-in, consent box, confirmation text, and post-YES state. Saves
    nothing, sends nothing. Keep its wording in sync with `ProfileForm.tsx`
    and `api/sms/confirm-own-phone`.
  - **Legal pages**: `/privacy` retitled "Privacy Policy" (was "Terms and
    Privacy Policy"), names Would You Please, Inc., links to Terms, and adds
    "We do not sell or share your SMS opt-in data or personal information
    with third parties for marketing purposes." New `/terms`
    (`app/terms/page.tsx`, same layout/CSS as /privacy, effective
    2026-12-02) with an SMS Terms section (program name, frequency, "Message
    and data rates may apply," consent not a condition of purchase,
    STOP/START/YES/HELP, carrier liability). Both get `layout.tsx` tab
    titles. Not legal advice — a lawyer should review /terms.
  - **Consent wording**: Twilio read the Contact consent as consent to
    messages from "affiliates or other companies." `TextMessagingForm.tsx`,
    `TextMessagingDemoForm.tsx`, and the consent email (`email.ts`) now say
    the texts come from Would You Please itself, about Requests `<name>`
    sends through it, plus "Consent is not a condition of purchase."
  - **Call to action**: new landing-page section `#text-messages` ("Get your
    Requests and Reminders by text," `LandingPage.tsx`) describing the
    user-initiated Profile opt-in, with disclosures and Terms/Privacy links.
    Footer links split into Terms of Service and Privacy Policy.
  - **Landing page didn't scroll** — since 2026-11-16's
    `html, body { overflow: hidden }`. `.wyp-landing` now scrolls itself
    (`height: 100dvh; overflow-y: auto`); a mount effect jumps to the URL's
    `#hash` (the page renders client-side after the session check), and
    `#text-messages` has `scroll-margin-top` to clear the sticky header. A
    missing space in the CTA paragraph (SWC bug) fixed with string literals.
  - The campaign description had to fit 1,549 characters (Twilio counts line
    breaks; Word doesn't).
  Fallback if the new campaign ever has trouble with Contact texting: run
  two Messaging Services (old campaign for Contact texts, new for account
  holders) — needs a code change and a second env var; not built.
  **Switchover, 2026-12-03**: new number +1 925-393-0124. The old setup was
  retired the same day (only one other tester was texting): old number
  925-433-8625 released, and the two old campaigns deleted — CMbc5fab6b…
  (service …6dd8, "WYP Request Texting," Oct 19) and CM39233851… (service
  …63f1c, Oct 14). What remains in Twilio is campaign CM870ef4…, service
  …4b1b and 925-393-0124. A STOP reply to a text sent from the old number
  no longer reaches the app. `TWILIO_MESSAGING_SERVICE_SID` now points at …4b1b in
  Vercel; the app never reads `TWILIO_PHONE_NUMBER` (Twilio sends from the
  service's Sender Pool). The first two test texts failed with Twilio error
  21704 (number added to the wrong service) — confirmed by listing recent
  messages through Twilio's API with the `.env.local` credentials.
- **Moving an account to a new email address — migration 112, confirmed
  run by Jim, 2026-12-07.** Plan and decisions: `docs/WYP_Email_Change_Plan.md`
  (Secure email change OFF with a notice to the old address; past addresses
  keep matching new Requests until someone else takes the address; no
  account merging; no Admin view). New `account_past_emails` table (owner
  select only, written by a trigger on `auth.users` that records the old
  address on an email change, moves `beta_allowlist`/`tier_toggle_allowlist`
  rows, logs an `email_changed` event, and sets `released_at` when another
  account takes the address). `is_my_email(email, request_created_at)`
  replaces the four email-comparison shapes in the nine received-side
  functions, rewritten in place from their live definitions by a DO block.
  **Any new received-side function must call `is_my_email()`, not compare
  `auth.jwt() ->> 'email'` directly.** `account_id_for_email()` now backs
  `get_account_status_by_email()`/`get_recipient_delivery()`, so an old
  address still reaches the person. Admin's Received counts still use
  current addresses only. Send Email hook (`api/auth/send-email`) handles
  `email_action_type = 'email_change'` (code to `user.new_email`; which of
  `token`/`token_new` carries it is not yet confirmed by a real test — the
  route uses whichever is set). New `ChangeEmailDialog.tsx` (Profile →
  "Change" link, shown only when `account_past_emails` answers a read): new
  address → code → Done, with options to update the person's own Contacts
  and to tell other accounts that have them as a Contact (opt-in). New
  `/api/account/email-changed` ('finalize': Stripe customer email, one-time
  notice to the old address; 'apply': the two Done options; only acts on a
  change within the last day). Privacy Policy lists "Email addresses you
  used before." Not yet done: a Help mention. **Found while checking 112:
  migration 029 was never run**, so `get_received_print_detail()` didn't
  exist — Received print reports had no Dialog/Attachments, Response
  Detail's attachment count was always 0, and Advanced Search never
  matched Received Dialog text. Migration 113 (confirmed run by Jim,
  2026-12-07; Received print shows attachments again) creates it, using `is_my_email()`.
- **Email fallback for texts that fail after Twilio accepts them —
  migration 110, confirmed run by Jim, 2026-12-03.** The 21704
  failures above showed the gap: Twilio accepts a text, then fails it, and
  the app had already counted it sent, so nobody got anything. Every place
  that texts (send-request, send-request-update, send-reminder, cron/tick
  Phases A1/A1b/B/A2/A2b/A3, both cron/minutes-before branches) now builds
  its email first and passes it to `sendByPlan` as `fallbackEmail`. When
  Twilio accepts the text, `sendByPlan` stores that email in new
  `sms_fallback_emails` (service_role only, keyed by Message SID) and asks
  Twilio for status callbacks at new `/api/sms/status` (signature-verified
  like `/api/sms/inbound`; no Twilio console setting needed). Delivered →
  row deleted; failed/undelivered → row claimed with delete-returning (so a
  repeated callback can't double-send) and the email sent via new
  `app/src/lib/fallbackEmail.ts`; rows older than 7 days swept. The status
  route retries the lookup briefly, since an instant failure can report
  back before the row is stored. `sendSms` now returns Twilio's `sid` and
  takes an optional `statusCallback`. The account-holder confirmation text
  (`confirm-own-phone`) has no email alternative and is unchanged. Before
  migration 110 runs, the insert just logs a warning and texting works as
  before. Also added 2026-12-03: `[send-request]`/`[delivery]` log lines for
  each delivery decision and result.
- **Features band on Request Detail and ToDo Detail; Add to Calendar on
  Request Detail; Confirmation can be turned on after sending (2026-12-07),
  no migration.** Jim, with his own mockup: the Create screens' Features
  band (Time/Categories/Confirmation/Repeat/Reminders; Date/Time/Categories/
  Repeat/Reminders for ToDos) now also appears on both Detail screens. Each
  box opens checked if the account default is on OR the item already uses
  that feature (a stored time, category, repeat rule, any reminder on, a
  requested confirmation), so nothing set ever opens hidden. Unchecking
  one with a value opens a Keep/Clear dialog: Keep hides it and leaves the
  saved value alone; Clear removes it on Send/Save (ToDo Detail's new
  `timeCleared` flag makes Save write the emptied times even though Time is
  hidden; ToDo Date Clear keeps a Done ToDo Done). Unchecking Reminders with
  any on offers Keep Reminders / Turn Off, since hiding never stops sending.
  The old `|| repeatRule !== null` render gates became plain checkbox gates
  (the load rule covers them), and ToDo Detail's `storedHasTime` moved into
  the Time box's initial state. Request Detail: Confirmation (Subscribers;
  shown locked-checked once requested, never withdrawable) sets
  `receipt_confirmation_requested` on Send, and the "UPDATED:" email/text
  then carries the confirm link — new "Receipt Confirmation" entry in
  `CHANGED_FIELD_LABELS`, and `send-request-update` now applies
  `confirmLinkFor` to the SMS link. A checked Reminders box also shows Send
  Reminder while the Request is open (in addition to overdue / "Always
  show"). New Add to Calendar button (same dialog/native handoff as ToDo
  Detail) using new ics `kind: 'sent'` — owner-facing wording via
  `buildTodoIcsDescription`'s new `noun` option, linking back to Request
  Detail. `computeChangedFieldLabels` no longer gates Time/Category on the
  account flags, so a Cleared value is reported. `npx tsc --noEmit`/`npm run
  lint` clean; not yet tried in a browser.
- **Request Detail can send another Receipt Confirmation request — migration
  114, confirmed run by Jim (2026-12-08).** Jim's mockup. While a
  requested confirmation is unanswered, the Features band's Confirmation box
  starts unchecked and enabled, with "An unresponded-to Confirmation request
  was sent on `<date>`." Checking it sends another on Send via the "UPDATED:"
  email/text, using new changed-field label `Receipt Confirmation Again`
  (email sentence "A Receipt Confirmation is requested again."; text/push
  "Receipt Confirmation requested again" via `changedFieldDisplay()`). Locked
  checked once confirmed. The box and note are hidden for Free accounts (Jim:
  "they cannot use the feature"); the status line still shows. Migration 114
  adds `requests.receipt_confirmation_requested_at` (backfilled from
  created_at), written on a first request or a resend; read in a separate
  error-tolerant query so the screen works before it runs (the note then
  shows the created date). Same day: Category-only changes on Request Detail
  log a 'changed' event client-side for Admin Statistics, and Contact Detail
  steps through every Contact with an old email address (`?next=`) with a
  3px-bordered prompt. `npx tsc --noEmit`/`npm run lint` clean.
- **iOS TestFlight build 1.0 (3) uploaded — first TestFlight build with push
  notifications (2026-12-08), no migration.** A second iPhone on TestFlight
  build 1.0 (2) (uploaded 2026-11-19/20) showed `"PushNotifications" plugin is
  not implemented on ios` on Profile. Build 2 predates push (added
  2026-12-01), and because the app loads the live web pages, the screens
  offered Device Notification anyway. Jim's development iPhone worked only
  because Xcode had installed a newer build. Fix, commit eee6af1:
  `isPushCapable()` (`pushNotifications.ts`) now also requires
  `Capacitor.isPluginAvailable('PushNotifications')`. New `isAppTooOldForPush()`
  makes Profile say "This version of the Would You Please app can't receive
  Device Notifications, so these come by email. Update the app (in
  TestFlight on iPhone) to use them." On an old app, tapping Device
  Notification does nothing, and background registration is skipped.
  `CURRENT_PROJECT_VERSION` was bumped 2 → 3, and Jim uploaded build 3 the
  same day. **Lesson: any native change (a new Capacitor plugin, an
  entitlement) needs a new TestFlight build with the build number bumped by
  hand. Web-only changes don't.** **Confirmed working on build 3, same
  day**, on the internal-test iPhone signed in as wypgillon@icloud.com.
  - A Request update push showed in Notification Center with the app closed.
  - A banner showed with the app open.
  - TestFlight doesn't install a new build by itself unless Automatic
    Updates is on: open the TestFlight app and tap Update.
  - A Request sent before the phone registered (12:32 PT) correctly fell
    back to email.
  Still pending Apple's review for external testers.
- **Remaining "Date:" labels renamed "Created:" (2026-12-16), no migration —
  closed, confirmed on a real phone.** Jim, with a screenshot circling Request
  Detail's "Date:" metarow: the Main Screen/Archive column headings were
  already renamed "Date" -> "Created" (2026-11-13) to name the Request/ToDo
  creation date unambiguously, and the same label existed in three more
  places that rename never reached. Fixed `RequestDetailForm.tsx`,
  `ResponseDetailForm.tsx`, and `RequestResponseForm.tsx`'s own "Date:"
  metarow to "Created:" — ToDo Detail's print report already said "Created"
  (2026-08-17 batch), and neither Request Detail's nor Response Detail's/
  Request Response's own single-item print reports show a Date column at
  all (`.detail3`/`.detail2`), so no print change was needed. `npx tsc
  --noEmit`/`npm run lint` clean.
- **Barnaby, an interactive mascot status icon — new, Request Detail trial
  only (2026-12-19), no migration.** Jim developed the pigeon mascot icon
  set (the Repeating variant, `docs/pigeon_repeating.svg`, had been drafted
  here the same conversation on his own request) further with Gemini into a
  full design/implementation spec, named the mascot Barnaby, and supplied a
  working React reference component: a tappable/hoverable SVG icon whose
  bow-tie color + held badge (envelope/clock/check/arrows, none for
  Neutral) encode one of five states, opening a two-line speech bubble with
  a status title and a suggested next action. Explicitly a one-screen trial
  — "doing this for one screen would be a good way to see the font choices/
  sizes and other presentation" — not yet decided for wider use.
  New `app/components/BarnabyIcon.tsx` — the reference component converted
  to this project's own conventions rather than dropped in as-is: TypeScript
  (typed `BarnabyState`/`BarnabyItemType`/`BarnabyPlacement`), SVG geometry,
  the white outer badge halos, the beak-chatter keyframe animation, and the
  accessibility attributes (`role="img"`, `<title>`, `aria-label`) all
  preserved exactly from the spec; the inline `<style>` block and per-element
  inline `style={{...}}` color props are gone, replaced by global CSS classes
  in `app/globals.css` (a new `.barnaby`/`.barnaby-bubble`/etc. block) — this
  app's own styling system is global component classes, never inline styles
  or Tailwind utilities, and the spec's reference implementation used both.
  Every mascot color was promoted from a literal hex value to a named CSS
  custom property (`--barnaby-body`, `--barnaby-state-open`, etc.) — this
  file's own design-system rule ("never introduce a hex value that is not a
  token") doesn't carve out an exception for a mascot. These live scoped on
  `.barnaby` itself, not in the canonical `:root` "WYP DESIGN TOKENS" block
  at the top of the file — that block is the one every Palette 1 mockup's
  own `:root` has to mirror exactly, and Barnaby has no mockup and isn't a
  Palette 1 screen element, so adding mascot-only tokens there would create
  permanent, pointless mockup-sync drift. The one genuinely dynamic value
  (which state's color is "live" right now) is set as a single CSS custom
  property, `--barnaby-accent`, via one inline `style` prop on the
  component's own outer wrapper — the one place a per-render value
  legitimately can't be a static class. Bubble-text colors reuse existing
  tokens (`--ink`/`--ink-soft`) rather than new ones; its border/shadow reuse
  `.lookup-results`' own existing floating-panel treatment (`var(--rule)`
  border, the same `box-shadow: 0 4px 14px rgba(20,30,50,.14)`) instead of
  the spec's own slightly different values, for visual consistency with
  every other popover already in the app. Tap-outside-to-close uses
  `pointerdown`, not this codebase's more common `mousedown`
  (`DateTimeField.tsx`'s own lookup-dismiss precedent) — deliberately, since
  it's the one event that behaves identically for mouse, touch, and pen,
  which matters here given Jim's own stated cross-platform requirement
  (desktop hover vs. iOS/Android tap).
  Wired into `RequestDetailForm.tsx` only: a new `barnabyState` derivation
  (Done -> `completed`, else Repeat set -> `repeating`, else overdue ->
  `overdue`, else no Due Date yet -> `neutral`, else `open`) — a judgment
  call on precedence for an item that could in principle be more than one of
  these at once, not something Jim specified; flagged rather than assumed
  uncontroversial. Rendered via `<BarnabyIcon state={barnabyState}
  itemType="Request" size={42} placement="right" />` as the first child of
  the `.band` row, before the "Request Detail" title text — there was no
  existing per-item status icon in that band to literally replace; Barnaby
  is the first one. Verified `.band`/`.app` both lack `overflow: hidden`
  (confirmed by reading `app/globals.css` directly, not assumed) and `.band`
  sits above `.scroll`, not inside it, so the speech bubble's absolute
  positioning isn't clipped anywhere in this screen's own DOM — no portal
  needed for this trial. `placement="left"`/`"bottom"` are fully built and
  typed, just unused so far, per Jim's own "in case of future right-side
  usage" note. Capacitor Haptics on tap (spec's own optional item 4) was
  deliberately skipped this round — `@capacitor/haptics` isn't a dependency
  yet and this is only a one-screen trial. `npx tsc --noEmit`/`npm run lint`
  clean. No mockup — this control has none, same as every other
  chat-described (not mockup-first) control in this app's history.
- **Barnaby rolled out to every Request/ToDo Detail-type screen; a real
  Windows tooltip-overlap bug fixed; sized up (2026-12-19), no migration.**
  Jim, after the Request Detail trial: "It looks great, I noticed the hover
  text overwrites the speech bubble in Windows. With that fixed, let's roll
  it out. The Barnaby size seems to be related to the button height — so
  the next request may not work. But, if it is possible to make Barnaby a
  little larger, that would be ideal." Two real findings and one
  clarification. (1) **Real bug**: the spec's own `<title>` element inside
  the `<svg>` (preserved verbatim in the first trial) triggers a native
  browser hover tooltip on Windows that visually fought with the custom
  speech bubble — both rendered at once. `BarnabyIcon.tsx`'s `<svg>` no
  longer carries `<title>` or `role="img"`; it's `aria-hidden="true"`
  instead, since the wrapping `<button>` already has a complete
  `aria-label` describing the same state — one accessible name for the
  control, not two competing ones, and nothing left to trigger a native
  tooltip. (2) **Not actually coupled** — Barnaby's `size` prop sets the
  `<svg>`'s own `width`/`height` directly and has no relationship to the
  Send/Close buttons' height; `.band`'s `display: flex; align-items:
  center` with no fixed height just grows to fit whichever child is
  tallest, so a bigger Barnaby simply makes the band taller, buttons
  re-centered alongside it. Bumped from the trial's `size={42}` to `56`
  everywhere. (3) **Rolled out** to the three other screens that show one
  Request's or ToDo's own status: `ResponseDetailForm.tsx` (signed-in
  recipient) and `RequestResponseForm.tsx` (the anonymous `/r/[token]`
  link) — same state precedence as Request Detail, but keyed off each
  screen's own already-loaded `data.due_date`/`data.repeat_rule`/local
  `doneDate` rather than a `form` object, and with no archive check on
  `RequestResponseForm.tsx` specifically (archiving is the owner's own
  Sent-view concept, never part of this screen's own data); and
  `TodoDetailForm.tsx`, whose own state derivation has one ToDo-specific
  wrinkle — when "Show Due/Done Dates (ToDos)" is off there's no real Due
  Date to read Overdue/Neutral off of, so it falls back to the plain
  Open/Done Status chip (`todoStatus`), the same fallback this file's own
  `AttachmentsPanel` `isDone` prop already uses. Deliberately **not**
  wired into Create Request/Create ToDo — neither has a persisted item
  yet, so Barnaby would only ever show Neutral there, nothing useful to
  evaluate. `npx tsc --noEmit`/`npm run lint` clean. No mockup — same as
  the trial itself.
- **Barnaby's own messaging made Request/ToDo- and viewer-aware, per Jim's
  own state-taxonomy table (2026-12-19), same day as the rollout above; a
  screen-by-screen prompt draft for every other screen reviewed and
  trimmed down to its own open questions.** Jim pasted the full five-state
  table (plus a color-coded reference image) showing that three of the
  five states — Open, Overdue, Neutral — carry genuinely different Line
  1/Line 2 text depending on item type, and that Overdue further splits a
  Request's own text by SENT (the owner's own view) vs. RECEIVED (the
  recipient's), while Neutral further splits a ToDo's own text by whether
  that account's "Show Due/Done Dates (ToDos)" toggle is on at all.
  `BARNABY_STATES`' old `line1(itemType)`/static `line2` shape in
  `BarnabyIcon.tsx` was rebuilt into one `message(itemType, role,
  todoDatesEnabled)` function per state, returning both lines together —
  Completed and Repeating ignore all three arguments (same message either
  way, per Jim's own table), Open/Overdue/Neutral branch on them. Two new
  props, both optional with safe defaults so none of the trial's own
  earlier call sites broke: `role?: 'sent' | 'received'` (meaningful only
  for Request-Overdue, default `'sent'`) and `todoDatesEnabled?: boolean`
  (meaningful only for ToDo-Neutral, default `true`). Wired at all four
  live call sites: `RequestDetailForm.tsx` passes `role="sent"` (the
  owner's own view), `ResponseDetailForm.tsx`/`RequestResponseForm.tsx`
  both pass `role="received"`, and `TodoDetailForm.tsx` passes
  `todoDatesEnabled={todoDatesEnabled}` — its own existing local variable,
  already used to decide `barnabyState` itself, now also threaded into the
  message lookup so the two stay in sync. Two small wording corrections
  made from Jim's literal pasted text at the same time: Completed's Line 1
  dropped its leading "All" ("Done! Signed, sealed, and delivered.," not
  "All done!..."), and Repeating's Line 2 changed from the trial's own
  placeholder ("Completing this creates the next one.") to Jim's actual
  text ("Repeating is not affected by a Done status for this item.").
  **Separately, the screen-by-screen Neutral-Barnaby draft doc
  (`docs/WYP_Barnaby_Screen_Prompts_Draft.md`) was updated to Jim's own
  edited version** — he removed the Admin screens, the two dev/demo
  utility pages, and the pre-authentication Login screen outright (not
  just flagged optional, as the first draft had them), and split Main
  Screen from one combined row into four section-level rows (Requests/
  ToDos/Housekeeping/Search), confirming the screen's own logo/title band
  does **not** get a Barnaby. Both of those were open questions in the
  first draft — now resolved and reflected directly in the document, with
  the two genuinely still-open questions (bubble header wording;
  placement/size consistency) kept. The document's own "Already live"
  reference table also gained the new Request/ToDo/SENT/RECEIVED/
  ToDo-dates breakdown table, so it documents what's actually live rather
  than the single flat description it had before. **Still a pure draft —
  nothing in the "to be built" portion of the document (every Neutral-
  Barnaby screen) is wired into code yet**; only the four already-live
  screens' own existing messaging was touched this batch. `npx tsc
  --noEmit`/`npm run lint` clean. **Flagged, not acted on**: Jim's own
  edited copy of the prompt draft was saved to disk at `docs/
  WYP_Barnaby_Screen_Prompts_Draft modified.md` (untracked) rather than
  overwriting the original file directly — left in place rather than
  silently deleted, since it was never committed; ask Jim whether to
  remove it now that its content has been folded into the canonical file.
  **Jim confirmed, same day — the stray file was deleted** (it was never
  committed, so nothing to preserve).
- **Main Screen's own four section headers (Requests, ToDos, Housekeeping,
  Search) each get a plain Neutral Barnaby with custom text, same day
  (2026-12-19) — the first screen built out of the prompt draft above.**
  `BarnabyIcon.tsx` gained an optional `line1`/`line2` override pair,
  explicitly for exactly this case: a screen with no Request/ToDo of its
  own for Barnaby to react to, where the draft doc's own bespoke two-line
  text is used instead of a state's built-in message — `state="neutral"`
  stays the badge/color/label, only the two text lines are overridden.
  Wired into `MainScreen.tsx` at all four `.band` headers (Housekeeping's
  own `.band hk-band` nests its `.glabel` inside a `.hk-band-row`, so
  Barnaby sits as that row's own first child instead of the `.band`'s),
  using the exact Line 1/Line 2 text already settled in the prompt draft
  — `size={56}`/`placement="right"`, matching the four status-aware
  screens. The draft document's own Main Screen section was moved out of
  "to be built" into "Already live," and the file's own top-of-document
  status line now reads "Main Screen is now live... everything else is
  still DRAFT." `npx tsc --noEmit`/`npm run lint` clean. The rest of the
  draft (Create Request/ToDo, Contacts, Account/Profile/Subscription,
  Archive/Calendar/Storage, Text Messaging, Help, Checklists, Policy) is
  still pure documentation, not built.
- **Confirmed on a real phone, same day — Jim: "verify it on a real phone -
  the main is updated. Please apply Barnaby to the other screens."** The
  rest of the prompt draft (everything except the Admin screens, the two
  dev/demo utility pages, and `/login`, all three already excluded) is now
  built, same Neutral-with-custom-text pattern as Main Screen: Create
  Request, Create ToDo, Contacts, Add Contact, Contact Detail, Private
  Categories, Account Options, Profile, Account Status, Create Free
  Account, Archive, Calendar, Storage Management, all four Help topics
  (Getting Started, Creating a Request, Responding to a Request, ToDo
  Features), both Tester Checklist variants, Privacy Policy, and Terms of
  Service — 22 screens across 20 files. Each got the same `<BarnabyIcon
  state="neutral" line1="..." line2="..." size={56} placement="right" />`
  as the first child of its own `.band`, using the exact text already
  settled in the draft doc.

  Two genuinely shared cases, not just a repeated pattern: **Text
  Messaging** (`TextMessagingForm.tsx`) renders one of three mutually
  exclusive `.band` blocks (pending/already-active/stopped) depending on
  state — all three got the identical Barnaby, since it's the same screen
  either way; a first `replace_all` edit only caught two of the three
  (the third branch's `.band` sits one indent level shallower than the
  other two, so the exact-whitespace match missed it) — caught by
  grepping for the expected count afterward and fixed individually, not
  assumed correct from the edit tool's own success message alone. **The
  four Help topics** share one component, `HelpTopicShell.tsx`
  (`app/components/help/`) — rather than duplicate the Barnaby markup
  across four files, the shell gained a new required `barnaby: {line1,
  line2}` prop, rendered once inside the shell itself; each of the four
  topic files (`GettingStartedHelp.tsx` etc.) now passes its own pair
  alongside its existing `title` prop. **Tester Checklist and Features
  Usage Checklist** are likewise one component on two `variant`s
  (`TesterChecklistForm.tsx`) — a local `barnabyMessage` ternary on
  `variant` picks the right text before the one shared `.band` renders it.

  Deliberately **not** touched: `ProfileTextDemoForm.tsx` and
  `TextMessagingDemoForm.tsx` (the public, no-account Twilio-review demo
  pages — same "no Barnaby on a dev/demo utility page" exclusion as
  `/android`/`/ad-landing`), and Archive's own second, per-record-type
  sub-band (`archsecband`) — only its main screen-title band got one.

  Draft doc rewritten from "draft, for review" into a plain reference —
  every screen it lists is now live, so the two previously-open questions
  (bubble header wording, placement/size) are recorded as the defaults
  actually used (never explicitly confirmed, just proceeded with on "go
  ahead") rather than left open. `npx tsc --noEmit`/`npm run lint` clean
  across all 20 files.
- **Two real bugs from the first full-rollout phone pass, plus a wording
  change, same day (2026-12-19).** Jim, pasting two Android screenshots:
  "A couple of screens on the Android didn't seem right... I noticed that
  when Barnaby was at the top of the display area or at the bottom, the
  speech bubble cut off its top or bottom. Could the viewing area when
  Barnaby is at the top/bottom result in the speech bubble being below or
  above Barnaby?" (1) **Bubble edge-flip, `BarnabyIcon.tsx`**. Every
  Neutral screen's bubble always vertically centered on the icon
  (`top:45%`, `translateY(-50%)`) — fine mid-screen, but a Barnaby sitting
  right under a fixed header (or near the end of a scrolled screen) had
  nowhere near half the bubble's own height of room on that side, clipping
  it against the real viewport edge. New `useLayoutEffect` measures the
  bubble's actual `getBoundingClientRect()` the instant it opens (starting
  from the ordinary centered guess) and, only if that guess would clip,
  flips to a new `valign` state — `'top'` (pins the bubble to the icon's
  own top edge, growing downward) or `'bottom'` (pins to the icon's own
  bottom edge, growing upward) — before the browser ever paints the
  clipped guess, same "measure then correct before paint" shape as any
  floating-UI collision-detection library, just hand-rolled for this one
  component rather than a new dependency. Hit the established
  `react-hooks/set-state-in-effect` lint rule on the first pass (flagged
  an unconditional `setValign` call inside the effect) — fixed the same
  way this codebase already does elsewhere (`CreateRequestForm.tsx`'s own
  `voiceSupported`): deferred one microtask, which still flushes before
  the browser's next paint, so there's no visible flash of the wrong
  alignment. New `app/globals.css` rules split the old single
  `.barnaby-bubble-right`/`-left` positioning into a horizontal-offset-only
  base plus three `.barnaby-valign-{center,top,bottom}` modifiers (own
  `top`/`bottom`, `transform-origin`, and a matching keyframe — only
  `'center'` needs a baked-in `translateY(-50%)` in its keyframe, since
  `'top'`/`'bottom'` position via plain `top`/`bottom` with no transform at
  all), and the pointer diamond's own vertical position follows the same
  three-way split so it still points roughly at the icon regardless of
  which edge the bubble is pinned to. `.barnaby-bubble-bottom` (the
  `placement="bottom"` option, unused anywhere in the live app) is
  untouched — this fix only applies to `right`/`left` placement, the only
  one any screen actually uses. (2) **Private Categories' Edit Category
  dialog, real and separate from Barnaby** — its own content (Category
  Name, Inactive's checkbox + explanatory paragraph, the In Use/Delete
  Category row) is tall enough that plain `.modal`'s `top:34%` centering
  pushed its top edge above y:0 on a short Android phone, clipping
  "Category Name" under the status bar — the same bug class already fixed
  for the Feedback and Advanced Search Filters dialogs (2026-11-15/23).
  New `.category-modal` (`app/globals.css`) is the identical top-anchored,
  safe-area-aware pattern as `.feedback-modal`, applied via
  `PrivateCategoriesList.tsx`'s own Edit Category modal only — Add
  Category's own modal (just one field) is much shorter and was never
  reported as clipped, so left on plain `.modal`. (3) **Wording**, mid-
  batch: "the state/phrase 'at the Ready' would be improved by changing it
  to 'Available'" — the Neutral state's own `label` in `BARNABY_STATES`
  changed from `'At the Ready'` to `'Available'`; the draft doc's own
  mention of the reused bubble header updated to match. `npx tsc
  --noEmit`/`npm run lint` clean. **Not yet confirmed on a real device** —
  awaiting Jim's own retest of both fixes.
- **Real bug found in the bubble-flip fix itself, same day (2026-12-19).**
  Jim retested: "the 2 screens were fixed for the Android. The upper/lower
  speech bubble cutoff behavior has not changed. It seems the app is
  considering the scrolled area under the header or footer to be part of
  the viewing area." Exactly right — the edge-flip effect measured the
  bubble against `window.innerHeight` (the whole browser viewport), but
  Main Screen's own Requests/ToDos/Housekeeping/Search bands sit inside
  `.scroll` (`overflow-y: auto`, `app/globals.css`), whose own visible box
  excludes the fixed `WypHeader` above and `AppFooter` below — a bubble
  that geometrically "fit" within the full window could still get clipped
  by `.scroll`'s own narrower, scrolled viewport, which doesn't shrink or
  grow with the bubble's own measured position the way the window does.
  New `findClipBounds()` walks up from the icon's own container to the
  nearest ancestor whose computed `overflow-y` is `auto`/`scroll`/`hidden`
  and measures against *that* element's rect instead — `.scroll` itself
  for Main Screen's four sections, or (for every other screen, whose band
  sits outside any scrolling container) `html`/`body`'s own `overflow:
  hidden` rule (2026-11-16), which closely matches the window after all,
  but now for the right reason rather than an assumption. Falls back to
  `{top: 0, bottom: window.innerHeight}` only if the walk somehow finds no
  clipping ancestor at all (shouldn't happen given the html/body rule, but
  a safe default rather than a thrown error). `npx tsc --noEmit`/`npm run
  lint` clean. **Not yet confirmed on a real device** — awaiting Jim's own
  retest.
- **Max-height safety net added under the flip, same day (2026-12-19).**
  Jim, pasting two Windows screenshots of a browser window resized far
  shorter than any real phone ("extreme tests... it would be nice to avoid
  the bubble text being cut off"): the Search section's bubble (near the
  bottom of Main Screen's own `.scroll`) still trailed off mid-sentence.
  The clip-bounds fix picks the *better* of two edges to pin against, but
  in a clip box genuinely shorter than the bubble's own natural height,
  neither edge actually has enough room — the chosen one just clips
  slightly less badly. New `maxHeight` state, computed alongside `valign`
  in the same measurement effect: capped to the clip box's own total
  available height (`clip.bottom - clip.top`, minus margin), applied as an
  inline `maxHeight` + `overflow-y: auto` on the bubble whenever it's set.
  In the ordinary case (any real phone) the bubble's natural ~90–110px is
  nowhere near this cap, so it never visibly binds; only a window resized
  shorter than that now scrolls internally instead of silently clipping
  text with no way to read the rest. `npx tsc --noEmit`/`npm run lint`
  clean. **Not yet confirmed on a real device** — awaiting Jim's own
  retest.
- **Position decided proactively instead of measured-and-corrected after
  render, same day (2026-12-19) — a real timing bug in the flip fix
  itself.** Jim, pasting his own reference image of the three intended
  snap positions: "I think the speech bubble aspect is visually important.
  Instead of incrementally moving the box (which it seems is being done),
  could it jump to approximately one of the three settings?" The flip
  fix's own design assumed a `useLayoutEffect`'s deferred-microtask
  `setState` would always land before the browser's first paint, so the
  bubble would only ever show its final, correct position — in practice
  this wasn't holding, and the bubble was visibly stepping from 'center'
  to its corrected 'top'/'bottom' position (each with its own fresh 150ms
  pop-in `animation`, since the two valigns use different keyframe names),
  reading as the box "incrementally moving." Rebuilt to decide the
  position *before* the bubble ever opens, rather than after: new
  `computeBubblePosition()` reads the icon's own `getBoundingClientRect()`
  and `findClipBounds()` directly in a new `openBubble()` function, called
  from `onMouseEnter`/the open branch of `onClick` — `valign` and
  `maxHeight` are set in the same handler, before `setIsOpen(true)`, so
  React batches all three into one commit and the bubble's first-ever
  paint already reflects its final position. No more `useLayoutEffect`,
  no more measuring the bubble itself (which isn't rendered yet under this
  approach) — a new `ESTIMATED_BUBBLE_HEIGHT` constant (130px, deliberately
  generous) stands in for the real, not-yet-knowable bubble height, since
  this only ever needs to get the *direction* of the flip right, not a
  pixel-exact height. `findClipBounds()`'s own walk-up-to-the-real-
  clipping-ancestor logic (same-day fix above) is unchanged, just called
  earlier. `npx tsc --noEmit`/`npm run lint` clean. **Not yet confirmed on
  a real device** — awaiting Jim's own retest.
- **Response Detail's Open-state wording fixed; pointer's 'bottom'-valign
  offset was a real, computable ~24px miss — both same day (2026-12-19).**
  Jim, with a screenshot of this file's own reference table: a Request's
  recipient-side Open state (Response Detail, `role="received"`) was
  reading the owner's own "Send a polite reminder if you need an update."
  — nonsensical from a recipient's own perspective, who has no one to
  remind. `BARNABY_STATES.open` had never branched on `role` at all
  (only Overdue did) — fixed to match Jim's own corrected text: "Ask a
  Dialog Question if needed." for `role === 'received'`, Line 1 and the
  `sent`/ToDo branches unchanged. Draft doc's own reference table updated
  to match (previously claimed Open was `*(same as sent)*` for Received).
  Separately, Jim reported the bubble's pointer/tail "lost" its connection
  to the beak — re-derived the exact geometry rather than guess again:
  the beak's own tip sits at a fixed, known fraction of the icon's SVG
  viewBox (y=29.5 of 115, true for both viewBox variants), so for 'top'/
  'bottom' valign (anchored to the icon's own known edge, unlike 'center',
  whose exact position depends on the bubble's own not-yet-known height)
  the pointer's exact offset is computable directly from the icon's real
  rendered height, not a guessed constant. The 'bottom' case's old guess
  (14px) was ~24px off from the computed value (~38px for the 56px icon
  size used everywhere) — large enough, relative to the pointer's own
  12-17px size, to read as disconnected from the icon entirely, matching
  "lost." `computeBubblePosition()` now returns a `pointerOffset` applied
  as an inline style (overriding the CSS approximation) for 'top'/'bottom'
  only; 'center' keeps the existing CSS percentage, since its own exact
  position depends on the bubble's real height, still not measured under
  the proactive-decision approach. `npx tsc --noEmit`/`npm run lint`
  clean. **Not yet confirmed on a real device** — awaiting Jim's own
  retest of both fixes.
- **Real bug, the actual cause of "lost" pointer across every bubble, not
  just the flipped ones — found and fixed same day (2026-12-19).** Jim:
  "there is no pointer on any speech bubble" — broader than the earlier
  reports, ruling out the 'bottom'-offset fix above as the whole story.
  Root cause: the max-height safety net (added earlier the same day) set
  `overflowY: 'auto'` directly on `.barnaby-bubble` itself — and per the
  CSS overflow spec, giving one axis anything other than `visible` makes
  the browser treat the *other*, unset axis as `auto` too. That silently
  clipped the pointer's own deliberate `left:-7px`/`right:-7px` ("sticks
  out toward Barnaby") overflow on every single bubble, not just the rare
  one whose `maxHeight` actually binds — `maxHeight` itself is computed
  and applied on literally every open (never null in the proactive-
  decision design, despite an earlier comment saying otherwise), so this
  wasn't an edge case at all, it fired every time. Fixed by moving the
  header/line1/line2 text into a new `.barnaby-bubble-content` wrapper
  div (its own `padding: 10px 14px`, moved off `.barnaby-bubble` itself)
  and putting `maxHeight`/`overflowY: 'auto'` on *that* wrapper instead —
  the pointer stays a sibling of the content wrapper, a direct child of
  `.barnaby-bubble`, which keeps its own default `overflow: visible` and
  so never clips it again, regardless of whether the content wrapper
  itself ever needs to scroll. `npx tsc --noEmit`/`npm run lint` clean.
  **Not yet confirmed on a real device** — awaiting Jim's own retest.
- **Barnaby content made Admin-editable — new `barnaby_messages` table + Admin
  "Barnaby Content" screen, every existing Barnaby call site wired with a
  `screen`/`section` identifier — migration 115, DRAFTED, NOT YET CONFIRMED
  RUN (2026-12-22).** Jim: he'd started his own matrix of per-screen/state
  Barnaby text (a preface, a primary statement, a clarifying line) and
  wanted a way to amend it over time without a code change each time —
  including by whether the viewer is a Subscriber (his own example:
  Housekeeping should mention controlling Reminders by Text only for a
  Subscriber). Asked for a recommendation between two approaches he'd
  considered: a plain content table, or an in-context Admin "Edit mode" on
  every live screen (Edit/Add/Next controls on the bubble itself).
  Recommended the table — reusing `PrivateCategoriesList.tsx`'s own
  list/Edit-modal pattern — since it's naturally a list of rows keyed by
  (screen, section, state, item type, subscribed), several rows can exist
  per key (picked at random when more than one is active, satisfying
  Jim's own "rotate through various suggestions" with no separate "Next"
  control needed), reviewing the whole matrix at once beats visiting 24
  screens one at a time, and some states (Overdue, Repeating) are awkward
  to reach live at all — with the edit dialog's own live preview (a real
  `BarnabyIcon`, fed the typed-in text directly) covering the one real
  advantage the in-context approach would have had. Jim: "Yes."

  **Migration 115** adds `public.barnaby_messages` (screen, section,
  state, item_type, subscribed, preface, primary_text, clarifying_text,
  is_active) — RLS lets any signed-in OR anonymous visitor read active
  rows directly (needed for the anonymous `/r/[token]` screen's own
  Barnaby; anon needs an explicit grant, same as every post-2026-10-30 new
  table), every write and every read of an inactive row goes through three
  new `SECURITY DEFINER` functions (`admin_list_barnaby_messages`,
  `admin_save_barnaby_message`, `admin_delete_barnaby_message`), each
  re-checking `profiles.is_admin` itself, same doctrine as every other
  admin-only control in this app. The table starts **empty** — every
  screen keeps showing exactly its current hardcoded message until Jim
  actually adds content; nothing live changes just from running this
  migration.

  New `app/src/lib/barnabyContent.ts` — `loadBarnabyMessages()` fetches
  and caches active rows once per session (module-level, not per-screen;
  a screen already open when Jim edits content won't pick it up until
  reloaded — an accepted tradeoff, not a bug) and `resolveBarnabyOverride()`
  matches a screen's own (screen, section, state, item type, tier) against
  the cached rows, picking randomly among ties. `BarnabyIcon.tsx` gained
  four new optional props — `screen`, `section`, `hasItem` (whether this
  icon has a real Request/ToDo for a row to target by item_type), `tier`
  — plus a new `preface` override (the header line, "Barnaby • `<label>`"
  by default) alongside the existing `line1`/`line2` overrides; a matching
  DB row overrides whichever of preface/primary/clarifying it has
  non-blank text for, falling back field-by-field to the built-in default
  otherwise — mirroring Jim's own matrix, where several rows (Neutral,
  Repeating) only gave a preface with Primary/Clarifying left blank. A
  screen that omits `screen` entirely skips the DB lookup altogether — the
  Admin edit dialog's own live preview uses exactly this (no `screen`
  prop, so it shows precisely the typed-in text with no DB involved).

  **Every one of the 24 existing `<BarnabyIcon>` call sites now carries a
  `screen` identifier** (and, for Main Screen, a `section`), so nothing
  needs a second pass to become editable: the four shared "item-detail"
  screens (Request Detail, ToDo Detail, Response Detail, Request Response)
  all use `screen="item-detail"` with `hasItem` set (matching Jim's own
  matrix, which gives one shared row set for "…Detail, Response" covering
  both Request and ToDo via the `item_type` column); Main Screen's four
  section bands use `screen="main"` with `section="request"/"todo"/
  "housekeeping"/"search"` and pass the account's own `tier` (available
  there already); Text Messaging's three mutually-exclusive render
  branches use `screen="text-messaging"` with `section="pending"/"active"/
  "stopped"`; both Tester Checklist variants use `screen="tester-checklist"`/
  `"features-checklist"` (keyed off the existing `variant` prop) and also
  pass `tier`; `AccountForm.tsx` passes `screen="account-options"` and its
  own already-available `tier`; the four Help topics each pass their own
  `screen` slug through a new required field on `HelpTopicShell.tsx`'s
  existing `barnaby` prop; every remaining flat screen (Create Request,
  Create ToDo, Contacts, Add Contact, Contact Detail, Private Categories,
  Profile, Account Status, Create Free Account, Archive, Calendar, Storage
  Management, Privacy, Terms) got its own unique slug with no `section`.

  **Known limitation, by design** (matches Jim's own example data, which
  also doesn't split on this): a DB override does not vary by `role`
  (Request-overdue, sent vs. received) or `todoDatesEnabled` (ToDo-neutral)
  the way the hardcoded code default already does — a row added for a key
  the code branches on replaces **both** branches with that one row's
  text. Flagged rather than silently built around; easy to add a real
  matching dimension for this later if it turns out to matter.

  New Admin > **Barnaby Content** screen (`AdminBarnabyMessagesForm.tsx`,
  `/admin/barnaby-messages`, `RequireAdmin`-gated) — a flat list (Screen /
  Section / State / Type / Subscribed, Inactive tagged same as Private
  Categories' own convention) with Add/Edit; the edit dialog has a fixed
  `<select>` for Screen (so a typo can't silently create an orphan row —
  same `.fgroup` + plain `<select className="finput">` pattern
  `AboutForm.tsx`'s own Feedback-subject dropdown already uses) and State/
  Type/Subscribed, a plain Section text field (with an inline hint for the
  two screens that actually use one), Preface/Primary/Clarifying fields,
  an Inactive checkbox, and a live preview rendered via `BarnabyIcon`
  itself fed the typed-in text directly. New Housekeeping row under the
  Admin tab, "Barnaby Content," right after Pre-Release Testing Close.
  `npx tsc --noEmit`/`npm run lint` clean across the whole batch. No
  mockup — this feature has none beyond Jim's own pasted matrix.
- **Same-day follow-up, before migration 115 was ever run: `role` and
  `todo_dates` added as real matching dimensions, closing the limitation
  flagged in the entry above (2026-12-22).** Jim: "We should have the
  table control the role (sent/received) and todoDatesEnabled." Since
  migration 115 had not yet been run, edited it in place rather than
  drafting a 116 — `barnaby_messages` gained `role text not null default
  'both' check (... 'both','sent','received')` and `todo_dates text not
  null default 'both' check (... 'both','on','off')`, both offered on
  every row regardless of State/Type (same as `subscribed` already is for
  a state that ignores it); `admin_list_barnaby_messages`'s own `returns
  table` and `admin_save_barnaby_message`'s own parameter list both grew
  to match. `app/src/lib/barnabyContent.ts`'s `resolveBarnabyOverride()`
  gained two more parameters, `role`/`todoDatesEnabled`, matched the same
  way `subscribed`/`tier` already are — `null` means "this screen has no
  such dimension," so a row with `role`/`todo_dates` set to anything but
  `'both'` can never match there. `BarnabyIcon.tsx`'s own resolving effect
  now passes its own `role`/`todoDatesEnabled` props through, gated on
  `hasItem` (same gate `itemType` already uses) — so a row can now target
  exactly the same branch the hardcoded code default already splits on for
  Request-open/Request-overdue (sent vs. received) and ToDo-neutral
  (Due/Done Dates on or off), rather than overriding both branches at
  once. `AdminBarnabyMessagesForm.tsx` gained two more `<select>`s (Role,
  ToDo Dates) in the edit dialog, both reflected in the live preview and
  in the list row's own summary line. `npx tsc --noEmit`/`npm run lint`
  clean.
- **"Name the pigeon" — a Subscriber-only Profile field lets an account
  rename Barnaby, substituted everywhere the mascot speaks — migration
  116, DRAFTED, NOT YET CONFIRMED RUN (2026-12-22).** Jim, the same
  conversation as the Barnaby Content table above: "One other larger
  possibility (for subscribers) would be 'name the pigeon' - a user may
  prefer to interact with Roger or Bob," then confirmed there's a default
  name (Barnaby) unless a Subscriber sets their own, then "Build it now."

  **Migration 116** adds `profiles.barnaby_name text` (nullable, 1-24
  chars when set; null means "Barnaby") with the matching `authenticated`
  column grant every other simple `profiles` field already has. Gated
  server-side, not just by Profile hiding the field for a Free account —
  a new `enforce_barnaby_name_subscriber()` trigger (`before update of
  barnaby_name`) silently reverts an attempted write back to whatever was
  already stored whenever `coalesce(new.tier, 'free') <> 'subscriber'`,
  same "the locked button is a courtesy" doctrine migration 074's own
  `receipt_confirmation_requested` trigger already established — simpler
  here, since `tier` lives on the very same row being updated, no join
  needed.

  New `loadBarnabyName()`/`clearBarnabyNameCache()`/`applyBarnabyName()` in
  `app/src/lib/barnabyContent.ts` — the name is a personal viewer
  preference, not tied to any screen/section the way the content-override
  table is, so it's fetched once per session (same module-level-cache
  shape as `loadBarnabyMessages()`) rather than threaded through every
  `<BarnabyIcon>` call site. `applyBarnabyName(text, name)` is a plain
  substring substitution — a no-op whenever `name` is still the real
  default `'Barnaby'` — that also normalizes the matrix's own "Barnaby's"/
  "Barnabys'" possessive forms (the latter a typo in Jim's own pasted
  content, treated as equivalent) to `<name>'s`, so admin-authored content
  can keep saying "Barnaby" and a Subscriber who renamed it just sees
  their own name automatically, with no second copy of any message to
  maintain. `BarnabyIcon.tsx` fetches the name unconditionally (regardless
  of whether a `screen` prop is set, unlike the content-override fetch)
  and runs every one of header/Line 1/Line 2 — whichever source they came
  from, override or built-in default — through it before render, plus the
  `aria-label`'s own literal "Barnaby," prefix.

  New "Name the Pigeon" section on **Profile** (`ProfileForm.tsx`) — a
  plain optional text field (max 24 chars), Subscriber-gated the same way
  Sending by Text already is on this same screen (field shown + a
  `.gatenote` pointing at "Subscription Features below" for Free); folded
  into the existing dirty-check/Save flow, and `clearBarnabyNameCache()`
  called right after a successful Save so a renamed (or reverted-to-
  default) pigeon shows immediately rather than only after the next
  reload. `npx tsc --noEmit`/`npm run lint` clean.

  **Deliberately not done this batch, flagged rather than silently
  skipped**: `SUBSCRIBER_FEATURES`/the Free vs. Subscriber comparison
  table (`SubscriptionPanels.tsx`) and its three hand-synced static copies
  (the landing page, its mockup, `docs/WYP onepager.html`) were not
  updated to list this feature, even though every other real Subscriber
  feature in this app's history has been added there — worth doing as a
  quick follow-up if Jim wants it listed alongside Voice Dictation/Receipt
  Confirmation/etc. No mockup for Profile's own new section — same as
  every other recent Profile/Account Options addition.
- **Migrations 115/116 confirmed run by Jim, 2026-12-22. Barnaby content
  table seeded with Jim's own draft matrix; "Name the Pigeon" added to
  `SubscriptionPanels.tsx`.** 14 rows inserted (one-time SQL, not a
  migration — `docs/Week7+ - SQL history.txt`) covering every row of
  Jim's own pasted matrix: the seven "…Detail, Response" rows (Open/
  Overdue/Done/Neutral/Repeating, Request and ToDo where given) at
  `screen='item-detail'`, and the seven Main Screen rows (three Request
  variants, two ToDo variants, one Housekeeping variant each for
  Subscriber/Free) at `screen='main'`. Two judgment calls on the new
  `role` column, since Jim's own matrix predates it and never specified
  either: Open/Request and Open/ToDo went in as `role='both'` (the text
  never implies either side of the conversation); Overdue/Request went in
  as `role='sent'` **only** — "You could send a Reminder" is an owner-only
  action, so the received side keeps its own existing code default ("Ask
  a Dialog Question if needed.") untouched rather than being overridden
  with sent-only language. Jim's own literal wording (and typos — "Barnabys'
  comment," "Barnaby suggestion") kept as written; `applyBarnabyName()`
  already normalizes "Barnabys'"/"Barnaby's" either way, so it reads
  correctly once "Name the Pigeon" renames the mascot regardless of which
  possessive form is stored. `SubscriptionPanels.tsx`'s `SUBSCRIBER_FEATURES`
  and `COMPARISON_ROWS` both gained a "Name the Pigeon" entry (Not
  available / Available), per Jim's own explicit instruction, scoped to
  just that file — the three hand-synced static copies (landing page,
  its mockup, `docs/WYP onepager.html`) were NOT touched this batch,
  flagged rather than silently skipped. `npx tsc --noEmit`/`npm run lint`
  clean.
- **Same-day follow-up: "Name the Pigeon" hand-synced into the landing page
  mockup and the onepager (2026-12-22).** `design/marketing/WYP_landing_page.html`
  and `docs/WYP onepager.html` both gained the matching bullet and
  comparison-table row, each file's own existing comment updated to note
  the addition — the **live** landing page needed no code change at all,
  since `LandingPage.tsx` already renders `SUBSCRIBER_FEATURES`/
  `SubscriberComparisonTable` straight from `SubscriptionPanels.tsx`
  (confirmed by reading its own import line) rather than keeping a
  separate copy. `WYP_subscribe_palette1.html` and `WYP_about_palette1.html`
  (the two other hand-synced copies from this feature family's own
  history) were not touched — out of scope for this message, which named
  only the landing page and the onepager.
- **Same-day follow-up: `WYP_subscribe_palette1.html` and
  `WYP_about_palette1.html` caught up too (2026-12-22).**
  `WYP_subscribe_palette1.html` — a plain bullet addition, same as the
  other three files. `WYP_about_palette1.html`'s own comparison table
  turned out to need more than just the new row: it had already drifted
  from the real `COMPARISON_ROWS` (missing Receipt Confirmation and Data
  Retention since 2026-10-08, and still carrying a stale "Support: Help
  files/Email" row with no live-app counterpart — both flagged, not
  fixed, back on 2026-10-13's pricing-only pass). Fully resynced rather
  than layering one more addition onto an already-wrong table: added
  Receipt Confirmation, Data Retention, and Name the Pigeon; dropped
  Support; renamed "File Attachments" to "File Attachments Storage" to
  match the canonical label. Both files' own header comments updated to
  record it.
- **Correction to the entry above: the Barnaby content seed was never
  actually run — found when Jim checked the live table and saw it empty
  except for one row he'd added by hand through the Admin screen
  (2026-12-22).** That entry's own wording ("Barnaby content table seeded
  with Jim's own draft matrix") was misleading past tense — the seed SQL
  was only ever drafted and appended to `docs/Week7+ - SQL history.txt`;
  this session has no direct database connection, so every migration and
  this seed both needed Jim to run them himself, same as always. The
  chat reply at the time did say "ready for you to run," but the written
  record didn't match it — flagged and corrected here rather than edited
  in place, per this file's own append-only convention. The INSERT
  statement itself is unchanged and still exactly where that entry
  describes; Jim can run it any time.
- **Barnaby content seed confirmed run — 17 rows total (2026-12-24).** Jim ran
  the 14-row seed plus his own earlier manual row plus "a couple more he
  added." Closes out the correction entry immediately above.
- **Admin Barnaby Content: preview icon moved to the left margin (2026-12-24,
  `AdminBarnabyMessagesForm.tsx`).** Real bug, Jim-reported: the live
  `BarnabyIcon` preview inside the Edit/Add dialog used `placement="right"`
  (the speech bubble opens to the right of the icon) but the wrapper div
  centered the icon (`justifyContent: 'center'`) — with the dialog's own
  `.modal` width capped at `min(88%, 380px)`, a centered icon left the
  bubble's right half clipped past the dialog's edge. Changed the wrapper to
  `justifyContent: 'flex-start'` so the icon sits at the left margin and the
  bubble has the dialog's full remaining width to open into. `npx tsc
  --noEmit` clean.
- **"Counts" Main Screen presentation — mocked up only, not built
  (2026-12-24, `design/screens/WYP_main_screen_counts_palette1.html`).**
  Jim, after showing WYP to his 25-year-old great-niece: her preference was
  to see only counts per chip (none pre-selected) and, on picking one, "the
  whole story" on one non-scrolled page — rather than every section's full
  list scrolling past each other, as today. Proposed a new Account Options
  "Style: Counts / Details" setting (Details: optionally also show counts;
  Counts: optionally remember/show the last Detail list) plus a
  Preview-to-Main-Screen button, and asked specifically to mock up an
  example Main Screen for the Counts presentation — "the column headers may
  not even be necessary for that view." Built as a new, standalone
  exploration file (not touching the canonical `WYP_main_screen_palette1.html`
  or any live code) with a real, working two-level drill-in: Level 1 shows
  Requests Sent/Received and ToDos as just their chip row with a live count
  badge per chip (Open's count includes Overdue, matching the live app's
  own existing rule) — no colbar, no rows, nothing pre-selected; Housekeeping/
  Search are unaffected. Clicking any chip replaces the body with that one
  filtered list (today's familiar colbar + rows) and hides Housekeeping/
  Search for the duration, with a "← Back to Counts" control — the
  interpretation of "the last Detail list" (singular) as one global
  drill-in, not several sections expanding independently at once, which
  would reopen the same scrolling problem. "Sent"/"Received" labels were
  added to each subcard's chip row, since today's live colbar's own "To"/
  "From" heading — the only thing distinguishing the two — isn't shown once
  the colbar is dropped. Flagged explicitly, both in the file's own header
  comment and in `design/README.md`'s new table row: this mocks up only
  the resulting Main Screen, not the Account Options "Style" control itself,
  its two sub-options, or the Preview button — none of that was built.
  Barnaby is left out of this exploration to stay focused on the layout
  question actually being asked about. No migration, no live code touched.
- **"Counts" Main Screen exploration revised, same day (2026-12-24)** — Jim
  reviewed the first draft and gave four more instructions, all built into
  the same file: (1) Barnaby belongs on the left of each band's title,
  matching the live app's own placement — added to all four Main Screen
  bands (Requests/ToDos/Housekeeping/Search), ported from BarnabyIcon.tsx/
  globals.css for the Neutral state only, using MainScreen.tsx's real
  current default text for each. (2) Housekeeping could also show counts
  and unselected chips, same as Requests/ToDos — its own "count" is each
  tab's item-list length (Tasks/Help/Admin/Private Tester are four
  different lists, not a filtered subset of one shared list). (3) Add a
  short Strip-blue panel below Search, "Main Screen Display," with
  "Counts"/"Details" chips — this is the real mode switch now: the file
  went from two separate static scenes to one page that re-renders each
  section's subcard in place depending on `mode`, with "Details" being
  today's familiar always-selected/always-visible behavior. (4) Also
  addressed from two more follow-up messages: "Back to Counts" renamed to
  a plain "Close," and the drilled-in band now shows the section as its
  title with the picked chip (and its count) to the right, reusing the
  app's own selected-chip look, instead of one combined "Sent — Open"
  string; a zero-count chip now opens a short "No details available for
  this choice." dialog instead of drilling into an empty list. Jim's own
  "I assume a carriage return from a list comes back to the main screen"
  was answered directly, not built — Close already returns to the full
  Counts summary (now literally "the main screen," since both modes live
  on one page); no keyboard Enter binding exists or was asked for beyond
  that confirmation. Still not built: a Preview-to-Main-Screen button
  (moot now — this file already is the Main Screen) and the two sub-
  options from the original proposal (Details optionally showing counts;
  Counts remembering the last Detail list). No migration, no live code
  touched.
- **Same day, same file: Enter key now returns from a drilled-in list
  (2026-12-24).** Jim's own "I assume a carriage return from a list comes
  back to the main screen" was a literal ask, not just a confirmation
  question — clarified directly, then built: a `keydown` listener fires
  the same `backToCounts()` Close already uses, gated on the Back band
  actually being visible, so Enter elsewhere (e.g. a focused Search field
  back on the main summary) is unaffected.
- **Same day, same file: non-zero count chips get the drilled-list heading's
  own "white text on blue" badge treatment; zero stays plain (2026-12-24).**
  Jim: "I like the white text on blue in the list-display heading. The
  counts screen could show all non-zero values with that same treatment and
  not show a blue circle for 0 value chips — that would better draw
  attention to clickable chips and align with the list screen." New
  `.ccount-filled` class, applied only when a Counts-screen chip's own
  count is greater than zero (`reqChipsCountsHtml`/`hkChipsCountsHtml`) —
  solid, color-matched background (blue for All/Open/Housekeeping, red for
  Overdue, ink-soft grey for Done) with white text, the same look the Back
  band's own `.sel` badge already used, but applied to the badge alone, not
  the whole chip (a Counts-screen chip never actually carries `.sel` — it
  isn't "selected," just non-empty). A zero count always renders the same
  plain, muted grey pill regardless of chip type — the old light-tinted
  red/grey-for-zero variants were removed, so zero reads uniformly as
  "nothing here" rather than still hinting at a color. No migration, no
  live code touched.
- **Same day, same file: Details mode's own chips now show counts too, same
  treatment as Counts mode (2026-12-24).** Jim: "The Details presentation
  should also show the same counts-on-chips display-treatment. With that
  change, we are ready to move it to production." `reqChipsClassicHtml`/
  `hkChipsClassicHtml` (Details mode's chip generators, previously plain
  labels with no count at all) now append the same `.ccount`/
  `.ccount-filled` badge every other chip uses. Caught and fixed a real
  inconsistency surfaced by this change: the selected chip's own badge had
  been hardcoded blue/red/grey via `.chip.sel .ccount` regardless of value
  — harmless while only the Back band (always non-zero in practice) used
  it, but wrong the moment a selected Details-mode chip could itself be
  zero. Removed those three hardcoded rules; `.ccount-filled` — applied
  only when that chip's own count is above zero — is now the one rule
  governing badge color everywhere it appears (Counts screen, Details
  mode, and the Back band alike), independent of whether the chip is
  `.sel`. **Not yet converted to React/approved as the real Main Screen —
  "ready to move to production" is pending a decision this reply flags
  directly, not assumed.**
- **Main Screen "Counts" vs "Details" presentation — converted to live React
  — migration 117, DRAFTED, NOT YET CONFIRMED RUN (2026-12-24).** Jim:
  "The Details presentation should also show the same counts-on-chips
  display-treatment. With that change, we are ready to move it to
  production," then "convert to live react code." Two decisions confirmed
  first via `AskUserQuestion`: the choice is saved to the account (a new
  `profiles.main_screen_display` column, not sessionStorage like the
  existing filter-chip/sort preferences this screen already persists via
  `main_chip_prefs`), and a not-yet-chosen account defaults to "details" —
  today's Main Screen, completely unchanged for every existing account
  until it opts in.

  Converted from `design/screens/WYP_main_screen_counts_palette1.html`
  (that file's own exploration/revision history is recorded on its own
  table row in `design/README.md`; the full architecture is written up on
  the canonical Main Screen row there too — this entry is a summary).
  Built to reuse, not duplicate: every existing filter-chip handler
  (`selectSentFilter`/etc., `setHkTab`) is called unchanged when a Counts-
  mode chip is clicked, and the "full" rendering for a drilled-into
  section is today's exact existing chips+colbar+rows JSX, just gated to
  render only when relevant (`mainDisplayMode === 'details' ||
  countsDrill === <this section>`) — no second row-rendering
  implementation anywhere. Housekeeping's old four-branch hand-written
  ternary (Tasks/Help/Admin/Private Tester) was restructured into one
  `HkListItem[]` array per tab, built once and consumed by both the
  row `.map()` and the new chip count, so a tab's "how many items" can
  never drift from what it actually shows — every existing conditional
  (Private Categories, the Install row) now gates an array entry instead
  of a rendered `<div>`.

  New `.ccount`/`.ccount-filled` CSS (`app/globals.css`) — solid, color-
  matched, white-text badge when a chip's own count is above zero; a
  zero count always renders the same plain, muted grey pill regardless of
  chip type. Added to EVERY ordinary filter chip in both modes (Jim's own
  direct follow-up once he saw it on the Counts screen: "The Details
  presentation should also show the same counts-on-chips display-
  treatment"), plus the drilled-in Back band's own chip (wrapped in its
  own `.chips` div so the existing `.chips .chip.sel` CSS — scoped to that
  ancestor, this screen's own documented local convention — actually
  applies there). New `.subname-sm` for the "Main Screen Display" panel's
  own title.

  `countsDrill` (`'sent' | 'received' | 'todo' | 'hk' | null`) is the one
  shared piece of state for "which single list is currently drilled
  into" — Jim's own "the last Detail list," singular, is why this isn't
  four independent per-section flags. While drilled (`isDrilling`), every
  other band/subcard, Search, and the new "Main Screen Display" panel are
  hidden entirely (each wrapped in `{(!isDrilling || countsDrill ===
  '<section>') && (...)}` — two sibling elements under one such
  conditional needs a Fragment, a real mistake caught by `npx tsc
  --noEmit` on the first pass for ToDos' band+subcard and Search's
  band+searchbar, both fixed by wrapping in `<>...</>`). A new Back band
  (right after the header) shows the section as its title with the picked
  chip + count to the right, and a plain **Close** (Jim: "should just be a
  Close," not "← Back to Counts") that doesn't touch
  `sentFilter`/`receivedFilter`/`todoFilter`/`hkTab` themselves — same as
  Details mode already remembering whichever chip was last picked. Enter/
  Return does the same thing as Close while drilled in (a `keydown`
  effect gated on `isDrilling`) — a real, literal ask ("the enter key
  while viewing the list should return to the main screen"), not just a
  confirmation question, clarified directly before building. A zero-count
  chip opens a small `.scrim`/`.modal` "Nothing to Show" dialog ("No
  details available for this choice.") instead of drilling into an empty
  list, reusing the app's own existing dialog pattern verbatim.

  `npx tsc --noEmit`/`npm run lint` both clean. **Migration 117 not yet
  confirmed run** — until Jim runs it, `main_screen_display` reads as its
  own column default ('details') for every account, so nothing changes
  for anyone in the meantime. See `docs/Week7+ - SQL history.txt`'s own
  migration 117 header comment for the full write-up and verify block.
- **Migration 117 confirmed run by Jim, 2026-12-24.** The Main Screen
  "Counts" vs "Details" presentation (immediately above) is now fully
  live, including persistence — `profiles.main_screen_display` is a real
  column, not just reading its own default.
- **Main Screen Search: Date Range scope removed, "All" renamed "Text"
  (2026-12-24).** Jim: "the Search 'Dates' chip and its related
  presentation is not needed - the same search can be done in Advanced.
  The 'All' chip name should change from 'All' to 'Text'." `searchScope`
  narrowed from `'all' | 'daterange' | 'advanced'` to `'all' | 'advanced'`
  (the internal `'all'` value is unchanged — only the chip's visible label
  is now "Text" — so no sessionStorage/round-trip key needed renaming).
  Removed outright: the "Dates" chip, the paired From/To Due Date fields
  (`.daterange-fields`/`.drfield`, this screen's own top-level `fromDate`/
  `toDate` state and their sessionStorage persistence), `matchesDateRange()`,
  and every `searchScope === 'daterange'` branch in `filteredSent`/
  `filteredReceived`/`filteredTodos`. `selectSearchScope(next)` (previously
  toggling between two non-Advanced scopes) simplified to a no-argument
  `selectTextScope()`, since Text is now the only non-Advanced scope to
  return to. **Advanced Search Filters' own, separate Date Type section
  (`advDraft.fromDate`/`toDate`, `matchesAdvancedDateRange`) is completely
  unaffected** — same field names, different (unrelated) state, and
  exactly the feature Jim pointed at as already covering this need.
  `npx tsc --noEmit`/`npm run lint` both clean. Hand-synced into
  `design/screens/WYP_main_screen_counts_palette1.html`'s own decorative
  (non-functional) scope `<select>` too, for consistency — that file's own
  search scope was never a real implementation of this feature either way.
  No migration.
- **Print/Calendar icons hidden in Main Screen's Counts summary view
  (2026-12-24, `MainScreen.tsx`).** Jim: "The Print and Calendar icon/
  buttons are not needed in the summary view of Main screen sections - no
  chip is yet selected - these icons are only needed when a list is
  shown." Each of Sent/Received/ToDos' own `.subicons` (Print + Calendar
  View) is now wrapped in `{!<section>ShowingSummary && (...)}` — hidden
  only at Counts mode's Level-1 summary (no chip selected, nothing to
  print/view yet); shown as before once a chip is selected (drilled-in
  Counts, or Details mode, which is never in the summary state). `npx tsc
  --noEmit`/`npm run lint` both clean.
- **Three fixes from the first real-phone verification of the Counts/
  Details presentation (2026-12-24, `MainScreen.tsx`,
  `app/src/lib/barnabyContent.ts`, `BarnabyIcon.tsx`).** Jim: "verify it on
  a real phone - the main is updated." Three issues reported.
  (1) **Housekeeping's drilled-in band was a duplicate** — Back band said
  "Housekeeping" + a "Tasks" chip badge + Close, then the real
  `.hk-band`/`.subhead-top` below it said "Housekeeping" again with Log
  Out — read as the same thing shown twice. "It would read better to show
  on that level the elected chip name, e.g. 'Tasks' and the 'Logout'
  button." `backBandInfo`'s own hk branch now returns `{kind: 'hk', title:
  label}` (the selected tab's own name, no separate chip badge — the title
  already says it) instead of `{title: 'Housekeeping', chipClass, label,
  count}`; the Back band itself gained a `kind` discriminator so Housekeeping
  renders its own shape — a stacked two-row `.hk-band`/`.hk-band-row` (title
  + Close on row one, Log Out right-aligned on row two via
  `.hk-band-row-end`) rather than cramming title + 2 buttons onto one row,
  the exact overflow shape this file's own 2026-10-21 history already
  flagged on a phone (worse here, since "Pre-Release Tester" is a much
  longer title than "Housekeeping"). The real `.band.hk-band` underneath
  (title "Housekeeping" + Log Out) is now hidden outright while drilled
  into Housekeeping too (its own wrapper condition widened from
  `!isDrilling || countsDrill === 'hk'` to plain `!isDrilling`) — fully
  replaced by the Back band above it, not shown alongside it. (2) **A real
  flash of the Details presentation before Counts on every load** — the
  "whole story, one non-scrolled page" presentation would otherwise render
  as a flash of the familiar scrolling Details screen first. Root cause:
  `mainDisplayMode`'s own `useState` had no client-side cache at all —
  always started hardcoded `'details'` and only flipped to a saved
  `'counts'` choice once `loadPrefs()`'s own account round trip resolved,
  flashing Details on every single load in the meantime (not just a
  first-ever one). Fixed the same way `main_chip_prefs` already solved the
  identical problem for the filter chips (2026-08-13): a new sessionStorage
  fast-path cache, `wyp.mainDisplayMode` — read once as the lazy initial
  state, written on every real change (`loadPrefs()`'s own resolution,
  and `handleSetMainDisplayMode`'s optimistic write and its revert-on-
  failure) — so a returning visit in the same tab shows the right mode
  immediately; only a session's genuinely first-ever load still briefly
  shows Details until the real fetch resolves, same accepted tradeoff
  `main_chip_prefs` already made. (3) **Barnaby's speech bubble content
  override never varied** — Jim set two active rows for the same Screen/
  Section/State/Type match ("Main Screen — todo — Neutral," circled on his
  own screenshot) and only ever saw one of them, never both in rotation.
  Root cause: `resolveBarnabyOverride()`'s own random pick (`matches[Math
  .floor(Math.random() * matches.length)]`) was only ever made ONCE, in a
  `useEffect` keyed on the icon's own screen/section/state/etc., which for
  a Main-Screen-section Barnaby never changes after mount — so the "random"
  pick was made exactly once per page load and then held fixed for the
  rest of that mount's lifetime, never re-rolled on a later open of the
  same bubble. Fixed by splitting the concern in two: the mount effect now
  only fetches and caches the raw active rows (`messageRows` state, plus
  an initial pick for the very first render's own `aria-label`); the actual
  **pick** is now re-rolled inside `openBubble()` itself, every single time
  the bubble is opened (hover-in on desktop, tap on mobile) — "rotate
  through various suggestions... select which to present randomly" means a
  fresh roll on each open, not once per page load. `npx tsc --noEmit`/`npm
  run lint` both clean across all three files. No mockup for any of these
  — this feature family has none beyond Jim's own pasted screenshots.
- **Repeating chip added to Main Screen's Counts summary; its count shown
  everywhere; colored with Barnaby's own purple (2026-12-24,
  `MainScreen.tsx`, `app/globals.css`).** Jim: "the repeating chip does not
  show up in the main summary page, the Repeating count is not shown in
  the chip or the heading of its list page, the color purple for Barnaby
  could be used for the Repeating Chip text and outline." Three real gaps,
  all in the Counts/Details presentation built 2026-12-24 (migration 117)
  — the Repeating chip (2026-09-18) predates that whole feature and was
  never carried into it. (1) Sent's and ToDos' Counts-mode Level-1 summary
  row (`sentShowingSummary`/`todoShowingSummary`) never had a Repeating
  chip at all, only All/Open/Overdue/Done — added
  `enterCountsDrill('sent'|'todo', 'repeating', ...)` chips to both,
  widening `enterCountsDrill`'s own `status` parameter from `Exclude<
  FilterValue, 'repeating'>` to plain `FilterValue` (received never offers
  it, so nothing elsewhere could ever pass it there). (2) The Repeating
  chip's own count — in both the Details-mode chip and the new Counts
  chip, plus the drilled-in Back band's own "heading" — reused
  `repeatingSentIds.size`/`repeatingTodoIds.size`, moved earlier in the
  file (above `sentCounts`/`todoCounts`, which now each gain their own
  `repeating` field) so both counts memos could read it; `receivedCounts`
  gained a hardcoded `repeating: 0` purely so all three objects share one
  shape for `backBandInfo`'s shared lookup (Received never actually offers
  this filter). `backBandInfo`'s own count/label/chipClass ternaries each
  gained a `filter === 'repeating'` branch, so drilling into Repeating now
  shows its real count in the Back band exactly like every other filter.
  (3) New `.chips .chip.repeat`/`.chip.repeat.sel`/`.chip.repeat
  .ccount-filled` CSS reuses `--barnaby-state-repeating` (the same purple
  `BarnabyIcon.tsx`'s own Repeating state already uses) for the chip's
  text + border — always colored when the chip is active, same as
  `.chip.over`/`.chip.done`'s always-colored text, extended to the border
  too per Jim's own "text and outline"; `.chips .chip:disabled` (same
  specificity, later in the cascade) still wins when there's nothing to
  repeat, so an inactive Repeating chip keeps its existing muted grey look
  unchanged. Applied to the `repeat` class at all four chip call sites
  (Sent/ToDos × Counts-summary/Details). `npx tsc --noEmit`/`npm run lint`
  both clean. No mockup — this feature family has none beyond Jim's own
  chat messages.
- **Repeating chip's purple/count fixed — real bug, a scoped CSS custom
  property referenced from outside its own scope; drilled-in list headers
  simplified to one real band each, not a separate invented one
  (2026-12-24, `MainScreen.tsx`, `app/globals.css`).** Jim, same-day
  follow-up, real phone: "The Repeating count is not displaying - and the
  text/outline for the button is not purple as the item held by Barnaby.
  All of the Count screen's detailed lists could have a shorter header with
  the format shown for Requests Received." (1) **Real bug**: the previous
  batch's `.chip.repeat` CSS referenced `var(--barnaby-state-repeating)`,
  but that custom property is deliberately scoped to `.barnaby` alone
  (`BarnabyIcon.tsx`'s own header comment, 2026-12-19) — CSS custom
  properties only cascade to descendants of the element that declares
  them, and no Repeating chip sits inside a `.barnaby`-classed element, so
  the reference resolved to nothing everywhere it was used: `color`/
  `border-color` fell back to their ordinary values (no purple at all —
  Jim's second report), and `.chip.repeat .ccount-filled`'s own
  `background` fell back to transparent while its inherited `color: #fff`
  stayed — a white digit on a white/transparent pill, invisible against
  the page (Jim's first report, "the count is not displaying" — the number
  was there, just unreadable). Fixed with `var()`'s own second argument, a
  literal fallback matching Barnaby's own hex (`var(--barnaby-state-
  repeating, #7C3AED)`), rather than promoting the value into a real
  `:root` token — which would also obligate syncing all 17 Palette 1
  mockups' own `:root` block for a mascot-only accent none of them draw.
  (2) Removed the generic "Back band" (the invented title+chip-badge+Close
  row stacked above each real section band) entirely — "a shorter header
  with the format shown for Requests Received" means one real band, not
  two: each of Requests/ToDos/Housekeeping's own already-visible band (each
  already shown while drilled into its own children) now grows a Close
  button of its own, grouped with its existing Create Request/Create ToDo/
  Log Out button in a `.bandcluster`, while the subcard beneath keeps its
  ordinary interactive chip/tab row (not a frozen "selected" badge) exactly
  as Details mode already renders it — no new rendering needed there, only
  the extra band removed. **Supersedes the earlier same-day Housekeeping
  fix** (showing the selected tab's own name, e.g. "Tasks," as the drilled-
  in title) — this later, more uniform instruction is the one actually
  followed; Housekeeping's band is back to a single row (title +
  Log Out + conditional Close), the `.hk-band`/`.hk-band-row` two-row
  stacking no longer used anywhere in this file (left defined in
  `globals.css`, unreferenced, same precedent this file already
  established for an unreferenced class) — the known 2026-10-21 phone-
  width overflow this stacking was built to avoid doesn't reapply here,
  since Log Out + Close are both short labels, the same combined width as
  Create Request + Close, which Jim's own screenshot already confirmed
  fits comfortably. `npx tsc --noEmit`/`npm run lint` both clean. No
  mockup — this feature family has none beyond Jim's own screenshots.
- **Main Screen's Counts-mode drilled-in list now survives a round trip to
  Create Request/ToDo, an existing row's own Detail/Response screen,
  Calendar View, or a Housekeeping row (2026-12-24), no migration.** Jim:
  "When on a detail list from Counts summary, after opening a Create ToDo
  or Create Request - the Cancel returns to the Main screen summary
  instead of to the Detail list as expected," then, before Save was even
  tried, "it should also return to the detailed list" — both exit paths,
  not just Cancel — and, separately, "seems you found that the edit detail
  item has the same issue" (an existing row's own Detail/Response screen).
  Root cause: `countsDrill` (which single list, if any, is currently
  drilled into) has never had any persistence at all, by original design
  — "a fresh visit always starts at Level 1" — so any navigation away from
  Main Screen and back (Create Request/ToDo's own Save/Cancel, a clicked
  row's own Close/Cancel, Calendar View's own back, a Housekeeping row)
  remounts the whole screen with `countsDrill` reset to `null`, landing on
  the Level 1 summary regardless of which list was actually open.

  Fixed with the same consumed-once round-trip marker shape
  `MAIN_SEARCH_ROUNDTRIP_KEY`/`ArchiveForm.tsx`'s own
  `ARCHIVE_ROUNDTRIP_KEY` already established — `MAIN_COUNTS_DRILL_KEY`
  (`readStoredCountsDrill()`, a new lazy `useState` initializer for
  `countsDrill` itself) restores the drilled section only across the one
  round trip that set it; a genuinely fresh visit (sign-in, closing/
  reopening the browser) still always starts at Level 1, unchanged. The
  marker is set in four places, all before navigating away: `openDetailRow()`
  (already shared by every Sent/Received/ToDo row's own click/Enter-key
  handler, and already does the equivalent save for search) now also saves
  `countsDrill` alongside its existing search marker; new
  `markCountsDrillRoundTrip()` covers the three places that don't go
  through `openDetailRow` — the Create Request/Create ToDo `<Link>`s'
  own `onClick` (navigation still happens normally via the Link's own
  `href`, the handler only records the marker first), the three
  Print-row-adjacent Calendar View icons, and — via one wrapper,
  `handleHkRowActivate()`, inside `renderHkRows()` itself rather than
  editing all ~17 individual `onClick`s — every Housekeeping row; harmless
  no-op for the few rows that only open an in-place dialog (Install,
  Feedback) rather than actually navigating. The marker is cleared in the
  same existing consumed-once mount effect that already clears the search
  one. `npx tsc --noEmit`/`npm run lint` both clean. No mockup — this
  feature has none beyond Jim's own report.
- **Two Android real-phone fixes: Close button wraps instead of clipping
  off-screen; the hardware back button now closes a Counts-mode drill
  instead of exiting the app (2026-12-24), no migration.** Jim: "on the
  Android - the Close button needs to wrap to the next line, when clicking
  '<' while in a detailed list - it closed the app instead of returning to
  the summary counts screen." (1) The three drilled-in section bands
  (Requests/ToDos/Housekeeping, previous entry) each grew a `.bandcluster`
  holding Create Request/Create ToDo/Log Out + the new Close button — but
  `.band` itself never wraps, so title + 2 buttons past a narrow Android
  width silently clipped Close off-screen (`html, body { overflow-x:
  hidden }`, 2026-11-16) instead of visibly wrapping it. New
  `.band.wrap-actions` modifier (scoped, not a change to `.band` itself,
  which dozens of unrelated single-button screens also use) lets the row
  wrap, with `.bandcluster` taking its own full-width, right-aligned second
  line when it doesn't fit alongside the title — applied to all three of
  those bands' own `className`. (2) Real bug: Main Screen's Counts-mode
  "drill" into a single list is pure client-side React state
  (`countsDrill`), never a pushed browser/WebView history entry — so
  `PWAProvider.tsx`'s own Android hardware back-button listener
  (2026-11-10) found nothing real to go back to while drilled in and fell
  through to its own "nowhere left, exit the app" branch, instead of just
  closing the drill the way the on-screen Close button already does
  correctly. New `app/src/lib/nativeBack.ts` — a small, generic in-page
  interception registry (`registerBackHandler`/`handleNativeBack`), not
  specific to this one screen, in case a future overlay/drill elsewhere
  wants the same "handle back myself before falling through to real
  history/exit" behavior. `PWAProvider.tsx`'s `backButton` listener now
  tries `handleNativeBack()` first; `MainScreen.tsx` registers a handler
  (re-registered whenever `mainDisplayMode`/`countsDrill` change, so its
  closure always sees the current value) that closes the drill and claims
  the press whenever one is active, same gating as the existing Enter-key
  effect. Pure JS/web fix — no native Swift/Kotlin touched, so no app
  rebuild needed; ships the moment this deploys, same as any other code
  change, since the installed app loads the live site remotely. `npx tsc
  --noEmit`/`npm run lint` both clean. No mockup — this feature family has
  none beyond Jim's own report.
- **Two more fixes from the same Android verification: a real regression in
  the previous entry's own wrap fix, plus Sent/Received's Counts-summary
  title moved inline to save a line (2026-12-24), no migration.** Jim:
  "The buttons for section titles shifted to a second line (see pasted-
  in). In the summary presentation on the Android, a line could be saved
  by having the chips start on the same line after Sent or Received (since
  the Calendar and Printer icons are not shown) - instead of on the next
  line. On the iPhone, for consistency the same could be done - but it
  already is only two lines instead of three." (1) **Real regression**:
  the previous entry's `.band.wrap-actions` modifier was applied
  unconditionally to all three section bands (Requests/ToDos/
  Housekeeping), including the ordinary Level-1-summary state, which has
  only ONE button (Create Request/Create ToDo/Log Out) — no Close at all.
  `flex-wrap: wrap` itself never causes wrapping unless content already
  doesn't fit, so this surfaced a pre-existing, marginally-too-tight width
  on this phone (Barnaby icon + title + button) that previously clipped
  invisibly rather than visibly wrapping — but a visible wrap where there
  used to be none at all reads as a real regression either way. Fixed by
  applying `wrap-actions` conditionally — `` `band${isDrilling ? '
  wrap-actions' : ''}` `` — so the class (and the wrap behavior it enables)
  only activates exactly when Close is actually being rendered alongside
  the other button, restoring the single-button case to its exact
  pre-existing, unwrapped layout. (2) Sent's and Received's own Counts-
  summary chip row (`sentShowingSummary`/`receivedShowingSummary`) always
  showed the "Sent"/"Received" title on its own dedicated line (inside
  `.subhead-top`) above the chip row — a separate block, even though
  Print/Calendar (the only other thing `.subhead-top` ever held) are
  already hidden during the summary, leaving that whole line with nothing
  but the title on it. `.subhead-top` (title + icons) is now skipped
  entirely in the summary case; the title instead renders as a plain
  `<span className="subname">` placed as the *first item inside* the
  summary `.chips` div itself, so it participates in the exact same
  flex-wrap row as the All/Open/Overdue/Done/Repeating chips — mirroring
  how ToDos' own summary row already had no separate title line at all
  (ToDos' title lives on the outer "ToDos" band, not its subcard). Details
  mode, searching, and drilled-in views are completely unchanged — still
  the original separate title+icons row — this only touches the Level 1
  summary state, the one case Jim's screenshot actually showed and the one
  case where no icons are ever competing for that line's room. Scoped
  identically on both platforms (no device-specific branching), matching
  Jim's own "for consistency" wording — iPhone already rendered fewer
  lines before this change, so the improvement there is smaller but the
  code is the same either way. `npx tsc --noEmit`/`npm run lint` both
  clean. No mockup — this feature family has none beyond Jim's own
  screenshot.
- **Sent/Received/ToDos chip order changed from All/Open/Overdue/Done/
  Repeating to All/Open/Done/Overdue/Repeating, everywhere these chips
  appear — Done and Overdue swapped (2026-12-24), no migration.** Jim: "On
  Android, it wraps int[o] a 3-line result because of the length of the
  'Overdue' chip. If the order of the chips were modified... Android would
  have a 2-line presentation for Sent... does that change cause any other
  problems?" Answered directly: no — chip display order has no functional
  dependents anywhere in the codebase (filtering/sorting/the sessionStorage
  round-trip restore/print reports all key off the `sentFilter`/
  `receivedFilter`/`todoFilter` *value*, never position); the only visible
  side effect is tab/keyboard order shifting to match, which is the
  correct behavior, not a regression. Applied uniformly — both the Counts-
  summary chip row and the Details-mode chip row, for all three sections
  (Received has no Repeating chip, otherwise identical) — rather than only
  the one Sent-summary row that happened to be wrapping, so the order
  reads consistently regardless of presentation mode or section. `npx tsc
  --noEmit`/`npm run lint` both clean. No mockup — this feature family has
  none beyond Jim's own report.
- **ToDos' Details-mode Print/Calendar icons switched from a flex sibling
  to a float, so they only narrow the chip row's first line instead of
  every wrapped line (2026-12-24), no migration — a reasoned CSS fix, not
  yet visually confirmed.** Jim: "the printer and calendar icons block the
  available space for the chips vertically. If it was possible to do that
  only for the 1st line - the ToDos heading would be 2-lines instead of
  three lines." Root cause: `.subhead.todos-head` was `display: flex` with
  `.chips` (itself `flex-wrap`, 2-3 internal lines) and `.subicons` as two
  SIBLING flex items — a flex item claims its own column for the parent's
  *entire* cross-axis height, so the icons' width was subtracted from the
  available width on every one of `.chips`' own wrapped lines, not just
  the first (visual) line they actually sit on — a flex container is one
  rectangle for its whole height, not a shape that narrows only where a
  sibling overlaps it. A CSS float does exactly what a flex item can't:
  it narrows only the lines it vertically overlaps, and ordinary in-flow
  content below its bottom edge reclaims the full line width automatically
  — the standard "sidebar + wrapping body text" technique. Floats have no
  effect on flex items, so `.chips` itself could no longer stay
  `display: flex` here; dropped to plain `display: block` for this one
  scoped selector (`.subhead.todos-head .chips`) — its own `<button>`
  children are already `inline-block` by their native default, so they
  wrap as ordinary text-flow content around the float with no further
  change, and `.chip`'s own `gap` (meaningless outside flex/grid) became
  a per-button `margin: 0 6px 6px 0` instead. `.subhead.todos-head` itself
  gained `overflow: hidden` as a clearfix, so its own background still
  extends to cover the floated icons' full height. **A float only shapes
  in-flow content that comes *after* it in DOM order** — `.subicons` was
  moved before the chips ternary in the JSX (its own `float: right` still
  visually pins it to the top-right corner regardless of source order;
  only the wrap-avoidance direction depends on order) — the old, now-
  duplicate `.subicons` block after the ternary was removed. Scoped
  entirely to `.subhead.todos-head`'s own selectors — `.subhead.hk-head`
  (no icons at all) and `.subhead.acct-head` (a different screen, same
  flex shape, never reported as a problem) are untouched. `npx tsc
  --noEmit`/`npm run lint` both clean. **Flagged explicitly**: this is a
  real, standard CSS technique reasoned through carefully (not guessed),
  but this sandbox has no way to render or screenshot the actual layout —
  ask Jim to confirm on his next real-device pass before treating this as
  settled; easy to revert to the prior flex shape if it doesn't look
  right. No mockup — this feature family has none beyond Jim's own report.
- **Real bug, same-day follow-up: `.band.wrap-actions` forced a 2-line
  layout unconditionally, even on a wide Windows desktop window
  (2026-12-24, `app/globals.css`).** Jim: "The Requests Sent and Received,
  and ToDos detail list screens from the Counts summary do not present
  the Create and Close buttons on the title line" — a Windows screenshot
  showed "ToDos" alone on line 1, "Create ToDo"/"Close" always stacked
  below on line 2, despite clearly enough room for all three on one line.
  Root cause: the earlier fix's `.band.wrap-actions .bandcluster { flex-
  basis: 100%; ... }` is a *static* declaration, not a conditional one —
  it forces `.bandcluster` to always claim the full width of whatever
  line it's on, which (combined with `flex-wrap: wrap`) makes the browser
  push it to its own second line *unconditionally*, regardless of actual
  available width — `flex-wrap: wrap` alone already does the right thing
  responsively, and `.bandcluster`'s own pre-existing `margin-left: auto`
  keeps it right-aligned whether it shares the title's own first line
  (plenty of room, e.g. a wide desktop window) or genuinely wraps to a
  line of its own (a narrow phone) — auto-margin on a lone flex item still
  consumes all the free space on whichever line it ends up on. Removed
  `flex-basis: 100%`/`justify-content: flex-end` entirely; `.band.wrap-
  actions { flex-wrap: wrap; }` alone is sufficient. `npx tsc --noEmit`/
  `npm run lint` both clean (CSS-only change). No mockup — this feature
  family has none beyond Jim's own screenshot.
- **Features band (Create Request, Request Detail, Create ToDo, ToDo
  Detail) collapsed into a disclosure pulldown, always starting closed —
  new (2026-12-25), no migration.** Jim, with his own mockup: concerned
  that five checkboxes for features a person may rarely touch were
  permanently occupying screen space/visual clutter on every visit, while
  still wanting them "immediately accessible" — proposed a bordered
  "Features: Add, Edit or set defaults" header with a chevron, collapsed
  by default, expanding on click to reveal the exact checkbox rows this
  band has always had. Reviewed and confirmed before building (always
  starts collapsed every visit, no persisted open/closed state — a
  per-item screen doesn't need Account Options' own longer-lived Show/Hide
  memory). New `featuresOpen` state (`useState(false)`, no sessionStorage)
  on all four screens; the always-visible `.featuresband-label` text
  ("Features - Manage default settings") is replaced by a `<button
  className="featuresband-toggle">` showing "Features: Add, Edit or set
  defaults" plus a ▲/▼ chevron (the same unicode arrows Main Screen's/
  Archive's own `ColSort` already uses for its own sort-direction
  indicator) — toggling `featuresOpen` on click; the checkbox rows (now
  wrapped in a new `.featuresband-body`) render only while open. "Manage
  default settings" moved from the header line into the first checkbox
  row itself (right-aligned via `.featuresband-link`'s new `margin-left:
  auto`), matching Jim's own mockup placement. New CSS:
  `.featuresband-toggle` (bordered, `--brand-blue`-outlined button meant to
  read as a clickable pulldown, closest look to a native `<select>`) and
  `.featuresband-chevron`; `.featuresband-label` (no longer referenced
  anywhere) removed outright rather than left unused, since every one of
  its four call sites was being touched in this same batch anyway. `npx
  tsc --noEmit`/`npm run lint` both clean across all four files. No
  mockup file — Jim's own pasted image is the only reference.
- **Four real-phone follow-ups on the Features-band disclosure and its
  surrounding screens, same day (2026-12-25), no migration.** (1)
  **"Set Defaults" wording/sizing** — the "Manage default settings" link
  (now renamed "Set Defaults," per Jim's own mockup/explicit ask) was
  rendering at its own plain-link size; `.featuresband-link` now matches
  `.featurecheck span`'s own 12.5px/600-weight, keeping only its blue color
  and underline as the distinguishing treatment — across all four screens
  (Create Request, Request Detail, Create ToDo, ToDo Detail). (2) **Main
  Screen Display still flashed Details before Counts, even with yesterday's
  sessionStorage fast-path cache in place** — root cause: the native
  Android/iOS wrapper's WebView tears down `sessionStorage` on a full app
  close/reopen, which a tester does far more often than a desktop browser
  tab closes, so the fast-path cache was empty on nearly every real test.
  Switched `MAIN_DISPLAY_MODE_KEY` to `localStorage` (`MainScreen.tsx`,
  all four read/write sites) — a better match anyway, since this is a real
  account preference meant to persist indefinitely, unlike the
  deliberately tab-scoped filter-chip keys it was patterned after.
  (3) **Main Screen Display chip labels lengthened** — "Counts"/"Details"
  → "Counts only"/"Details with counts," per Jim's own "the brevity is not
  needed." (4) **Barnaby showing Completed instead of Repeating for an
  actively-repeating, Done item** — a real precedence bug in all four
  Barnaby-equipped screens (`TodoDetailForm.tsx`, `RequestDetailForm.tsx`,
  `ResponseDetailForm.tsx`, `RequestResponseForm.tsx`), not just ToDo
  Detail where Jim first noticed it: the 2026-12-19 rollout checked Done
  before Repeat everywhere, so a repeating item marked Done always showed
  "Completed" — directly contradicting the Repeating state's own
  established Barnaby copy, "Repeating is not affected by a Done status
  for this item," which could never actually be seen under that ordering.
  Fixed by checking Repeat first in all four — a repeating item is still
  an active series regardless of Done, since generation runs off Due Date,
  never Done Date (CLAUDE.md's own 2026-08-21 Repeat history). `npx tsc
  --noEmit`/`npm run lint` both clean across all six touched files. No
  mockup for any of these.
- **Request Detail's manual Send Reminder button no longer shows purely
  from being overdue — confirmed, not a bug, then changed on the owner's
  own instruction (2026-12-25, `RequestDetailForm.tsx`), no migration.**
  Jim's own follow-up report traced to its real cause: `sendReminderPanel()`'s
  overdue-alone trigger (migration 044, 2026-08-22/23) predates the
  Features band (2026-11-02/12-07) ever existing — back then, hiding
  Reminders never actually disabled anything, so showing this manual
  button independent of whether Reminders was checked made sense. Now
  that unchecking Reminders and choosing "Turn Off" genuinely clears all
  four underlying reminder fields for the item, Jim confirmed the Request
  he tested really was overdue (ruling out an actual logic bug) and asked
  for the behavior itself to change: "Unchecking + clearing Reminders
  should also suppress it while overdue." Dropped the standalone
  `!isOverdue` clause from the panel's own early-return — it now shows
  only when the Features band's Reminders checkbox is on (`remindersShown`,
  unchanged — true regardless of overdue, per the 2026-12-07 behavior)
  **or** Account Options' own "Always show Send Reminder button" override
  is on, which still bypasses everything else exactly as before. `isOverdue`
  itself is untouched and still drives the red Due Date styling and
  Barnaby's own Overdue state. `npx tsc --noEmit`/`npm run lint` both
  clean. No mockup — this feature family has none beyond Jim's own report.
- **Same-day follow-up, supersedes the "Always show" override above: Jim
  confirmed the Request was overdue, then changed the rule outright —
  "If the Default is to show it, it should be shown - but if Reminders is
  unchecked - it should be cleared" (2026-12-25, `RequestDetailForm.tsx`),
  no migration.** Read literally: no exception for the account-level
  "Always show Send Reminder button" toggle (migration 044) anymore —
  unchecking the Features band's own Reminders checkbox clears the button
  unconditionally, full stop. The other half ("the Default... shown") falls
  out for free: `requestRemindersEnabled`'s own initial checked state
  already is that Default — pre-filled from the account's Reminders
  default (or the Request's own existing reminder data, see `load()`) —
  so nothing new was needed there. `sendReminderPanel()`'s gate simplified
  to `remindersShown` alone (`requestRemindersEnabled && !archived &&
  !done`); `alwaysShowSendReminder` state, its `load()` fetch, and
  `always_show_send_reminder` in the `.select()` string are all removed
  from this file outright, not left as dead code. **Flagged, not silently
  decided**: Account Options' own "Always show Send Reminder button"
  toggle (`AccountForm.tsx`) and the `profiles.always_show_send_reminder`
  column are both left completely untouched — the setting still exists
  and still saves, it simply has no effect on Request Detail as of this
  change; worth a follow-up on whether it should be retired from Account
  Options too, or whether this reading was wrong. `npx tsc --noEmit`/
  `npm run lint` both clean. No mockup — this feature family has none
  beyond Jim's own report.
- **"Always show Send Reminder button" retired outright from Account
  Options — migration 118, DRAFTED, NOT YET CONFIRMED RUN (2026-12-25).**
  Jim's own follow-up to the entry above: "Remove the Always show toggle
  from Account Options." With Request Detail no longer reading it at all
  (same-day fix immediately above), the toggle had zero remaining effect —
  removed, not left as dead-but-harmless: the checkbox/local state/
  `.select()` fetch in `AccountForm.tsx`, and the `profiles.always_show_
  send_reminder` column itself, dropped outright via migration 118. Same
  "if you're certain something is unused, delete it completely" posture
  this app already applies elsewhere, and the same precedent migration 044
  itself already set for the old shared `reminder_default_day_before/
  day_of/day_after` trio (fully dropped once its two split successors
  replaced it, not kept around). `docs/verify-all-migrations.sql` (the
  maintained, cumulative "migrations minus anything a later one drops"
  checklist) had its own `always_show_send_reminder` row removed to match,
  with a pointer comment to migration 118; its own object count corrected
  176 → 175. The one-time, already-run `docs/verify-migrations-034-041-
  044-048.sql` is left untouched — a point-in-time diagnostic snapshot of
  what was true when Jim ran it, not a living reference. Two comments in
  `app/api/email/send-reminder/route.ts` that mentioned the retired column
  by name (explaining why the button is clickable outside the strictly-
  overdue window) reworded to describe the behavior without naming a
  column that no longer exists. `npx tsc --noEmit`/`npm run lint` both
  clean. No mockup — this feature family has none beyond Jim's own report.
- **Account Options' Requests (sent) and ToDos sections reorganized into
  "Features"/"Reminder Defaults"/"Notifications" sub-groups, with the
  Reminder Defaults rows now expanding only once Reminders is checked —
  new (2026-12-25), no migration.** Jim: "The Account Options should be
  organized and presented more to be in sync with the Features checkboxes.
  And to make it 'simpler', for the Reminders checkbox - when checked, the
  various options and settings are then expanded below. Then a
  'Notifications' subsection for the last 2 items (Requests)." Confirmed
  the approach first, then built: each section's own five primary
  checkword-prefixed toggles (already matching the Features band's own
  order/naming since 2026-11-02) now sit under a new `.subname-sm`
  "Features" heading (reused from Main Screen's own "Main Screen Display"
  panel title, 2026-12-24 — same small bold-blue label, no new CSS
  needed). The four "Default: Day Before/Of/After/Minutes-Before Reminder"
  rows — previously always visible regardless of whether Reminders itself
  was on — now render only inside `{requestRemindersEnabled && (...)}` /
  `{todoRemindersEnabled && (...)}`, under their own "Reminder Defaults"
  heading; unchecking Reminders hides them again without clearing their
  saved values, same hide-not-discard convention every other optional
  section in this app already follows. Requests (sent) gained a
  "Notifications" heading directly above its existing two "Notify Me..."
  rows; ToDos has no equivalent (it has no Notify Me toggles at all, so no
  Notifications subsection was added there). `npx tsc --noEmit`/`npm run
  lint` both clean. No mockup — `AccountForm.tsx` has never had one.
- **Housekeeping collapsed into the same "Features expand-down treatment"
  disclosure (2026-12-26), Main Screen `MainScreen.tsx`, no migration.**
  Jim, with his own pasted mockup (two states, same window): "I think
  'Housekeeping' is too prominent and the item counts are only needed
  because of its level/placement. I have designed a modified presentation
  - with the 'Features expand-down treatment' - see pasted-in." Confirmed
  via a short recommendation first (agree with the direction; four
  consequences flagged and confirmed — retire the Counts-mode chip-count/
  drill-in machinery for Housekeeping specifically; reorder Search above
  Housekeeping; fold the "Main Screen Display" panel inside Housekeeping's
  own expanded body instead of its own standalone panel; always start
  collapsed, no persisted open/closed state), then "Build it that way."
  The always-visible band+subcard (title row, Barnaby, Log Out, a chip row
  that doubled as either a Counts-mode per-tab-count summary or Details
  mode's own selectable tabs) is replaced by one small bordered
  `.featuresband-toggle` ("Housekeeping ▼"/▲") that always starts
  collapsed; expanding it shows the same plain, no-count Tasks/Help/Admin/
  Pre-Release Tester chips + the selected tab's rows every time, regardless
  of whether Main Screen Display is set to Counts or Details — the whole
  `hkShowingSummary`/`enterHkDrill`/`countsDrill === 'hk'` mechanism is
  gone outright, not just hidden (`countsDrill`'s own type narrowed to drop
  `'hk'`, since nothing produces it anymore). No Barnaby icon on this one
  — same precedent the Features disclosure itself already set — so the
  Barnaby content seeded for `screen="main" section="housekeeping"`
  (migrations 115/116) goes unread now; left in place rather than deleted,
  same as every other orphaned-but-harmless leftover this file's history
  already accepts. **Log Out moved off the old band row into the expanded
  body** — Jim's own mid-build follow-up, "I forgot to include the Logout
  in the layout," confirmed it was an oversight in his own mockup, not an
  intentional removal — prepended (`hkLogoutItem`) to every tab's own item
  list via `hkItemsFor`, so it's reachable regardless of which tab happens
  to be selected, rather than buried under Tasks alone; a considered
  placement, not literally specified, flagged for Jim to redirect if he'd
  rather it stayed a separate always-visible control. The accordion gets
  its own round-trip restoration, parallel to `MAIN_COUNTS_DRILL_KEY`'s own
  shape — a new `MAIN_HK_OPEN_ROUNDTRIP_KEY`/`markHkOpenRoundTrip()`, called
  from every Housekeeping row click, so Close/Cancel on a destination
  screen (Account Options, Archive, etc.) lands back on the same expanded
  accordion rather than its collapsed default — and the existing Android
  hardware-back-button handler (`nativeBack.ts`, 2026-12-24) now also
  closes an open Housekeeping accordion before falling through to real
  history/exit, same as it already does for a Counts-mode drill. `npx tsc
  --noEmit`/`npm run lint` both clean. No mockup file — Jim's own pasted
  screenshot is the only reference.
- **Three real-phone follow-ups on the Housekeeping accordion, same day
  (2026-12-27), no migration.** Jim: "A small white band above Housekeeping
  (as used around the blue panels for status/count chips) would better
  visually separate it from Search. When first expanded, it only paints
  the content behind the footer - subsequent expansions in the same
  session move the screen up to about half of the Tasks height (which is
  enough). The Logout should be am always-visible button on the right
  within the Housekeeping accordian control." (1) New `.hk-featuresband`
  modifier adds `margin-top: 11px` — matches `.band`'s own margin-top,
  the same gap every other section's blue panel already gets from
  whatever precedes it — scoped to this one usage so Create/Detail
  screens' own Features disclosures (which already sit snugly under other
  content) are unaffected. (2) A real-phone-only quirk: the very first
  expansion in a session painted the newly-revealed content behind
  AppFooter instead of scrolling it into view, while every later
  expansion that session correctly auto-scrolled up partway on its own.
  Rather than rely on whatever makes the browser's own implicit behavior
  work the second time but not the first, a new `housekeepingBodyRef` +
  effect (keyed on `housekeepingOpen`) now explicitly calls
  `scrollIntoView({ block: 'nearest' })` on the expanded body every time
  it opens, on a short delay — same "delay + scrollIntoView" shape
  `lookupField.ts`'s own `scrollLookupFieldToTop` already established for
  an analogous real-device layout-settling issue. (3) Log Out moved off
  the previous batch's own `hkLogoutItem` list row (prepended to every
  tab's list) onto a real right-aligned button instead — a new `.hk-toprow`
  flex wrapper holds the tab chips on the left and a `.bandcluster`-wrapped
  Log Out button on the right (reusing `.bandcluster`'s own `margin-left:
  auto` right-alignment, the same convention every `.band` already uses),
  shown once, always, regardless of which tab is selected — `hkItemsFor`
  reverted to its own plain per-tab lookup with nothing prepended. `npx tsc
  --noEmit`/`npm run lint` both clean. Separately, Jim confirmed the
  Counts-only/Details-with-counts chips now expanding/contracting the
  Housekeeping accordion in place (rather than jumping the whole screen to
  the top, the old pre-this-batch behavior) is the preferred result —
  nothing to fix there.
- **Repeating chip's unselected-state outline dropped, for consistency with
  Overdue/Done (2026-12-28, `app/globals.css`, no migration).** Jim: "I
  think I spec'd it, but for consistency, the purple outline for the
  Repeating chip should be dropped." The 2026-12-24 build of `.chips
  .chip.repeat` (his own spec at the time: "the color purple for Barnaby
  could be used for the Repeating Chip text and outline") set both `color`
  and `border-color` unconditionally — unlike `.chips .chip.over`/
  `.chip.done`, which only ever color the text while unselected, reserving
  the colored border for the `.sel` variant. `.chips .chip.repeat` now
  matches that pattern (text color only); `.chips .chip.repeat.sel` is
  unchanged, so the purple outline still shows once the chip is actually
  selected, same as Overdue/Done's own `.sel` treatment. CSS-only — no
  `.tsx` touched. `npx tsc --noEmit`/`npm run lint` both clean.
- **All/Open status chips each get their own consistent color, matching
  Done/Overdue/Repeating — same day (2026-12-28), no migration.** Jim: "When
  status chips are selected, for All and Open, the text color and Outline
  changes from black to blue. Done, Overdue, and Repeating follow their
  text colors. All and Open both show as black text when not selected.
  Let's change Open to blue text and outline and have All be black text and
  outline. Then all chips would have their own color patterns." Open had no
  modifier class at all before this — it silently fell through to the
  plain `.chip`/`.chip.sel` defaults (black unselected, blue selected),
  indistinguishable from All. New `.chips .chip.open { color: var(--brand-
  blue); }` makes it blue at rest too, matching Overdue/Done/Repeating's own
  "colored text whether selected or not" pattern; `.chip.open.sel` is
  numerically identical to the plain `.chip.sel` default (both brand-blue)
  but written explicitly for symmetry with the other four, same as
  `.chip.repeat.sel` already is. All needed the opposite fix — it still
  falls through to the plain `.chip` default (ink) while unselected, but a
  new `.chips .chip.all.sel { border-color: var(--ink); color: var(--ink);
  ... }` overrides the plain `.chip.sel` default (which would otherwise turn
  it blue) back to ink, so All is the one pattern that never changes
  regardless of selection. Same-day follow-up, mid-turn ("count backgrounds
  would need to match..."): the `.ccount` count-badge background follows
  the identical per-type convention (`.chip.over .ccount-filled`/
  `.chip.done .ccount-filled`/`.chip.repeat .ccount-filled`, each already
  color-matched) — added `.chip.all .ccount-filled { background: var(--ink);
  }` (a real fix — the base `.ccount-filled` defaults to brand-blue, so
  All's own count was blue until this) and `.chip.open .ccount-filled {
  background: var(--brand-blue); }` (redundant with that same default,
  kept explicit for the same symmetry reasoning). Applied the `all`/`open`
  modifier classes everywhere the shared `.chips`/`.chip` component renders
  an All/Open chip — both Main Screen's Counts-mode summary chips and its
  Details-mode selectable ones, for all three of Sent/Received/ToDos (12
  call sites), plus Advanced Search Filters' own Status chip row, which
  reuses the identical CSS and would otherwise have looked inconsistent
  with Main Screen's now-distinct colors — simplified there since the
  literal string values `'all'`/`'open'` already equal the class names
  needed, so the existing `s === 'overdue' ? 'over' : s === 'done' ? 'done'
  : s` ternary covers all four values with no new branch. Two genuinely
  unrelated chips that also happen to use the literal string `'all'`
  (Search's own Text/Advanced scope toggle, Advanced Search's own Any/All
  match-mode toggle) were deliberately left untouched — different concepts
  entirely, not status filters. `npx tsc --noEmit`/`npm run lint` both
  clean. No mockup — this is Main Screen's own established chip component.
- **Search collapsed into the same accordion as Housekeeping; larger
  fonts/chevrons everywhere that component appears; Sent/Received
  subheadings bumped and recolored black; Counts becomes the real default
  — migration 119, confirmed run by Jim, 2026-12-27.** Jim,
  verifying the Housekeeping accordion/chip-color batches on a real
  phone, with a side-by-side pasted screenshot of the two states: "I like
  the idea of de-emphasizing all infrequently-used features. So, the
  Search can follow the same expand-to-use as Housekeeping. The font size
  for the titles of Search and Housekeeping can be larger... The
  accordian up/down arrow/icon could be larger as well... I also raised
  the font size and changed the color to black for the subheadings of
  'Sent' and 'Received' - which visually connects them better to the
  Requests heading... I have changed my mind. The summary 'Counts' view
  should be the default for the app." Then, mid-turn, a further
  generalization: "The up/down arrows and font sizes for Features could
  follow the main page Search and Housekeeping" — the logo-header dark-
  background question from the same message was explicitly deferred
  ("that is being discussed internally - so, ignore that at this point"),
  not touched.
  **Search is now a collapsed-by-default disclosure**, the exact same
  `.featuresband`/`.featuresband-toggle` shape Housekeeping's own
  accordion (2026-12-26) already established — supersedes the always-
  visible `.band` (Barnaby icon, "Search" `.glabel`, Text/Advanced scope
  chips) + always-visible `.searchbar` outright. No Barnaby icon on the
  collapsed pill, matching Housekeeping's own precedent and the pasted
  mockup, which draws both as identical plain pills with no bird — not
  literally instructed, flagged here rather than assumed uncontroversial;
  the Barnaby content already seeded for `screen="main" section="search"`
  (migrations 115/116) goes unread now, left in place, same as
  Housekeeping's own now-orphaned seed. New `searchOpen` state
  (`useState(false)`, no round-trip marker of its own, unlike
  `housekeepingOpen`) — the accordion body renders whenever `searchOpen
  || isSearching`, so an in-progress search's own field stays reachable to
  change or clear (the one requirement the pre-accordion band's own header
  comment already called out) without needing a separate persistence
  mechanism: `isSearching` is already correctly reconstructed the instant
  a round trip restores `searchText`/`searchScope` from their own existing
  `MAIN_SEARCH_ROUNDTRIP_KEY`. Android's hardware back button (the
  existing `nativeBack.ts` registry, already extended for Housekeeping)
  now also closes Search's own manual toggle — only when doing so has a
  visible effect (`searchOpen && !isSearching`, since `isSearching` alone
  keeps the body shown regardless of `searchOpen`) — a reasoned extension
  of the established pattern, not explicitly asked for this one control.
  **Font sizes raised on the one shared `.featuresband-toggle`/
  `.featuresband-chevron` rule itself** (13px/10px → 17px/15px) rather than
  a Main-Screen-only override — per Jim's own mid-turn follow-up, this
  also raises the "Features: Add, Edit or set defaults" disclosure on
  Create Request/Create ToDo/Request Detail/ToDo Detail to match, since
  all of them share this one CSS rule. New `.search-featuresband {
  margin-top: 11px }` mirrors `.hk-featuresband`'s own gap-above fix from
  the day before, now that Search needs the identical white-band
  separation from whatever precedes it (ToDos' own subcard). `.subname`
  ("Sent"/"Received") raised 18px → 20px and recolored from
  `var(--brand-blue)` to `var(--ink)` — matching `.glabel`'s own color
  exactly (the "Requests"/"ToDos" section titles), per Jim's own stated
  reasoning, while staying short of `.glabel`'s 23px so it still reads as
  a sub-level under it, not a duplicate.
  **`profiles.main_screen_display`'s real default flips from 'details' to
  'counts'** — migration 117 (2026-12-24) added the column NOT NULL
  DEFAULT 'details', so every existing account already has an explicit,
  non-null value today; changing only the column default (this file's own
  usual non-destructive shape) would do nothing for anyone who already has
  the column, which in practice is every real account right now, since
  this feature is only a few days old and nobody has had reason to
  deliberately pick 'details' over it. Migration 119 therefore also runs a
  one-time `update ... set main_screen_display = 'counts' where
  main_screen_display = 'details'` — a blanket reset of every row
  currently at the old default, not scoped to "never touched it," since
  there's no way to tell that apart from "deliberately chose 'details'"
  once the column is NOT NULL; judged low-risk given the tiny real account
  count and how recently this shipped, flagged in the migration's own
  header/verify comments as a pattern to be more careful with on a setting
  more people have actually made a real choice on. `MainScreen.tsx`'s own
  client-side fallbacks (the `mainDisplayMode` lazy `useState` initializer
  reading `localStorage`, and `loadPrefs()`'s `resolvedDisplayMode`
  computation) both flip the same way — 'details' is now the one value
  that has to be explicitly present; everything else reads as 'counts'.
  `npx tsc --noEmit`/`npm run lint` both clean. No mockup file — Jim's own
  pasted screenshot is the only reference.
- **Same-day follow-up, real phone: stray grey background under the
  Search field, and the accordion fonts sized back down to match the
  Create Request/ToDo button text (2026-12-27).** Jim: "The Search text
  box and magnifying glass have the wrong color background (the grey
  from the earlier layout). The fonts for the accordian are a little too
  large. Perhaps they should just be the same size as the button text for
  'Create ToDo' - which is slightly smaller than in my earlier example."
  `.searchbar`'s own `background: var(--band)` (the light grey the old
  always-visible `.band` + `.searchbar` pairing shared, forming one
  continuous grey block) was never removed when Search became a
  collapsed accordion the same day — now that `.searchbar` is just
  content inside `.featuresband-body` (already `--strip`-blue, already
  padded), that grey background plus its own separate footer-style
  padding were stacking a second, mismatched look on top. Dropped both
  (`background: transparent; padding: 0;`) — the only usage of this
  class in the app, edited directly. `.featuresband-toggle`'s own
  font-size (raised to 17px earlier the same day) dropped to 12.5px,
  matching `.btn`'s own exact size/weight (the "Create Request"/"Create
  ToDo" button text, per Jim's own literal comparison); `.featuresband-
  chevron` scaled down from 15px to 12px alongside it — still a bit
  larger than the original 10px, honoring Jim's own first-round "the
  up/down arrow/icon could be larger as well." Both rules are shared with
  the per-item Features disclosures on Create Request/ToDo and Request/
  ToDo Detail, so this resizes those too, same as the earlier raise did.
  Jim also caught a third real bug from the same phone: "The Search
  expands below the footer on the Android" — Search's own accordion
  shipped the same day as Housekeeping's but never got that control's
  own scroll-into-view fix (same root cause: newly-revealed content isn't
  reliably reflected in scroll position on first expansion without an
  explicit nudge). New `searchBodyRef` + an identical `setTimeout` +
  `scrollIntoView({ block: 'nearest' })` effect, keyed on `searchOpen ||
  isSearching` instead of `housekeepingOpen`. `npx tsc --noEmit`/`npm run
  lint` both clean.
- **Receive-by-Text consent scope widened on Profile, its public demo, and
  `/terms` — a wording-only fix, counsel review still pending
  (2026-12-27), no migration.** Jim: does the app have regulatory
  permission for a recipient's own "Overrides for Receiving Messages"
  setting (`profiles.receive_request_reminders_by`/
  `receive_todo_reminders_by`, migration 109) to redirect a Reminder to
  Text, when the *sending* subscriber's own Contact-level consent flow
  (migration 079, `/textmessaging`) was never completed for that
  relationship at all? Real gap, confirmed by reading the actual code and
  the actual public `/terms` text, not assumed: the override already
  worked exactly as designed — it reads the recipient's own confirmed
  `profiles.sms_phone` (verified independently by the account holder
  themselves, via Profile's own "reply YES" flow, matched to the sender's
  Contact by email, never by trusting the sender's own Contact phone
  field) — but `/terms`'s own SMS Terms bullet for account holders said
  "These messages are your own Requests, Reminders, and ToDo Reminders,"
  and Profile's consent checkbox/the confirmation SMS were equally
  scoped, none of them disclosing that this same setting also delivers
  Reminders tied to Requests *other* Would You Please users send this
  person. Jim's own call, after weighing the two fixes offered (widen the
  disclosure vs. require the sender's own Contact-level consent too):
  "leaning toward widening the disclosure for now, get counsel to review
  later" — the phone number itself being independently verified by the
  recipient was the deciding factor, not the content varying by sender.
  Widened, kept byte-for-byte consistent across all three copies per
  their own existing convention: `ProfileForm.tsx`'s consent checkbox
  ("...including ones other Would You Please users send me"), the actual
  "reply YES" SMS body in `app/api/sms/confirm-own-phone/route.ts`
  ("...including ones other WYP users send you" — kept short enough to
  stay within the same 2-segment SMS length the original already used,
  so no new per-message cost), `ProfileTextDemoForm.tsx`'s own mirrored
  copy of both (its own header comment already requires byte-for-byte
  sync, since this is literally what Twilio reviewed for the A2P 10DLC
  campaign — a minor wording widening of an already-approved program
  description, not a new program, but flagged in case Twilio's own review
  process treats any text change as needing a fresh look), and `/terms`'s
  own bullet ("...your own, and ones other Would You Please users send
  you") — `/terms`'s own effective date bumped to match, per its own
  stated "when we do, we will update the effective date above" policy.
  **Not a behavior change anywhere** — the override already worked this
  way; only what's disclosed about it changed. **The alternative (require
  the sender's own Contact-level consent too, narrowing the override)
  was explicitly not chosen** — flagged here as the fallback if counsel's
  later review finds the widened disclosure insufficient on its own.
  `npx tsc --noEmit`/`npm run lint` both clean. No mockup — this family
  has none beyond the live `/terms`/Profile text itself.
- **Standalone app icon redesigned for legibility at taskbar/Start-menu
  size — black checkmark/message lines, rounder bubble, longer tail
  (2026-12-27), no migration.** Jim: the icon "when... scaled down for the
  start bar in Windows is not easily understood" — asked for a draft SVG
  first (built at `docs/icon-logo-draft-2026-12-27.svg`, not wired in),
  reviewed it, then: "Apply the new design to the standalone icon only —
  roughly as in the screenshot." Scoped deliberately to the *standalone*
  icon (Windows taskbar/Start, the PWA manifest, Android/iOS launcher
  icons — anywhere the icon stands alone at a small size with no
  surrounding header chrome) — the in-app header's own separate inline
  `<svg>` (`WypHeader.tsx`) is untouched, confirmed via a direct question
  first, since it already renders on the blue `.hdr` band with full-size
  white lettering and reads fine there; nothing about that was reported
  as a problem.
  Three changes, applied identically to both of this app's two source
  copies of the same artwork (`public/icons/icon-source.svg`, the PWA/
  manifest source rasterized to `icon-192.png`/`icon-512.png`; and
  `assets/icon.svg`, the Capacitor source `npm run cap:icons`/
  `cap:icons:ios` read from — these two files have always been kept
  byte-identical, confirmed by diff before editing either): (1) the
  checkmark and the four "message text" line rectangles both recolored
  from their old two different blues (`#1A3A75` dark navy, `#A7BCE8`
  light periwinkle) to one `#1F2933` — this app's own existing "ink"
  color, already used everywhere else in the app for "black" text/
  headings, reused here rather than introducing a true `#000000` or any
  new hex value; (2) the bubble's corner radius raised 24 -> 36, rounder
  per Jim's own ask; (3) the tail redrawn to emerge right where the
  rounded bottom-left corner would otherwise begin — no flat edge left
  between them, which is the "shortened... on the bottom" half of Jim's
  description — reaching both further down and further left than before,
  past the bubble's own left edge entirely, for "a longer extension on
  the bottom left." The new path was hand-derived from coordinates, not
  visually test-rendered before Jim's own review (no SVG rasterizer
  available in this sandbox to self-check) — he confirmed it read right
  "roughly as in the screenshot" he'd pasted (the current in-app header,
  used only as context for the blue/white presentation, not a shape
  mockup of its own) before this was applied anywhere real.
  Regenerated everywhere the icon actually ships, rather than just
  editing the two source SVGs and leaving every derived asset stale:
  `public/icons/icon-192.png`/`icon-512.png` via a one-off `sharp` script
  (`node -e "..."`, not a committed script — no ImageMagick available in
  this sandbox, unlike the manifest's own header comment, which still
  describes the original ImageMagick-based generation; `sharp` was
  already present in `node_modules` as a Next.js transitive dependency,
  same precedent the 2026-11-15 sample-ad-icon resize already
  established for using it directly via `require()` without being a
  listed `package.json` dependency); the real Android launcher icons/
  adaptive-icon layers and splash screens via `npm run cap:icons`; the
  real iOS `AppIcon.appiconset`/`Splash.imageset` via `npm run
  cap:icons:ios` — both commands ran cleanly against the already-
  installed `capacitor-assets` CLI, no Xcode/Android Studio needed for
  this part, unlike every other native-code change in this project's own
  history. `favicon.ico` (the plain browser-tab icon, a leftover
  create-next-app default never tied to this brandmark at all) was left
  untouched — out of scope, since Jim's own complaint was specifically
  about the installed-PWA taskbar/Start-menu icon, which is sourced from
  the manifest icons, not the tab favicon. `npx tsc --noEmit`/`npm run
  lint` both clean (no `.tsx`/`.ts` touched). **Still needed, same posture
  as every other native-asset change in this project's history**: Jim's
  own next `npx cap sync`/rebuild in Android Studio and Xcode to actually
  pick up the regenerated native icon/splash files on a real device or
  TestFlight build — the web-served manifest icons (`icon-192.png`/
  `icon-512.png`) are live the moment this deploys, no rebuild needed for
  those.
- **Standalone app icon corrected — tail actually visible, artwork larger,
  three thicker lines (2026-12-27), no migration.** Follow-up to the
  redesign entry just above. Jim reported the taskbar icon "still wrong"
  after reinstalling. This was first misdiagnosed as a Chrome/Windows icon
  cache problem; inspecting the installed `.ico` showed Windows already had
  the new artwork, and the artwork itself was at fault: (1) the bubble path
  kept its 11-unit `#2A5FC8` stroke, the same blue as the background, which
  covered nearly all of the redrawn tail (that entry notes the path was
  never test-rendered); (2) the drawing filled only about 60% of the
  canvas, so four thin lines blurred to gray at 16-24px. Jim was shown the
  current icon beside two drafts at real taskbar sizes and chose: "use the
  larger icon with three thicker lines."
  The bubble's stroke is now white. Because the larger drawing would lose
  its tail tip to a circular crop, the single shared source became four
  paddings of the same artwork, listed in `app/manifest.ts`'s header
  comment; this supersedes the "keep both SVGs byte-identical" rule. New:
  `public/icons/icon-maskable-source.svg` / `icon-maskable-512.png` (the
  manifest's `maskable` entry) and `assets/ios/icon.svg`, which
  `capacitor-assets` applies after `assets/icon.svg` for the iOS app icon
  only. The in-app header logo is unchanged. Native apps still need
  `npx cap sync` and a rebuild; an installed PWA may need one reinstall.
  **Lesson: render an icon at 16-48px before shipping it.**
- **In-app heading turned blue, with the new logo and white lettering
  (2026-12-27), no migration.** After confirming the taskbar icon, Jim: "the
  app page heading is not updated to the new icon or the previously attempted
  blue background." No commit had ever contained a blue `.hdr`; the first
  2026-12-27 icon entry above is wrong where it says the header "already
  renders on the blue `.hdr` band". Shown the current heading beside a white
  and a blue option, he chose: "use the blue heading with the new logo and
  white lettering."
  The mark is now one component, `WypLogo.tsx`, used by both `WypHeader.tsx`
  and `LandingPage.tsx` (which had carried its own copy); its bubble outline
  is CSS (`.logo-outline`): blue on white, white inside `.hdr`. `.iconbtn`
  is white inside `.hdr`, since its gray/blue states vanish on blue. An
  `@media print` override restores blue-on-white, because browsers drop
  background colors by default and white lettering would print invisibly.
  The public landing page keeps its white top bar and gets the new logo only.
  All `design/screens/` mockups with a heading, and `components.css`, updated
  to match. Email logos (`public/email/`) are unchanged. The native apps load
  the live site, so they pick this up with no rebuild; the iPhone status bar
  area above the blue heading still needs a look on a real device.
- **Thin white band above the blue heading in the installed desktop app
  (2026-12-27), no migration.** Jim confirmed the blue heading, then: "In the
  Windows presentation, the app heading and the browser heading are the same
  color. A small white band above the heading for Windows-only would make it
  look better." The installed app's title bar takes the manifest's
  `theme_color`, the same `#2A5FC8` as `.hdr`. Added a 6px white top border
  on `.hdr` under `display-mode: standalone` plus `hover: hover` and
  `pointer: fine`. CSS cannot name Windows, so an installed copy on a Mac
  gets the band too; phones, tablets and ordinary browser tabs do not.
- **Package versions settled: Next.js security upgrade kept, exceljs
  downgrade undone (2026-12-27), no migration.** `package.json`/
  `package-lock.json` had carried uncommitted changes since 2026-12-01,
  consistent with an `npm audit fix --force` (origin not confirmed), so
  local testing ran on different versions than the live site. Jim: "sort out
  the package changes." `npm audit` reports critical advisories against the
  committed `next` 16.2.12, including remote code execution in the Image
  Optimization API; 16.4.6 is outside the affected range. Decided: `next`
  and `eslint-config-next` pinned to 16.4.6; `nodemailer` ^10.6.2 kept (only
  listed breaking change is Node 20+); `@capacitor/assets` ^4.0.0 kept
  (built the 2026-12-27 icons); `exceljs` restored to ^4.4.0, its newest
  release. Audit still flags exceljs through `unzipper`/`uuid`; its only
  suggested fix is a downgrade to 1.7.0. The flagged unzip code is for
  reading files, and this app only writes .xlsx. **Do not run `npm audit fix
  --force`**: it is what proposes that kind of downgrade. Verified: tsc,
  lint, an .xlsx write/read round trip, and a nodemailer send to a local
  stub SMTP server.
- **Landing page clears the phone's status bar; iOS build number 3 -> 4
  (2026-12-27), no migration.** While testing the Android app on the API 37
  emulator, the clock and status icons sat on top of the landing page's logo:
  its `.topbar` never got the `env(safe-area-inset-top)` padding `.hdr` has.
  Added there, and to the `#text-messages` scroll margin. Jim approved the
  fix, and the `CURRENT_PROJECT_VERSION` bump needed before the next TestFlight
  archive (build 3 is already uploaded; this one carries the new app icon).
  Also found: Android Studio's "JimPhone" emulator (Android 11, WebView 83)
  never gets past "Loading…", because Next.js needs Chrome 111+. That is the
  emulator, not the app; use the API 37 one.
- **Android download replaced (2026-12-27), no migration.** The APK at
  `/android` dated from 2026-11-02, so testers had the old icon and no push
  notifications (added 2026-12-01). Jim: "yes, commit and push the new Android
  file." Built with `gradlew assembleDebug`; the signing certificate matches
  the old file's, so it should install as an update. Still `versionCode 1`,
  and still a debuggable build signed with this PC's Android debug key: a
  release key is needed before a wider or Play Store launch. The file
  contains the Firebase client settings from `google-services.json`, as any
  push-capable APK must; the JSON file itself stays out of git.
- **iPhone app: no double room for the clock above the header (2026-12-27),
  no migration.** Jim, on the new TestFlight build: "on the iPhone 14 I use,
  the logo header does not need the extra header room for the clock etc - the
  clock etc is displayed in its own white band above the WYP header." Two
  mechanisms were stacking: native `ios.contentInset: 'automatic'`
  (2026-10-28) and the `env(safe-area-inset-top)` padding added the next day
  because the native one "wasn't reliably enough". Removing either outright
  risks the original overlap, so `PWAProvider` now checks, on iOS native only,
  whether the page is already shorter than the screen by at least the inset,
  and if so sets `data-native-inset`, which zeroes the new `--safe-top`
  variable. All top-inset CSS now goes through `--safe-top`. If the check
  doesn't match, nothing changes. Web-only, so no rebuild.
- **iPhone header spacing now follows the native shell as it changes
  (2026-12-27), no migration.** Follow-up to the entry above. Jim: "it all
  worked until I walked back up through screens - the second and subsequent
  presentations have the extra blue space." His screenshots (430x932 screen)
  show the shell switching mid-session: first the page fills the display with
  the clock on the blue header; later the page sits below a white band, about
  59px shorter, with the CSS room still added. The first version checked once
  and on `resize`, and missed it. `PWAProvider` now watches a hidden `100dvh`
  element with a `ResizeObserver` and turns `data-native-inset` on and off.
  The two looks (clock on blue, clock on white) can still alternate, because
  the shell decides that; `ios.contentInset: 'never'` should make it constant
  but needs a new TestFlight build. Not done.
- **iPhone app: the clock is always in a white band (2026-12-27), no
  migration.** With the double room fixed, the clock still sat on blue on some
  screens and white on others. Jim: "it would be worthwhile to make it
  consistent with the white space at the top or with it all blue. there is no
  apparent reason (from a user's perspective for the 'switch' in how it
  looks." Chose white: the shell already draws a white band when it pushes the
  page down, so on iOS native `.hdr` now draws the same band (a white
  `border-top` of `--safe-top`) when it doesn't. All blue would have needed
  `ios.contentInset: 'never'` and a new TestFlight build. Android unchanged.
- **Email logo uses the new mark (2026-12-27), no migration.** Jim: "yes,
  update the email logo." `public/email/wyp-logo-horizontal-light.svg`/`.png`
  now carry the same bubble-and-check as `WypLogo.tsx`. Same 900x220 canvas,
  and the PNG keeps the old file's lettering pixel for pixel, so the
  letter-spacing fixes of 2026-08-22 are untouched. `EMAIL_LOGO_PATH` went
  from `?v=2` to `?v=3` so mail programs fetch the new picture. The `-dark`
  pair is not used by any code and still shows the old mark.
- **Search Results notice redesigned (2026-12-27), no migration.** Jim: "I
  know what to look for and sometimes don't notice the wording," then, on a
  white-box draft, "the white background looks too much like a text entry box
  ... a button would look better than a 'text-x'." Built from Jim's mockup: blue
  "Search Results" with a magnifier and a Clear Search button in each section,
  and "Search Results above" with the same button beside Text/Advanced. The
  lower one also shows for Advanced searches; the sections still keep their
  status chips then. Fits beside the ToDos icons down to 360px and goes below
  them on anything narrower. §6.39 in `design/README.md`.
- **Main Screen: grey strips set Search and Housekeeping apart (2026-12-28),
  no migration.** Jim: they "currently appear to be an extension of the
  ToDos." From Jim's marked-up screenshot: an empty strip in the header grey
  above Search, and the same grey from below Housekeeping to the footer, each
  with white around it. When the page is long enough to scroll, the bottom one
  is a plain strip. `.scroll` becomes a flex column on this screen only
  (`.scroll-fill`) so the bottom strip can grow. §6.51 in `design/README.md`.
- **Icon buttons, shorter titles, Counts list header (2026-12-30), no
  migration.** From Jim's own mockup; Jim chose rounded squares, the disk for
  Save, the paper plane for Send, and "New +" on list screens. New
  `IconButton.tsx` replaces the text buttons for Save, Send, Done, Add and
  Close/Cancel in screen bands and beside fields. Popup windows keep text
  buttons. "Detail" is gone from the titles: Request, ToDo, Response, Contact
  (also on print and in help). "Done, Save"/"Done, Send" became "Done"; the
  note beside each says it saves or sends. Dialog and Attachments boxes are
  the same length. In Counts' single-list view Print and Calendar moved to
  the blue header, and "Sent"/"Received" now start the chip line. Archive:
  only Close and the action button changed; the latter keeps its verb and
  count ("Archive (49)" with a check) because every record starts selected.
  §6.52 in `design/README.md`. Barnaby's tips kept in the database may still
  name the old buttons; not checked.
- **Popup buttons, optional Priority, Search area, chip colors, Barnaby turns
  (2027-01-02) — migration 120, confirmed run by Jim, 2027-01-02.** All asked for by Jim.
  **Popups** whose main action is Save, Send, Add, Done or Search use the icon
  buttons, main action first; Continue and Delete popups keep words. **Add to
  Calendar** on Create ToDo moved under Save: Jim expected a "+" there, then
  "realized it only applied when saved." **Priority** is optional: Show
  Priority in Account Options (`profiles.todo_priority_enabled`, default on)
  and a Features checkbox. Off hides the chips and the list column (Main Screen,
  Archive, print); Category takes the column if shown, and a list sorted by
  Priority sorts by Due instead. Turning the option off never clears a stored
  Priority; unchecking the box on one ToDo does. **Chip colors** All and Open
  swapped, and repeating rows are purple, so each chip matches its rows;
  Overdue red and Done grey win over purple. Open ToDos' Priority is now black,
  was blue. **Search** always shows (Jim's mockup); results still appear while
  typing, and the button or Enter goes to the first list with a match.
  **Barnaby**: several messages for one spot now take turns instead of a random
  pick, which could repeat one; a click while the bubble is open shows the next
  before closing. Barnaby also sits beside Search (Jim: "it could explain how
  Archived records are included"). Section names now ignore capitals, so row 16
  ("Search"), which says that, can show; repeated wording is skipped (row 1
  copies row 9). Jim's second mockup ends the grey just below Housekeeping,
  white to the footer, to make it "a separate 'section'." §6.51-6.54 in
  `design/README.md`.
