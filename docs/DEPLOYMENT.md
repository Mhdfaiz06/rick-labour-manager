# Deployment & Handover

Everything here uses free tiers. Create **all accounts with one
organisation-owned Google account** (e.g. a dedicated Gmail for RICK Package B),
never a personal one, and hand its login to the organisation.

## 1. Supabase project
1. supabase.com → Sign in with the organisation Google account → **New project**.
   Name `rick-labour`, region **Mumbai (ap-south-1)**, generate and save a strong DB password.
2. **Authentication → Sign In / Providers:**
   - Email provider **enabled**, **Confirm email OFF**.
   - **Allow new users to sign up: OFF** (only the admin creates users).
   - Minimum password length: 6.
3. **Project Settings → API:** copy *Project URL* and *anon public key* (for the
   frontend), and *service_role key* (only for the one-time bootstrap script —
   never paste into code or chat).
4. From this folder:
   ```
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push
   npx supabase functions deploy admin-users
   ```

Supabase may label the keys **Publishable key** / **Secret key** (new names) or
**anon public** / **service_role** (legacy names). Either pair works: publishable/anon
for the app, secret/service_role for the bootstrap script only.

## 2. First admin (DGM)
In a **PowerShell** window opened in this folder:
```
$env:SUPABASE_URL="https://<ref>.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="<secret / service_role key>"
node scripts/create-admin.mjs
```
Enter the DGM's name and mobile (see PILOT_CHECKLIST.md). Note the temporary PIN
it prints. Close the terminal afterwards so the key isn't left in the session.

## 3. Cloudflare Pages (hosting)
1. dash.cloudflare.com → sign up with the organisation account.
2. Create `.env.production` locally with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. ```
   npm run build
   npx wrangler login
   npx wrangler pages project create rick-labour --production-branch main --force
   npx wrangler pages deploy dist --project-name rick-labour --branch main
   ```
   The app is live at `https://rick-labour.pages.dev`.
   `--force` is needed only on the one-time `project create`: without it, newer
   wrangler versions turn the project into a Cloudflare *Workers* app instead (it
   edits `vite.config.ts`/`package.json` and adds `wrangler.jsonc`). If that ever
   happens, undo those edits with git and delete the `.wrangler` folder.
   Vite lets `.env.local` override `.env.production`, so keep local-only settings
   in `.env.development.local`.
4. Add that URL to Supabase **Authentication → URL Configuration → Site URL**.
   The Edge Function already allows `https://rick-labour.pages.dev` (and its preview
   sub-domains). If Cloudflare gave a different address, set it once:
   `npx supabase secrets set ALLOWED_ORIGINS=https://<your-address>`

To publish an update later, follow **How to release an update** in [DEVELOPER.md](DEVELOPER.md): bump the
version, write the release notes, `npm run build`, the same `wrangler pages deploy` command, then check
`https://rick-labour.pages.dev/version.json`. Phones see the update popup on their next open.

## 4. Keep-alive (prevents the free Supabase project pausing)
A free Supabase project pauses after about a week without activity. The Cloudflare Worker **rick-keepalive**
(`workers/keepalive/`) runs every day at 21:00 UTC (02:30 IST) and calls the database function
`keepalive_ping()` – the only thing the public key is allowed to run. The developer **Overview** shows
"Last keep-alive ping" (red when older than 48 hours).

Set up once (PowerShell, from the project folder; `npx wrangler login` first if asked):
```powershell
cd workerskeepalive
npx wrangler deploy
npx wrangler secret put SUPABASE_KEY     # paste the publishable key (sb_publishable_…) when asked
cd ....
```
Check it: open the Worker's address shown by `wrangler deploy` (`https://rick-keepalive.<account>.workers.dev`)
– it pings once and shows "Keep-alive OK – database pinged at …". Then developer → Overview shows the time.
Logs: Cloudflare dashboard → Workers & Pages → rick-keepalive → Logs (each daily run is listed).
Cloudflare emails the account if a scheduled run fails.

If the project ever pauses anyway: sign in to supabase.com → project → **Restore**. Data is kept.
(The older cron-job.org job can be deleted once the Worker has run for a few days.)

### Attendance reminders (pg_cron)
Migration 0021 switches on **pg_cron** in the database and adds two jobs (no other setup):
`rick-attendance-evening` (12:30 UTC = 6 PM IST) and `rick-attendance-morning` (04:30 UTC = 10 AM IST).
Check them: Supabase dashboard → Integrations → Cron → Jobs (or SQL: `select jobname, schedule from cron.job;`
and the last runs: `select status, start_time from cron.job_run_details order by start_time desc limit 5;`).

## 5. Roll-out
1. DGM opens the link in Chrome, signs in with the temporary PIN, sets their own PIN.
2. Chrome menu ⋮ → **Add to Home screen**.
3. DGM → More → Admin → Users → **Add user** for each supervisor; share the PIN via WhatsApp.
4. Each supervisor opens the link, signs in, sets their PIN, adds to home screen.
5. Run the acceptance checklist (docs/SPEC.md §9) with a small pilot week before payroll use.

## 6. Handover pack
- Organisation Google account login (owns Supabase and Cloudflare).
- App URL.
- docs/USER_GUIDE.md (printed or PDF).
- Note: backups — DGM exports the CSV each month and keeps it in Google Drive.
