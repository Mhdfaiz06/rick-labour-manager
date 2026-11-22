# RICK Package B – Labour Manager (v2)

A phone-friendly app (installable from Chrome) for the RICK Package B road O&M
contract. Site supervisors enter weekly labour attendance; the app works out
wages; the DGM approves before payroll.

- **App:** React + TypeScript (Vite), hosted free on **Cloudflare Pages**.
- **Data & logins:** **Supabase** (free tier) – Postgres with row-level security.
  All wage maths and rules are enforced in the database.
- **How to use it:** see [docs/USER_GUIDE.md](docs/USER_GUIDE.md).
- **Specs and design:** see [CLAUDE.md](CLAUDE.md) and the `docs/` folder.

## Publish an update

On a computer with Node.js 22 or newer, in this folder:

```
npm install
npm run build
npx wrangler pages deploy dist --project-name rick-labour
```

`.env.production` must exist with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
(copy `.env.example`). Installed phones pick up the new version by themselves
the next time the app is opened.

If the database changed (new files in `supabase/migrations/`):

```
npx supabase db push
```

If a server function changed (`supabase/functions/`):

```
npx supabase functions deploy admin-users developer
npx supabase functions deploy dev-login --no-verify-jwt
```

## Checks before publishing

```
npm run lint
npm run test       # unit tests (wages, dates, phone numbers, CSV, contrast)
npm run test:db    # database rules, without Docker (PGlite)
npx supabase test db   # same database tests on real Postgres (needs Docker)
```

## Keeping it running (no cost)

- A free cron-job.org job calls the database every 2 days so the free Supabase
  project never pauses. If it ever does: supabase.com → project → **Restore**.
- Back-ups: the DGM exports the CSV each month (Statements → Export CSV) and keeps it in Google Drive.

First-time setup is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). The developer (system) account is described in [docs/DEVELOPER.md](docs/DEVELOPER.md).
