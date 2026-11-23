# Release 2.2.9 – deploy steps and manual test checklist

What changed per version: see [CHANGELOG.md](../CHANGELOG.md).

## Before deploying (done)
- Backup of the live database: `backups/2026-11-23_1303-before-v2.2.9/` (schema.sql, data.sql, roles.sql,
  README.txt with restore steps). Gitignored – it contains login password hashes.
- Rehearsal: the backup was restored into a local copy of Supabase's Postgres (Docker), migrations 0008–0015
  applied one by one, then all database test suites run on it: every migration applied, amounts unchanged
  (₹13,682 total / ₹8,482 approved before and after), 63 + 40 + 90 checks passed.

## Deployed 2026-11-23
All 8 migrations applied; `developer` function deployed; live checks 63 + 40 + 90 passed (rolled back); live totals unchanged (₹13,682 / ₹8,482 approved); anonymous access to new tables and functions refused; types regenerated from live; app published (version 2.2.9).

## Deploy steps (run by Claude Code after "yes, deploy 2.2.9")
1. **Database** – applies migrations 0008–0015:
   `npx supabase db push --yes --db-url "<pooler url>"`
   Expected: `Applying migration 20261124000008_dev_entries.sql...` … `…000015_extra_work.sql...`,
   `Finished supabase db push.`
2. **Server function** – only `developer` changed (Entries tab):
   `npx supabase functions deploy developer --project-ref evayanxepugzleatrqqf --yes`
   Expected: `Deployed Functions … developer`.
3. **Live checks** – the three database test suites on the live project (each rolls back; nothing is kept):
   `database.test.sql` (63), `developer.test.sql` (40), `entries.test.sql` (90); plus anonymous-access probes.
4. **Types** – regenerate from the live schema and confirm they match the app's types; then
   `npm run build` and `npx wrangler pages deploy dist --project-name rick-labour --branch main`.
   Expected: `✨ Deployment complete!`. Phones update by themselves.
5. **GitHub** – `git push` the v2.2.x commits to the private repo.

**If something goes wrong:** the app keeps working on the old version until step 4. To undo database changes,
restore the backup (see its README.txt) – ask Claude Code to do it with you.

## After deploying: what you will see
- More → **Wage plans** replaces Wage rates. Your two old rates are now plans:
  **BW:450; GC:130** (the rate in force today) is the **Default**, **BW:850; GC:150** is **inactive**.
  If 850/150 should be the default: Edit it → switch on **Active** and **Default plan** → Save.
- Every entry now has a number (#1, #2 …).

## Manual test checklist

### Supervisor (phone)
- [ ] New entry: Step 1 shows **Wage plan** with the default chosen and its rates under it.
- [ ] Labourer card: plan drop-down "Same as entry"; choose another → **Own plan** badge; days for each work
      type of that plan; **+ Add extra work** (name, description, amount required; quantity optional).
- [ ] Review step shows the plan, work days, Own-plan and EXTRA marks; Send works.
- [ ] Open the pending entry → **Edit** → change a day → Save changes → "Edited by the supervisor 1 time".
- [ ] DGM rejects an entry → it shows on Home → **Edit & resend** → new entry shows "Resubmitted from #N";
      the old one shows "Resubmitted as #N". Resending the same rejected entry again is refused.
- [ ] DGM rejects one labourer → entry shows **Labour rejected** on Home → Edit & resend → that labourer is
      outlined red with the reason → send → "Revision of #N".

### DGM
- [ ] Wage plans: add a plan with **+ Add work** (e.g. Weeding, code WE); edit a plan (note: applies to new
      entries only); Deactivate; Delete an unused plan; Delete a used plan → offered Deactivate instead;
      the default plan has no Deactivate/Delete.
- [ ] Review an entry: tap a labourer → card opens smoothly, only one at a time; **Wage breakdown** opens and
      closes with its card.
- [ ] Entry whose plan was edited after sending → "Plan changed since submission…" note.
- [ ] Entry with extra work → yellow **Contains extra work · ₹…** flag, blinking **EXTRA ₹…** on the card,
      yellow EXTRA section and EXTRA lines in the breakdown.
- [ ] **Reject labourer** (reason required) → red card, Undo works → **Approve (1 rejected)** shows entry
      total, rejected labourers with reasons and the adjusted total → entry becomes **Labour rejected**.
- [ ] Rejecting the last remaining labourer → "All labourers are rejected. Reject the whole entry instead?"
- [ ] Approve the supervisor's revision → the original becomes **Superseded**; Home totals count only the revision.
- [ ] Supervisor edits while you have the entry open → your Approve is refused with "changed this entry…".
- [ ] Statements filters include Labour rejected and Superseded; Export CSV has "Counts for payroll";
      Per-labourer CSV has EXTRA work lines and leaves out labour-rejected / superseded entries.
- [ ] Print: plan name and rates, Extra work column and EXTRA lines.
- [ ] Activity log shows wage plan changes (old → new), edits and labourer rejections.

### Developer
- [ ] Developer → **Entries**: all entries with filters (status, sent by, week dates, search #N).
- [ ] Delete one (type DELETE) → its revisions are listed and deleted too; audit log has the full entry.
- [ ] **Delete all (filtered)** with a filter → type `DELETE <n> ENTRIES`. With no filter and approved entries,
      the button needs **Include approved entries**.
- [ ] Data browser: statements, lines, wage plans and edit history are view-only.
- [ ] As DGM, `/developer/entries` goes back to Home.

### Everyone
- [ ] More menu shows **Version 2.2.9** at the bottom.
- [ ] Light and dark mode look right; old drafts on phones still open (grass days become GC days).
