# RICK Package B – Labour Manager (v2, Supabase)

Mobile-first installable web app (PWA) for the RICK Package B road O&M contract
(KK Road 36.1 km, VC Road 21.9 km). Site supervisors record weekly labourer
attendance; the app calculates wages; the DGM (admin) reviews and approves.

Users are **non-technical** and the app is handed over with **no maintainer**.
Every decision should favour: simple to use, hard to break, zero running cost,
zero routine maintenance.

## Read these first
| Doc | What it holds |
|---|---|
| [docs/SPEC.md](docs/SPEC.md) | Product requirements, roles, business rules, features, acceptance criteria |
| [docs/DATABASE.md](docs/DATABASE.md) | Postgres schema, RLS policies, RPC functions, Edge Functions |
| [docs/UI_DESIGN.md](docs/UI_DESIGN.md) | Design system, light/dark theme tokens, navigation, every screen |
| [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md) | Ordered phases with tasks and "done when" checks — work through it in order |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Supabase + Cloudflare Pages setup, first-admin bootstrap, keep-alive ping |

If a doc and this file disagree, this file wins; then SPEC.md. If something is
genuinely unspecified, choose the simplest option, and record the decision in
the "Decisions log" at the bottom of BUILD_PLAN.md.

## Stack (fixed — do not swap without asking)
- **Frontend:** React + TypeScript + Vite, Tailwind CSS, React Router.
  Pin exact dependency versions in `package.json` (no `^`/`~`).
- **PWA:** `vite-plugin-pwa` with `registerType: 'autoUpdate'` — phones must
  pick up new deploys automatically, never stay stuck on an old build.
- **Backend:** Supabase (Postgres, Auth, Row Level Security, Edge Functions) on
  the **free tier**. `@supabase/supabase-js` v2.
- **Hosting:** Cloudflare Pages (static `dist/`), free tier.
- **Icons:** `lucide-react`. **No** other UI component library — build small
  components in `src/components/ui/`.
- Keep dependencies minimal. Every added package is future maintenance.

## Authentication model (important)
- Login = **mobile number + 6-digit PIN**. No SMS/OTP (not free in India).
- Supabase Auth email/password is used underneath with a synthetic email:
  `+919876543210` → `919876543210@phone.rick.local`. The user never sees this.
  Helper lives in `src/lib/phone.ts` (normalise to E.164 `+91XXXXXXXXXX`).
- **Public sign-up is disabled.** Only the admin creates users, through the
  `admin-users` Edge Function (service-role key stays server-side only).
- New users get a temporary PIN and `must_change_pin = true`; the app forces a
  PIN change on first login.
- Admin can reset a PIN and deactivate/reactivate users from the app.

## Non-negotiable rules
1. **The database is the source of truth for money.** Wages, totals and
   validation are computed in Postgres (triggers / RPC). The client shows a live
   preview but never sends totals that are trusted.
2. **All writes to statements go through RPC functions** (`submit_statement`,
   `review_statement`). Direct INSERT/UPDATE/DELETE on those tables is not
   granted to `authenticated`.
3. **RLS on every table.** Default deny. Test each policy (see BUILD_PLAN).
4. **Never put the service-role key in frontend code or in git.** Only `VITE_SUPABASE_URL`
   and `VITE_SUPABASE_ANON_KEY` go to the client. `.env*` is gitignored;
   provide `.env.example`.
5. **No `dangerouslySetInnerHTML`.** Let React escape everything (the v1 app had stored XSS).
6. **Dates:** business timezone is `Asia/Kolkata`. Weeks run Monday–Saturday and are
   identified by the **week-ending Saturday** as a `date`. Never derive a date
   with `toISOString()` (UTC shift bug in v1) — use helpers in `src/lib/dates.ts`.
7. **Money:** whole rupees as integers. Display with `en-IN` grouping (`₹1,23,450`).
8. Approved statements are **immutable**. Every review action writes `audit_log`.
9. Accessibility: tap targets ≥ 44px, visible focus, labels on every input,
   WCAG AA contrast in both themes.

## Project layout (target)
```
CLAUDE.md
docs/                      specs (read-only reference unless updating decisions)
legacy/firebase-v1/        old Firebase build, kept for reference only — do not edit or deploy
public/                    static assets, PWA icons
src/
  main.tsx, App.tsx        router + providers
  lib/                     supabase.ts, phone.ts, dates.ts, money.ts, wages.ts, csv.ts
  hooks/                   useAuth, useProfile, useTheme, useDraft, ...
  components/ui/           Button, Card, Input, Select, Dialog, Toast, Badge, Skeleton, ...
  components/layout/       AppShell, BottomNav, SideNav, TopBar
  features/auth/           Login, ChangePin
  features/dashboard/
  features/entry/          weekly entry wizard
  features/statements/     list, detail, print view, review
  features/labourers/
  features/admin/          users, wage rates, audit log
  features/settings/       profile, theme, PIN
supabase/
  migrations/              numbered SQL migrations (schema, RLS, functions, seed)
  functions/admin-users/   Edge Function (Deno)
  tests/                   SQL policy tests
scripts/create-admin.mjs   one-time first-admin bootstrap (reads service key from env)
```

## Commands
```
npm install
npm run dev          # local dev server
npm run build        # type-check + production build to dist/
npm run lint
npm run test         # unit tests (Vitest) — wage maths, dates, phone normalisation
npx supabase db push # apply migrations to the linked project
npx supabase functions deploy admin-users
npx wrangler pages deploy dist --project-name rick-labour
```
Run `npm run build` and `npm run test` before calling any phase done.

## Code conventions
- TypeScript `strict`. No `any` unless commented why.
- Generate DB types: `npx supabase gen types typescript --linked > src/lib/database.types.ts`.
- Data access in small typed functions per feature (`features/x/api.ts`); components don't call `supabase` directly.
- Every async action shows loading state, success toast, and a plain-English error.
  Map Postgres error codes/messages to friendly text in `src/lib/errors.ts`.
- UI copy: short, plain English, no jargon ("Send for approval", not "Submit record").
  Keep all strings in `src/lib/strings.ts` so Malayalam can be added later.
- Small files, one component per file. Prefer clarity over cleverness.

## Working notes for Claude
- Work phase by phase from BUILD_PLAN.md; tick tasks there as you finish them.
- This folder may not be a git repo yet — Phase 0 initialises it. Commit at the end of each phase.
- You cannot create the Supabase or Cloudflare accounts. When a step needs the
  user (dashboard clicks, keys, login), stop and give them exact click-by-click
  instructions, then continue once they confirm.
- `PILOT_CHECKLIST.md` lists the real DGM number and access setup; use it for
  the bootstrap step, never hard-code personal numbers in source.
