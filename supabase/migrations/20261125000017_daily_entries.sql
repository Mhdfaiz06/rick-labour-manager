-- 0017 (v2.2.12) – Daily entries.
--
-- * statements.entry_type: 'weekly' (all existing entries) or 'daily'. A daily entry is one date:
--   period_start = period_end = week_ending = the work date. Everything else is shared with weekly
--   entries (plans and copies, extras, deductions, statuses, labourer rejection, editing, resend,
--   audit, developer delete).
-- * Daily date window, checked by the server in IST: today and the 4 days before. When a pending
--   daily entry is edited, its date may stay as it is; a new date must be inside the window.
-- * On a daily entry each labourer is present on that one day (the server ticks it); a work type is
--   Yes / No (0 or 1 day); extra work has no quantity.
-- * One live entry per type, road, date / week and section. A labourer can't be present on the same
--   date in two entries when one of them is daily (rejected and superseded entries don't count; an
--   entry and the revisions made from it don't clash with each other).

alter table public.statements
  add column entry_type text not null default 'weekly' check (entry_type in ('weekly', 'daily'));
create index statements_type_idx on public.statements (entry_type, week_ending desc);

-- Daily: one day. Weekly: the week from period_for (as before).
create or replace function public.tg_statement_period()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.entry_type = 'daily' then
    new.period_start := new.week_ending;
    new.period_end := new.week_ending;
  elsif tg_op = 'INSERT' or new.week_ending is distinct from old.week_ending then
    select p.period_start, p.period_end into new.period_start, new.period_end from public.period_for(new.week_ending) p;
  end if;
  return new;
end
$$;

-- Daily window: today (IST) and the 4 days before.
create or replace function public.check_daily_date(p_date date)
returns void
language plpgsql stable
as $$
declare
  v_today date := public.today_ist();
begin
  if p_date is null then
    raise exception using errcode = 'P0001', message = 'Please choose the date.';
  end if;
  if p_date > v_today then
    raise exception using errcode = 'P0001', message = 'You can''t enter a day that hasn''t come yet.';
  end if;
  if p_date < v_today - 4 then
    raise exception using errcode = 'P0001',
      message = 'Daily entries can only be made for today and the 4 days before.';
  end if;
end
$$;

-- ---------------------------------------------------------------- one live entry per type / road / date / section
drop index if exists public.statements_one_per_week;
create unique index statements_one_per_week
  on public.statements (entry_type, road_code, week_ending, lower(btrim(section)))
  where status in ('pending', 'approved');

-- ---------------------------------------------------------------- a labourer can't be in two places on one day
-- Dates a line is present on (weekday ticks mapped onto its entry's period).
create or replace function public.line_dates(l public.statement_lines, p_start date, p_end date)
returns setof date
language sql immutable
as $$
  select g::date from generate_series(p_start, p_end, interval '1 day') g
  where (extract(isodow from g) = 1 and l.mon) or (extract(isodow from g) = 2 and l.tue)
     or (extract(isodow from g) = 3 and l.wed) or (extract(isodow from g) = 4 and l.thu)
     or (extract(isodow from g) = 5 and l.fri) or (extract(isodow from g) = 6 and l.sat)
     or (extract(isodow from g) = 7 and l.sun)
$$;

create or replace function public.tg_line_no_double_day()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  s public.statements;
  c record;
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
    and (o.entry_type = 'daily' or s.entry_type = 'daily')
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
  return new;
end
$$;

create trigger statement_lines_no_double_day
  before insert or update of mon, tue, wed, thu, fri, sat, sun, labourer_id on public.statement_lines
  for each row execute function public.tg_line_no_double_day();


-- ---------------------------------------------------------------- functions that change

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
  else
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

create or replace function public.entry_diff(a jsonb, b jsonb)
returns jsonb
language plpgsql immutable
as $$
declare
  out jsonb := '[]'::jsonb;
  k text;
  la jsonb;
  lb jsonb;
  wa jsonb;
  wb jsonb;
  v_name text;
begin
  foreach k in array array['road_code', 'week_ending', 'section'] loop
    if a ->> k is distinct from b ->> k then
      out := out || jsonb_build_object('what', case when k = 'week_ending' and b ->> 'entry_type' = 'daily' then 'date'
                                                     else replace(replace(k, '_code', ''), '_', ' ') end,
                                       'old', a ->> k, 'new', b ->> k);
    end if;
  end loop;
  if a -> 'plan_snapshot' ->> 'name' is distinct from b -> 'plan_snapshot' ->> 'name' then
    out := out || jsonb_build_object('what', 'wage plan', 'old', a -> 'plan_snapshot' ->> 'name',
                                     'new', b -> 'plan_snapshot' ->> 'name');
  end if;
  -- Labourers removed / changed.
  for la in select value from jsonb_array_elements(a -> 'lines') loop
    select value into lb from jsonb_array_elements(b -> 'lines') where value ->> 'labourer_id' = la ->> 'labourer_id';
    v_name := la ->> 'labourer_name';
    if lb is null then
      out := out || jsonb_build_object('what', v_name, 'old', 'in the entry', 'new', 'removed');
    else
      wa := public.line_words(la);
      wb := public.line_words(lb);
      foreach k in array array['days', 'work', 'extra', 'deduction', 'plan'] loop
        if wa ->> k is distinct from wb ->> k then
          out := out || jsonb_build_object('what', v_name || ' – ' || k, 'old', wa ->> k, 'new', wb ->> k);
        end if;
      end loop;
    end if;
  end loop;
  -- Labourers added.
  for lb in select value from jsonb_array_elements(b -> 'lines') loop
    if not exists (select 1 from jsonb_array_elements(a -> 'lines') x where x ->> 'labourer_id' = lb ->> 'labourer_id') then
      out := out || jsonb_build_object('what', lb ->> 'labourer_name', 'old', 'not in the entry',
                                       'new', 'added (' || (public.line_words(lb) ->> 'days') || ')');
    end if;
  end loop;
  if a ->> 'total_net' is distinct from b ->> 'total_net' then
    out := out || jsonb_build_object('what', 'net payable', 'old', '₹' || (a ->> 'total_net'), 'new', '₹' || (b ->> 'total_net'));
  end if;
  return out;
end
$$;

create or replace function public.tg_statement_key_free()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_no bigint;
begin
  if tg_op = 'UPDATE' and new.road_code = old.road_code and new.week_ending = old.week_ending
     and new.section = old.section then
    return new;
  end if;
  select s.entry_no into v_no from public.statements s
  where s.status = 'labour_rejected' and s.id <> new.id and s.entry_type = new.entry_type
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

create or replace function public.dev_entry_ids(p_filter jsonb)
returns setof uuid
language plpgsql stable security definer set search_path = public
as $$
declare
  f jsonb := coalesce(p_filter, '{}'::jsonb);
  v_status text := nullif(btrim(f ->> 'status'), '');
  v_type text := nullif(btrim(f ->> 'type'), '');
  v_by text := nullif(btrim(f ->> 'submitted_by'), '');
  v_from date;
  v_to date;
  v_q text := nullif(btrim(f ->> 'search'), '');
  v_no bigint;
begin
  begin
    v_from := nullif(f ->> 'from', '')::date;
    v_to := nullif(f ->> 'to', '')::date;
  exception when others then
    raise exception using errcode = 'P0001', message = 'Please enter the dates as YYYY-MM-DD.';
  end;
  if v_q ~ '^#?[0-9]{1,12}$' then
    v_no := ltrim(v_q, '#')::bigint;
  end if;
  return query
    select s.id from public.statements s
    where (v_status is null or s.status::text = v_status)
      and (v_type is null or s.entry_type = v_type)
      and (v_by is null or s.submitted_by::text = v_by)
      and (v_from is null or s.week_ending >= v_from)
      and (v_to is null or s.week_ending <= v_to)
      and (v_q is null or s.entry_no = v_no
           or s.section ilike '%' || v_q || '%'
           or s.road_code ilike '%' || v_q || '%'
           or s.supervisor_name ilike '%' || v_q || '%');
end
$$;

create or replace function public.dev_filter_applied(p_filter jsonb)
returns boolean
language sql immutable
as $$
  select exists (
    select 1 from jsonb_each_text(coalesce(p_filter, '{}'::jsonb))
    where key in ('status', 'type', 'submitted_by', 'from', 'to', 'search') and btrim(coalesce(value, '')) <> '')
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
               select s.id, s.entry_no, s.entry_type, s.road_code, s.week_ending, s.section, s.supervisor_name, s.submitted_by,
                      s.status, s.labourer_count, s.total_net, s.created_at, s.resubmission_of,
                      (select o.entry_no from public.statements o where o.id = s.resubmission_of) as resubmission_of_no
               from public.statements s where s.id = any (v_ids)
               order by s.created_at desc, s.entry_no desc
               limit p_limit offset p_offset) r));
end
$$;


revoke all on function public.check_daily_date(date), public.line_dates(public.statement_lines, date, date),
  public.tg_line_no_double_day() from public, anon, authenticated;
grant execute on function public.line_dates(public.statement_lines, date, date) to authenticated, service_role;
