-- 0016 (v2.2.11) – Configurable week-ending day, stored entry periods, Sunday as a working day.
--
-- * Weeks are 7 days ending on the organisation's week-ending day (Monday–Saturday; never Sunday).
--   app_settings.week_end_day holds the chosen day; week_end_changes keeps the history so every
--   date always belongs to exactly one period (no gaps, no overlaps):
--     - a change made on day T takes effect after the current period (ending E on the old day);
--     - the changeover period runs from E + 1 to the first new week-ending day (1–7 days);
--     - after that, normal 7-day weeks ending on the new day.
-- * Every entry stores its own period (period_start, period_end = week_ending). Changing the
--   setting never touches existing entries. Entries made before this version keep Mon–Sat.
-- * Labourer lines get a Sunday column; days present must fall inside the entry's period.
-- * The server decides which weeks are allowed (IST dates), the app only shows them.

-- ---------------------------------------------------------------- settings
create table public.app_settings (
  id           boolean primary key default true check (id),
  week_end_day smallint not null default 6 check (week_end_day between 1 and 6),
  updated_by   uuid references public.profiles (id) on delete set null,
  updated_at   timestamptz
);
insert into public.app_settings (id) values (true) on conflict do nothing;

create table public.week_end_changes (
  id             bigint generated always as identity primary key,
  effective_from date not null unique,
  week_end_day   smallint not null check (week_end_day between 1 and 6),
  changed_by     uuid references public.profiles (id) on delete set null,
  changed_at     timestamptz not null default now()
);

alter table public.app_settings enable row level security;
alter table public.week_end_changes enable row level security;
create policy app_settings_select on public.app_settings for select to authenticated using (public.is_active_user());
create policy week_end_changes_select on public.week_end_changes for select to authenticated using (public.is_active_user());
revoke all on public.app_settings, public.week_end_changes from anon, authenticated;
grant select on public.app_settings, public.week_end_changes to authenticated;
grant all on public.app_settings, public.week_end_changes to service_role;

-- ---------------------------------------------------------------- periods
-- The period (week) that contains date d, under the rule in force on d.
create or replace function public.period_for(d date)
returns table (period_start date, period_end date)
language sql stable security definer set search_path = public
as $$
  with r as (
    select coalesce((select c.week_end_day from public.week_end_changes c
                     where c.effective_from <= d order by c.effective_from desc limit 1), 6) as wd,
           (select max(c.effective_from) from public.week_end_changes c where c.effective_from <= d) as eff
  ), e as (
    select r.*, d + ((r.wd - extract(isodow from d)::int + 7) % 7) as pend from r
  )
  select greatest(e.pend - 6, coalesce(e.eff, e.pend - 6)), e.pend from e
$$;

-- Recent periods for the entry form (newest first, starting with the current one) and the setting.
create or replace function public.entry_periods(p_count int default 8)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_today date := public.today_ist();
  v_d date := v_today;
  p record;
  v_out jsonb := '[]'::jsonb;
  i int := 0;
begin
  if not public.is_active_user() then
    raise exception using errcode = 'P0001', message = 'Your access has been turned off. Please contact the DGM.';
  end if;
  while i < least(greatest(coalesce(p_count, 8), 1), 30) loop
    select * into p from public.period_for(v_d);
    v_out := v_out || jsonb_build_object('start', p.period_start, 'end', p.period_end,
                                         'days', p.period_end - p.period_start + 1);
    v_d := p.period_start - 1;
    i := i + 1;
  end loop;
  return jsonb_build_object(
    'today', v_today,
    'periods', v_out,
    'week_end_day', (select week_end_day from public.app_settings),
    'in_force_day', coalesce((select week_end_day from public.week_end_changes where effective_from <= v_today
                              order by effective_from desc limit 1), 6),
    'pending', (select jsonb_build_object('effective_from', effective_from, 'week_end_day', week_end_day)
                from public.week_end_changes where effective_from > v_today order by effective_from limit 1));
end
$$;

-- Weekly entries: p_week must be a week-ending date (under the rule for that date), not in the future.
create or replace function public.check_week(p_week date)
returns date
language plpgsql stable security definer set search_path = public
as $$
declare
  p record;
begin
  if p_week is null then
    raise exception using errcode = 'P0001', message = 'Please choose the week-ending date.';
  end if;
  select * into p from public.period_for(p_week);
  if p.period_end <> p_week then
    raise exception using errcode = 'P0001', message = 'That date is not a week-ending day. Please choose a week from the list.';
  end if;
  if p_week > (select period_end from public.period_for(public.today_ist())) then
    raise exception using errcode = 'P0001', message = 'You can''t enter a week that hasn''t started yet.';
  end if;
  return p.period_start;
end
$$;

-- DGM / developer: change the week-ending day (takes effect after the current week).
create or replace function public.set_week_end_day(p_day int)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_today date := public.today_ist();
  v_old smallint := (select week_end_day from public.app_settings);
  v_now_rule smallint;
  cur record;
  v_eff date;
  v_tend date;
  v_names text[] := array['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  v_out jsonb;
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'Only the DGM can change the week-ending day.';
  end if;
  if p_day is null or p_day not between 1 and 6 then
    raise exception using errcode = 'P0001', message = 'Choose a day from Monday to Saturday.';
  end if;
  -- A change not yet in force is replaced.
  delete from public.week_end_changes where effective_from > v_today;
  v_now_rule := coalesce((select week_end_day from public.week_end_changes where effective_from <= v_today
                          order by effective_from desc limit 1), 6);
  if p_day <> v_now_rule then
    select * into cur from public.period_for(v_today);
    v_eff := cur.period_end + 1;
    insert into public.week_end_changes (effective_from, week_end_day, changed_by)
    values (v_eff, p_day, auth.uid());
    v_tend := v_eff + ((p_day - extract(isodow from v_eff)::int + 7) % 7);
    v_out := jsonb_build_object('effective_from', v_eff, 'transition_start', v_eff, 'transition_end', v_tend,
                                'transition_days', v_tend - v_eff + 1);
  else
    v_out := jsonb_build_object('effective_from', null);
  end if;
  update public.app_settings set week_end_day = p_day, updated_by = auth.uid(), updated_at = now();
  perform public.write_audit('settings.week_end_day', 'settings', 'week_end_day',
    jsonb_build_object('old', jsonb_build_object('week_end_day', v_names[v_old]),
                       'new', jsonb_build_object('week_end_day', v_names[p_day])) || v_out);
  return v_out;
end
$$;

-- ---------------------------------------------------------------- entries keep their own period
alter table public.statements
  add column period_start date,
  add column period_end   date;
alter table public.statements drop constraint if exists statements_week_ending_check;

alter table public.statements disable trigger user;
update public.statements set period_start = week_ending - 5, period_end = week_ending where period_start is null;
alter table public.statements enable trigger user;
alter table public.statements alter column period_start set not null, alter column period_end set not null;
alter table public.statements add constraint statements_period_ok
  check (period_end = week_ending and period_start <= period_end and period_end - period_start <= 6);

-- New entries (and edits that move the week) take their period from the rule for that week.
create or replace function public.tg_statement_period()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.week_ending is distinct from old.week_ending then
    select p.period_start, p.period_end into new.period_start, new.period_end from public.period_for(new.week_ending) p;
  end if;
  return new;
end
$$;
create trigger statements_period
  before insert or update of week_ending on public.statements
  for each row execute function public.tg_statement_period();

-- ---------------------------------------------------------------- Sunday on labourer lines
alter table public.statement_lines add column sun boolean not null default false;
alter table public.statement_lines drop column days;
alter table public.statement_lines add column days smallint generated always as (
  (mon::int + tue::int + wed::int + thu::int + fri::int + sat::int + sun::int)::smallint) stored;
alter table public.statement_lines drop constraint if exists lines_grass_le_days;
alter table public.statement_lines add constraint lines_grass_le_days check (grass_days <= days);

-- Weekday names of ticked days that fall outside the period (empty when all fine).
create or replace function public.days_outside_period(l public.statement_lines, p_start date, p_end date)
returns text
language sql immutable
as $$
  select string_agg(n, ', ' order by k)
  from (values (1, 'Mon', l.mon), (2, 'Tue', l.tue), (3, 'Wed', l.wed), (4, 'Thu', l.thu),
               (5, 'Fri', l.fri), (6, 'Sat', l.sat), (7, 'Sun', l.sun)) v(k, n, ticked)
  where ticked and not exists (select 1 from generate_series(p_start, p_end, interval '1 day') g
                               where extract(isodow from g) = v.k)
$$;


-- ---------------------------------------------------------------- functions that change

create or replace function public.tg_line_compute()
returns trigger
language plpgsql
as $$
declare
  s public.statements;
  v_days int;
  r jsonb;
  v_out text;
begin
  select * into s from public.statements where id = new.statement_id;
  if s.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'This statement is final and can''t be changed.';
  end if;
  new.plan_snapshot := coalesce(new.plan_snapshot, s.plan_snapshot);
  new.plan_id := coalesce(new.plan_id, (new.plan_snapshot ->> 'id')::bigint);
  v_days := new.mon::int + new.tue::int + new.wed::int + new.thu::int + new.fri::int + new.sat::int + new.sun::int;
  -- Days present must be inside the entry's own period (a changeover week can be shorter).
  v_out := public.days_outside_period(new, s.period_start, s.period_end);
  if v_out is not null then
    raise exception using errcode = 'P0001',
      message = format('%s: %s is not part of this week (%s to %s).', new.labourer_name, v_out,
                       to_char(s.period_start, 'DD Mon'), to_char(s.period_end, 'DD Mon'));
  end if;
  r := public.line_compute(new.plan_snapshot, v_days, new.work, new.extras, new.deduction, new.labourer_name);
  new.basic      := (r ->> 'basic')::int;
  new.allowance  := (r ->> 'allowance')::int;
  new.extra      := (r ->> 'extra')::int;
  new.gross      := (r ->> 'gross')::int;
  new.net        := (r ->> 'net')::int;
  new.grass_days := (r ->> 'grass_days')::int;
  new.breakdown  := r -> 'breakdown';
  return new;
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
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception using errcode = 'P0001', message = 'Add at least one labourer.';
  end if;
  if jsonb_array_length(p_lines) > 10 then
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
            coalesce(nullif(v_line -> 'extras', 'null'::jsonb), '[]'::jsonb));
  end loop;

  if exists (select 1 from public.statement_lines where statement_id = p_id and days = 0) then
    raise exception using errcode = 'P0001',
      message = 'Every labourer needs at least one attendance day. Remove anyone who did not work.';
  end if;
end
$$;

create or replace function public.line_words(l jsonb)
returns jsonb
language sql immutable
as $$
  select jsonb_build_object(
    'days', coalesce(nullif(concat_ws(' ',
              case when (l ->> 'mon')::boolean then 'Mon' end, case when (l ->> 'tue')::boolean then 'Tue' end,
              case when (l ->> 'wed')::boolean then 'Wed' end, case when (l ->> 'thu')::boolean then 'Thu' end,
              case when (l ->> 'fri')::boolean then 'Fri' end, case when (l ->> 'sat')::boolean then 'Sat' end,
              case when (l ->> 'sun')::boolean then 'Sun' end), ''), 'none'),
    'work', coalesce((select string_agg(b ->> 'code' || ' ' || (b ->> 'qty'), ', ' order by ord)
                      from jsonb_array_elements(l -> 'breakdown') with ordinality as x(b, ord)
                      where b ->> 'kind' = 'work'), 'none'),
    'deduction', '₹' || (l ->> 'deduction'),
    'plan', l -> 'plan_snapshot' ->> 'name',
    'extra', coalesce((select string_agg((e ->> 'name') || ' ₹' || (e ->> 'amount'), ', ' order by ord)
                       from jsonb_array_elements(coalesce(l -> 'extras', '[]'::jsonb)) with ordinality as x(e, ord)), 'none'),
    'net', '₹' || (l ->> 'net'))
$$;

create or replace function public.submit_statement(p jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  me        public.profiles;
  v_road    text;
  v_week    date;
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

  v_road := p ->> 'road_code';
  if v_road is null or not exists (select 1 from public.roads where code = v_road) then
    raise exception using errcode = 'P0001', message = 'Please choose a road.';
  end if;
  if not public.can_access_road(v_road) then
    raise exception using errcode = 'P0001', message = 'You don''t have access to this road.';
  end if;

  begin
    v_week := (p ->> 'week_ending')::date;
  exception when others then
    v_week := null;
  end;
  if v_week is null then
    raise exception using errcode = 'P0001', message = 'Please choose the week-ending date.';
  end if;
  perform public.check_week(v_week);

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
    insert into public.statements (road_code, week_ending, section, supervisor_name, submitted_by,
                                   basic_rate, grass_rate, resubmission_of, plan_id, plan_snapshot)
    values (v_road, v_week, v_section, me.full_name, me.id,
            (select (x ->> 'rate')::int from jsonb_array_elements(v_snap -> 'components') x where x ->> 'kind' = 'basic'),
            coalesce((select (x ->> 'rate')::int from jsonb_array_elements(v_snap -> 'components') x where x ->> 'code' = 'GC'), 0),
            v_resub, v_plan, v_snap)
    returning id into v_id;
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = 'A statement for this road, week and section already exists.';
  end;

  perform public.put_statement_lines(v_id, v_road, p -> 'lines', v_plan);

  perform public.write_audit('statement.submitted', 'statement', v_id::text,
    (select jsonb_build_object('road', road_code, 'week_ending', week_ending, 'section', section,
                               'net', total_net, 'labourers', labourer_count, 'plan', plan_snapshot ->> 'name',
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

  v_road := coalesce(p ->> 'road_code', s.road_code);
  if not exists (select 1 from public.roads where code = v_road) then
    raise exception using errcode = 'P0001', message = 'Please choose a road.';
  end if;
  if not public.can_access_road(v_road) then
    raise exception using errcode = 'P0001', message = 'You don''t have access to this road.';
  end if;
  begin
    v_week := coalesce((p ->> 'week_ending')::date, s.week_ending);
  exception when others then
    raise exception using errcode = 'P0001', message = 'Please choose the week-ending date.';
  end;
  perform public.check_week(v_week);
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
    raise exception using errcode = 'P0001', message = 'A statement for this road, week and section already exists.';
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

create or replace function public.dashboard_summary()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_cur    record;
  v_week   date;
  v_today  date := public.today_ist();
  v_mstart date := date_trunc('month', v_today)::date;
  v_mend   date := (date_trunc('month', v_today) + interval '1 month')::date;
begin
  select * into v_cur from public.period_for(public.today_ist());
  v_week := v_cur.period_end;
  if not public.is_active_user() then
    raise exception using errcode = 'P0001', message = 'Your access has been turned off. Please contact the DGM.';
  end if;

  return jsonb_build_object(
    'week_ending', v_week,
    'week_total', (
      select coalesce(sum(total_net), 0) from public.statements
      where period_end between v_cur.period_start and v_cur.period_end
        and status in ('pending', 'approved') and public.can_access_road(road_code)),
    'pending_count', (
      select count(*) from public.statements
      where status = 'pending' and public.can_access_road(road_code)),
    'approved_month', (
      select coalesce(sum(total_net), 0) from public.statements
      where status = 'approved' and week_ending >= v_mstart and week_ending < v_mend
        and public.can_access_road(road_code)),
    'labourers_active', (
      select count(*) from public.labourers
      where active and public.can_access_road(road_code)),
    'roads', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', r.code, 'name', r.name, 'length_km', r.length_km,
        'approved_month', (
          select coalesce(sum(total_net), 0) from public.statements s
          where s.road_code = r.code and s.status = 'approved'
            and s.week_ending >= v_mstart and s.week_ending < v_mend),
        'pending_count', (
          select count(*) from public.statements s
          where s.road_code = r.code and s.status = 'pending')
      ) order by r.code)
      from public.roads r where public.can_access_road(r.code)), '[]'::jsonb)
  );
end
$$;


-- ---------------------------------------------------------------- grants
revoke all on function public.period_for(date), public.entry_periods(int), public.check_week(date),
  public.set_week_end_day(int), public.tg_statement_period(), public.days_outside_period(public.statement_lines, date, date)
from public, anon, authenticated;
grant execute on function public.period_for(date), public.entry_periods(int), public.set_week_end_day(int) to authenticated;
grant execute on function public.days_outside_period(public.statement_lines, date, date) to authenticated, service_role;
