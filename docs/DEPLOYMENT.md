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

To publish an update later: `npm run build` then the same `wrangler pages deploy` command.
Installed phones update automatically.

## 4. Keep-alive (prevents the free Supabase project pausing)
1. cron-job.org → free account (organisation email).
2. New cron job: URL `https://<ref>.supabase.co/rest/v1/roads?select=code`,
   header `apikey: <anon key>`, schedule **every 2 days**, notify on failure to the org email.
3. Run it once and confirm status 200.

If the project ever pauses anyway: sign in to supabase.com → project → **Restore**. Data is kept.

## 5. Roll-out
1. DGM opens the link in Chrome, signs in with the temporary PIN, sets their own PIN.
2. Chrome menu ⋮ → **Add to Home screen**.
3. DGM → More → Admin → Users → **Add user** for each supervisor; share the PIN via WhatsApp.
4. Each supervisor opens the link, signs in, sets their PIN, adds to home screen.
5. Run the acceptance checklist (docs/SPEC.md §9) with a small pilot week before payroll use.

## 6. Handover pack
- Organisation Google account login (owns Supabase, Cloudflare, cron-job.org).
- App URL.
- docs/USER_GUIDE.md (printed or PDF).
- Note: backups — DGM exports the CSV each month and keeps it in Google Drive.
