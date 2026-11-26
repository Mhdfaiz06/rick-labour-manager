# Changelog

One entry per version. Newest first.

## 2.4.4 – 2026-11-26
- **Entries are checked before they are sent.** A moment after each change the server checks the entry exactly as
  it would on Send (and undoes it – nothing is saved, logged or numbered). Days already paid elsewhere – present in
  Live attendance, or in another entry or bill – are marked red on the labourer's card ("Thu 26 Nov: in Live
  attendance (VC Road) – pay it from there"), with **Untick these days** (daily: remove those labourers) and
  **Go to Live attendance**. Any other refusal (same road/week/section, inactive labourer, missing days, date,
  amounts…) shows on the review step with how to fix it, and **Send stays grey until it is fixed**.
  (Found when a supervisor's weekly entry for VC Road was refused for a day already in attendance: the note appeared
  but Send seemed to do nothing.)
- **Refused after Send** (any form – weekly / daily entry, edit, resend, weekly billing, mark attendance): a pop-up
  "Not sent – fix this first" with the reason, how to fix it and buttons that do it (untick the days, go to the
  right step, open it again…). The button stays grey until something is changed; a network problem is not a
  refusal (try again as before).
- **Mark attendance**: labourers already in a typed entry for that day are marked ("Already in weekly entry #12 for
  this day") and can't be marked present (Mark all present skips them; **Mark them absent** fixes a saved draft).
- Server: migration 0025 (`check_entry`, `entry_day_clashes`, `att_entry_locks`; `get_attendance` returns
  `in_entries`; `submit_statement` gives a check a throw-away negative entry number so real numbers have no gaps).
- Tests: 31 database checks for the check (nothing saved, no number used, every clash listed, edits, access),
  36 unit tests for the refusal advice; the real VC Road case on 360/390/412 px, light and dark.

## 2.4.3 – 2026-11-25
- Test release to check the update notice on real phones (manual checklist step 2). No changes to the app,
  the database or the server functions.

## 2.4.2 – 2026-11-25
- **Developer → Reports**: every problem report, newest first, unread ones marked, with the unread count on the
  Reports tab, More → Developer, the More button and the side menu. Status chips, **More filters** (category,
  sender, app version, dates) and search (text, name, page or #number).
- Report detail: all fields and the attached information, the screenshot (signed link), a link to the related
  entry. Status New → In progress → Resolved / Won't fix. **Reply**: stored in a thread; the sender gets "Reply to
  your report #N" (bell + phone) that opens **Help → My reports**, where replies now show under each report.
  **Delete report** (confirm) removes it, its replies and its screenshot file. Status changes, replies and
  deletions are in the audit log.
- Server: migration 0024 (`report_messages` with RLS – the sender and the developer only; `dev_reports`,
  `dev_report_detail`, `dev_report_open`, `dev_report_set_status`, `dev_report_reply`, `dev_report_delete`), new
  developer Edge Function actions, and report links in `send-push`. Reports and replies appear read-only in the
  developer data browser.
- Tests: 31 more database checks (inbox, thread privacy, audit), 23 more direct-API checks (54 in all for 2.4.x).

## 2.4.1 – 2026-11-25
- **More → Help** (also in the side menu): short how-to guides (mark attendance, bill the week, daily vs weekly
  entries, edit & resend, notifications on iPhone), app version with **Check for updates**, the developer's email.
- **Report a problem**: category, description (≥ 10 letters), optional screenshot (shrunk on the phone, ≤ 5 MB),
  and the attached information shown before sending (app version, the screen you came from, device and browser,
  IST date and time, your name and role – never a PIN, token or key). **Send in app** saves it and notifies the
  developer (bell + phone); **Send by email** opens the email app with the subject
  "RICK Labour Manager – <category> – v<version>" and everything filled in.
- **Help → My reports**: your reports with their status.
- Server: migration 0023 (`reports`, `send_report` with 10 a day per user, `attach_report_screenshot`,
  `notifications.report_id`) and the private Storage bucket `report-shots` with its policies. Only the sender and
  the developer can read a report or its screenshot.
- Tests: 37 database checks (reports, rate limit, Storage policies), 31 direct-API checks (incl. 5 MB / JPEG limits
  and signed links), unit tests for the attached info, the email link and image sizing.

## 2.4.0 – 2026-11-25
- Automatic update notice: the app checks `/version.json` on open, on return to the foreground, every 30 minutes,
  when it comes back online and when a new version has downloaded (failed checks are silent). **Update available**
  shows the new version, what's new, how to update and where to report problems; **Update now** switches to the
  downloaded version and reloads once; **Later** waits until the app is opened again. Required updates
  (`required` / `min_supported_version`) can't be dismissed.
- Never over unsaved work: on an entry, attendance, billing or developer edit form with changes, a small "finish and
  save first" strip shows instead. A required update first saves entry / attendance / billing drafts (billing now
  keeps a draft on the phone too).
- **Updated to 2.4.0** card once after each update. More and Settings show the version with **Up to date ✓** or
  **Update available → Update now**; Settings keeps its **Check for updates** button.
- Release notes live in `release-notes.json`; the build writes `/version.json` and fails without notes for the
  version. `_headers`: `/`, version.json, push-sw.js and sw-update.js are never cached.
- Phones on 2.3.4 or older move to 2.4.0 by themselves on their next open (about 5 seconds, one automatic reload),
  then see the What's new card. Push notifications and subscriptions are unchanged.
- Fixes: Chrome could close a dialog that must stay open (Esc / back with no recent tap); locked dialogs now reopen.
  A screen whose code was replaced by a deploy reloads once instead of failing.

## 2.3.4 – 2026-11-25
- Tests: 77 database checks for attendance (deadline Tue 11:59 vs 12:00, road access incl. the API tables,
  one shared sheet with version check, partial-week billing with the same name and no overlap, locked days,
  one added day / not outside the bill / not in the future, rejected bills releasing days, labour-reject
  revisions, manual entries vs attendance both ways, week rollover and the week-ending day setting, 11+
  labourers, reminders, history, developer powers and audit). 22 direct-API checks, 7 unit tests for the billing
  wage maths. Rehearsed on a copy of the live database in the Supabase image (pg_cron jobs created).
- Accessibility: the crossed-out "not in this bill" days on the billing screen had too little contrast; fixed.
  All attendance screens pass axe (WCAG 2.1 AA) at 360 / 390 / 412 px in light and dark, no sideways scrolling.
- Guided tour: a step for the attendance buttons on Home.
- Docs: USER_GUIDE (3c Live attendance), DATABASE (0020–0022), DEVELOPER (Attendance), DEPLOYMENT (pg_cron jobs).
- Tests: two road-access checks in `database.test.sql` counted every statement, so they failed on the live database
  once a real VC entry existed. They now check only the test's KK entry (the access rule itself was correct).

## 2.3.3 – 2026-11-25
- **More → Attendance** (everyone, own roads only): week by week with ‹ ›, road (2+ roads), labourer and status
  (marked / billed / unbilled) filters. **By week**: the weekday cards per road (tap for the day's details).
  **By labourer**: a labourer × day table with present days, work-type days and extras (scrolls sideways inside
  its box on phones). **CSV**: one row per labourer per date (road, date, present, work types, extras, billed
  entry #, entry status). New `attendance_history` (max 3 months per request).
- **Developer → Attendance** (god mode): every sheet on every road with filters; change a sheet without the
  deadline; delete one or all filtered sheets (type DELETE / DELETE n SHEETS); **release days** from a bill
  (reason + type RELEASE, strong warning for approved bills). A day in an approved bill can't be changed until
  released, a day in any bill can't be deleted until released, and releasing never changes a bill's money
  (labourers already paid can't be billed again for those days). Every change is in the audit log with old and
  new values. The data browser shows the attendance tables (read-only there).

## 2.3.2 – 2026-11-25
- **Live attendance** screen (Home → Live attendance): road selector (2+ roads), "Week ending Sat 28 Nov" with
  ‹ › to earlier weeks, **Today | This week** tabs. Shows the money earned so far this week (estimate with the
  default plan), how many days are unbilled and their amount, this week's bills, and a yellow banner for older
  weeks that are not billed yet (Bill now). Today: the sheet read-only with **Edit** until the deadline. This week:
  one card per day with present / work / extras / ₹ and a status (Not marked, Marked, Locked, #14 Pending …);
  tapping a day opens its details in a bottom sheet (Back closes it first).
- **Slide to enter weekly billing** (pinned; disabled with the reason, e.g. "Nothing to bill", or for anyone
  other than the supervisor who took the attendance) → **Weekly billing**: the period ("Bill for Thu 26 – Sat
  28 Nov", earlier bills named), plan for the bill and per labourer, the week's day chips (attendance days fixed,
  days outside the bill crossed out, ONE dashed day per labourer can be added, shown as "+1 day added at
  billing"), work types on the added day, extras from the attendance, advance, net, a summary and **Send for
  approval**. Bills reopen in the same screen for **Edit** (pending) and **Edit & resend** (rejected).
- DGM: attendance bills show **From attendance**, the days they cover and the added days highlighted; the
  notification reads "New weekly bill #15 from attendance – from … – KK Road, ₹x".
- **Reminders** (migration 0021, pg_cron in the database): on the week-ending day at 6 PM and the next day at
  10 AM, supervisors with unbilled attendance get "You have unbilled attendance for week ending 28 Nov"
  (in-app and on the phone; tapping opens Live attendance).
- Fix found in testing: an attendance bill for a whole road (more than 10 labourers) was refused by an old
  limit on entry lines.

## 2.3.1 – 2026-11-25
- **Mark attendance** screen (Home → Mark attendance): date and "Editable until … 12:00 PM" pinned under the title,
  road selector only for users with 2+ roads (last choice remembered). Every active labourer of the road in
  alphabetical order, search above 10 labourers, **Mark all present**. Each card: a large Present / Absent toggle,
  the plan's work types (e.g. Grass cutting) and **+ Extra work** (yellow EXTRA items) when present; absent cards
  are dimmed. Live counter "Present 12 / 15 · GC 4 · Extras ₹300".
- New **slide to confirm** control in the pinned footer ("Slide to mark / update attendance"): springs back
  before 85%, check mark + vibration at the end; keyboard and screen-reader users get a normal button; no
  spring with reduced motion.
- Never loses a sheet: every change is kept on the phone; if sending fails it shows **Not synced** (also on Home)
  and sends again automatically when back online. After the deadline or once billed the sheet opens read-only.

## 2.3.0 – 2026-11-25
- **Live attendance – data model** (migration 0020): attendance sheets (one per road per day, shared by the road's
  supervisors) with present / work types / extra work per labourer; editable on the day and until 12:00 noon IST
  the next day; who marked and who last edited, with times. All writes through the server (`save_attendance`).
- **Billing from attendance** (`create_attendance_bill`): the unbilled marked days of a road's week (up to today)
  become a normal weekly entry (source "attendance", same approval flow). Partial weeks can be billed more than
  once under the same week-ending name; billed days are locked; a rejected bill releases its days; revisions keep
  them. At most one added day per labourer. Only the supervisor who took the attendance can bill.
- A labourer present in attendance can't also be paid for that date in a manual daily or weekly entry (and the
  other way round).
- **Home**: green **Mark attendance** ("Today, Wed 25 Nov", "Marked ✓" when done) and blue **Live attendance**
  ("This week: n days marked · n unbilled").

## 2.2.15 – 2026-11-23
- **Keep-alive**: a Cloudflare Worker (rick-keepalive, daily at 02:30 IST) pings the database so the free Supabase
  project never pauses. The public key may run only the new `keepalive_ping()` function; it can't read any table.
- Developer Overview shows **Last keep-alive ping** (red with a hint when older than 48 hours or never).
- Replaces the cron-job.org ping (docs/DEPLOYMENT.md §4).
- Deploy fixes: scripts/setup-push.mjs runs the project's Supabase CLI directly (no shell; --remote, --yes), so it
  works on Windows without a terminal prompt; the Worker's reply says charset=utf-8 (the dash showed as “â€“”).

## 2.2.14 – 2026-11-23
- **In-app notifications**: a bell with the unread count on every screen (live via Supabase Realtime, plus refresh
  on focus), a Notifications page (newest first, unread highlighted, Review / View, mark all as read), kept 90 days.
- DGMs are told about every entry sent for approval (new, resent, revised) and edits of pending entries, e.g.
  "New weekly entry #12 – from Hafsal M – KK Road, ₹11,460". The supervisor who sent an entry is told when it is
  approved (with the total), rejected (with the reason), labour rejected (which labourers and why) or superseded.
  Nobody is notified about their own action. Created only by the database.
- **Phone notifications (Web Push)**: switch on in Settings or from a one-time prompt on Home; shows title, text and a
  Review / View button; tapping opens the entry (sign-in first if needed). Gone subscriptions are removed. iPhone
  shows "Add to Home Screen" help instead of a switch that can't work. New Edge Function send-push (WebCrypto
  encryption checked against RFC 8291); keys set up with scripts/setup-push.mjs (private key only in Supabase).

## 2.2.13 – 2026-11-23
- **Road selector** (one component, used on Labourers and in the entry form): 1–3 roads are equal-width capsules
  filling the row; with 4 or more, each keeps the 3-road width and the row scrolls sideways (snap, momentum, hidden
  scrollbar, soft fade on the edge with more roads). The selected road is filled; tapping a half-hidden road
  scrolls it fully into view. Long names end with "…" (full name on long-press). The page never scrolls sideways.
- Filter chips and the road selector share one scroll-fade helper.

## 2.2.12 – 2026-11-23
- **Daily entries**: one date – today or one of the 4 days before, chosen with date chips (checked by the server in
  IST; the DGM has the same window). Everyone added is present that day; each work type is a Yes / No switch; plan
  override, deductions and extra work (no quantity) as for weekly. Pay = basic × 1 + each ticked work type × 1 +
  extras − deduction. Same approval, labourer rejection, editing, Edit & resend, audit and developer delete.
- **No double booking**: a labourer can't be in two daily entries on one date, or in a daily entry on a day they are
  present in a weekly entry (and the other way round); the message names the labourer and the entry #.
- **Home**: "+ Daily entry" and "+ Weekly entry" side by side; a Continue draft card per type.
- **Bottom nav +**: a speed dial – Daily / Weekly pills pulled out of the round button with a gooey stretch and a
  spring; dimmed backdrop; closes with the backdrop, Back, Escape or a choice. Simple fade with reduced motion.
- **Statements**: All / Daily / Weekly filter (above the status chips), type badges, "Daily · Mon 23 Nov 2026"
  titles; daily detail shows "Present" and the work done; print says "Daily Labour Statement". CSV: Type and Date
  columns. Developer Entries: same type filter.

## 2.2.11 – 2026-11-23
- **Reliable dates**: one shared date module (IST). Greeting: morning 05:00–11:59, afternoon 12:00–16:59, evening
  17:00–04:59. Greeting, Home cards, the week list and "This month" refresh at IST midnight / greeting changes and
  whenever the app is reopened, so nothing goes stale if the app stays open.
- **Week-ending day** (Settings → Working week): the DGM / developer choose Monday–Saturday with a confirmation;
  supervisors see it read-only. Applies from next week; past entries and payroll never change; the changeover week
  can be shorter (no gap, no overlap) and the form says so. Logged in the activity log.
- Weeks are now 7 days and **include Sunday** (day chips follow the week's dates). Entries store their own week
  (start–end); statements, print and CSV use it ("Week start" column added; Sunday column added).
- The server decides which weeks can be entered (no future weeks, only real week-ending dates).

## 2.2.10 – 2026-11-23
Mobile layout fixes.
- **Bottom action bar** (Net + Next / Send; Reject / Approve / Edit; Edit & resend) is one shared component. On
  phones it is fixed directly on top of the bottom nav (no gap, measured from the nav's real height incl. the
  safe area), so it never moves on scroll, overscroll or bounce. The page is padded by exactly the bar + nav
  height, so the last card (e.g. Summary, Wage breakdown) stays fully visible. On computers it sticks to the
  bottom of the content column with nothing below it.
- No rubber-band bounce (`overscroll-behavior: none`); full-height layouts use `100dvh` with a `100vh` fallback.
- **Statements filter chips**: one-line pills (40px tall, 48px tap area) in a row that scrolls sideways with snap
  and a soft fade at the edge that has more; about 4 chips show at 360–390px. Swiping the row never moves the
  page. The developer Entries page uses the same chips for its status filter.
- **Statement detail with three actions** (DGM viewing their own entry): Reject and Approve fully visible, Edit
  peeking from the right; swipe for the rest. Two actions share the width. Buttons keep their size and text.
- The page can no longer scroll sideways (`overflow-x: clip` safeguard), and the element that caused it (the
  third action button) is fixed.

## 2.2.9 – 2026-11-23
- **Extra work outside the wage plan**: on each labourer card "+ Add extra work" – what was done, a short
  description and the amount (₹) are required; quantity / days optional. Several per labourer (up to 10). Added to
  the labourer's and the entry's total by the database and stored with the entry.
- DGM view: the entry shows a yellow "Contains extra work · ₹amount" flag; a labourer card with extra work shows a
  yellow **EXTRA ₹amount** badge with a gentle pulse (static when motion is reduced); the open card lists each item
  in a yellow section marked EXTRA, and the wage breakdown shows them as separate lines.
- Print and CSV list extra work as separate, clearly labelled lines (CSV: "Line type" = EXTRA work; money stays on
  the Wages line so nothing is counted twice) plus "Extra work" totals.
- Yellow colours added to the theme and checked for contrast in light and dark mode.

## 2.2.8 – 2026-11-23
- The DGM can **reject individual labourers**: open a labourer card → Reject labourer → reason (required). The card
  turns red with the reason and can be un-rejected before approving. Rejecting the last remaining labourer asks
  "All labourers are rejected. Reject the whole entry instead?".
- **Approve (N rejected)** shows the entry total, the rejected labourers with reasons and the adjusted total.
- New status **Labour rejected** (shown in lists, filters and Home for both DGM and supervisor). Nothing is paid
  for it until its revision is approved (decision: avoid paying anyone twice).
- The supervisor uses **Edit & resend**: everyone filled in, rejected labourers outlined in red with the DGM's
  reason. The new entry shows "Revision of #N"; the original "Revised as #N".
- When the revision is approved the original becomes **Superseded**: kept with links both ways, left out of all
  totals, reports and payroll. If the revision is rejected the original stays Labour rejected.
- Exports: "Counts for payroll" column; per-labourer CSV leaves out rejected, labour-rejected and superseded
  entries (unless that status is the filter) and shows rejected labourers with reasons.

## 2.2.7 – 2026-11-23
- Statement page: labourers are **expandable cards**. Collapsed: name, days present, work days, deduction, total.
  Tap to expand (smooth height animation, one card open at a time): the wage plan used (marked if it differs from
  the entry's plan) and a collapsible **Wage breakdown** (quantity × rate = amount per work type, deduction,
  total) that closes again with its card.
- No animation when the phone is set to reduce motion. Checked on phone and desktop, light and dark, with an
  accessibility scan.

## 2.2.6 – 2026-11-23
- Rejected entries show **Edit & resend** (was "Fix and resend") for the supervisor who sent them. It opens the
  entry form filled in; Send creates a **new** entry. The rejected original is not changed.
- Linked both ways with tappable badges: "Resubmitted from #12" (with the DGM's reason) and "Resubmitted as #15".
- A rejected entry can be resent only once (enforced in the database).
- Entry numbers (#12) on the statement list and statement page.

## 2.2.5 – 2026-11-23
- The supervisor who sent an entry can **Edit** it while it is pending: labourers, days, work days, plans,
  deductions, section and week. Approved / rejected entries are read-only.
- Safe against clashes: each entry has a version; saving an out-of-date copy, or after the DGM has reviewed it,
  fails with a clear message. The DGM's Approve / Reject is likewise refused if the entry changed while open.
- Edit history on the entry ("Edited by the supervisor 2 times"): who, when and what changed (old → new). Also in
  the Activity log.

## 2.2.4 – 2026-11-23
- Wage plans can have any **work types**: Basic wage (always there, rate required), Grass cutting (added by
  default, removable) and **+ Add work** for others (e.g. Weeding), up to 12. Each has a display name, a short
  code (suggested from the name, editable) and a rate per day.
- Plan drop-downs show the name with its rates; the chosen plan's rates are listed under it.
- Supervisors enter days for each work type of the labourer's plan; pay is worked out from the copied rates.

## 2.2.3 – 2026-11-23
- The DGM can **edit** wage plans (name, description, rates, active, default). Changes apply to entries sent
  afterwards only; sent entries keep their copy of the rates.
- Reviewing a pending entry whose plan was edited since it was sent shows "Plan changed since submission. This
  entry uses the rates at submission time."
- **Delete** a plan only if no entry uses it; otherwise **Deactivate** is offered. The default plan can't be
  switched off or deleted until another plan is the default.
- Plan changes are in the Activity log with who, when, and old → new values.

## 2.2.2 – 2026-11-23
- **Wage plans** replace dated wage rates (More → Wage plans). The DGM can add several plans: optional name
  (auto name like "BW:850; GC:150"), description, basic wage and grass-cutting rate per day, Active, Default.
- Every old wage rate became a plan named from its rates: the rate in force on the day of the update is the
  active Default, older rates are inactive plans (switch them on in Wage plans if needed). Existing entries keep
  exactly the amounts they had and link to the plan of their rates.
- Supervisors choose a plan for the whole entry (default preselected) and can change it for one labourer
  ("Own plan"). Only active plans can be chosen.
- On send, the entry and every labourer line store a copy of the plan and its rates; totals, approvals, print
  and CSV always use that copy. Statements, print and CSV show the plan name and rates; labourers on their own
  plan are marked.
- CSV columns: plan name and rates, work days and "Other work" replace the fixed grass columns.

## 2.2.1 – 2026-11-23
- Developer → **Entries**: every entry of any status, with filters (status, sent by, week dates, search).
- Delete one entry (type DELETE) or **Delete all (filtered)** (type DELETE <count> ENTRIES). Revisions made from a
  deleted entry go with it. "Include approved entries" is required when no filter is set.
- Only the developer can delete, enforced in the database. Each deletion is kept in full in the audit log.
- Entries now have a short number (#12).
- New status labels ready: Labour rejected, Superseded.

## 2.2.0 – 2026-11-23
- Version number set to 2.2.0. It is shown in More → Settings and at the bottom of the More menu.
- Includes everything up to the Developer (system) account (protected super-user dashboard).
