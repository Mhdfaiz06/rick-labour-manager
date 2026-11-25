# Developer (system) account

One protected super-user above the DGM, for maintenance. Mobile **0000009895**, 6-digit PIN.

## How it works

| What | How |
|---|---|
| Sign-in | Type `0000009895` and the PIN on the normal sign-in screen. The PIN is checked by the `dev-login` Edge Function (not by Supabase's password check). **5 wrong PINs lock the account for 15 minutes.** |
| Why the lock can't be bypassed | The account's Supabase password is a long random value nobody knows. The PIN is stored only as a salted PBKDF2 hash in `developer_credentials` (no access for app users). Trying PINs anywhere else fails. |
| Rights | Everything the DGM can do, plus **More → Developer** (side menu on a computer): Overview, Users, Data, Activity, My changes, Account. |
| Protection | Nobody else can create, change, deactivate, reset or delete the developer, and nobody can be promoted to developer. This is enforced by a database trigger (`profiles_protect_developer`), by the `admin-users` function, and by having no direct write access for app users. The DGM sees the account as "Developer (system) – protected" with no buttons. |
| Developer tools | All go through the `developer` Edge Function. It verifies the session, checks role = developer, and only then uses the service key to call `dev_*` database functions. Each change and its audit entry are written together. |
| Audit | Every developer change is in `audit_log` with who, when, table, record, and old and new values. Nobody (not even the developer or the database owner) can edit or delete audit entries. |
| Not possible on purpose | Typing money totals (calculated by the database), changing approved or rejected statements (they are final), editing `audit_log`, editing users, wage plans, statements or statement lines in the data browser (they are view-only there: use Users, Wage plans and the Entries tab, which keep copies, history and the log right), or emptying a table. |

## Set up (one time)

Run these in **PowerShell** opened in the project folder (File Explorer → address bar → `powershell` → Enter).

**1. Load the database changes.** (Done by Claude Code with your OK, or by you.)
```
npx supabase db push
```
Expected: `Applying migration 20261123000006_developer_role.sql...` then `...000007_developer.sql...` then `Finished supabase db push.`

**2. Upload the server functions.**
```
npx supabase functions deploy admin-users developer --project-ref evayanxepugzleatrqqf
npx supabase functions deploy dev-login --no-verify-jwt --project-ref evayanxepugzleatrqqf
```
Expected each time: `Deployed Functions` listing the function names.
`dev-login` must use `--no-verify-jwt` (nobody is signed in yet when it is used).

**3. Create the developer account.** Copy the secret key from Supabase → Project Settings → API Keys → Secret keys (starts with `sb_secret_`).
Paste these lines one at a time:
```
$env:SUPABASE_URL="https://evayanxepugzleatrqqf.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="PASTE_THE_SECRET_KEY_HERE"
node scripts/create-developer.mjs
```
It asks:
- `Developer full name:` → type the name, Enter
- `New 6-digit PIN:` → type the PIN (you see `******`), Enter
- `Type the PIN again:` → same PIN, Enter

Expected:
```
Developer account created.
  Name:   <your name>
  Mobile: +91 00000 09895  (type 0000009895 on the sign-in screen)
Sign in with the PIN you just chose.
```
The PIN is never printed. Then **close the PowerShell window** (so the key isn't left in it).

**Forgot the PIN / locked out for good?** Run step 3 again. It says the account exists and asks
`Reset its PIN? (y/N):` → type `y` → choose a new PIN. This also clears any lock.

**4. Publish the app.**
```
npm run build
npx wrangler pages deploy dist --project-name rick-labour --branch main
```
Expected: `✨ Deployment complete!`. Phones update by themselves.

## Test checklist

Developer:
- [ ] Sign in with `0000009895` + PIN → Home opens; **More → Developer** is there.
- [ ] Red "DEVELOPER MODE – changes affect live data" bar shows on every Developer tab.
- [ ] Overview shows users by role, active and inactive users, records per table (today / week / month), last activity, database size.
- [ ] Users: add a test supervisor → temporary PIN shown; edit their name and mobile → a dialog shows old → new; reset PIN; turn off and on; delete them (type DELETE). A user with records can't be deleted (turn off instead).
- [ ] Data → roads: add a test road, edit it (old → new dialog), delete it (type DELETE). Try deleting KK Road → it lists the labourers that use it and the Delete button stays off.
- [ ] Data → statements: totals are greyed out ("calculated by the database").
- [ ] Data → audit_log and profiles are view only.
- [ ] Activity: filter by user, area, action and dates.
- [ ] My changes: everything above is listed, with old and new values under **Details**.
- [ ] Account: change name (needs current PIN); change PIN (current + new twice); sign out and in with the new PIN.
- [ ] Type a wrong PIN 5 times → "Too many wrong PINs. Try again in 15 minutes."
- [ ] Entries (v2.2.1): delete one entry, then Delete all (filtered) – see docs/RELEASE_2.2.9.md.

DGM:
- [ ] Users shows "Developer (system) – protected" with no switch and no buttons.
- [ ] `/developer` in the address bar → goes back to Home.
- [ ] Direct API calls from a DGM session are refused (checked by Claude Code; see "Results" below).

Everyone:
- [ ] DGM and supervisors still sign in normally with their own number and PIN.

## Results
Local (real migrations and real Edge Function code, Supabase stand-in): 103 database checks,
47 direct-API checks (DGM direct REST, RPC and function calls against the developer all refused;
lockout; audit) and all screens clicked through in light and dark mode with an accessibility scan.
Results on the live project are recorded in BUILD_PLAN.md after deployment.

Live (2026-11-23): backup taken first (`backups/2026-11-23_0556-before-developer/`, gitignored);
migrations 0006 + 0007 applied; `admin-users`, `developer`, `dev-login` deployed; live database
checks 63/63 + 40/40 pass (both suites roll back, data counts unchanged); anonymous calls refused
(`developer` and `admin-users` → 401, `developer_credentials` and `dev_*` RPCs → permission denied,
`dev-login` → "Wrong mobile number or PIN."); app published. Developer account: created by the owner
with `scripts/create-developer.mjs`.

## Entries (v2.2.1)
**Developer → Entries** lists every entry (statement) whatever its status, with filters for status, who sent
it, week-ending dates and a search (`#12`, section, road or name).
- **Delete one:** the bin on a row → the dialog shows the entry, how many labourer lines go with it, and any
  revision / resubmission made from it (deleted too) → type `DELETE`.
- **Delete all (filtered):** deletes every entry matching the filters (plus their revisions). The dialog shows
  the exact count and a status breakdown → type `DELETE <count> ENTRIES`. With **no filter** set and approved
  entries in the list, tick **Include approved entries** first. If the list changed after the dialog opened,
  nothing is deleted.
- Only the developer can delete (database functions `dev_delete_entry` / `dev_delete_entries_filtered`,
  service role only, called by the `developer` function). Editing approved entries is still blocked for
  everyone. Each deleted entry is copied in full (all lines) into the audit log (`dev.entry_deleted`; bulk
  also writes `dev.entries_deleted` with the filter and count).

## Attendance (v2.3.3)
Developer → **Attendance**: every attendance sheet on every road. Filters: road, from / to, billed / unbilled,
who marked it.
- **Change** (pencil): any day, no deadline. A day in an **approved** bill is read-only until it is released.
- **Release day** (in the editor, for each bill covering the day): a reason and typing RELEASE. The day then counts
  as not billed for that bill, so its attendance can be corrected. The bill's lines and money never change; people
  already paid in an approved bill still can't be billed again for that day.
- **Delete** one sheet (type DELETE) or **Delete all (filtered)** (type DELETE n SHEETS). Days in a bill must be
  released first.
- Everything is in the audit log (`dev.attendance_edited`, `dev.attendance_released`, `dev.attendance_deleted`)
  with old and new values.

## How to release an update (v2.4.0)

Phones compare their own version with `/version.json` on every open, on return to the foreground and every 30
minutes, and show **Update available** with your release notes.

1. **Bump the version** in `package.json` (`npm version 2.4.3 --no-git-tag-version`). Use a higher number for
   every release: the popup only appears for a newer version (2.4.10 is newer than 2.4.9).
2. **Write the release notes** at the top of `release-notes.json`: 1–5 short points in plain language (≤ 140
   characters each). The build fails if the new version has no notes.
   ```json
   "2.4.3": { "notes": ["Billing shows the advance for each labourer."], "required": false, "min_supported_version": "2.3.0" }
   ```
3. **Required update?** Only if a database change breaks older apps: set `"required": true` (every older app must
   update), or raise `"min_supported_version"` to the oldest version that still works. Those apps get a popup with no
   Later button. Unsaved entries, attendance and bills are kept on the phone and come back after the update.
4. **Build and deploy**: `npm run build`, then `npx wrangler pages deploy dist --project-name rick-labour --branch main`
   (plus any migrations / functions first, as in DEPLOYMENT.md).
5. **Check** `https://rick-labour.pages.dev/version.json` shows the new version, then open the app on a phone: the
   popup appears (or, on a phone with an app older than 2.4.0, the app reloads into the new version by itself).

How it works: `vite.config.ts` writes `dist/version.json` from package.json + release-notes.json and embeds the
version and notes in the app. `public/_headers` serves `/`, index.html, sw.js, sw-update.js, push-sw.js and
version.json with `no-cache`; hashed files in `/assets` are cached for a year. The service worker
(vite-plugin-pwa, `registerType: 'prompt'`) downloads a new version in the background and waits; **Update now**
sends it SKIP_WAITING and the page reloads once (guarded against reload loops). `public/sw-update.js` lets a phone
still on an app older than 2.4.0 switch by itself (those apps have no popup): a new worker takes over at once when the
marker cache `rick-sw-protocol-2` is missing. Code: `src/features/pwa/` (`appUpdate.ts`, `UpdatePrompt.tsx`,
`WhatsNew.tsx`, `unsavedWork.ts`). A form opts in to "don't interrupt" with `useUnsavedWork(dirty, { hasDraft })`.

## Problem reports (v2.4.1)

Users send reports from **More → Help → Report a problem** (table `reports`, screenshots in the private Storage
bucket `report-shots`). Each new report notifies the developer account (bell + phone). Users see their own in
**Help → My reports**. Nobody else – not even the DGM – can read another person's report or screenshot. Limits: 10
reports per user per day, screenshots ≤ 5 MB (shrunk on the phone to ≤ 1600 px JPEG first).

**Developer → Reports** (v2.4.2) is the inbox: newest first, a dot and bold text for unread ones, and the unread count
on the Reports tab, on More → Developer and on the More button (phone) / side menu. Filter by status (chips), and
under **More filters** by category, sender, app version and dates; search by text, name, page or #number.
Opening a report marks it read and shows everything that was sent, the screenshot (a link valid for 10 minutes;
tap it for full size), and a link to the entry if the user came from one. Set the status (New → In progress →
Resolved / Won't fix), write a **reply** (the sender gets "Reply to your report #12" in the app and on the phone, and
reads it in Help → My reports), or **Delete report** (with its replies and screenshot file). Every status change,
reply and deletion is in the audit log (My changes).
