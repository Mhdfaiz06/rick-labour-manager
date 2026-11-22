-- 0006 – New role 'developer' (system account, above the DGM).
-- On its own: a new enum value can only be used after this commits (see 0007).
alter type public.user_role add value if not exists 'developer';
