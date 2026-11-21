-- 0002 – Helper functions, Row Level Security, grants.
-- Default deny: anon gets nothing; authenticated only gets what is listed.

-- ---------------------------------------------------------------- helpers
create or replace function public.current_profile()
returns public.profiles
language sql stable security definer set search_path = public
as $$
  select p.* from public.profiles p where p.id = auth.uid()
$$;

create or replace function public.is_active_user()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.active)
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active and p.role = 'admin'
  )
$$;

create or replace function public.can_access_road(code text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.active
      and (p.role = 'admin' or p.road_access = 'ALL' or p.road_access::text = code)
  )
$$;

-- Today's date in the business timezone, and the upcoming (or current) Saturday.
create or replace function public.today_ist()
returns date
language sql stable
as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

create or replace function public.upcoming_saturday(d date default public.today_ist())
returns date
language sql immutable
as $$
  select d + ((6 - extract(isodow from d)::int + 7) % 7)
$$;

create or replace function public.rate_for(d date)
returns public.wage_rates
language sql stable security definer set search_path = public
as $$
  select r.* from public.wage_rates r
  where r.effective_from <= d
  order by r.effective_from desc
  limit 1
$$;

-- ---------------------------------------------------------------- updated_at
create or replace function public.tg_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.tg_set_updated_at();
create trigger labourers_updated_at before update on public.labourers
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------- RLS
alter table public.roads           enable row level security;
alter table public.profiles        enable row level security;
alter table public.wage_rates      enable row level security;
alter table public.labourers       enable row level security;
alter table public.statements      enable row level security;
alter table public.statement_lines enable row level security;
alter table public.audit_log       enable row level security;

create policy roads_select on public.roads
  for select to authenticated using (public.is_active_user());

-- Own row is readable even when deactivated, so the app can explain why access is off.
create policy profiles_select on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());

create policy wage_rates_select on public.wage_rates
  for select to authenticated using (public.is_active_user());

create policy labourers_select on public.labourers
  for select to authenticated using (public.can_access_road(road_code));
create policy labourers_insert on public.labourers
  for insert to authenticated with check (public.can_access_road(road_code));
create policy labourers_update on public.labourers
  for update to authenticated
  using (public.can_access_road(road_code))
  with check (public.can_access_road(road_code));

create policy statements_select on public.statements
  for select to authenticated using (public.can_access_road(road_code));

create policy statement_lines_select on public.statement_lines
  for select to authenticated using (
    exists (
      select 1 from public.statements s
      where s.id = statement_id and public.can_access_road(s.road_code)
    )
  );

create policy audit_log_select on public.audit_log
  for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------- grants
-- Supabase grants everything on public tables by default; take it all back.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;

grant usage on schema public to authenticated;

grant select on public.roads, public.profiles, public.wage_rates,
                public.statements, public.statement_lines, public.audit_log
  to authenticated;
grant select on public.labourers to authenticated;
grant insert (road_code, full_name, phone) on public.labourers to authenticated;
grant update (full_name, phone, active)    on public.labourers to authenticated;

grant execute on function public.current_profile()      to authenticated;
grant execute on function public.is_active_user()       to authenticated;
grant execute on function public.is_admin()             to authenticated;
grant execute on function public.can_access_road(text)  to authenticated;
grant execute on function public.today_ist()            to authenticated;
grant execute on function public.upcoming_saturday(date) to authenticated;
grant execute on function public.rate_for(date)         to authenticated;

-- Keep-alive ping (cron-job.org) reads road codes with the anon key.
-- Roads are not sensitive; this is the only thing anon can see.
grant usage on schema public to anon;
grant select (code) on public.roads to anon;
create policy roads_select_anon on public.roads for select to anon using (true);
