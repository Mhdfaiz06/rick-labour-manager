-- 0020 (v2.3.0) – Live attendance.
--
-- * attendance_sheets: one per road per date (shared by everyone with access to the road).
--   attendance_rows: one per labourer – present, work types done that day ({"GC": true}), extra work.
--   Marked through save_attendance() only; everyone with access to the road can read it.
-- * Editing deadline: a day can be marked / changed on that day and until 12:00 noon (IST) the next
--   day, and only while it is not in a bill. Times come from the server (att_now(); tests can pin it).
-- * Billing: create_attendance_bill() turns the unbilled marked days of a road's week (up to today)
--   into a normal WEEKLY entry with source = 'attendance' and its own period (period_start..period_end).
--   The server builds the lines from the attendance (days, work types, extras); the supervisor only
--   chooses the plan, per-labourer plans, deductions and at most ONE added day per labourer.
--   Only a supervisor who took attendance in that period can bill it. A week can be billed in parts;
--   every part is named by the week-ending date. Bills can't overlap (trigger).
-- * A day is billed while an attendance bill covering it is pending, approved or labour-rejected
--   (the newest one in a revision chain). A rejected bill releases its days automatically.
-- * A labourer present in attendance on a date can't be in a manual daily / weekly entry for that
--   date, and the other way round (rejected and superseded entries don't count).
-- * Attendance bills may have more than 10 labourers.

-- ---------------------------------------------------------------- server clock (IST)
-- Tests set rick.now to check deadlines; the API can't set it.
create or replace function public.att_now()
returns timestamptz
language sql stable
as $$
  select coalesce(nullif(current_setting('rick.now', true), '')::timestamptz, now())
$$;

create or replace function public.att_today()
returns date
language sql stable
as $$
  select (public.att_now() at time zone 'Asia/Kolkata')::date
$$;

-- A day's sheet can be changed until 12:00 noon IST the next day.
create or replace function public.att_deadline(d date)
returns timestamptz
language sql stable
as $$
  select ((d + 1)::timestamp + interval '12 hours') at time zone 'Asia/Kolkata'
$$;

create or replace function public.att_day_label(d date)
returns text
language sql immutable
as $$
  select to_char(d, 'Dy DD Mon')
$$;

-- ---------------------------------------------------------------- tables
create table public.attendance_sheets (
  id             bigint generated always as identity primary key,
  road_code      text not null references public.roads (code) on update cascade,
  work_date      date not null,
  version        int not null default 1,
  marked_by      uuid references public.profiles (id) on delete set null,
  marked_by_name text not null,
  marked_at      timestamptz not null default now(),
  edited_by      uuid references public.profiles (id) on delete set null,
  edited_by_name text,
  edited_at      timestamptz,
  -- Everyone who marked or changed this sheet (they may bill it).
  contributors   uuid[] not null default '{}',
  unique (road_code, work_date)
);
create index attendance_sheets_date_idx on public.attendance_sheets (work_date desc);

create table public.attendance_rows (
  sheet_id      bigint not null references public.attendance_sheets (id) on delete cascade,
  labourer_id   uuid not null references public.labourers (id),
  labourer_name text not null,
  present       boolean not null,
  work          jsonb not null default '{}'::jsonb check (jsonb_typeof(work) = 'object'),
  extras        jsonb not null default '[]'::jsonb check (jsonb_typeof(extras) = 'array'),
  primary key (sheet_id, labourer_id)
);
create index attendance_rows_labourer_idx on public.attendance_rows (labourer_id);

-- Days the developer released from a bill (they count as unbilled again for that bill).
create table public.attendance_released (
  road_code    text not null,
  work_date    date not null,
  statement_id uuid not null references public.statements (id) on delete cascade,
  released_by  uuid references public.profiles (id) on delete set null,
  released_at  timestamptz not null default now(),
  reason       text,
  primary key (road_code, work_date, statement_id)
);

alter table public.statements
  add column source text not null default 'manual' check (source in ('manual', 'attendance'));
create index statements_source_idx on public.statements (source, road_code, period_start);
-- An attendance bill may cover part of its week (it still ends on or before the week-ending day).
alter table public.statements drop constraint statements_period_ok;
alter table public.statements add constraint statements_period_ok
  check (period_start <= period_end and period_end - period_start <= 6
         and (period_end = week_ending
              or (source = 'attendance' and period_end < week_ending and week_ending - period_start <= 6)));
-- Attendance bills can list a whole road (manual entries are still limited to 10 in put_statement_lines).
alter table public.statement_lines drop constraint statement_lines_position_check;
alter table public.statement_lines add constraint statement_lines_position_check check (position between 1 and 300);
-- The one day a labourer was added at billing (not in the attendance), if any.
alter table public.statement_lines add column added_day date;

alter table public.attendance_sheets enable row level security;
alter table public.attendance_rows enable row level security;
alter table public.attendance_released enable row level security;
revoke all on public.attendance_sheets, public.attendance_rows, public.attendance_released from anon, authenticated;
grant select on public.attendance_sheets, public.attendance_rows, public.attendance_released to authenticated;
grant all on public.attendance_sheets, public.attendance_rows, public.attendance_released to service_role;
create policy attendance_sheets_read on public.attendance_sheets for select to authenticated
  using (public.can_access_road(road_code));
create policy attendance_rows_read on public.attendance_rows for select to authenticated
  using (exists (select 1 from public.attendance_sheets s where s.id = sheet_id and public.can_access_road(s.road_code)));
create policy attendance_released_read on public.attendance_released for select to authenticated
  using (public.can_access_road(road_code));

-- ---------------------------------------------------------------- helpers
-- The bill a day is in (null fields when none): newest pending / approved / labour-rejected bill covering it.
create or replace function public.att_bill_for(p_road text, p_date date)
returns public.statements
language sql stable security definer set search_path = public
as $$
  select s.* from public.statements s
  where s.source = 'attendance' and s.road_code = p_road
    and s.status in ('pending', 'approved', 'labour_rejected')
    and p_date between s.period_start and s.period_end
    and not exists (select 1 from public.attendance_released r
                    where r.statement_id = s.id and r.road_code = p_road and r.work_date = p_date)
  order by s.created_at desc, s.entry_no desc
  limit 1
$$;

-- Estimated pay for one attendance row with a plan copy (basic + each work type done + extras).
create or replace function public.att_row_amount(p_snap jsonb, p_present boolean, p_work jsonb, p_extras jsonb)
returns int
language sql immutable
as $$
  select case when not p_present then 0 else (
    coalesce((select (x ->> 'rate')::int from jsonb_array_elements(p_snap -> 'components') x where x ->> 'kind' = 'basic'), 0)
    + coalesce((select sum((x ->> 'rate')::int) from jsonb_array_elements(p_snap -> 'components') x
                where x ->> 'kind' = 'work' and coalesce((p_work ->> (x ->> 'code'))::boolean, false)), 0)
    + coalesce((select sum((e ->> 'amount')::int) from jsonb_array_elements(p_extras) e), 0))::int end
$$;

create or replace function public.att_check_reader(p_road text)
returns void
language plpgsql stable security definer set search_path = public
as $$
declare
  me public.profiles := public.current_profile();
begin
  if me.id is null or not me.active then
    raise exception using errcode = 'P0001', message = 'Your access has been turned off. Please contact the DGM.';
  end if;
  if p_road is null or not exists (select 1 from public.roads where code = p_road) then
    raise exception using errcode = 'P0001', message = 'Please choose a road.';
  end if;
  if not public.can_access_road(p_road) then
    raise exception using errcode = 'P0001', message = 'You don''t have access to this road.';
  end if;
end
$$;

create or replace function public.att_sheet_json(p_id bigint)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', sh.id, 'road_code', sh.road_code, 'work_date', sh.work_date, 'version', sh.version,
    'marked_by_name', sh.marked_by_name, 'marked_at', sh.marked_at,
    'edited_by_name', sh.edited_by_name, 'edited_at', sh.edited_at,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('labourer_id', r.labourer_id, 'labourer_name', r.labourer_name,
                                                          'present', r.present, 'work', r.work, 'extras', r.extras)
                                       order by r.labourer_name)
                      from public.attendance_rows r where r.sheet_id = sh.id), '[]'::jsonb))
  from public.attendance_sheets sh where sh.id = p_id
$$;

-- Status of one road-day: deadline, editable, the bill it is in.
create or replace function public.att_day_info(p_road text, p_date date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  b public.statements := public.att_bill_for(p_road, p_date);
  v_today date := public.att_today();
begin
  return jsonb_build_object(
    'date', p_date,
    'deadline', public.att_deadline(p_date),
    'future', p_date > v_today,
    'editable', p_date <= v_today and public.att_now() < public.att_deadline(p_date) and b.id is null,
    'bill', case when b.id is null then null
                 else jsonb_build_object('id', b.id, 'entry_no', b.entry_no, 'status', b.status) end);
end
$$;

-- Default plan, as shown on the attendance screens (the plan is chosen again at billing).
create or replace function public.att_plan_json()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select case when s is null then null
              else jsonb_build_object('id', s -> 'id', 'name', s ->> 'name', 'components', s -> 'components') end
  from (select public.plan_snapshot(public.default_plan_id()) s) x
$$;

-- ---------------------------------------------------------------- reading
create or replace function public.get_attendance(p_road text, p_date date default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  d date := coalesce(p_date, public.att_today());
  v_sheet bigint;
begin
  perform public.att_check_reader(p_road);
  select id into v_sheet from public.attendance_sheets where road_code = p_road and work_date = d;
  return public.att_day_info(p_road, d) || jsonb_build_object(
    'road_code', p_road,
    'road_name', (select name from public.roads where code = p_road),
    'today', public.att_today(),
    'sheet', case when v_sheet is null then null else public.att_sheet_json(v_sheet) end,
    'labourers', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'full_name', l.full_name) order by l.full_name)
                           from public.labourers l where l.road_code = p_road and l.active), '[]'::jsonb),
    'plan', public.att_plan_json());
end
$$;

-- The part of a week that can be billed now: from the day after the last billed day (or the week's
-- start) to the last marked, unbilled day up to today.
create or replace function public.att_billing_period(p_road text, p_week_end date)
returns table (period_start date, period_end date, marked_days int)
language plpgsql stable security definer set search_path = public
as $$
declare
  w record;
  v_last_billed date;
  v_start date;
  v_end date;
begin
  select * into w from public.period_for(p_week_end);
  select max(d)::date into v_last_billed from generate_series(w.period_start, w.period_end, interval '1 day') d
  where (public.att_bill_for(p_road, d::date)).id is not null;
  v_start := coalesce(v_last_billed + 1, w.period_start);
  select max(sh.work_date) into v_end from public.attendance_sheets sh
  where sh.road_code = p_road and sh.work_date between v_start and least(w.period_end, public.att_today())
    and (public.att_bill_for(p_road, sh.work_date)).id is null;
  if v_end is null then
    return query select null::date, null::date, 0;
    return;
  end if;
  return query select v_start, v_end,
    (select count(*)::int from public.attendance_sheets sh
     where sh.road_code = p_road and sh.work_date between v_start and v_end);
end
$$;

-- Home: today's state and this week's counts for every road the user can see.
create or replace function public.attendance_home()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me public.profiles := public.current_profile();
  v_today date := public.att_today();
  w record;
begin
  if me.id is null or not me.active then
    raise exception using errcode = 'P0001', message = 'Your access has been turned off. Please contact the DGM.';
  end if;
  select * into w from public.period_for(v_today);
  return jsonb_build_object(
    'today', v_today,
    'week_start', w.period_start,
    'week_end', w.period_end,
    'roads', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', r.code, 'name', r.name,
        'today_marked', exists (select 1 from public.attendance_sheets sh where sh.road_code = r.code and sh.work_date = v_today),
        'marked_days', (select count(*) from public.attendance_sheets sh
                        where sh.road_code = r.code and sh.work_date between w.period_start and v_today),
        'unbilled_days', (select count(*) from public.attendance_sheets sh
                          where sh.road_code = r.code and sh.work_date between w.period_start and v_today
                            and (public.att_bill_for(r.code, sh.work_date)).id is null))
        order by r.code)
      from public.roads r where public.can_access_road(r.code)), '[]'::jsonb));
end
$$;

-- One week of one road (p_week_end: any day of it; not later than this week): each day, the money so far,
-- bills, what can be billed, older unbilled weeks.
create or replace function public.attendance_week(p_road text, p_week_end date default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me public.profiles := public.current_profile();
  v_today date := public.att_today();
  w record;
  bp record;
  v_snap jsonb := public.plan_snapshot(public.default_plan_id());
  v_days jsonb;
  v_reason text;
begin
  perform public.att_check_reader(p_road);
  -- Any day of a week opens that week (the arrows send the day before / after the shown week).
  select * into w from public.period_for(least(coalesce(p_week_end, v_today), (select period_end from public.period_for(v_today))));

  select coalesce(jsonb_agg(public.att_day_info(p_road, d::date) || jsonb_build_object(
      'marked', sh.id is not null,
      'present', coalesce(x.present, 0),
      'labourers', coalesce(x.total, 0),
      'work', coalesce(x.work, '{}'::jsonb),
      'extras_total', coalesce(x.extras_total, 0),
      'amount', coalesce(x.amount, 0),
      'marked_by_name', sh.marked_by_name,
      'edited_by_name', sh.edited_by_name,
      'edited_at', sh.edited_at)
    order by d), '[]'::jsonb)
  into v_days
  from generate_series(w.period_start, w.period_end, interval '1 day') d
  left join public.attendance_sheets sh on sh.road_code = p_road and sh.work_date = d::date
  left join lateral (
    select count(*) filter (where r.present)::int as present, count(*)::int as total,
           (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (
              select k, count(*)::int n from public.attendance_rows r2, jsonb_each_text(r2.work) wk(k, v)
              where r2.sheet_id = sh.id and r2.present and v = 'true' group by k) q) as work,
           coalesce(sum((select sum((e ->> 'amount')::int) from jsonb_array_elements(r.extras) e)) filter (where r.present), 0)::int as extras_total,
           coalesce(sum(public.att_row_amount(v_snap, r.present, r.work, r.extras)), 0)::int as amount
    from public.attendance_rows r where r.sheet_id = sh.id) x on true;

  select * into bp from public.att_billing_period(p_road, w.period_end);
  if bp.period_end is null then
    v_reason := 'Nothing to bill';
  elsif me.role <> 'supervisor' then
    v_reason := 'Only the supervisor who took the attendance can bill it';
  elsif not exists (select 1 from public.attendance_sheets sh where sh.road_code = p_road
                      and sh.work_date between bp.period_start and bp.period_end and me.id = any (sh.contributors)) then
    v_reason := 'Only the supervisor who took this attendance can bill it';
  end if;

  return jsonb_build_object(
    'road_code', p_road,
    'road_name', (select name from public.roads where code = p_road),
    'today', v_today,
    'week_start', w.period_start,
    'week_end', w.period_end,
    'current_week_end', (select period_end from public.period_for(v_today)),
    'days', v_days,
    'marked_days', (select count(*) from jsonb_array_elements(v_days) e where (e ->> 'marked')::boolean),
    'unbilled_days', (select count(*) from jsonb_array_elements(v_days) e
                      where (e ->> 'marked')::boolean and e -> 'bill' = 'null'::jsonb),
    'earned', (select coalesce(sum((e ->> 'amount')::int), 0) from jsonb_array_elements(v_days) e
               where (e ->> 'date')::date <= v_today),
    'unbilled_amount', (select coalesce(sum((e ->> 'amount')::int), 0) from jsonb_array_elements(v_days) e
                        where (e ->> 'marked')::boolean and e -> 'bill' = 'null'::jsonb),
    'plan', public.att_plan_json(),
    'bills', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'entry_no', s.entry_no, 'status', s.status,
                                                           'period_start', s.period_start, 'period_end', s.period_end,
                                                           'total_net', s.total_net) order by s.period_start, s.created_at)
                       from public.statements s
                       where s.source = 'attendance' and s.road_code = p_road and s.week_ending = w.period_end
                         and s.status <> 'superseded'), '[]'::jsonb),
    'billing', jsonb_build_object('period_start', bp.period_start, 'period_end', bp.period_end,
                                  'marked_days', bp.marked_days, 'can_bill', v_reason is null, 'reason', v_reason),
    'older_unbilled', coalesce((
      select jsonb_agg(jsonb_build_object('week_end', q.week_end, 'days', q.n) order by q.week_end desc)
      from (select (select period_end from public.period_for(sh.work_date)) as week_end, count(*)::int n
            from public.attendance_sheets sh
            where sh.road_code = p_road and sh.work_date < w.period_start and sh.work_date >= w.period_start - 84
              and (public.att_bill_for(p_road, sh.work_date)).id is null
            group by 1) q), '[]'::jsonb));
end
$$;

-- ---------------------------------------------------------------- marking
-- One sheet's rows, checked and cleaned (shared by save_attendance and the developer's edit):
-- labourers of the road (inactive only if already on the sheet), each once; work types / extra work
-- only when present; not also paid for that date in a manual entry.
create or replace function public.att_clean_rows(p_road text, p_date date, p_rows jsonb, p_sheet bigint)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  r jsonb;
  e jsonb;
  v_lab public.labourers;
  v_lab_id uuid;
  v_seen uuid[] := '{}';
  v_present boolean;
  v_work jsonb;
  v_extras jsonb;
  v_ename text;
  v_edesc text;
  v_eamt int;
  v_new jsonb := '[]'::jsonb;
  c record;
  k text;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception using errcode = 'P0001', message = 'Mark at least one labourer.';
  end if;
  if jsonb_array_length(p_rows) > 300 then
    raise exception using errcode = 'P0001', message = 'Too many labourers on one sheet.';
  end if;

  for r in select value from jsonb_array_elements(p_rows) loop
    begin
      v_lab_id := (r ->> 'labourer_id')::uuid;
      v_present := coalesce((r ->> 'present')::boolean, false);
    exception when others then
      raise exception using errcode = 'P0001', message = 'Some attendance rows are not valid. Please reload and try again.';
    end;
    select * into v_lab from public.labourers where id = v_lab_id;
    if v_lab.id is null or v_lab.road_code <> p_road then
      raise exception using errcode = 'P0001', message = format('A labourer is not on the %s list. Please reload.', p_road);
    end if;
    if not v_lab.active and not exists (select 1 from public.attendance_rows x where x.sheet_id = p_sheet and x.labourer_id = v_lab.id) then
      raise exception using errcode = 'P0001',
        message = format('%s is marked inactive. Turn them back on in Labourers first.', v_lab.full_name);
    end if;
    if v_lab.id = any (v_seen) then
      raise exception using errcode = 'P0001', message = format('%s is listed twice.', v_lab.full_name);
    end if;
    v_seen := v_seen || v_lab.id;

    v_work := '{}'::jsonb;
    v_extras := '[]'::jsonb;
    if v_present then
      -- Work types done that day: only "yes" is stored; each must be a work type of some plan.
      if r -> 'work' is not null and jsonb_typeof(r -> 'work') = 'object' then
        for k in select key from jsonb_each(r -> 'work') where value = 'true'::jsonb loop
          if not exists (select 1 from public.wage_plan_components wc where wc.kind = 'work' and wc.code = k) then
            raise exception using errcode = 'P0001', message = format('%s: unknown work type %s.', v_lab.full_name, k);
          end if;
          v_work := v_work || jsonb_build_object(k, true);
        end loop;
      end if;
      if r -> 'extras' is not null and jsonb_typeof(r -> 'extras') = 'array' then
        if jsonb_array_length(r -> 'extras') > 10 then
          raise exception using errcode = 'P0001', message = format('%s: at most 10 extra work items.', v_lab.full_name);
        end if;
        for e in select value from jsonb_array_elements(r -> 'extras') loop
          v_ename := regexp_replace(btrim(coalesce(e ->> 'name', '')), '\s+', ' ', 'g');
          v_edesc := btrim(coalesce(e ->> 'description', ''));
          if char_length(v_ename) not between 1 and 60 then
            raise exception using errcode = 'P0001',
              message = format('%s: each extra work needs a name (up to 60 letters).', v_lab.full_name);
          end if;
          if char_length(v_edesc) not between 1 and 200 then
            raise exception using errcode = 'P0001',
              message = format('%s: extra work "%s" needs a short description (up to 200 letters).', v_lab.full_name, v_ename);
          end if;
          begin
            v_eamt := (e ->> 'amount')::int;
          exception when others then
            v_eamt := null;
          end;
          if v_eamt is null or v_eamt < 1 or v_eamt > 100000 then
            raise exception using errcode = 'P0001',
              message = format('%s: extra work "%s": enter an amount between ₹1 and ₹1,00,000.', v_lab.full_name, v_ename);
          end if;
          v_extras := v_extras || jsonb_build_object('name', v_ename, 'description', v_edesc, 'amount', v_eamt);
        end loop;
      end if;

      -- Not also paid for this date in a manual entry.
      perform pg_advisory_xact_lock(hashtext('labourer-day:' || v_lab.id::text));
      select o.entry_no, o.entry_type into c
      from public.statement_lines l2
      join public.statements o on o.id = l2.statement_id
      where l2.labourer_id = v_lab.id and o.source = 'manual'
        and o.status not in ('rejected', 'superseded')
        and p_date between o.period_start and o.period_end
        and p_date in (select x from public.line_dates(l2, o.period_start, o.period_end) x)
      limit 1;
      if c.entry_no is not null then
        raise exception using errcode = 'P0001',
          message = format('%s is already in %s entry #%s for %s.', v_lab.full_name, c.entry_type, c.entry_no,
                           public.att_day_label(p_date));
      end if;
    end if;
    v_new := v_new || jsonb_build_object('labourer_id', v_lab.id, 'labourer_name', v_lab.full_name,
                                         'present', v_present, 'work', v_work, 'extras', v_extras);
  end loop;
  return v_new;
end
$$;

create or replace function public.save_attendance(p_road text, p_date date, p_rows jsonb, p_version int default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me public.profiles;
  sh public.attendance_sheets;
  b public.statements;
  v_new jsonb;
  v_before jsonb;
begin
  me := public.current_profile();
  perform public.att_check_reader(p_road);
  if me.role not in ('admin', 'supervisor') then
    raise exception using errcode = 'P0001', message = 'Only supervisors and the DGM can mark attendance.';
  end if;
  if p_date is null then
    raise exception using errcode = 'P0001', message = 'Please choose the date.';
  end if;
  if p_date > public.att_today() then
    raise exception using errcode = 'P0001', message = 'You can''t mark attendance for a day that hasn''t come yet.';
  end if;
  if public.att_now() >= public.att_deadline(p_date) then
    raise exception using errcode = 'P0001',
      message = format('Attendance for %s was locked at 12:00 PM on %s.', public.att_day_label(p_date), public.att_day_label(p_date + 1));
  end if;
  -- Same lock as billing, so a bill can't take this day while it is being saved.
  perform pg_advisory_xact_lock(hashtext('att-bill:' || p_road));
  b := public.att_bill_for(p_road, p_date);
  if b.id is not null then
    raise exception using errcode = 'P0001',
      message = format('%s is in bill #%s, so its attendance can''t be changed.', public.att_day_label(p_date), b.entry_no);
  end if;
  select * into sh from public.attendance_sheets where road_code = p_road and work_date = p_date for update;
  if sh.id is not null and (p_version is null or p_version <> sh.version) then
    raise exception using errcode = 'P0001',
      message = format('%s already marked this day (at %s). Your changes were not saved – open it again to see theirs.',
                       coalesce(sh.edited_by_name, sh.marked_by_name),
                       to_char(coalesce(sh.edited_at, sh.marked_at) at time zone 'Asia/Kolkata', 'HH12:MI AM'));
  end if;

  v_new := public.att_clean_rows(p_road, p_date, p_rows, sh.id);

  if sh.id is null then
    insert into public.attendance_sheets (road_code, work_date, marked_by, marked_by_name, contributors)
    values (p_road, p_date, me.id, me.full_name, array[me.id])
    returning * into sh;
  else
    v_before := public.att_sheet_json(sh.id);
    update public.attendance_sheets set
      version = version + 1, edited_by = me.id, edited_by_name = me.full_name, edited_at = now(),
      contributors = case when me.id = any (contributors) then contributors else contributors || me.id end
    where id = sh.id
    returning * into sh;
    delete from public.attendance_rows where sheet_id = sh.id;
  end if;
  insert into public.attendance_rows (sheet_id, labourer_id, labourer_name, present, work, extras)
  select sh.id, (x ->> 'labourer_id')::uuid, x ->> 'labourer_name', (x ->> 'present')::boolean, x -> 'work', x -> 'extras'
  from jsonb_array_elements(v_new) x;

  perform public.write_audit(case when v_before is null then 'attendance.marked' else 'attendance.edited' end,
    'attendance', sh.id::text,
    jsonb_build_object('road', p_road, 'date', p_date,
                       'present', (select count(*) from jsonb_array_elements(v_new) x where (x ->> 'present')::boolean),
                       'old', v_before, 'new', public.att_sheet_json(sh.id)));
  return public.att_sheet_json(sh.id);
end
$$;

-- ---------------------------------------------------------------- billing
-- The bill section text, e.g. "Attendance Thu 26 – Sat 28 Nov".
create or replace function public.att_section(p_start date, p_end date)
returns text
language sql immutable
as $$
  select 'Attendance ' || case when p_start = p_end then to_char(p_start, 'Dy DD Mon')
                               else to_char(p_start, 'Dy DD') || ' – ' || to_char(p_end, 'Dy DD Mon') end
$$;

-- Bill lines built from the attendance. Client lines may only carry: plan_id, deduction, added_day,
-- added_work ({"GC": true} for the added day), exclude (only on revisions).
create or replace function public.att_build_lines(p_road text, p_start date, p_end date, p_client jsonb,
                                                  p_entry_plan bigint, p_allow_exclude boolean)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_client jsonb := case when jsonb_typeof(p_client) = 'array' then p_client else '[]'::jsonb end;
  v_keys text[] := array['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  v_lines jsonb := '[]'::jsonb;
  L record;
  c jsonb;
  v_dates date[];
  v_added date;
  v_days jsonb;
  v_work jsonb;
  v_extras jsonb;
  v_plan bigint;
  v_codes text[];
  k text;
  d date;
begin
  for L in
    select lab.id, lab.full_name from public.labourers lab
    where lab.id in (
      select r.labourer_id from public.attendance_rows r join public.attendance_sheets sh on sh.id = r.sheet_id
      where sh.road_code = p_road and sh.work_date between p_start and p_end and r.present
      union
      select (x ->> 'labourer_id')::uuid from jsonb_array_elements(v_client) x
      where nullif(x ->> 'added_day', '') is not null and coalesce((x ->> 'exclude')::boolean, false) = false)
    order by lab.full_name
  loop
    select x into c from jsonb_array_elements(v_client) x where x ->> 'labourer_id' = L.id::text limit 1;
    select coalesce(array_agg(sh.work_date order by sh.work_date), '{}') into v_dates
    from public.attendance_rows r join public.attendance_sheets sh on sh.id = r.sheet_id
    where sh.road_code = p_road and sh.work_date between p_start and p_end and r.present and r.labourer_id = L.id;

    if coalesce((c ->> 'exclude')::boolean, false) then
      if cardinality(v_dates) > 0 and not p_allow_exclude then
        raise exception using errcode = 'P0001',
          message = format('%s is present on %s in the attendance. Fix the attendance instead of removing them.',
                           L.full_name, public.att_day_label(v_dates[1]));
      end if;
      continue;
    end if;

    -- The one added day.
    begin
      v_added := nullif(c ->> 'added_day', '')::date;
    exception when others then
      raise exception using errcode = 'P0001', message = format('%s: the added day is not a valid date.', L.full_name);
    end;
    if v_added is not null then
      if v_added < p_start or v_added > p_end then
        raise exception using errcode = 'P0001',
          message = format('%s: %s is outside this bill (%s – %s).', L.full_name, public.att_day_label(v_added),
                           public.att_day_label(p_start), public.att_day_label(p_end));
      end if;
      if v_added > public.att_today() then
        raise exception using errcode = 'P0001',
          message = format('%s: %s hasn''t come yet.', L.full_name, public.att_day_label(v_added));
      end if;
      if v_added = any (v_dates) then
        raise exception using errcode = 'P0001',
          message = format('%s is already present on %s.', L.full_name, public.att_day_label(v_added));
      end if;
    end if;

    v_days := '{}'::jsonb;
    foreach d in array v_dates || case when v_added is null then '{}'::date[] else array[v_added] end loop
      v_days := v_days || jsonb_build_object(v_keys[extract(isodow from d)::int], true);
    end loop;

    -- Plan for this labourer (checked again by put_statement_lines); work types it doesn't pay are left out.
    begin
      v_plan := coalesce(nullif(c ->> 'plan_id', '')::bigint, p_entry_plan);
    exception when others then
      v_plan := p_entry_plan;
    end;
    select coalesce(array_agg(x ->> 'code'), '{}') into v_codes
    from jsonb_array_elements(public.plan_snapshot(v_plan) -> 'components') x where x ->> 'kind' = 'work';

    select coalesce(jsonb_object_agg(q.k, q.n), '{}'::jsonb) into v_work from (
      select wk.k, count(*)::int
             + case when v_added is not null and coalesce((c -> 'added_work' ->> wk.k)::boolean, false) then 1 else 0 end as n
      from public.attendance_rows r join public.attendance_sheets sh on sh.id = r.sheet_id,
           jsonb_each_text(r.work) wk(k, v)
      where sh.road_code = p_road and sh.work_date between p_start and p_end and r.present
        and r.labourer_id = L.id and wk.v = 'true' and wk.k = any (v_codes)
      group by wk.k) q;
    if v_added is not null and jsonb_typeof(c -> 'added_work') = 'object' then
      for k in select key from jsonb_each(c -> 'added_work') where value = 'true'::jsonb and key = any (v_codes) loop
        if not v_work ? k then
          v_work := v_work || jsonb_build_object(k, 1);
        end if;
      end loop;
    end if;

    -- Extra work from the attendance, one item per name (dates in the description).
    select coalesce(jsonb_agg(jsonb_build_object('name', q.name, 'amount', q.amount, 'description', left(q.description, 200))
                              order by q.first_day, q.name), '[]'::jsonb)
    into v_extras
    from (
      select e ->> 'name' as name, sum((e ->> 'amount')::int)::int as amount, min(sh.work_date) as first_day,
             string_agg(to_char(sh.work_date, 'Dy DD') || ': ' || (e ->> 'description'), '; ' order by sh.work_date) as description
      from public.attendance_rows r join public.attendance_sheets sh on sh.id = r.sheet_id,
           jsonb_array_elements(r.extras) e
      where sh.road_code = p_road and sh.work_date between p_start and p_end and r.present and r.labourer_id = L.id
      group by e ->> 'name') q;

    v_lines := v_lines || jsonb_build_object(
      'labourer_id', L.id, 'days', v_days, 'work', v_work, 'extras', v_extras,
      'deduction', coalesce(nullif(c ->> 'deduction', ''), '0'),
      'plan_id', case when v_plan = p_entry_plan then null else v_plan end);
  end loop;

  if jsonb_array_length(v_lines) = 0 then
    raise exception using errcode = 'P0001', message = 'Nothing to bill: nobody was present in these days.';
  end if;
  return v_lines;
end
$$;

-- Supervisor: bill the unbilled attendance of a road's week (or resend / revise a rejected bill).
create or replace function public.create_attendance_bill(p jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  me public.profiles;
  o public.statements;
  bp record;
  v_road text;
  v_week date;
  v_start date;
  v_end date;
  v_resub uuid;
  v_plan bigint;
  v_snap jsonb;
  v_lines jsonb;
  v_id uuid;
begin
  me := public.current_profile();
  if me.id is null or not me.active then
    raise exception using errcode = 'P0001', message = 'Your access has been turned off. Please contact the DGM.';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception using errcode = 'P0001', message = 'The bill is empty.';
  end if;

  if nullif(p ->> 'resubmission_of', '') is not null then
    begin
      v_resub := (p ->> 'resubmission_of')::uuid;
    exception when others then
      raise exception using errcode = 'P0001', message = 'The bill being resent was not found.';
    end;
    perform public.check_resubmission(v_resub, me.id);
    select * into o from public.statements where id = v_resub;
    if o.source <> 'attendance' then
      raise exception using errcode = 'P0001', message = 'That entry was not made from attendance.';
    end if;
    v_road := o.road_code;
    v_week := o.week_ending;
    v_start := o.period_start;
    v_end := o.period_end;
    perform public.att_check_reader(v_road);
    perform pg_advisory_xact_lock(hashtext('att-bill:' || v_road));
  else
    v_road := p ->> 'road_code';
    perform public.att_check_reader(v_road);
    begin
      v_week := (p ->> 'week_ending')::date;
    exception when others then
      v_week := null;
    end;
    if v_week is null or (select period_end from public.period_for(v_week)) <> v_week then
      raise exception using errcode = 'P0001', message = 'Please choose the week from the list.';
    end if;
    perform pg_advisory_xact_lock(hashtext('att-bill:' || v_road));
    select * into bp from public.att_billing_period(v_road, v_week);
    if bp.period_end is null then
      raise exception using errcode = 'P0001', message = 'Nothing to bill for this week.';
    end if;
    if me.role <> 'supervisor' or not exists (
         select 1 from public.attendance_sheets sh where sh.road_code = v_road
           and sh.work_date between bp.period_start and bp.period_end and me.id = any (sh.contributors)) then
      raise exception using errcode = 'P0001', message = 'Only the supervisor who took this attendance can bill it.';
    end if;
    v_start := bp.period_start;
    v_end := bp.period_end;
  end if;

  v_plan := public.entry_plan(p);
  v_snap := public.plan_snapshot(v_plan);
  v_lines := public.att_build_lines(v_road, v_start, v_end, p -> 'lines', v_plan, v_resub is not null);

  insert into public.statements (source, entry_type, road_code, week_ending, period_start, period_end, section,
                                 supervisor_name, submitted_by, basic_rate, grass_rate, resubmission_of, plan_id, plan_snapshot)
  values ('attendance', 'weekly', v_road, v_week, v_start, v_end, public.att_section(v_start, v_end),
          me.full_name, me.id,
          (select (x ->> 'rate')::int from jsonb_array_elements(v_snap -> 'components') x where x ->> 'kind' = 'basic'),
          coalesce((select (x ->> 'rate')::int from jsonb_array_elements(v_snap -> 'components') x where x ->> 'code' = 'GC'), 0),
          v_resub, v_plan, v_snap)
  returning id into v_id;

  perform public.put_statement_lines(v_id, v_road, v_lines, v_plan);

  perform public.write_audit('statement.submitted', 'statement', v_id::text,
    (select jsonb_build_object('road', road_code, 'week_ending', week_ending, 'section', section, 'source', 'attendance',
                               'period_start', period_start, 'period_end', period_end,
                               'net', total_net, 'labourers', labourer_count, 'plan', plan_snapshot ->> 'name',
                               'type', entry_type, 'resubmission_of', resubmission_of)
     from public.statements where id = v_id));
  return v_id;
end
$$;

-- What the billing screen shows: the period, each labourer's attendance and the days that may be added.
-- With p_entry (edit or resend of an attendance bill) the period is that bill's.
create or replace function public.attendance_bill_preview(p_road text, p_week_end date, p_entry uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me public.profiles := public.current_profile();
  s public.statements;
  bp record;
  v_start date;
  v_end date;
  v_road text := p_road;
  v_week date := p_week_end;
begin
  if p_entry is not null then
    select * into s from public.statements where id = p_entry and source = 'attendance';
    if s.id is null then
      raise exception using errcode = 'P0001', message = 'Bill not found.';
    end if;
    v_road := s.road_code;
    v_week := s.week_ending;
    v_start := s.period_start;
    v_end := s.period_end;
  end if;
  perform public.att_check_reader(v_road);
  if p_entry is null then
    select * into bp from public.att_billing_period(v_road, v_week);
    v_start := bp.period_start;
    v_end := bp.period_end;
  end if;

  return jsonb_build_object(
    'road_code', v_road,
    'road_name', (select name from public.roads where code = v_road),
    'week_end', v_week,
    'today', public.att_today(),
    'period_start', v_start,
    'period_end', v_end,
    'week_start', (select period_start from public.period_for(v_week)),
    'default_plan_id', public.default_plan_id(),
    'earlier_bills', coalesce((select jsonb_agg(jsonb_build_object('entry_no', b.entry_no, 'status', b.status,
                                                                   'period_start', b.period_start, 'period_end', b.period_end)
                                                order by b.period_start)
                               from public.statements b
                               where b.source = 'attendance' and b.road_code = v_road and b.week_ending = v_week
                                 and b.status in ('pending', 'approved', 'labour_rejected')
                                 and (v_start is null or b.period_end < v_start)), '[]'::jsonb),
    'unmarked_days', coalesce((select jsonb_agg(d::date order by d) from generate_series(v_start, v_end, interval '1 day') d
                               where not exists (select 1 from public.attendance_sheets sh
                                                 where sh.road_code = v_road and sh.work_date = d::date)), '[]'::jsonb),
    'labourers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'labourer_id', lab.id, 'full_name', lab.full_name, 'active', lab.active,
        'dates', coalesce((select jsonb_agg(sh.work_date order by sh.work_date)
                           from public.attendance_rows r join public.attendance_sheets sh on sh.id = r.sheet_id
                           where sh.road_code = v_road and sh.work_date between v_start and v_end
                             and r.present and r.labourer_id = lab.id), '[]'::jsonb),
        'work', coalesce((select jsonb_object_agg(q.k, q.n) from (
                            select wk.k, count(*)::int n
                            from public.attendance_rows r join public.attendance_sheets sh on sh.id = r.sheet_id,
                                 jsonb_each_text(r.work) wk(k, v)
                            where sh.road_code = v_road and sh.work_date between v_start and v_end
                              and r.present and r.labourer_id = lab.id and wk.v = 'true'
                            group by wk.k) q), '{}'::jsonb),
        'extras', coalesce((select jsonb_agg(e || jsonb_build_object('date', sh.work_date) order by sh.work_date)
                            from public.attendance_rows r join public.attendance_sheets sh on sh.id = r.sheet_id,
                                 jsonb_array_elements(r.extras) e
                            where sh.road_code = v_road and sh.work_date between v_start and v_end
                              and r.present and r.labourer_id = lab.id), '[]'::jsonb),
        'line', (select jsonb_build_object('plan_id', l.plan_id, 'plan_overridden', l.plan_overridden,
                                           'deduction', l.deduction, 'added_day', l.added_day, 'work', l.work,
                                           'rejected', l.rejected, 'reject_reason', l.reject_reason)
                 from public.statement_lines l where l.statement_id = s.id and l.labourer_id = lab.id))
        order by lab.full_name)
      from public.labourers lab
      where lab.road_code = v_road
        and (lab.active
             or exists (select 1 from public.attendance_rows r join public.attendance_sheets sh on sh.id = r.sheet_id
                        where sh.road_code = v_road and sh.work_date between v_start and v_end
                          and r.present and r.labourer_id = lab.id)
             or exists (select 1 from public.statement_lines l where l.statement_id = s.id and l.labourer_id = lab.id))),
      '[]'::jsonb),
    'entry', case when s.id is null then null
                  else jsonb_build_object('id', s.id, 'entry_no', s.entry_no, 'status', s.status, 'version', s.version,
                                          'plan_id', s.plan_id, 'submitted_by', s.submitted_by) end,
    'me', me.id);
end
$$;

-- ---------------------------------------------------------------- safety nets on bills
-- Every line of an attendance bill: its days are its attendance days plus at most ONE added day (not
-- in the future); work-type days can't exceed what the attendance (plus the added day) shows.
create or replace function public.tg_att_line_check()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  s public.statements;
  v_att date[];
  v_dates date[];
  v_added date[];
  k text;
  n int;
  v_max int;
begin
  select * into s from public.statements where id = new.statement_id;
  if s.source <> 'attendance' then
    new.added_day := null;
    return new;
  end if;
  select coalesce(array_agg(sh.work_date), '{}') into v_att
  from public.attendance_rows r join public.attendance_sheets sh on sh.id = r.sheet_id
  where sh.road_code = s.road_code and r.labourer_id = new.labourer_id and r.present
    and sh.work_date between s.period_start and s.period_end;
  select coalesce(array_agg(x), '{}') into v_dates from public.line_dates(new, s.period_start, s.period_end) x;
  select coalesce(array_agg(x order by x), '{}') into v_added from unnest(v_dates) x where not x = any (v_att);
  if cardinality(v_added) > 1 then
    raise exception using errcode = 'P0001',
      message = format('%s: only one day can be added at billing.', new.labourer_name);
  end if;
  new.added_day := v_added[1];
  if new.added_day > public.att_today() then
    raise exception using errcode = 'P0001',
      message = format('%s: %s hasn''t come yet.', new.labourer_name, public.att_day_label(new.added_day));
  end if;
  for k, n in select key, (value #>> '{}')::int from jsonb_each(new.work) loop
    select count(*)::int into v_max
    from public.attendance_rows r join public.attendance_sheets sh on sh.id = r.sheet_id
    where sh.road_code = s.road_code and r.labourer_id = new.labourer_id and r.present
      and sh.work_date = any (v_dates) and coalesce((r.work ->> k)::boolean, false);
    if n > v_max + (case when new.added_day is null then 0 else 1 end) then
      raise exception using errcode = 'P0001',
        message = format('%s: %s days (%s) are more than the attendance shows.', new.labourer_name, k, n);
    end if;
  end loop;
  return new;
end
$$;

create trigger statement_lines_att_check
  before insert or update of mon, tue, wed, thu, fri, sat, sun, work, labourer_id on public.statement_lines
  for each row execute function public.tg_att_line_check();

-- Attendance bills of a road can't cover the same day (except revisions of each other).
create or replace function public.tg_att_bill_no_overlap()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  c record;
begin
  if new.source <> 'attendance' or new.status not in ('pending', 'approved', 'labour_rejected') then
    return new;
  end if;
  if new.period_start is null or new.period_end is null then
    raise exception using errcode = 'P0001', message = 'An attendance bill needs its period.';
  end if;
  perform pg_advisory_xact_lock(hashtext('att-bill:' || new.road_code));
  select o.entry_no, d::date as day into c
  from public.statements o
  cross join lateral generate_series(greatest(o.period_start, new.period_start), least(o.period_end, new.period_end),
                                     interval '1 day') d
  where o.source = 'attendance' and o.road_code = new.road_code and o.id <> new.id
    and o.status in ('pending', 'approved', 'labour_rejected')
    and o.period_start <= new.period_end and o.period_end >= new.period_start
    and not public.in_revision_chain(new.resubmission_of, o.id)
    and not public.in_revision_chain(o.resubmission_of, new.id)
    and not exists (select 1 from public.attendance_released r
                    where r.statement_id = o.id and r.road_code = o.road_code and r.work_date = d::date)
  order by d
  limit 1;
  if c.entry_no is not null then
    raise exception using errcode = 'P0001',
      message = format('%s is already billed in #%s.', public.att_day_label(c.day), c.entry_no);
  end if;
  return new;
end
$$;

create trigger statements_att_no_overlap
  before insert or update of period_start, period_end, road_code on public.statements
  for each row execute function public.tg_att_bill_no_overlap();

-- ---------------------------------------------------------------- one live MANUAL entry per type / road / week / section
drop index if exists public.statements_one_per_week;
create unique index statements_one_per_week
  on public.statements (entry_type, road_code, week_ending, lower(btrim(section)))
  where status in ('pending', 'approved') and source = 'manual';



-- ---------------------------------------------------------------- existing functions, changed


create or replace function public.tg_statement_period()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  -- Attendance bills: the period is set by create_attendance_bill (part of a week).
  if new.source = 'attendance' then
    return new;
  end if;
  if new.entry_type = 'daily' then
    new.period_start := new.week_ending;
    new.period_end := new.week_ending;
  elsif tg_op = 'INSERT' or new.week_ending is distinct from old.week_ending then
    select p.period_start, p.period_end into new.period_start, new.period_end from public.period_for(new.week_ending) p;
  end if;
  return new;
end
$$;

create or replace function public.tg_line_no_double_day()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  s public.statements;
  c record;
  a record;
begin
  select * into s from public.statements where id = new.statement_id;
  -- One check at a time per labourer, so two entries sent at once can't both slip through.
  perform pg_advisory_xact_lock(hashtext('labourer-day:' || new.labourer_id::text));
  select o.entry_no, o.entry_type, d.day into c
  from public.statement_lines l2
  join public.statements o on o.id = l2.statement_id
  cross join lateral public.line_dates(l2, o.period_start, o.period_end) d(day)
  where l2.labourer_id = new.labourer_id
    and o.id <> s.id
    and o.status not in ('rejected', 'superseded')
    and (o.entry_type = 'daily' or s.entry_type = 'daily' or o.source = 'attendance' or s.source = 'attendance')
    and o.period_end >= s.period_start and o.period_start <= s.period_end
    and d.day in (select x from public.line_dates(new, s.period_start, s.period_end) x)
    and not public.in_revision_chain(s.resubmission_of, o.id)
    and not public.in_revision_chain(o.resubmission_of, s.id)
  order by d.day
  limit 1;
  if c.entry_no is not null then
    raise exception using errcode = 'P0001',
      message = format('%s is already in %s entry #%s for %s.', new.labourer_name, c.entry_type, c.entry_no,
                       to_char(c.day, 'Dy DD Mon'));
  end if;
  -- A manual entry can't pay a day the labourer is present in attendance.
  if s.source = 'manual' then
    select sh.work_date, rd.name into a
    from public.attendance_rows r
    join public.attendance_sheets sh on sh.id = r.sheet_id
    join public.roads rd on rd.code = sh.road_code
    where r.labourer_id = new.labourer_id and r.present
      and sh.work_date between s.period_start and s.period_end
      and sh.work_date in (select x from public.line_dates(new, s.period_start, s.period_end) x)
    order by sh.work_date
    limit 1;
    if a.work_date is not null then
      raise exception using errcode = 'P0001',
        message = format('%s is marked present in attendance on %s (%s). Bill it from Live attendance instead.',
                         new.labourer_name, to_char(a.work_date, 'Dy DD Mon'), a.name);
    end if;
  end if;
  return new;
end
$$;

create or replace function public.tg_statement_key_free()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_no bigint;
begin
  if new.source = 'attendance' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.road_code = old.road_code and new.week_ending = old.week_ending
     and new.section = old.section then
    return new;
  end if;
  select s.entry_no into v_no from public.statements s
  where s.status = 'labour_rejected' and s.source = 'manual' and s.id <> new.id and s.entry_type = new.entry_type
    and s.road_code = new.road_code and s.week_ending = new.week_ending
    and lower(btrim(s.section)) = lower(btrim(new.section))
    and not public.in_revision_chain(new.resubmission_of, s.id)
  limit 1;
  if v_no is not null then
    raise exception using errcode = 'P0001',
      message = format('Entry #%s for this road, week and section has rejected labourers. Open it and use Edit & resend.', v_no);
  end if;
  return new;
end
$$;

create or replace function public.submit_statement(p jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  me        public.profiles;
  v_road    text;
  v_week    date;
  v_type    text := coalesce(nullif(p ->> 'entry_type', ''), 'weekly');
  v_section text;
  v_resub   uuid;
  v_plan    bigint;
  v_snap    jsonb;
  v_id      uuid;
begin
  me := public.current_profile();
  if me.id is null or not me.active then
    raise exception using errcode = 'P0001', message = 'Your access has been turned off. Please contact the DGM.';
  end if;

  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception using errcode = 'P0001', message = 'The statement is empty.';
  end if;
  -- Resending a bill made from attendance: rebuilt from the attendance.
  if exists (select 1 from public.statements where id::text = p ->> 'resubmission_of' and source = 'attendance') then
    return public.create_attendance_bill(p);
  end if;

  v_road := p ->> 'road_code';
  if v_road is null or not exists (select 1 from public.roads where code = v_road) then
    raise exception using errcode = 'P0001', message = 'Please choose a road.';
  end if;
  if not public.can_access_road(v_road) then
    raise exception using errcode = 'P0001', message = 'You don''t have access to this road.';
  end if;

  if v_type not in ('weekly', 'daily') then
    raise exception using errcode = 'P0001', message = 'Unknown kind of entry.';
  end if;
  begin
    v_week := coalesce(nullif(p ->> 'work_date', ''), p ->> 'week_ending')::date;
  exception when others then
    v_week := null;
  end;
  if v_type = 'daily' then
    perform public.check_daily_date(v_week);
  else
    if v_week is null then
      raise exception using errcode = 'P0001', message = 'Please choose the week-ending date.';
    end if;
    perform public.check_week(v_week);
  end if;

  v_section := btrim(coalesce(p ->> 'section', ''));
  if char_length(v_section) = 0 then
    raise exception using errcode = 'P0001', message = 'Please enter the section / chainage.';
  end if;
  if char_length(v_section) > 120 then
    raise exception using errcode = 'P0001', message = 'Section / chainage is too long (120 characters max).';
  end if;

  if p -> 'lines' is null or jsonb_typeof(p -> 'lines') <> 'array' or jsonb_array_length(p -> 'lines') = 0 then
    raise exception using errcode = 'P0001', message = 'Add at least one labourer.';
  end if;

  if nullif(p ->> 'resubmission_of', '') is not null then
    begin
      v_resub := (p ->> 'resubmission_of')::uuid;
    exception when others then
      raise exception using errcode = 'P0001', message = 'The statement being resent was not found.';
    end;
    perform public.check_resubmission(v_resub, me.id);
  end if;

  v_plan := public.entry_plan(p);
  v_snap := public.plan_snapshot(v_plan);

  begin
    insert into public.statements (entry_type, road_code, week_ending, section, supervisor_name, submitted_by,
                                   basic_rate, grass_rate, resubmission_of, plan_id, plan_snapshot)
    values (v_type, v_road, v_week, v_section, me.full_name, me.id,
            (select (x ->> 'rate')::int from jsonb_array_elements(v_snap -> 'components') x where x ->> 'kind' = 'basic'),
            coalesce((select (x ->> 'rate')::int from jsonb_array_elements(v_snap -> 'components') x where x ->> 'code' = 'GC'), 0),
            v_resub, v_plan, v_snap)
    returning id into v_id;
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = case when v_type = 'daily'
      then 'A daily entry for this road, date and section already exists.'
      else 'A statement for this road, week and section already exists.' end;
  end;

  perform public.put_statement_lines(v_id, v_road, p -> 'lines', v_plan);

  perform public.write_audit('statement.submitted', 'statement', v_id::text,
    (select jsonb_build_object('road', road_code, 'week_ending', week_ending, 'section', section,
                               'net', total_net, 'labourers', labourer_count, 'plan', plan_snapshot ->> 'name', 'type', entry_type,
                               'resubmission_of', resubmission_of)
     from public.statements where id = v_id));

  return v_id;
end
$$;

create or replace function public.update_statement(p_id uuid, p_version int, p jsonb)
returns int
language plpgsql security definer set search_path = public
as $$
declare
  me        public.profiles;
  s         public.statements;
  v_road    text;
  v_week    date;
  v_section text;
  v_plan    bigint;
  v_snap    jsonb;
  v_before  jsonb;
  v_after   jsonb;
  v_changes jsonb;
begin
  me := public.current_profile();
  if me.id is null or not me.active then
    raise exception using errcode = 'P0001', message = 'Your access has been turned off. Please contact the DGM.';
  end if;
  select * into s from public.statements where id = p_id for update;
  if s.id is null or not public.can_access_road(s.road_code) then
    raise exception using errcode = 'P0001', message = 'Statement not found.';
  end if;
  if s.submitted_by <> me.id then
    raise exception using errcode = 'P0001', message = 'Only the person who sent this entry can change it.';
  end if;
  if s.status <> 'pending' then
    raise exception using errcode = 'P0001',
      message = format('The DGM has already %s this entry, so your changes were not saved.',
                       case s.status when 'approved' then 'approved' else 'reviewed' end);
  end if;
  if p_version is null or p_version <> s.version then
    raise exception using errcode = 'P0001',
      message = 'This entry was changed since you opened it, so your changes were not saved. Please open it again.';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception using errcode = 'P0001', message = 'The statement is empty.';
  end if;
  -- A bill made from attendance keeps its road, week and period; its lines are rebuilt from the attendance.
  if s.source = 'attendance' then
    p := p || jsonb_build_object('road_code', s.road_code, 'week_ending', s.week_ending, 'section', s.section,
      'lines', public.att_build_lines(s.road_code, s.period_start, s.period_end, p -> 'lines',
                                      coalesce(nullif(p ->> 'plan_id', '')::bigint, s.plan_id), s.resubmission_of is not null));
  end if;

  v_road := coalesce(p ->> 'road_code', s.road_code);
  if not exists (select 1 from public.roads where code = v_road) then
    raise exception using errcode = 'P0001', message = 'Please choose a road.';
  end if;
  if not public.can_access_road(v_road) then
    raise exception using errcode = 'P0001', message = 'You don''t have access to this road.';
  end if;
  begin
    v_week := coalesce(nullif(p ->> 'work_date', ''), p ->> 'week_ending')::date;
    v_week := coalesce(v_week, s.week_ending);
  exception when others then
    raise exception using errcode = 'P0001', message = 'Please choose the date.';
  end;
  if s.entry_type = 'daily' then
    -- The date may stay as it was; a new date must be inside the window (from today).
    if v_week <> s.week_ending then
      perform public.check_daily_date(v_week);
    end if;
  elsif s.source = 'manual' then
    perform public.check_week(v_week);
  end if;
  v_section := btrim(coalesce(p ->> 'section', s.section));
  if char_length(v_section) = 0 then
    raise exception using errcode = 'P0001', message = 'Please enter the section / chainage.';
  end if;
  if char_length(v_section) > 120 then
    raise exception using errcode = 'P0001', message = 'Section / chainage is too long (120 characters max).';
  end if;
  if p -> 'lines' is null or jsonb_typeof(p -> 'lines') <> 'array' or jsonb_array_length(p -> 'lines') = 0 then
    raise exception using errcode = 'P0001', message = 'Add at least one labourer.';
  end if;

  -- Same plan as before is fine even if it was deactivated since; a new choice must be active.
  if nullif(p ->> 'plan_id', '') is not null and (p ->> 'plan_id')::bigint is not distinct from s.plan_id then
    v_plan := s.plan_id;
    v_snap := s.plan_snapshot;
  else
    v_plan := public.entry_plan(p);
    v_snap := public.plan_snapshot(v_plan);
  end if;

  v_before := public.entry_json(p_id);
  perform set_config('rick.edit_ok', 'on', true);
  begin
    update public.statements set
      road_code = v_road, week_ending = v_week, section = v_section,
      plan_id = v_plan, plan_snapshot = v_snap,
      basic_rate = (select (x ->> 'rate')::int from jsonb_array_elements(v_snap -> 'components') x where x ->> 'kind' = 'basic'),
      grass_rate = coalesce((select (x ->> 'rate')::int from jsonb_array_elements(v_snap -> 'components') x where x ->> 'code' = 'GC'), 0)
    where id = p_id;
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = case when s.entry_type = 'daily'
      then 'A daily entry for this road, date and section already exists.'
      else 'A statement for this road, week and section already exists.' end;
  end;
  perform set_config('rick.edit_ok', '', true);

  delete from public.statement_lines where statement_id = p_id;
  perform public.put_statement_lines(p_id, v_road, p -> 'lines', v_plan);

  v_after := public.entry_json(p_id);
  v_changes := public.entry_diff(v_before, v_after);
  if jsonb_array_length(v_changes) = 0 then
    raise exception using errcode = 'P0001', message = 'Nothing has changed.';
  end if;

  update public.statements set version = version + 1, updated_at = now(), edit_count = edit_count + 1
  where id = p_id;
  insert into public.statement_edits (statement_id, edited_by, editor_name, changes)
  values (p_id, me.id, me.full_name, v_changes);
  perform public.write_audit('statement.edited', 'statement', p_id::text,
    jsonb_build_object('road', v_road, 'week_ending', v_week, 'section', v_section,
                       'net', v_after ->> 'total_net', 'changes', v_changes));
  return s.version + 1;
end
$$;

create or replace function public.put_statement_lines(p_id uuid, p_road text, p_lines jsonb, p_entry_plan bigint)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_line jsonb;
  v_pos int := 0;
  v_lab public.labourers;
  v_lab_id uuid;
  v_days jsonb;
  v_ded int;
  v_seen uuid[] := '{}';
  v_plan bigint;
  v_snap jsonb;
  v_work jsonb;
  v_entry_snap jsonb := public.plan_snapshot(p_entry_plan);
  v_daily date := (select week_ending from public.statements where id = p_id and entry_type = 'daily');
  v_extras jsonb;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception using errcode = 'P0001', message = 'Add at least one labourer.';
  end if;
  if jsonb_array_length(p_lines) > (case when (select source from public.statements where id = p_id) = 'attendance'
                                       then 300 else 10 end) then
    raise exception using errcode = 'P0001', message = 'A statement can have at most 10 labourers.';
  end if;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_pos := v_pos + 1;
    begin
      v_lab_id := (v_line ->> 'labourer_id')::uuid;
    exception when others then
      v_lab_id := null;
    end;
    select * into v_lab from public.labourers where id = v_lab_id;
    if v_lab.id is null or v_lab.road_code <> p_road then
      raise exception using errcode = 'P0001',
        message = format('Labourer %s is not on the %s list.', v_pos, p_road);
    end if;
    if not v_lab.active then
      raise exception using errcode = 'P0001',
        message = format('%s is marked inactive. Turn them back on in Labourers first.', v_lab.full_name);
    end if;
    if v_lab_id = any (v_seen) then
      raise exception using errcode = 'P0001', message = format('%s is added twice.', v_lab.full_name);
    end if;
    v_seen := v_seen || v_lab_id;

    v_days := coalesce(v_line -> 'days', '{}'::jsonb);
    -- Daily: present on that one day (whatever was sent).
    if v_daily is not null then
      v_days := jsonb_build_object((array['mon','tue','wed','thu','fri','sat','sun'])[extract(isodow from v_daily)::int], true);
    end if;
    if jsonb_typeof(v_days) <> 'object' then
      raise exception using errcode = 'P0001', message = format('%s: attendance days are missing.', v_lab.full_name);
    end if;
    begin
      v_ded := coalesce((v_line ->> 'deduction')::int, 0);
    exception when others then
      raise exception using errcode = 'P0001',
        message = format('%s: deduction must be a whole number of rupees.', v_lab.full_name);
    end;
    if v_ded < 0 then
      raise exception using errcode = 'P0001', message = format('%s: deduction can''t be negative.', v_lab.full_name);
    end if;

    -- Plan for this labourer: the entry's, unless overridden with another active plan.
    begin
      v_plan := nullif(v_line ->> 'plan_id', '')::bigint;
    exception when others then
      v_plan := null;
    end;
    if v_plan is null or v_plan = p_entry_plan then
      v_plan := p_entry_plan;
      v_snap := v_entry_snap;
    else
      if not exists (select 1 from public.wage_plans where id = v_plan and active) then
        raise exception using errcode = 'P0001',
          message = format('%s: that wage plan is not available any more. Choose another.', v_lab.full_name);
      end if;
      v_snap := public.plan_snapshot(v_plan);
    end if;

    -- Days per work type. Older app versions send grass_days instead.
    v_work := v_line -> 'work';
    if v_work is null or jsonb_typeof(v_work) = 'null' then
      v_work := '{}'::jsonb;
      if coalesce(nullif(v_line ->> 'grass_days', ''), '0') <> '0' then
        v_work := jsonb_build_object('GC', v_line -> 'grass_days');
      end if;
    end if;
    -- Drop zero entries so only real work is stored.
    if jsonb_typeof(v_work) = 'object' then
      select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into v_work
      from jsonb_each(v_work) where value::text not in ('0', '"0"', 'null', '""');
    end if;

    -- basic/allowance/gross/net/breakdown are computed by trigger; nothing from the payload is trusted.
    insert into public.statement_lines (statement_id, position, labourer_id, labourer_name,
                                        mon, tue, wed, thu, fri, sat, sun, deduction,
                                        plan_id, plan_snapshot, plan_overridden, work, extras)
    values (p_id, v_pos, v_lab.id, v_lab.full_name,
            coalesce((v_days ->> 'mon')::boolean, false),
            coalesce((v_days ->> 'tue')::boolean, false),
            coalesce((v_days ->> 'wed')::boolean, false),
            coalesce((v_days ->> 'thu')::boolean, false),
            coalesce((v_days ->> 'fri')::boolean, false),
            coalesce((v_days ->> 'sat')::boolean, false),
            coalesce((v_days ->> 'sun')::boolean, false),
            v_ded, v_plan, v_snap, v_plan <> p_entry_plan, v_work,
            case when v_daily is null then coalesce(nullif(v_line -> 'extras', 'null'::jsonb), '[]'::jsonb)
                 -- Daily: extra work has no quantity.
                 else coalesce((select jsonb_agg(e - 'qty') from jsonb_array_elements(
                        coalesce(nullif(v_line -> 'extras', 'null'::jsonb), '[]'::jsonb)) e), '[]'::jsonb) end);
  end loop;

  if exists (select 1 from public.statement_lines where statement_id = p_id and days = 0) then
    raise exception using errcode = 'P0001',
      message = 'Every labourer needs at least one attendance day. Remove anyone who did not work.';
  end if;
end
$$;

create or replace function public.dev_entries(p_filter jsonb, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_ids uuid[];
begin
  select coalesce(array_agg(i), '{}') into v_ids from public.dev_entry_ids(p_filter) i;
  p_limit := least(greatest(coalesce(p_limit, 50), 1), 200);
  p_offset := greatest(coalesce(p_offset, 0), 0);
  return jsonb_build_object(
    'total', cardinality(v_ids),
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from
                    (select status::text, count(*) n from public.statements where id = any (v_ids) group by status) x),
    'rows', (select coalesce(jsonb_agg(r order by r.created_at desc, r.entry_no desc), '[]') from (
               select s.id, s.entry_no, s.entry_type, s.source, s.road_code, s.week_ending, s.section, s.supervisor_name, s.submitted_by,
                      s.status, s.labourer_count, s.total_net, s.created_at, s.resubmission_of,
                      (select o.entry_no from public.statements o where o.id = s.resubmission_of) as resubmission_of_no
               from public.statements s where s.id = any (v_ids)
               order by s.created_at desc, s.entry_no desc
               limit p_limit offset p_offset) r));
end
$$;

create or replace function public.entry_label(s public.statements)
returns text
language sql stable security definer set search_path = public
as $$
  select case when s.source = 'attendance' then 'weekly bill #' || s.entry_no
              else case when s.entry_type = 'daily' then 'daily' else 'weekly' end || ' entry #' || s.entry_no end
$$;

create or replace function public.tg_notify_entry_sent()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  s public.statements;
  o public.statements;
  v_type text := 'entry.submitted';
  v_title text;
begin
  select * into s from public.statements where id = new.id;
  if s.id is null or s.status <> 'pending' then
    return null;
  end if;
  if s.resubmission_of is not null then
    select * into o from public.statements where id = s.resubmission_of;
    v_type := case when o.status in ('labour_rejected', 'superseded') then 'entry.revised' else 'entry.resubmitted' end;
  end if;
  v_title := case v_type
    when 'entry.revised' then 'Revised ' || public.entry_label(s) || ' (of #' || o.entry_no || ')'
    when 'entry.resubmitted' then 'Resent ' || public.entry_label(s) || ' (was #' || o.entry_no || ')'
    else 'New ' || public.entry_label(s) || case when s.source = 'attendance' then ' from attendance' else '' end end;
  perform public.notify_dgms(v_type, initcap(left(v_title, 1)) || substr(v_title, 2),
    'from ' || s.supervisor_name || ' – ' || (select name from public.roads where code = s.road_code) || ', '
      || public.rupees(s.total_net),
    s.id, s.submitted_by);
  return null;
end
$$;


-- ---------------------------------------------------------------- grants
revoke all on function public.att_now(), public.att_today(), public.att_deadline(date), public.att_day_label(date),
  public.att_bill_for(text, date), public.att_row_amount(jsonb, boolean, jsonb, jsonb), public.att_check_reader(text),
  public.att_sheet_json(bigint), public.att_day_info(text, date), public.att_plan_json(),
  public.get_attendance(text, date), public.att_billing_period(text, date), public.attendance_home(),
  public.attendance_week(text, date), public.save_attendance(text, date, jsonb, int), public.att_section(date, date),
  public.att_build_lines(text, date, date, jsonb, bigint, boolean), public.create_attendance_bill(jsonb),
  public.att_clean_rows(text, date, jsonb, bigint),
  public.attendance_bill_preview(text, date, uuid), public.tg_att_line_check(), public.tg_att_bill_no_overlap()
  from public, anon, authenticated;
grant execute on function public.get_attendance(text, date), public.attendance_home(),
  public.attendance_week(text, date), public.save_attendance(text, date, jsonb, int),
  public.create_attendance_bill(jsonb), public.attendance_bill_preview(text, date, uuid)
  to authenticated;
grant execute on function public.att_now(), public.att_today(), public.att_deadline(date), public.att_day_label(date),
  public.att_bill_for(text, date), public.att_row_amount(jsonb, boolean, jsonb, jsonb), public.att_check_reader(text),
  public.att_sheet_json(bigint), public.att_day_info(text, date), public.att_plan_json(),
  public.get_attendance(text, date), public.att_billing_period(text, date), public.attendance_home(),
  public.attendance_week(text, date), public.save_attendance(text, date, jsonb, int), public.att_section(date, date),
  public.att_build_lines(text, date, date, jsonb, bigint, boolean), public.create_attendance_bill(jsonb),
  public.attendance_bill_preview(text, date, uuid)
  to service_role;
