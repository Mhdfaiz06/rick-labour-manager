# Changelog

One entry per version. Newest first.

## 2.2.1 – 2026-11-23
- Developer → **Entries**: every entry of any status, with filters (status, sent by, week dates, search).
- Delete one entry (type DELETE) or **Delete all (filtered)** (type DELETE <count> ENTRIES). Revisions made from a
  deleted entry go with it. "Include approved entries" is required when no filter is set.
- Only the developer can delete, enforced in the database. Each deletion is kept in full in the audit log.
- Entries now have a short number (#12).
- New status labels ready: Labour rejected, Superseded.

## 2.2.0 – 2026-11-23
- Version number set to 2.2.0. It is shown in More → Settings and at the bottom of the More menu.
- Includes everything up to the Developer (system) account (protected super-user dashboard).
