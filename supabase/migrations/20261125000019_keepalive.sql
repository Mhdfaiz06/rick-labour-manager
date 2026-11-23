-- 0019 (v2.2.15) – Keep-alive: a daily ping so the free Supabase project never pauses for inactivity.
--
-- * keepalive: one row with the time of the last ping. RLS on, no direct access for anyone.
-- * keepalive_ping(): the ONLY thing the public (anon) key may run. It stamps the time and returns it.
--   Called once a day by the Cloudflare Worker "rick-keepalive" (Cron Trigger, 21:00 UTC = 02:30 IST).
-- * The developer dashboard shows the last ping (red when older than 48 hours).
-- (The older cron-job.org ping read road codes; that read-only grant stays until the Worker is confirmed.)

create table public.keepalive (
  id           boolean primary key default true check (id),
  last_ping_at timestamptz
);
insert into public.keepalive (id) values (true) on conflict do nothing;
alter table public.keepalive enable row level security;
revoke all on public.keepalive from anon, authenticated;
grant all on public.keepalive to service_role;

create or replace function public.keepalive_ping()
returns timestamptz
language sql security definer set search_path = public
as $$
  update public.keepalive set last_ping_at = now() where id returning last_ping_at
$$;
revoke all on function public.keepalive_ping() from public;
grant execute on function public.keepalive_ping() to anon, service_role;

create or replace function public.dev_stats()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  t text;
  v_tables jsonb := '[]';
  v_total bigint;
  v_today bigint;
  v_week bigint;
  v_month bigint;
  v_col text;
  v_day date := public.today_ist();
begin
  foreach t in array public.dev_tables() loop
    v_col := case when t = 'audit_log' then 'at'
                  when exists (select 1 from pg_attribute where attrelid = format('public.%I', t)::regclass
                               and attname = 'created_at' and not attisdropped) then 'created_at' end;
    execute format('select count(*) from public.%I', t) into v_total;
    if v_col is not null then
      execute format('select count(*) filter (where (%1$I at time zone ''Asia/Kolkata'')::date = $1),
                             count(*) filter (where (%1$I at time zone ''Asia/Kolkata'')::date >= $1 - (extract(isodow from $1)::int - 1)),
                             count(*) filter (where (%1$I at time zone ''Asia/Kolkata'')::date >= date_trunc(''month'', $1)::date)
                      from public.%2$I', v_col, t)
      into v_today, v_week, v_month using v_day;
    else
      v_today := null; v_week := null; v_month := null;
    end if;
    v_tables := v_tables || jsonb_build_object('table', t, 'total', v_total,
      'today', v_today, 'week', v_week, 'month', v_month);
  end loop;
  return jsonb_build_object(
    'tables', v_tables,
    'roles', (select coalesce(jsonb_object_agg(role, n), '{}') from
                (select role::text, count(*) n from public.profiles group by role) x),
    'active_users', (select count(*) from public.profiles where active),
    'inactive_users', (select count(*) from public.profiles where not active),
    'last_activity', (select max(at) from public.audit_log),
    'last_keepalive', (select last_ping_at from public.keepalive),
    'db_size', pg_size_pretty(pg_database_size(current_database())));
end
$$;
