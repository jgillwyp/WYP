# Barnaby — Screen-by-Screen Prompt Draft

**Status: Main Screen is now live (2026-12-19). Everything else below
"Already live" is still DRAFT, for review — nothing else in this document
is built yet.**

Scope: every screen in the live app that currently has no Request/ToDo
status for Barnaby to react to would show the plain **Neutral** Barnaby
(teal collar, no held badge) with a two-line speech bubble: Line 1 sets up
what the screen is, Line 2 offers one genuinely useful tip. The four
screens Barnaby already lives on with its own dynamic, five-state content
(Request Detail, ToDo Detail, Response Detail, Request Response), and Main
Screen's own four section-level Neutral Barnabys, are listed first for
completeness only — they're already built, not part of the draft below.

## Open questions before this gets built

1. **Bubble header wording.** Every row below assumes the existing
   Neutral header, "Barnaby • At the Ready," reused as-is. Would you
   rather each screen (or each group of screens) get its own header
   instead (e.g. "Barnaby • Storage" on Storage Management)? That's a
   bigger content job — 40 custom headers instead of one reused label —
   so worth confirming before writing them.
2. **Placement/size.** Assumed `placement="right"`, `size={56}` — the
   same as the four live screens — for every row, for visual consistency.
   Say if any screen needs a different placement (e.g. a screen where
   Barnaby would sit near the right edge instead).

**Resolved:** Admin screens, the two Help-less dev/demo utility pages
(`/android`, `/ad-landing`), and the pre-authentication `/login` screen are
out of scope — dropped from this draft entirely, not just flagged. Main
Screen does **not** get a single logo-level Barnaby — its title band stays
plain, and each of its four internal sections (Requests, ToDos,
Housekeeping, Search) got its own Barnaby instead, built the same day.

---

## Already live (status-aware, not Neutral — for reference only)

| Screen | Notes |
|---|---|
| Request Detail | Five states: Open / Overdue / Completed / Neutral / Repeating. Overdue reads as the owner's own ("sent") view. |
| ToDo Detail | Same five states, with Neutral/Overdue additionally keyed off whether this account has "Show Due/Done Dates (ToDos)" on. |
| Response Detail | Same five states, signed-in recipient — Overdue reads as the recipient's own ("received") view. |
| Request Response | Same five states, the anonymous `/r/[token]` link — Overdue reads "received" too. |

Each state's own Line 1/Line 2 now varies by item type and, for
Open/Overdue/Neutral, by the finer-grained nuances below (built
2026-12-19, from your own state-taxonomy table):

| State | Request (sent) | Request (received) | ToDo |
|---|---|---|---|
| Open | "Request is awaiting completion." / "Send a polite reminder if you need an update." | *(same as sent)* | "ToDo is awaiting completion." / "Use the Dialog Comment to log your progress." |
| Overdue | "Past due—can this be rescheduled?" / "You can send a Reminder." | "Past due—is something else needed?" / "You could ask a Dialog question." | "ToDo—what options are available?" / "Can any lower-priority items be delayed?" |
| Completed | "Done! Signed, sealed, and delivered." / "No further action needed." | *(same)* | *(same)* |
| Neutral | "Ready—no due date set yet." / "Add a due date anytime to start tracking." | *(same)* | Same as Request **if** Due/Done Dates are on for ToDos; "Ready—choose a Priority." / "Add a description to start tracking." if that account toggle is off. |
| Repeating | "Scheduled to repeat automatically." / "Repeating is not affected by a Done status for this item." | *(same)* | *(same)* |

Main Screen's title/logo band does **not** get a Barnaby — only its four
internal sections do, each a plain Neutral with its own custom two-line
text (via `BarnabyIcon`'s own `line1`/`line2` override props, built for
exactly this case):

| Screen | Line 1 | Line 2 |
|---|---|---|
| Main Screen Requests | Create and send Requests. See your received Requests. | Choose what to see; e.g. All, Open, Overdue. Tap a row to open it. |
| Main Screen ToDos | Organize and itemize your own activities. | Use Dialog comments to track progress. |
| Main Screen Housekeeping | Manage your preferences and settings. | Use Profile to control how you receive Requests and Reminders. |
| Main Screen Search | Just look for keywords or date ranges. | Or, find anything current or in history with Advanced Search. |

---

## Creating something new

| Screen | Line 1 | Line 2 |
|---|---|---|
| Create Request | Let's get this Request moving. | Recipient, Due Date, and Description are the essentials — everything else is optional. |
| Create ToDo | A ToDo is just for you — no Recipient needed. | Use Due/Done Dates in Account Options if you'd like to track them. |

## Contacts & Categories

| Screen | Line 1 | Line 2 |
|---|---|---|
| Contacts | Your Contacts, all in one place. | Tap Add Contact to bring someone new into the loop. |
| Add Contact | New Contact, new possibilities. | Email works right away; Text needs a quick approval from them first. |
| Contact Detail | Here's everything we need to know about this Contact. | The Activity Summary shows how many Requests you've sent them. |
| Private Categories | Categories help you sort things your own way. | Mark as Inactive to retire one without losing its history. |

## Account, Profile & Subscription

| Screen | Line 1 | Line 2 |
|---|---|---|
| Account Options | Tune the app to how you actually work. | Reminders, Repeat, and Categories can each be turned on independently for Requests and ToDos. |
| Profile | Just your name, time zone, and email. | Optionally choose Device Notification to get Reminders without email. |
| Account Status | Here's where your subscription actually stands. | Cancel Renewal never cuts you off early — you keep every feature through the period you already paid for. |
| Create Free Account | Welcome to Would You Please! | Just a name, time zone, and email, and you're ready to go. |

## Archive, Calendar & Storage

| Screen | Line 1 | Line 2 |
|---|---|---|
| Archive | Out of the way, not gone. | Archived items still show up the moment you search for them. |
| Calendar | See everything due, at a glance. | Tap an event to jump straight to its Request or ToDo. |
| Storage Management | Reduce your attachment storage if desired. | Selectively download and/or delete. |

*(Storage Management's line is your own example, used verbatim.)*

## Text Messaging

| Screen | Line 1 | Line 2 |
|---|---|---|
| Text Messaging | A quick, regulatory-requirement step before texts can go out. | They can stop anytime — by replying STOP, or right here. |

## Help

| Screen | Line 1 | Line 2 |
|---|---|---|
| Getting Started | New here? Start with this one. | It walks through Main Screen, Requests, and ToDos at a glance. |
| Creating a Request | Everything that goes into a good Request. | Repeat and Reminders are both worth trying once you're comfortable. |
| Responding to a Request | What it looks like from the other side. | No account needed — just the link in the email or text. |
| ToDo Features | ToDos keep it simple by default. | Turn on Due/Done Dates in Account Options if you want more structure. |

## Checklists

| Screen | Line 1 | Line 2 |
|---|---|---|
| Tester Checklist (Android/iPhone/Mac/Windows) | Work through this at your own pace. | We track what you've tried automatically — nothing to check by hand. |
| Features Usage Checklist | See if you are using all of the beneficial features. | For convenience, we track what you've tried automatically. |

## Policy

| Screen | Line 1 | Line 2 |
|---|---|---|
| Privacy Policy | The straight story on what this app collects, and why. | Not legal terminology — just a plain-language account of our own practices. |
| Terms of Service | The formal terms behind using this app. | Worth a skim, especially the SMS section if you've turned on texting. |
