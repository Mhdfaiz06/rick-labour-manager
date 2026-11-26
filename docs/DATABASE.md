# Database Design – Supabase / Postgres

All objects live in schema `public` unless noted. Put them in numbered migrations
under `supabase/migrations/` (e.g. `0001_schema.sql`, `0002_rls.sql`,
`0003_functions.sql`, `0004_seed.sql`). Migrations must be re-runnable on a
fresh project with `supabase db reset`.

## 1. Types
```sql
create type user_role   as enum ('admin','supervisor');
-- road_access was an enum ('ALL','KK','VC'); since migration 0005 it is text:
-- 'ALL' or an existing road code (checked by trigger profiles_road_access_check).
create type stmt_status as enum ('pending','approved','rejected');
```

## 2. Tables

### roads
| col | type | notes |
|---|---|---|
| code | text PK | 'KK', 'VC' |
| name | text not null | |
| length_km | numeric(5,1) | |

### profiles
One row per auth user.
| col | type | notes |
|---|---|---|
| id | uuid PK → auth.users(id) on delete cascade | |
| full_name | text not null, 2–80 chars | |
| phone | text not null unique, check `~ '^\+91[6-9][0-9]{9}$'` | E.164 |
| role | user_role not null default 'supervisor' | |
| road_access | text not null default 'ALL' | 'ALL' or a roads.code (trigger-checked) |
| active | boolean not null default true | |
| must_change_pin | boolean not null default true | |
| created_at, updated_at | timestamptz default now() | |

### wage_rates
| col | type | notes |
|---|---|---|
| id | bigint identity PK | |
| effective_from | date not null unique | |
| basic_rate | int not null check > 0 | 850 |
| grass_rate | int not null check >= 0 | 150 |
| created_by | uuid → profiles | |
| created_at | timestamptz | |

Function `rate_for(d date)` returns the row with the greatest `effective_from <= d`.

### labourers
| col | type | notes |
|---|---|---|
| id | uuid PK default gen_random_uuid() | |
| road_code | text → roads not null | |
| full_name | text not null | |
| phone | text null | optional |
| active | boolean default true | |
| created_by | uuid → profiles | |
| created_at | timestamptz | |
Unique `(road_code, lower(full_name))`.

### statements
| col | type | notes |
|---|---|---|
| id | uuid PK | |
| road_code | text → roads not null | |
| week_ending | date not null, check `extract(isodow from week_ending) = 6` | Saturday |
| section | text not null, 1–120 chars | |
| supervisor_name | text not null | copied from profile at submit |
| submitted_by | uuid → profiles not null | |
| status | stmt_status not null default 'pending' | |
| basic_rate, grass_rate | int not null | snapshot from `rate_for(week_ending)` |
| labourer_count, total_days, total_grass_days | int not null default 0 | computed |
| total_basic, total_allowance, total_deduction, total_net | int not null default 0 | computed |
| resubmission_of | uuid null → statements | |
| review_note | text null | reason required when rejected |
| reviewed_by | uuid null → profiles | |
| reviewed_at | timestamptz null | |
| created_at | timestamptz default now() | |

Partial unique index (duplicate prevention):
```sql
create unique index statements_one_per_week
  on statements (road_code, week_ending, lower(btrim(section)))
  where status <> 'rejected';
```
Check: `status = 'rejected'` ⇒ `review_note` not empty.

### statement_lines
| col | type | notes |
|---|---|---|
| id | uuid PK | |
| statement_id | uuid → statements on delete cascade | |
| position | smallint 1–10 | unique per statement |
| labourer_id | uuid → labourers not null | unique per statement |
| labourer_name | text not null | snapshot |
| mon, tue, wed, thu, fri, sat | boolean not null default false | |
| grass_days | smallint not null check 0–6 | |
| deduction | int not null check >= 0 | |
| days | smallint generated always as (mon::int + … + sat::int) stored | |
| check | `grass_days <= days` | |
| basic, allowance, gross, net | int | set by trigger from statement rates |
| check | `deduction <= gross` | via trigger (needs rates) |

### audit_log
| col | type | notes |
|---|---|---|
| id | bigint identity PK | |
| at | timestamptz default now() | |
| actor | uuid → profiles null | |
| action | text not null | e.g. `statement.submitted`, `statement.approved`, `statement.rejected`, `user.created`, `user.pin_reset`, `user.deactivated`, `user.reactivated`, `rate.created` |
| entity | text, entity_id text | |
| details | jsonb | |

## 3. Helper functions (SECURITY DEFINER, `set search_path = public`)
```sql
current_profile() returns profiles          -- for auth.uid(); null if none
is_active_user()  returns boolean           -- profile exists and active
is_admin()        returns boolean           -- active and role = 'admin'
can_access_road(code text) returns boolean  -- active and (admin or road_access in ('ALL', code))
```

## 4. Row Level Security
Enable RLS on every table. Revoke all from `anon`. Grant only what is listed.

| table | select | insert | update | delete |
|---|---|---|---|---|
| roads | active users | admin, via RPC `add_road` | admin, via RPC `update_road` (name, length) | admin, via RPC `delete_road` (only if unused) |
| profiles | self, or admin | – (Edge Function only) | self: none directly (PIN flag cleared by RPC); admin: via Edge Function | – |
| wage_rates | active users | admin, via RPC `add_wage_rate` | – | – |
| labourers | `can_access_road(road_code)` | `can_access_road(road_code)` | `can_access_road(road_code)` (name, phone, active only) | – |
| statements | `can_access_road(road_code)` | – (RPC only) | – (RPC only) | – |
| statement_lines | via parent statement access | – | – | – |
| audit_log | admin | – (functions only) | – | – |

## 5. RPC functions (SECURITY DEFINER, validate everything, raise friendly errors)

Use `raise exception using errcode = 'P0001', message = '<plain English>'`
for business-rule failures so the client can show the message directly.

### `submit_statement(p jsonb) returns uuid`
Input:
```json
{ "road_code":"KK", "week_ending":"2026-12-12", "section":"Ch 12+400 – 14+000",
  "resubmission_of": null,
  "lines":[{"labourer_id":"…","days":{"mon":true,"tue":true,"wed":true,"thu":true,"fri":true,"sat":false},
            "grass_days":2,"deduction":500}] }
```
Steps: require active user and `can_access_road`; check week is a Saturday and not
after the upcoming Saturday (Asia/Kolkata); 1–10 lines, unique labourers, each
labourer belongs to the road and is active; snapshot rates; insert statement +
lines; trigger computes per-line and statement totals; validate
`grass_days <= days`, `deduction <= gross`; on unique-index violation raise
"A statement for this road, week and section already exists."; if
`resubmission_of` given it must be the caller's own rejected statement; write
`audit_log`. Ignore any totals in the payload.

### `review_statement(p_id uuid, p_decision stmt_status, p_note text) returns void`
Admin only; statement must be `pending`; decision in (approved, rejected);
note required for rejected; sets reviewed_by/at; audit.

### `add_wage_rate(p_effective_from date, p_basic int, p_grass int) returns void`
Admin only; audit.

### `add_road(p_code, p_name, p_length_km)` / `update_road(p_code, p_name, p_length_km)` / `delete_road(p_code)`
Admin only; audit (`road.created` / `road.updated` / `road.deleted`). Code is 2–4 capital
letters and never changes. A road used by any statement, labourer or user can't be deleted.

### `clear_must_change_pin() returns void`
Called by the client right after the user successfully changes their PIN via
`supabase.auth.updateUser({ password })`. Sets own `must_change_pin = false`.

### `dashboard_summary() returns jsonb`
One round trip for the home screen KPIs, scoped by `can_access_road`.

### Triggers
- `statement_lines` BEFORE INSERT/UPDATE: compute basic/allowance/gross/net from
  the parent's snapshot rates; enforce `deduction <= gross`.
- `statement_lines` AFTER INSERT/UPDATE/DELETE: recompute parent totals.
- `statements` BEFORE UPDATE: if OLD.status <> 'pending' raise "This statement is final and can't be changed."
- `profiles`, `labourers`: maintain `updated_at`.

## 6. Edge Function `admin-users` (Deno, `supabase/functions/admin-users`)
Verifies the caller's JWT, loads their profile, requires active admin. Uses the
service-role client (env `SUPABASE_SERVICE_ROLE_KEY`, auto-provided by Supabase).

Actions (`POST { action, ... }`):
| action | input | effect |
|---|---|---|
| `create` | full_name, phone, role, road_access | normalise phone; `auth.admin.createUser({ email: synthetic, password: tempPin, email_confirm: true })`; insert profile (`must_change_pin = true`); audit; return `{ tempPin }` |
| `reset_pin` | user_id | new temp PIN via `auth.admin.updateUserById`; `must_change_pin = true`; audit; return `{ tempPin }` |
| `set_active` | user_id, active | update profile; when deactivating also `auth.admin.updateUserById(id, { ban_duration: '876000h' })`, reactivating sets `'none'`; audit |
| `update` | user_id, full_name?, role?, road_access? | update profile; audit |
| `list` | – | profiles joined with `last_sign_in_at` from auth |

Rules: admin cannot deactivate/demote themselves; phone must be unique (friendly
error); temp PIN is 6 random digits from `crypto.getRandomValues`, never `123456`
or all-same. Return CORS headers for the Cloudflare Pages origin and localhost.

## 7. Seed (`0004_seed.sql`)
- roads KK / VC.
- wage_rates: effective_from `2025-01-01`, basic 850, grass 150.

## 8. Tests (`supabase/tests/*.sql`, pgTAP via `supabase test db`)
Cover every row of the acceptance checklist in SPEC.md §9 that is DB-enforced:
road isolation, tampered totals, grass > days, deduction > gross, duplicates,
immutability after review, non-admin review blocked, deactivated user blocked,
rate snapshot unchanged after new rate.

## Developer (system) account — migrations 0006–0007
- `user_role` gains `developer`. At most one (`profiles_one_developer`), always phone `+910000009895`.
  `is_admin()` and `can_access_road()` treat the developer like the DGM.
- Trigger `profiles_protect_developer`: inserting a developer, changing a developer row, promoting anyone
  to developer, or deleting the developer fails unless the transaction-local flag `rick.dev_ok` is set,
  which only `dev_create_developer` / `dev_set_developer_name` (service role only) do.
- `developer_credentials (user_id, pin_hash, failed_count, locked_until)`: RLS on, no policies, no grants
  to `anon`/`authenticated`. `dev_login_state()` / `dev_login_record(ok)` implement the 5-wrong → 15-minute lock.
- `audit_log`: new `actor_name` (filled on insert), and trigger `audit_log_immutable` blocks every update and
  delete (and truncate) for everyone, except the automatic actor → null when a user is deleted.
  New entries: `auth.login`, `auth.login_failed`, `auth.locked` (via `log_sign_in()` / dev-login),
  `labourer.created` / `labourer.updated`, `dev.insert` / `dev.update` / `dev.delete` / `dev.user_*`.
- Developer tools (EXECUTE for `service_role` only, called by the `developer` Edge Function):
  `dev_stats`, `dev_schema`, `dev_rows`, `dev_fk_options`, `dev_dependents`, `dev_insert`, `dev_update`,
  `dev_delete`, `dev_set_pin_hash`. Browsable tables: roads, profiles (view only), wage_rates, labourers,
  statements, statement_lines, audit_log (view only). Calculated columns (totals, wages, `updated_at`,
  generated and identity columns) can't be set by hand. Existing triggers still apply: approved and
  rejected statements stay final.
- Edge Functions: `dev-login` (verify_jwt = false; PIN check + lockout, then session) and `developer`
  (caller must be the active developer). `admin-users` refuses to change the developer.

## v2.2.1 – Developer entry deletion (migration 0008)
- `statements.entry_no` (bigint, unique, automatic): the short number shown as "#12". Existing rows numbered by date.
- `tg_statement_immutable` / `tg_line_guard_delete` allow DELETE only when the transaction-local flag
  `rick.dev_delete` is on, which only `dev_delete_entry_set` sets. Updates of final statements stay blocked.
- `entry_json(id)` (statement + lines as JSON), `entry_family(ids)` (entries + all revisions made from them).
- Service-role only: `dev_entries(filter, limit, offset)`, `dev_entry_detail(id)`, `dev_entries_filtered_impact(filter)`,
  `dev_delete_entry(actor, id)`, `dev_delete_entries_filtered(actor, filter, expected_count, include_approved)`.
  Filter keys: status, submitted_by, from, to (week ending), search.

## v2.2.2 – Wage plans (migration 0009)
- `wage_plans` (id, name?, description?, active, is_default (one only, must be active), version, created/updated by/at)
  and `wage_plan_components` (plan_id, kind 'basic' | 'work', code e.g. BW/GC, name, rate per day, position).
  Exactly one 'basic' (rate > 0) per plan. RLS: readable by active users (inactive plans: DGM only); no direct writes.
- `plan_snapshot(id)` → the JSON copy stored with entries: {id, version, name (custom or auto "BW:850; GC:150"),
  description, components:[{kind, code, name, rate}]}.
- `statements.plan_id`, `statements.plan_snapshot` (entry plan). `statement_lines.plan_id`, `plan_snapshot`,
  `plan_overridden`, `work` (days per work code, e.g. {"GC":2}) and `breakdown` (per work type: qty × rate = amount).
- `line_compute(snapshot, days, work, deduction, name)`: the wage maths. basic = BW rate × days; allowance = Σ work
  rate × work days (each ≤ days); gross = basic + allowance; net = gross − deduction (≤ gross).
  `tg_line_compute` uses the line's own plan copy. `grass_days` / `basic_rate` / `grass_rate` are kept filled for
  old reports (GC days and the entry plan's BW / GC rates).
- RPCs: `list_wage_plans()`, `create_wage_plan(p)` (DGM; audit `plan.created`). `submit_statement` takes
  `plan_id` (default plan if missing; must be active) and per line `plan_id` (override) and `work`. Older
  clients' `grass_days` is read as GC days. `add_wage_rate` now refuses ("Wage rates are now set in wage plans").
- Migration: every distinct old wage rate became a plan named from its rates (`plan_for_rates`); the one in force
  on the day of the migration is the active Default, older ones are inactive plans. Existing entries got a plan copy
  built from their own rates and a link to the matching plan (amounts unchanged). `wage_rates` stays as history.
- Developer data browser: wage plans, statements and statement lines are view-only there.

## v2.2.3 – Editing wage plans (migration 0010)
- `update_wage_plan(id, p)` (DGM): keys left out keep their value. `version` goes up only when what entries
  copy changes (name, description, work types, rates). The default plan can't be un-defaulted (make another the
  default first); the default must be active. Audit `plan.updated` with only the changed old / new values
  (`plan_audit_view`: name, description, rates, active, is_default).
- `delete_wage_plan(id)` (DGM): refused for the default plan and for any plan used by an entry or labourer line
  ("Deactivate it instead"). Audit `plan.deleted`.
- `list_wage_plans()` adds `used_count` (DGM only). Entries keep their plan copies, so edits never change them;
  the app compares the copy's `version` with the live plan to show "Plan changed since submission".

## v2.2.4 – Work types inside a plan (no new migration)
- `wage_plan_components` already allows any work types: one 'basic' (BW by default; name and code can be changed)
  and up to 11 'work' rows, each with a display name (1–40 letters), a short code (`^[A-Z][A-Z0-9]{0,5}$`,
  unique in the plan) and a rate per day. The auto name lists codes and rates, basic first.
- Supervisors enter days per work type (each ≤ days present); `line_compute` pays each from the plan copy.

## v2.2.5 – Editing a pending entry (migration 0011)
- `statements.version` (starts at 1, +1 per edit), `updated_at`, `edit_count`.
- `statement_edits` (statement_id, at, edited_by, editor_name, changes: [{what, old, new}]): readable by anyone who
  can see the entry; no direct writes. Built by `entry_diff(before, after)` (road, week, section, plan, labourers
  added / removed, each labourer's days, work, deduction, plan, and net payable).
- `update_statement(id, version, p)`: sender only, pending only, `version` must match (else "This entry was
  changed since you opened it…"). Replaces the lines (same checks as sending), keeps an unchanged plan even if it
  was deactivated since, refuses "Nothing has changed". Audit `statement.edited`.
- `review_statement(id, decision, note, version?)`: when `version` is given and differs, refuses ("The supervisor
  changed this entry while you were looking at it").
- `tg_statement_immutable`: road / week / section / plan of a pending entry change only inside update_statement
  (transaction flag `rick.edit_ok`).

## v2.2.6 – Edit & resend (migration 0012)
- Resending creates a new entry with `resubmission_of` = the rejected original; the original never changes.
- `check_resubmission(original, me)`: only my own rejected entry, and only once (unique index
  `statements_one_resubmission` on `resubmission_of`). "This statement was already resent as #N."

## v2.2.8 – Rejecting labourers (migrations 0013–0014)
- `stmt_status` gains `labour_rejected` and `superseded`. `statement_lines.rejected` + `reject_reason` (required when rejected).
- `review_statement(id, decision, note, version, p_rejected)`: approving with `p_rejected` = [{line_id, reason}]
  marks those lines and sets `labour_rejected` (not all labourers: "Reject the whole entry instead"). Audit
  `statement.labour_rejected` with each rejected labourer, reason and `net_without_rejected`.
- Revisions: `check_resubmission` allows rejected and labour-rejected originals (once). Approving an entry walks up
  `resubmission_of` and sets every `labour_rejected` ancestor to `superseded` (flag `rick.supersede`; only the
  status may change). A rejected revision leaves the original labour-rejected.
- Money: only `approved` entries are paid (`dashboard_summary`, exports' "Counts for payroll"). The week total
  counts pending + approved. `labourer_last_seen` ignores rejected and superseded entries.
- Slot rule: unique index `statements_one_per_week` now covers pending + approved; trigger `statements_key_free`
  keeps a labour-rejected entry's slot for its own revisions (`in_revision_chain`).

## v2.2.9 – Extra work (migration 0015)
- `statement_lines.extras` [{name 1–60, description 1–200, qty? 0–999, amount ₹1–₹1,00,000}] (max 10) and
  `statement_lines.extra` (their sum); `statements.total_extra`.
- `line_compute(snapshot, days, work, extras, deduction, name)`: gross = basic + work + extra; each extra item is a
  separate `kind: 'extra'` line in `breakdown`. Sending and editing (`put_statement_lines`) pass `extras` through;
  the edit history lists extra changes.

## v2.2.11 – Week-ending day, stored periods, Sunday (migration 0016)
- `app_settings` (one row): `week_end_day` 1 = Monday … 6 = Saturday (Sunday not allowed). `week_end_changes`
  (effective_from, week_end_day) keeps the history. Readable by active users; changed only by
  `set_week_end_day(day)` (DGM / developer; audit `settings.week_end_day` old → new).
- `period_for(date)` → the week containing a date: 7 days ending on the day in force; the first week after a change
  runs from the day after the old week to the first new end day (1–7 days). No gaps, no overlaps.
- `entry_periods(count)` → the weeks the form offers (IST), the setting and any pending change.
- `statements.period_start` / `period_end` (= week_ending), set by trigger from `period_for`; existing entries keep
  Mon–Sat. `check_week` (server) accepts only real week-ending dates up to the current week.
- `statement_lines.sun`; `days` counts Sunday; ticked days must fall inside the entry's period.
- `dashboard_summary` "this week" uses the current period.

## v2.2.12 – Daily entries (migration 0017)
- `statements.entry_type` 'weekly' | 'daily'. Daily: `week_ending` = `period_start` = `period_end` = the work date.
- `check_daily_date`: today (IST) and the 4 days before. Editing a pending daily entry may keep its date; a new date
  must be in the window. `submit_statement` takes `entry_type` and `work_date`; `put_statement_lines` ticks the
  date's weekday for everyone and drops extra-work quantity on daily entries. Work types are 0/1 (≤ 1 day).
- Unique live slot now includes the type. Trigger `statement_lines_no_double_day` (+ `line_dates`): a labourer can't be
  present on the same date in two entries when one is daily; rejected / superseded entries and an entry's own
  revision chain don't count; per-labourer advisory lock against races.
- `dev_entries` filter key `type`; rows include `entry_type`.

## v2.2.14 – Notifications (migration 0018, Edge Function send-push)
- `notifications` (recipient, type, title, body, entry_id, actor, created_at, read_at, pushed_at): read own only;
  `mark_notifications_read(ids|null)`. Created only by triggers: `statements_notify_sent` (deferred to commit, so the
  total is known) → all active DGMs (role admin) for new / resent / revised entries; `statement_edits_notify` → DGMs;
  `statements_notify_decided` → the sender for approved / rejected / labour_rejected / superseded. No self-notifications.
  Rows older than 90 days are deleted as new ones arrive. In the `supabase_realtime` publication (RLS applies).
- `push_subscriptions` (per user, per device; https endpoints): `save_push_subscription`, `delete_push_subscription`.
- Push: trigger `notifications_push` → pg_net POST {id} to `app_settings.push_function_url` (send-push; set once
  after deploy). `claim_push(id)` (service role) marks a notification pushed and returns the recipient's phones, so
  each is pushed once; send-push deletes subscriptions answering 404/410. VAPID keys: Supabase secrets
  VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT (scripts/setup-push.mjs); the app gets VITE_VAPID_PUBLIC_KEY.

## v2.2.15 – Keep-alive (migration 0019)
- `keepalive` (one row, `last_ping_at`): RLS on, no grants to anon/authenticated.
- `keepalive_ping()` (security definer): stamps and returns now(). Executable by **anon** (and service_role) only –
  called daily by the Cloudflare Worker rick-keepalive with the publishable key.
- `dev_stats()` adds `last_keepalive` (developer Overview, red after 48 h).

## v2.3.x – Live attendance (migrations 0020–0022)
- `attendance_sheets` (one per road per date: version, marked/edited by + times, `contributors`) and
  `attendance_rows` (per labourer: present, `work` {"GC": true}, `extras` [{name, description, amount}]).
  RLS: read for users who can access the road; no direct writes (only the functions below).
- Clock: `att_now()` / `att_today()` (IST, from the server; tests pin `rick.now`). Deadline `att_deadline(d)` =
  12:00 IST on d + 1. `save_attendance(road, date, rows, version)`: today, or yesterday before noon; not while
  billed; version check (no silent overwrite); checks through `att_clean_rows` (labourers of the road, work types
  that exist, extras rules, not also in a manual entry that date). Audited (`attendance.marked` / `edited`, old/new).
- Bills: `statements.source = 'attendance'` with their own `period_start..period_end` (part of a week, named by the
  week-ending date; `statements_period_ok` allows this only for attendance). `create_attendance_bill(p)` takes the
  unbilled marked days (`att_billing_period`), only for a supervisor in the sheets' `contributors`, and builds the
  lines from the attendance (`att_build_lines`): the phone sends only plans, deductions, one `added_day` (+ its work
  types) and, on resends, `exclude`. `update_statement` / `submit_statement` (resend) go through the same builder.
  Safety triggers: `statement_lines_att_check` (≤ 1 added day, not in the future, work days ≤ attendance; sets
  `statement_lines.added_day`) and `statements_att_no_overlap`. Up to 300 lines per attendance bill.
- A day is billed while a pending / approved / labour-rejected attendance bill covers it (`att_bill_for`, newest in
  a revision chain); rejected bills release their days by themselves. Manual entries can't pay a day a labourer is
  present in attendance, and the other way round (`statement_lines_no_double_day`, `att_clean_rows`).
- Reading: `get_attendance`, `attendance_home`, `attendance_week` (days, money earned with the default plan, bills,
  billing period + who may bill, older unbilled weeks), `attendance_bill_preview`, `attendance_history` (≤ 3 months).
- Reminders (0021): `attendance_reminders('evening' | 'morning')` via **pg_cron** jobs `rick-attendance-evening`
  (12:30 UTC) and `rick-attendance-morning` (04:30 UTC); the function checks the day itself.
- Developer (0022, service role via the developer Edge Function): `dev_attendance`, `dev_attendance_detail`,
  `dev_attendance_save` (no deadline; not for a day in an approved bill), `dev_attendance_delete` /
  `_delete_filtered` (not for billed days), `dev_release_days` (`attendance_released`; never changes a bill's money).
  All audited with old and new values.

## v2.4.1 – Problem reports (migration 0023)
- `reports`: `report_no` (shown as #12), sender (`user_id`, name and role as they were), `category` (bug / data /
  login / suggestion / other), `description` (10–4,000 letters), `app_version`, `page` (path only), `entry_id`
  (only if the sender may see that entry), `device`, `screenshot_path`, `status` (new / in_progress / resolved /
  wont_fix), `dev_read_at`. RLS: the sender reads their own; the developer (`is_developer()`) reads all; the DGM
  only their own. No direct writes for app users.
- `send_report(...)`: checks, max **10 per user per IST day**, stores the server time (`att_now()`), and notifies the
  developer (`notifications.type = 'report.new'`, new column `notifications.report_id`; not for their own report).
- Screenshots: private Storage bucket **report-shots** (created by the migration: 5 MB, `image/jpeg` only). Path
  `<user id>/<report id>.jpg`. Policies on `storage.objects`: upload only that exact path, for your own report that
  has no screenshot yet; read your own folder or (developer) everything; no update / delete for users.
  `attach_report_screenshot(report)` links it once the file exists. The block is skipped where Storage isn't
  installed (local test databases).

## v2.4.4 – Checking an entry before it is sent (migration 0025)
- `check_entry(p, p_edit, p_version)` → `{ ok, code, message, clashes }`: runs the real `submit_statement` (or
  `update_statement` for an edit) inside a sub-transaction and rolls it back, so the answer is exactly what Send
  would say. Nothing is saved, logged or notified; `submit_statement` uses a throw-away negative `entry_no` while
  `is_entry_check()` is true (a flag tied to the current transaction), so real entry numbers have no gaps.
  Bills made from attendance are not dry-run (they are rebuilt by the server when sent).
- `entry_day_clashes(type, road, week, lines, self, resub)` (internal): every ticked labourer-day already present in
  attendance or in another entry where the double-day rule applies; empty for a road the caller can't access.
- `att_entry_locks(road, date)` (internal) → `get_attendance(...).in_entries`: labourers of the road already in a
  manual entry on that date.

## v2.4.2 – Developer report inbox (migration 0024)
- `report_messages` (the reply thread): read by the report's sender and the developer; no direct writes.
- Developer functions (service role, via the developer Edge Function): `dev_reports(filter, limit, offset)` (status,
  category, user, version, IST date range, search text / name / page / #number; with unread count, users, versions),
  `dev_report_detail`, `dev_report_open` (marks read), `dev_report_set_status`, `dev_report_reply` (notifies the
  sender: `report.reply`), `dev_report_delete` (thread and notifications go with it; the Edge Function removes the
  screenshot file). Status changes, replies and deletions are in `audit_log` (old and new values; a deletion keeps
  the whole report and thread).
