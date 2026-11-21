# UI & UX Design

## 1. Principles
- **Built for supervisors on site:** one hand, bright sunlight, patchy signal,
  low-end Android. Big tap targets, high contrast, few words, no hidden gestures.
- **One main action per screen**, clearly the most prominent button.
- **Never lose work:** autosave drafts, undo on remove, confirm before final actions.
- **Plain English** messages that say what to do next.
- Modern but calm: rounded cards, soft shadows, generous spacing, subtle motion
  (≤ 200 ms, respect `prefers-reduced-motion`).

## 2. Theme tokens
Implement as CSS variables in `src/index.css`, mapped into Tailwind
(`theme.extend.colors` → `var(--…)`). Theme switching sets
`data-theme="light" | "dark"` on `<html>`; "System" follows
`prefers-color-scheme`. Apply theme in an inline script in `index.html` before
React loads to avoid a flash. Update `<meta name="theme-color">` with the theme.

| token | light | dark | use |
|---|---|---|---|
| `--bg` | `#F4F6F9` | `#0E141B` | page background |
| `--surface` | `#FFFFFF` | `#161E27` | cards, sheets |
| `--surface-2` | `#EEF2F6` | `#1E2833` | inputs, chips, subtle fills |
| `--border` | `#DCE3EA` | `#2A3644` | dividers, outlines |
| `--text` | `#14202B` | `#E6EDF3` | primary text |
| `--text-muted` | `#5B6B7B` | `#93A3B3` | secondary text |
| `--primary` | `#1E4E79` | `#6CA8DD` | brand / primary buttons |
| `--primary-fg` | `#FFFFFF` | `#0B1620` | text on primary |
| `--accent` | `#0B7559` (was #0F8A6A, failed AA) | `#3CCB9F` | money totals, success |
| `--warning` | `#8F5D00` (was #9A6400, failed AA on badge tint) | `#F2B84B` | pending |
| `--danger` | `#B42318` | `#FF7B72` | reject, errors |
| `--focus` | `#2F7ED8` | `#7DB7FF` | focus ring |
Status badge backgrounds use the status colour at ~12% alpha (light) / ~18% (dark).
Verify every text/background pair meets WCAG AA (4.5:1 body, 3:1 large).

Typography: system font stack (`system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif`)
— no web font download. Base 16px (18px in "Large text" mode via a root class).
Scale: 12 / 14 / 16 / 18 / 22 / 28. Numbers in tables/totals use `tabular-nums`.

Radius: 12px cards, 10px inputs/buttons, full for chips/badges.
Spacing on a 4px grid; page gutter 16px on phones, max content width 1100px.

## 3. Layout & navigation
- **Phone (< 768px):** top bar (screen title, back arrow on sub-pages, theme toggle
  icon) + **bottom navigation** with 4–5 items, icons + labels, active item filled:
  - Home · New entry (centre, emphasised) · Statements · Labourers · More
  - "More" sheet: Admin (admin only), Settings, Sign out.
  - Admin pending count shown as a badge on Statements.
- **Desktop / tablet (≥ 768px):** left **side navigation** (collapsible) with the same
  items plus Admin expanded (Users, Wage rates, Activity), content on the right.
- Respect safe-area insets (`env(safe-area-inset-bottom)`) for the bottom nav.
- Routes (React Router): `/login`, `/change-pin`, `/`, `/entry`, `/entry/:draftId?`,
  `/statements`, `/statements/:id`, `/statements/:id/print`, `/labourers`,
  `/admin/users`, `/admin/rates`, `/admin/activity`, `/settings`.
  Guard routes by auth, `must_change_pin`, and role.

## 4. Components (`src/components/ui/`)
Button (primary / secondary / ghost / danger, sizes md/lg, loading spinner),
IconButton, Card, Input, NumberStepper, Select, SearchInput, Chip/ToggleChip,
Badge (status), Dialog (confirm), BottomSheet, Toast (with Undo action),
Skeleton, EmptyState (icon + message + action), Tabs, Table (stacks into cards
on phones), Stat (KPI card), Banner (offline / update / install hint), PinInput
(6 boxes, numeric keypad, paste support).

## 5. Screens

### Login
Centered card: app logo + "RICK Package B Labour Manager". Mobile number field
with fixed `+91` prefix and numeric keyboard; PIN field (6 boxes). Large
"Sign in" button. "Forgot PIN? Ask the DGM to reset it." Error under the field.
Theme follows system.

### Change PIN (forced on first login)
"Set your own PIN" — new PIN + confirm, rules shown as a checklist that ticks live.

### Home
Greeting ("Good morning, Ravi"), role/road chip. Continue-draft banner if a draft
exists. KPI grid (2×2 phone, 4×1 desktop). Road cards. "Needs your attention" list.
Recent statements. Floating/primary "New weekly entry" button.

### New entry wizard
Progress header "Step 2 of 3 · Labourers". Step content in cards. Sticky bottom
bar: running **Net ₹** on the left, **Next** / **Send for approval** on the right.
Labourer card: name + remove icon; row of 6 day chips (Mon…Sat, filled when
present); "All 6 days" text button; grass-cutting stepper (disabled above
attendance); deduction input with ₹ prefix; net line. Adding labourers via a
bottom sheet with search, recent labourers first, and "Add new labourer".
Review step: compact table + totals card with Net payable large in `--accent`.
Success screen: big check, "Sent to DGM for approval", buttons "View statement" / "Back to home".

### Statements list
Filter chips row (All / Pending / Approved / Rejected), road selector, date range,
search. Rows as cards on phone, table on desktop. Admin: "Export CSV" button.
Pull-to-refresh not required; a refresh icon button is fine.

### Statement detail
Header card (road, week ending, section, supervisor, status badge). Timeline.
Labourer table. Totals card. Action bar at bottom (Approve / Reject for admin;
Fix and resend for rejected; Print). Reject opens a dialog with a required reason
and quick-pick reasons ("Attendance mismatch", "Wrong labourer", "Wrong week").

### Print view
White, A4, no nav. Title, statement meta, labourer table, totals, rates used,
status, signature lines. `@media print` hides everything else.

### Labourers
Road tabs, search, list with active toggle, "Add labourer" button.

### Admin – Users
List cards: name, phone, role/road chips, active switch, last sign-in.
"Add user" sheet → after save shows the temp PIN in a large box with Copy and
"Share on WhatsApp" (`https://wa.me/<phone>?text=…` with login link and PIN).
Row menu: Edit, Reset PIN (confirm), Deactivate.

### Admin – Wage rates / Activity
Simple lists; "Add rate" sheet with effective date and two amounts.

### Settings
Sections: Profile, Security (Change PIN), Appearance (Theme segmented control
Light/Dark/System, Text size), App (version, Check for update, install
instructions), Sign out (danger, confirm).

## 6. States & feedback
- Loading: skeletons, not spinners, for lists/cards.
- Empty: friendly EmptyState with the next action.
- Errors: inline under fields; toast for action failures; full-page retry card for load failures.
- Offline: top Banner "You're offline – changes are saved on this phone."
- Update available/applied: toast.
- Install hint: dismissible Banner on first visit in a browser tab (not when installed).

## 7. PWA assets
Generate icons (192, 512, maskable 512) from a simple logo: road/shovel glyph on
`--primary`. `manifest.webmanifest`: name "RICK Labour Manager", short_name
"RICK Labour", `display: standalone`, theme/background colours per light theme.
