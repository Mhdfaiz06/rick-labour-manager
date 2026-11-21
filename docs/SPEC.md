# Product Specification – RICK Package B Labour Manager v2

## 1. Purpose
Replace paper/Excel muster rolls for the RICK Package B O&M contract with one
shared, phone-friendly app. Supervisors enter weekly attendance on site; wages
are calculated automatically and consistently; the DGM approves before payroll.

## 2. Users & roles
| Role | Who | Count | Access |
|---|---|---|---|
| `admin` | DGM | 1 (allow more) | Everything: all roads, review, users, wage rates, audit log, exports |
| `supervisor` | Site supervisors | 5 | Create and view statements for roads they're assigned; manage labourer list for those roads |

Road access per user: `ALL`, `KK`, `VC`. Current configuration: all five
supervisors have `ALL`. The road-restriction logic must still work (pilot tests
a single-road account).

A user can be `active = false` (deactivated). Deactivated users cannot log in or
read/write anything, and see a clear message: "Your access has been turned off.
Please contact the DGM."

## 3. Roads
Seeded data (editable later by admin only via SQL, no UI needed):
| code | name | length_km |
|---|---|---|
| KK | KK Road | 36.1 |
| VC | VC Road | 21.9 |

## 4. Business rules
- Work week: **Monday–Saturday**. A statement is identified by its
  **week-ending Saturday**. The date picker only allows Saturdays and defaults to
  the current/next Saturday in `Asia/Kolkata`. Future weeks beyond the upcoming
  Saturday are not allowed.
- **Basic wage:** ₹850 per attendance day.
- **Grass-cutting allowance:** ₹150 per grass-cutting day, extra on top of basic.
- Grass-cutting days ≤ attendance days for that labourer.
- **Deduction (advance)** per labourer: whole rupees ≥ 0 and ≤ that labourer's gross.
- Per labourer: `gross = days × basic_rate + grass_days × grass_rate`,
  `net = gross − deduction`.
- Statement totals = sums over its labourers.
- **1–10 labourers** per statement; the same labourer can't appear twice in one statement.
- Rates are stored in a `wage_rates` table with an `effective_from` date. Each
  statement **snapshots** the rates in force on its week-ending date, so changing
  rates later never alters old statements.
- **No duplicates:** one non-rejected statement per (road, week, section).
- Status flow: `pending` → `approved` | `rejected`. Approved and rejected are final.
  A rejected statement can be used as the starting point for a new submission
  ("Fix and resend"), which links back to it via `resubmission_of`.
- Rejecting requires a reason (shown to the supervisor). Approving allows an optional note.
- All calculations above are enforced **in the database**.

## 5. Authentication
- Login with **mobile number + 6-digit PIN**. Indian numbers by default: user may type
  `9876543210`, `+91 98765 43210`, `09876543210` — all normalise to `+919876543210`.
- No public sign-up. Admin registers users.
- Temporary PIN on creation / reset → forced change on next login.
- PIN rules: exactly 6 digits, not all the same digit, not `123456`/`654321`.
- "Forgot PIN?" link on login explains: "Ask the DGM to reset your PIN."
- Session persists on the device (user stays signed in until they sign out).
- Rate-limit is provided by Supabase Auth; show friendly text on "too many attempts".

## 6. Features

### 6.1 Home / Dashboard
- Greeting with name and role; road access chip.
- KPI cards: **This week's total**, **Pending approval** (admin: tap → review queue),
  **Approved this month**, **Labourers active**.
- Road cards (KK / VC): this month's approved total, pending count, road length.
- "Needs your attention": admin → pending statements oldest first;
  supervisor → their rejected statements with reason, and drafts in progress.
- Recent statements (5) with status badges.
- Primary action button: **New weekly entry**.

### 6.2 Weekly entry (wizard, 3 steps)
1. **Week & site:** road (only accessible roads; preselected if only one), week-ending
   Saturday, section/chainage (free text, required), supervisor name (prefilled, read-only from profile).
2. **Labourers & attendance:**
   - Add labourers by picking from the road's **labourer list** (search) or "Add new labourer"
     (saved to the list). Option: **"Copy from last week"** pre-fills the same labourers
     from the user's most recent statement for that road/section.
   - Each labourer card: 6 day chips (Mon–Sat) to tap on/off, "All 6 days" quick toggle,
     grass-cutting days stepper (− / +, capped at attendance days), deduction input, live net.
   - Remove labourer (with undo toast). Max 10; clear message when reached.
3. **Review & send:** summary table, totals (labourers, days, grass days, basic,
   allowance, deductions, **Net payable**), validation errors listed in plain English,
   **Send for approval** button, confirmation dialog.
- A **sticky bottom bar** shows the running net total on steps 1–2.
- **Draft autosave** to `localStorage` per user on every change; resumed from the home
  screen ("Continue draft – KK Road, week ending 14 Dec"). Cleared after successful send.
  Drafts survive loss of signal; sending requires a connection — show "You're offline.
  Your entry is saved on this phone; send it when you have signal."

### 6.3 Statements
- List with filters: road, status, date range (this month / last month / custom), search
  by section or supervisor. Supervisors see their accessible roads.
- Each row: week ending, road, section, supervisor, net payable, status badge.
- Detail page: header info, per-labourer table, totals, status timeline
  (submitted → reviewed, who/when, note/reason), rates used.
- Actions on detail:
  - Admin + pending: **Approve** / **Reject** (reason required) — confirm dialog.
  - Submitter + rejected: **Fix and resend** (opens the wizard pre-filled).
  - Everyone: **Print / Save PDF** — clean A4 print layout with signature lines
    ("Prepared by", "Approved by DGM").
- Admin: **Export CSV** of the filtered list, and per-labourer CSV (one row per labourer
  per statement) for payroll. CSV opens correctly in Excel (UTF-8 BOM, ₹ not in numeric columns).

### 6.4 Labourers
- List per road: name, optional phone, active flag, last seen week.
- Add / rename / deactivate (no hard delete). Supervisors for their roads; admin all.

### 6.5 Admin
- **Users:** list (name, phone, role, road access, active, last sign-in). Add user
  (name, mobile, role, road access) → shows the generated temporary PIN once with
  a "Copy" and "Share via WhatsApp" button. Reset PIN. Deactivate / reactivate.
  Admin cannot deactivate or demote themselves (prevents lock-out).
- **Wage rates:** view history; add new rate with effective-from date (future-dated allowed).
- **Activity log:** read-only list of audit events (who, what, when), filter by type.

### 6.6 Settings (everyone)
- Profile (name, phone — read-only), **Change PIN**.
- **Theme:** Light / Dark / System (default System). Persisted per device.
- Text size: Normal / Large (helps older users).
- App version + "Check for update" (forces SW update check).
- Sign out.

## 7. Non-functional
- Works well on low-end Android (Chrome) at 360px width and on desktop for the DGM.
- First load < 3 s on 4G; app shell cached by the service worker.
- Installable (manifest, icons 192/512, maskable). Install hint banner on first visit
  in Chrome ("Add to Home screen" instructions with a picture).
- Auto-update: new deploys apply on next open; show a toast "App updated".
- Zero running cost on free tiers; keep-alive ping prevents Supabase pause.
- No analytics, trackers or third-party scripts.

## 8. Out of scope (v2)
Payment marking / bank integration, SMS/OTP, offline *sending* (drafts only),
Malayalam translation (structure strings so it can be added), native APK
(may be wrapped later with PWABuilder).

## 9. Acceptance checklist
- [ ] Unregistered number cannot log in; deactivated user is blocked with clear message.
- [ ] New user forced to change temporary PIN.
- [ ] Admin can add user, reset PIN, deactivate, without using any dashboard.
- [ ] Single-road supervisor cannot see or submit for the other road (DB-enforced).
- [ ] Wages: 6 days + 2 grass days + ₹500 deduction → 6×850 + 2×150 − 500 = ₹4,900.
- [ ] Grass days > attendance days rejected by DB even if client is bypassed.
- [ ] Tampered totals from the client are ignored (DB recomputes).
- [ ] Duplicate (road, week, section) blocked; allowed again after rejection.
- [ ] Approved statement cannot be changed by anyone via the API.
- [ ] Every approve/reject/user change appears in the activity log.
- [ ] Rate change does not alter existing statements.
- [ ] Draft survives closing the app; offline message shown when sending without signal.
- [ ] Light and dark themes both meet AA contrast; theme choice persists.
- [ ] CSV opens correctly in Excel; print layout fits A4.
- [ ] New deploy reaches an installed phone without reinstalling.
