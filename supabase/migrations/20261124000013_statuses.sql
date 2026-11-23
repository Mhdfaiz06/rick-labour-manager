-- 0013 (v2.2.8) – New statement statuses (own migration: a new enum value can't be used in the
-- transaction that adds it).
--   labour_rejected – approved except some labourers the DGM rejected; pays nothing until a revision
--                     is approved (decision 2.2.8: avoid paying anyone twice).
--   superseded      – a labour-rejected entry replaced by its approved revision; kept for history,
--                     left out of every total, report and payroll export.
alter type public.stmt_status add value if not exists 'labour_rejected';
alter type public.stmt_status add value if not exists 'superseded';
