# Records Retention: decisions to make

Status: draft for Jim's review, 2026-12-07. Nothing built yet.

**Jim's direction, 2026-12-07:** the recommendations below are accepted, with one change, an automatic deletion schedule set by tier:
- **Free accounts:** Done items are deleted 1 year after Done. Fixed, not changeable.
- **Subscribers:** 3 years after Done by default, and adjustable in Account Options, including **Never**.
- **Both:** a 30-day notice before anything is deleted. A Subscriber's notice links to the setting so they can extend or shorten the schedule first.

This is recorded as PRD §9.7, "Automatic Deletion Schedule (Records Retention)," in the Future Features Roadmap; Schedule A has a matching v12.12 entry. Because Never is a Subscriber choice, the sales material's "Data Retention: Unlimited" for Subscribers stays accurate.

Each question below has my recommended answer. Mark up any you disagree with. Wording, screens, and any automatic deletion come after these are settled.

## Where things stand today

- **Archive** only hides items from the Main Screen lists. Archived items are kept, still found by Search, and can be UnArchived. Archive deletes nothing.
- **Delete** exists in three places: Archive's Delete action (Sent Requests and ToDos only), deleting a Contact (which also deletes that Contact's Requests), and Delete My Account.
- **Attachment storage** is capped at 100 MB for Free and 5 GB (plus purchased blocks) for Subscribers. Uploads past the cap are refused. Storage Management lists files and lets you remove them.
- **The one-year Free limit isn't enforced.** The sales material promises it: the comparison table says "Data Retention: Free 1 year, Subscriber Unlimited," and the feature list says "Data Retention (expanded from 1 year)." But nothing in the app deletes anything automatically.
- **The Privacy Policy is accurate about this gap.** It says free and paid accounts are currently kept on the same basis.
- **Nothing happens when someone stops subscribing.** Their tier becomes Free, but their records and attachments are untouched, even if they're over 100 MB.

So users are being told about a one-year limit that doesn't exist yet. Either the limit gets built or the wording changes. That's the first decision.

## Decisions

### 1. Is there a retention limit for Free accounts at all?

**Recommendation: yes, keep it, and build it.** It's a real reason to subscribe and it's already in the sales material. The alternative is removing "Data Retention" from the comparison table, which is simpler but gives up a selling point.

### 2. What does "1 year" count from?

Options:
- (a) when the item was created
- (b) when it was marked Done
- (c) the last activity on it: an edit, a Dialog entry, or a response

**Recommendation: (b), one year after Done.** Open items are never removed, however old (see #4). An item done a year ago is the one nobody will miss. Counting from creation would remove long-running items people still care about. Counting from last activity is harder to explain.

### 3. What is removed: the whole item, or only attachments?

**Recommendation: the whole Request or ToDo,** including its Dialog and attachments. Removing only attachments would save storage but wouldn't make the limit mean anything.

### 4. What is never removed automatically?

**Recommendation:**
- Anything not Done.
- Anything still set to Repeat.
- Contacts and Categories. They're small, and removing them would surprise people.
- The account itself. An inactive Free account isn't deleted; only its old Done items are.

### 5. Whose limit applies to a Request?

A Request has two sides: the sender, who owns it, and the recipient, who sees it under Received.

**Recommendation: the owner's tier decides.** This matches the existing rule that rights on a Request come from its issuer. If a Free sender's Request is removed, it also disappears from the recipient's Received list, even if the recipient is a Subscriber. The recipient gets the same advance warning (#7) and can save a copy using "Copy to Create ToDo" or Print.

### 6. Does Archive change retention?

**Recommendation: no.** Archive stays "out of sight, still kept," and retention follows the Done date whether or not an item is archived. Explain Archive as tidying up, not as a way to keep or to remove things.

### 7. How much warning before anything is removed?

**Recommendation:**
- A monthly email listing what will be removed in the next 30 days, with links to subscribe, Print, or download.
- A small "Removed on MM/DD" note on each affected item for its last 30 days.
- No warning email when nothing is due for removal.

This matches the 30-day notice already promised for the testing period.

### 8. What happens when a Subscriber stops subscribing?

**Recommendation:**
- The one-year limit applies from that day forward, counted from each item's Done date. Items already older than a year get a 30-day grace period plus the warning in #7, rather than vanishing at once.
- If they're over 100 MB of attachments, nothing is removed automatically. Uploads stay blocked until they're back under 100 MB, and Storage Management shows them what to remove.
- Resubscribing before removal stops it.

This replaces the PRD §6.3 "lapse-and-auto-delete with tombstone" idea, which never got built. I'd drop the tombstone: once a Free limit removes an item, it's gone.

### 9. When does enforcement start?

**Recommendation: not before Pre-Release Testing closes.** Testers shouldn't lose data. When it starts, give a 30-day notice to everyone it affects, and count everyone's year from the start date, not from older Done dates.

### 10. Can users download their records?

**Recommendation: yes, before removal starts.** A one-click export (a spreadsheet of Requests and ToDos plus a zip of attachments) makes removal fair. Admin's .xlsx export code is a starting point.

## What users would see once the decisions are made

- **One Help topic, "Records Retention,"** covering Archive (hidden, still kept), Storage (attachments and their cap), and Retention (how long Done items are kept). Archive, Storage Management, and Account Status would each link to it.
- **Storage Management renamed "Storage and Records,"** with a line such as "Free accounts keep Done items for 1 year. 14 items will be removed in the next 30 days."
- **Account Status** gets one retention line next to storage.
- **Privacy Policy and Terms** updated to state the real rule.
- **Sales material** says "1 year after Done" instead of "1 year."

## Order of work

1. Settle these decisions.
2. Update the wording everywhere it appears today, so nothing promises more than exists.
3. Build export (#10) and the Storage and Records view.
4. Build the warnings (#7) and run them for at least one cycle before anything is removed.
5. Build automatic removal last, starting after testing closes (#9).
