-- 0021 (v2.3.2) – Reminders for unbilled attendance.
--
-- * attendance_reminders('evening'): on the week-ending day (18:00 IST) and ('morning') the next day
--   (10:00 IST) every supervisor who took attendance in that week that is still not billed is told:
--   "You have unbilled attendance for week ending 28 Nov". In-app + phone, like other notifications.
-- * Run by pg_cron inside the database (no outside service, no extra secret). pg_cron works in UTC:
--   12:30 UTC = 18:00 IST, 04:30 UTC = 10:00 IST. The function itself checks that today is the right
--   day, so the jobs can run every day and follow the week-ending day setting.

create or replace function public.attendance_reminders(p_kind text)
returns int
language plpgsql security definer set search_path = public
as $$
declare
  v_today date := public.att_today();
  v_week date;
  r record;
  n int := 0;
begin
  if p_kind = 'evening' then
    v_week := v_today;
  elsif p_kind = 'morning' then
    v_week := v_today - 1;
  else
    raise exception using errcode = 'P0001', message = 'Unknown reminder.';
  end if;
  if (select period_end from public.period_for(v_week)) <> v_week then
    return 0; -- not the week-ending day (evening) / the day after it (morning)
  end if;

  for r in
    select p.id,
           string_agg(distinct rd.name, ', ') as roads,
           count(distinct sh.id)::int as days
    from public.attendance_sheets sh
    join public.roads rd on rd.code = sh.road_code
    join public.profiles p on p.id = any (sh.contributors)
    where sh.work_date between (select period_start from public.period_for(v_week)) and v_week
      and p.active and p.role = 'supervisor'
      and (p.road_access = 'ALL' or p.road_access = sh.road_code)
      and (public.att_bill_for(sh.road_code, sh.work_date)).id is null
    group by p.id
  loop
    perform public.notify(r.id, 'attendance.unbilled',
      format('You have unbilled attendance for week ending %s', to_char(v_week, 'DD Mon')),
      format('%s: %s %s not billed yet. Open Live attendance and slide to bill.', r.roads, r.days,
             case when r.days = 1 then 'day' else 'days' end),
      null, null);
    n := n + 1;
  end loop;
  return n;
end
$$;

revoke all on function public.attendance_reminders(text) from public, anon, authenticated;
grant execute on function public.attendance_reminders(text) to service_role;

-- The daily jobs (only where pg_cron exists – Supabase has it; the local test database doesn't).
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('rick-attendance-evening', '30 12 * * *', $c$select public.attendance_reminders('evening')$c$);
    perform cron.schedule('rick-attendance-morning', '30 4 * * *', $c$select public.attendance_reminders('morning')$c$);
  end if;
end
$do$;
