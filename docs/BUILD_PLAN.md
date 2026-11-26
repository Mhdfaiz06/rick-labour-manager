# Build Plan

Work through phases **in order**. Tick `[x]` as you finish. Run
`npm run build && npm run test` before closing a phase, then commit
(`git commit -m "Phase N: <title>"`). If a step needs the user (accounts, keys,
dashboard clicks), stop and give exact instructions.

## Phase 0 – Repo & scaffolding
- [x] `git init` if not already a repo; add `.gitignore` (node_modules, dist, .env*, .supabase, .wrangler).
- [x] Move the v1 Firebase files (`public/`, `firebase.json`, `firestore.rules`, `.firebaserc.example`, `SETUP_GUIDE.md`) into `legacy/firebase-v1/`. Keep `PILOT_CHECKLIST.md` at root.
- [x] Scaffold Vite React-TS app at the root; add Tailwind, React Router, supabase-js, lucide-react, vite-plugin-pwa, Vitest, ESLint, Prettier. Pin exact versions.
- [x] `.env.example` with `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- [x] `npx supabase init` (creates `supabase/`).
**Done when:** `npm run dev` shows a placeholder page; build and lint pass.

## Phase 1 – Database
- [x] Migrations per docs/DATABASE.md: types, tables, indexes, checks.
- [x] Helper functions, RLS policies, grants (revoke from anon).
- [x] RPCs: submit_statement, review_statement, add_wage_rate, clear_must_change_pin, dashboard_summary.
- [x] Triggers: line computation, totals rollup, immutability, updated_at.
- [x] Seed roads and wage rates.
- [x] pgTAP tests in `supabase/tests/` for every DB-enforced acceptance item.
**Done when:** `supabase db reset` + `supabase test db` pass locally (needs Docker; if Docker is unavailable, ask the user whether to test against the linked cloud project instead).
> Status 2026-11-21: Docker unavailable. All 52 tests pass in PGlite (`npm run test:db`). Still to run: `supabase db reset` + `supabase test db` (Docker) or `db push` to the cloud project in Phase 8.

## Phase 2 – Edge Function & bootstrap
- [x] `supabase/functions/admin-users` with create / reset_pin / set_active / update / list.
- [x] `scripts/create-admin.mjs`: prompts for name + phone, reads `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from env (never from a committed file), creates the first admin with a temp PIN, prints the PIN.
**Done when:** a function call with an admin JWT creates a user who can sign in; non-admin gets 403.
> Status 2026-11-21: code written; type-checked with tsc (no Deno locally); phone/PIN helpers unit-tested and checked identical to the app copy. Live 403 / create-user check runs in Phase 8 once the Supabase project exists.

## Phase 3 – App foundation
- [x] `src/lib`: supabase client, phone normalisation, Asia/Kolkata date helpers (Saturday logic), money formatting, wage preview maths (mirrors DB), errors mapping, strings.
- [x] Unit tests for phone, dates (incl. early-morning IST edge), wages.
- [x] Theme system (tokens, inline pre-paint script, Light/Dark/System, text size), persisted with try/catch around localStorage.
- [x] UI component kit from docs/UI_DESIGN.md §4.
- [x] AppShell with responsive BottomNav / SideNav, route guards.
**Done when:** you can toggle themes on a demo page, components look right at 360px and 1280px, both themes pass contrast.

## Phase 4 – Auth
- [x] Login (phone + PIN), Change PIN (forced when `must_change_pin`), sign out.
- [x] Deactivated / missing profile handling with clear messages.
- [x] Friendly errors for wrong PIN and rate limits.
**Done when:** bootstrap admin can log in, is forced to change PIN, then lands on Home.
> Status 2026-11-21: screens built; checked at 360px incl. the network-error path. Live login + forced PIN change is checked in Phase 8 against the real project.

## Phase 5 – Labourers & weekly entry
- [x] Labourers screen (list, add, rename, deactivate).
- [x] Entry wizard (3 steps), labourer picker sheet, copy from last week, day chips, steppers, live preview, sticky total bar.
- [x] Draft autosave/resume, offline banner and blocked send.
- [x] Submit via `submit_statement`; success screen; DB error messages surfaced.
**Done when:** a supervisor can submit a statement on a 360px screen; DB totals match the preview; duplicates are refused with a clear message.
> Status 2026-11-21: verified at 360px against a local stand-in API running the real migrations in PGlite (RLS + RPC + triggers): submitted 2 labourers, DB totals = preview (₹5,750); duplicate refused with "A statement for this road, week and section already exists."; offline send blocked, draft kept across a browser restart. Re-check on the real project in Phase 8.

## Phase 6 – Statements & review
- [x] List with filters/search, detail page, timeline.
- [x] Approve / Reject (reason) for admin; Fix and resend for rejected.
- [x] Print view (A4).
- [x] CSV exports (statements and per-labourer), Excel-friendly.
**Done when:** full submit → reject → resend → approve cycle works and appears in the activity log.
> Status 2026-11-21: full cycle driven through the UI at 360px against the local stand-in (real migrations); audit_log has submitted → rejected → submitted (resubmission_of set) → approved. Print view checked at A4 width; both CSVs downloaded and inspected (BOM, plain numbers, quoted text).

## Phase 7 – Dashboard, admin, settings
- [x] Home dashboard via `dashboard_summary`, attention list, continue-draft banner.
- [x] Admin Users (add with temp PIN + copy/WhatsApp share, reset PIN, deactivate, edit), Wage rates, Activity log.
- [x] Settings screen (profile, change PIN, theme, text size, version, check for update, sign out).
**Done when:** the admin can run the whole team without the Supabase dashboard.
> Status 2026-11-21: verified in the UI against the local stand-in: add user → temp PIN (Copy / WhatsApp) → first login forced PIN change (weak PIN refused) → reset PIN → turn access off (user blocked at login and mid-session) → add future wage rate → every action in the Activity log. Admin cannot switch off or demote themselves. The real Edge Function is checked in Phase 8.

## Phase 8 – PWA, polish, deploy
- [x] Manifest, icons, `autoUpdate` service worker, update toast, install-hint banner.
- [x] Accessibility pass (keyboard, focus, labels, contrast, reduced motion).
- [x] Performance: code-split admin and print routes; check bundle size.
- [ ] Follow docs/DEPLOYMENT.md with the user: Supabase project, migrations, function, Cloudflare Pages, keep-alive ping, first admin.
- [x] Write `README.md` (short: what it is, how to deploy updates) and `docs/USER_GUIDE.md` (non-technical, step-by-step with screenshots placeholders: install, sign in, weekly entry, approve, add a supervisor, reset a PIN).
- [ ] Walk through SPEC.md §9 acceptance checklist on the deployed app; record results.
**Done when:** live URL works on an Android phone, installed to home screen, and the checklist passes.
> Status 2026-11-21: axe-core (WCAG 2.1 A/AA) passes on every screen in light and dark. First load is about 160 KB gzipped JS (vendor-react 82 KB, vendor-supabase 56 KB, app 16 KB + shared 8 KB); entry, statements, print, labourers, admin and settings are lazy-loaded. Production preview: the service worker controls the page, the app opens offline, and a rebuilt deploy was picked up automatically with the "App updated." toast. Deployment and the live checklist are next (need the user).

## Decisions log
Record any choice not covered by the docs (date — decision — reason).
- 2026-11-21 — Supabase instead of Firebase — relational payroll data, free server-side rules and Edge Functions (PIN reset).
- 2026-11-21 — Phone number + PIN login, no OTP — customer requires phone-number registration; SMS OTP not free in India.
- 2026-11-21 — Cloudflare Pages for hosting + external keep-alive ping — free, never sleeps; ping prevents Supabase free-tier pause.
- 2026-11-21 — Tailwind v4 (CSS-first `@theme` in `src/index.css`, no `tailwind.config.js`) — current Tailwind major; tokens map to CSS variables directly.
- 2026-11-21 — `supabase/config.toml`: `enable_signup = false` locally too, so local tests match production auth settings.
- 2026-11-21 — Migration files use Supabase CLI timestamp names (`20261121000001_schema.sql` …) instead of `0001_…` — the CLI tracks versions by the numeric prefix; same order as DATABASE.md.
- 2026-11-21 — Added `@electric-sql/pglite` (dev only) + `npm run test:db` — runs the migrations and pgTAP tests without Docker, using a small Supabase stand-in. Not a replacement for `supabase test db`.
- 2026-11-21 — `anon` may read `roads.code` only — the keep-alive ping uses the anon key on `/rest/v1/roads` and must get HTTP 200. Nothing else is visible to anon.
- 2026-11-21 — A user can read their own profile even when deactivated — so the app can show "Your access has been turned off". All other data requires an active profile.
- 2026-11-21 — Added `statements.reviewer_name` (snapshot, like `supervisor_name`) and `labourers.updated_at` — supervisors can't read other profiles, but the timeline needs the reviewer's name.
- 2026-11-21 — Every labourer on a statement needs ≥ 1 attendance day — a zero-day line is almost certainly a mistake and pays nothing.
- 2026-11-21 — "Approved this month" / road totals use statements whose **week-ending** falls in the current IST month.
- 2026-11-21 — Rate snapshot uses the rate in force on the week-ending Saturday (per SPEC §4).
- 2026-11-21 — Phone/PIN helpers live in `src/lib/phone.ts` with a server copy in `supabase/functions/_shared/phone.ts` (Edge Function bundling can't reach `src/`); a unit test checks both behave the same. `scripts/create-admin.mjs` imports the server copy directly (Node ≥ 22.18 strips TS types).
- 2026-11-21 — Edge Function CORS: localhost always allowed; production origins from the `ALLOWED_ORIGINS` secret (default `https://rick-labour.pages.dev`, incl. its preview sub-domains).
- 2026-11-21 — Creating/updating an admin forces road access `ALL`. Extra audit actions: `user.updated`, `user.pin_changed`.
- 2026-11-21 — Light `--accent` #0F8A6A → #0B7559 and `--warning` #9A6400 → #8F5D00: the original values failed WCAG AA (accent 4.3:1 on white; both under 4.5:1 as badge text on their 12% tint). `src/lib/contrast.test.ts` checks every pair.
- 2026-11-21 — Dialogs and bottom sheets use the native `<dialog>` element (built-in focus trap, Esc, inert background) — no extra library.
- 2026-11-21 — `<meta name="theme-color">` follows the top-bar colour (surface): #FFFFFF light, #161E27 dark.
- 2026-11-21 — Signed-in profile is cached in localStorage so the app opens offline; the DB still enforces everything.
- 2026-11-21 — Dev-only `/dev/ui` page shows the whole UI kit (not included in production builds).
- 2026-11-21 — Login remembers the last mobile number on the device (not the PIN) and signs in automatically when the 6th PIN digit is typed. Sign out is device-only (`scope: 'local'`) so it also works offline.
- 2026-11-21 — One draft per user per device (`rick.draft.<userId>`); `/entry?resend=<id>` loads a rejected statement into it (asks before replacing an unsent draft). Route `/entry/:draftId` not needed.
- 2026-11-21 — "Copy from last week" copies the labourers only (not days/grass/deductions) so old attendance can't be sent by mistake; skips inactive labourers.
- 2026-11-21 — Road can't be changed once labourers are added (labourers belong to a road); remove them first.
- 2026-11-21 — Roads, wage rates and labourer lists are cached on the phone so an entry can be prepared offline.
- 2026-11-21 — Statement filters live in the URL (`/statements?status=pending&road=KK&period=this`) so the Home "Pending" card can link straight to the queue. Period filters use the week-ending date.
- 2026-11-21 — Per-labourer (payroll) CSV leaves out rejected statements unless the Rejected filter is chosen — their corrected resend is what gets paid. CSV text that starts with = + - @ is prefixed with ' (spreadsheet formula injection).
- 2026-11-21 — Print view always renders light, marks days P/A, and includes signature lines; uses the browser's Print → Save as PDF.
- 2026-11-21 — Home "Needs your attention" for supervisors lists their rejected statements that have not been fixed and resent yet (drafts appear as the Continue-draft banner above it).
- 2026-11-21 — Login error for an unknown number is the same as for a wrong PIN ("Wrong mobile number or PIN.") so the app doesn't reveal who is registered.
- 2026-11-21 — "App updated" toast: each build has a build-time ID; when the app starts with a different ID than last time, it shows the toast. Updates are also checked hourly and whenever the app returns to the foreground.
- 2026-11-21 — Cloudflare `_headers`: `sw.js`, `index.html` and the manifest are never cached; hashed `/assets/*` are cached for a year; basic security headers.
- 2026-11-21 — Inactive users/labourers are shown with a dashed border / grey row instead of fading (fading failed contrast).
- 2026-11-22 — Roads are managed by the DGM (More → Roads): add, rename, set length, remove only if unused. Road codes are fixed once created (they are stored on statements). Road access stays "All roads" or one road; `profiles.road_access` changed from an enum to text checked against `roads` (migration 0005).
- 2026-11-22 — Guided tour: spotlight overlay (dimmed screen, one element lit at a time) starts by itself the first time a user reaches Home on a device, and can be replayed from More → Tutorial (computer: Tutorial in the side menu). Steps whose element isn't on screen are skipped, so phone and computer get the right steps. "Seen" is remembered per user in the browser (no database change).
- 2026-11-22 — A DGM may also enter a weekly statement; it is recorded under the DGM's own name as the person who sent it (the read-only "Supervisor" field shows who is sending).
- 2026-11-23 — Developer (system) account (role `developer`, mobile 0000009895), at the user's request. Its PIN is not a Supabase password: Supabase gets a random unknown password, the PIN is a PBKDF2 hash in `developer_credentials`, checked by the `dev-login` Edge Function with a lockout (5 wrong → 15 min), which then issues a session via an admin magic-link token. All developer tools go through the `developer` Edge Function → service-role-only `dev_*` SQL functions that write the change and the audit row in one transaction. A trigger blocks every change to the developer row unless it comes from those functions; `audit_log` is now immutable for everyone and keeps `actor_name`. Sign-ins (`log_sign_in`) and labourer adds/edits are now audited too. Approved/rejected statements stay final and money totals stay calculated, even for the developer. Edge Functions are split into `handler.ts` (plain TS, also run by local tests) and a tiny `index.ts`. See docs/DEVELOPER.md.
- 2026-11-23 — Before any live database change, take a backup with `npx supabase db dump --db-url …` (schema.sql, data.sql with `--data-only --use-copy`, roles.sql with `--role-only`; needs Docker running) into `backups/<date>-<reason>/`. `backups/` is gitignored because data.sql holds login password hashes.
- 2026-11-23 — v2.2.x decisions: (1) Labour-rejected entries pay nothing until their revision is approved (user chose option b, to avoid paying anyone twice); only `approved` entries count for payroll. (2) Wage plans replace dated wage rates; the old rates stay as read-only history and the latest became the Default plan; every entry and labourer line keeps a JSON copy of its plan. (3) Work-type pay = rate × days, each ≤ days present; extra work is a typed total amount (quantity is informative). (4) Revisions reuse `statements.resubmission_of` (one per entry); "Revision of" vs "Resubmitted from" depends on the original's status. (5) In the developer data browser, statements, lines, plans and edit history are view-only (changes go through the app so copies, history and the log stay right). (6) Entries get a visible number (`entry_no`, #12). (7) Commits for v2.2.x carry only the user as author, one per version, with CHANGELOG.md.
- 2026-11-23 — v2.2.10: one shared bottom ActionBar (fixed above the phone bottom nav; heights published as CSS variables --bottomnav-h / --actionbar-h by useMeasuredVar; page padding class .pb-actionbar), and one FilterChips component (sideways-scrolling pills). Filter pills are 40px tall as requested, with an invisible 48px tap area to keep the ≥44px tap-target rule.
- 2026-11-23 — v2.2.11: weeks are 7 days and include Sunday (user's choice); the week-ending day is Monday–Saturday, never Sunday. A change takes effect after the current week; the changeover week is 1–7 days (never longer, so weekday columns stay unique). Notifications (planned v2.2.14): DGMs (role admin) get every entry sent for approval; the sending supervisor gets the DGM's decisions.
- 2026-11-25 — v2.3.x live attendance (user approved the plan with changes): an attendance bill is a normal weekly entry with `statements.source = 'attendance'` and its own period (part of a week; named by the week-ending date). The server builds a bill's lines from the attendance; the phone sends only plans, deductions and at most one added day per labourer. A day is "billed" while a pending / approved / labour-rejected bill covers it (no link table; rejection releases days by itself; revisions take over). A sheet can be created or changed for today, and for yesterday until 12:00 IST. Only a supervisor who marked or changed a sheet in the period can bill it (DGM approves, doesn't bill). No "not billed yet" banner on Home: older unbilled weeks and the money earned so far are shown in Live attendance. Attendance bills may have up to 300 labourers (manual entries stay at 10). Reminders run in the database with pg_cron. Tests pin the clock with the `rick.now` setting (`att_now()`), which the API can't set.
- 2026-11-25 — v2.4.0 updates: the service worker moves from autoUpdate (silent reload, also mid-form) to "prompt" (a new version waits for **Update now**). Phones still on ≤ 2.3.4 have no popup, so `public/sw-update.js` makes a new worker take over by itself when the marker cache `rick-sw-protocol-2` (written by every 2.4.0+ worker) is missing – their old page then reloads into 2.4.0 as before. "Later" lasts until the app is opened again or comes back to the foreground. Required updates go over forms that keep a draft (entry, attendance, billing – billing got a draft for this) and wait for forms without one (developer edit sheets). What's new shows once per version, and on the first 2.4.0 open only for phones that ran an older app (they left `rick.build` in storage), not on brand-new phones. A screen whose code file is gone after a deploy reloads once (`vite:preloadError`).
- 2026-11-25 — v2.4.1 reports: a report is sent first (`send_report`, rate limit and developer notification on the server), then its screenshot is uploaded to `report-shots/<user>/<report>.jpg` and linked (`attach_report_screenshot`). The storage policy allows exactly that path for one's own report without a screenshot, so nobody can upload anything else or replace a screenshot. Screenshots are re-encoded as JPEG on the phone (≤ 1600 px), so the bucket accepts only `image/jpeg`. The email option is a `mailto:` link kept under 1,800 characters (some email apps cut longer links): the description is shortened, never the attached info. "Page" is the last screen before Help (session storage), path only.
- 2026-11-26 — v2.4.4 entry checks: the early check is a dry run of the real RPC (not a copy of its rules), so it can never disagree with Send; its only side effect would have been a used-up entry number, avoided with a negative throw-away number during the check. Refusals block the send button until the form changes (keyed on exactly what would be sent); network errors never block. The pop-up and the note use one shared mapping from the server message to a "how to fix" text (src/lib/refusal.ts).
- 2026-11-25 — v2.4.2 inbox: the inbox reads and changes reports only through the developer Edge Function (`dev_report*` functions, service role), like the other developer tools, so every change is audited in the same transaction. Opening a report marks it read without an audit entry (it changes nothing the user sees). Deleting removes the database rows first (audited with the full text), then the screenshot file. Notification links: `report.new` → `/developer/reports/<id>`, `report.reply` → `/help/reports?r=<id>` (same rule in the app and in send-push).
