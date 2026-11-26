-- v2.4.4: check an entry before it is sent.
--
-- * entry_day_clashes: every labourer-day in a (draft) manual entry that is already paid elsewhere –
--   present in attendance, or in another entry/bill where the server would refuse the overlap. The entry
--   form marks those days and keeps "Send" greyed out until they are removed.
-- * check_entry: runs the real submit_statement / update_statement and undoes it (a "dry run"), so the
--   form learns about ANY refusal before Send is tapped, with the server's own words. A dry run uses a
--   throw-away negative entry number, so real entry numbers stay without gaps; nothing is saved, logged
--   or notified.
-- * get_attendance also lists who is already in a manual entry that day (they can't be marked present).

-- True only inside check_entry's dry run (the flag is tied to the current transaction).
create or replace function public.is_entry_check()
returns boolean
language sql stable
as $$
  select coalesce(current_setting('rick.entry_check', true), '') = txid_current()::text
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
    -- A check (check_entry) must not use up an entry number: it gets a throw-away negative one.
    insert into public.statements (entry_no, entry_type, road_code, week_ending, section, supervisor_name, submitted_by,
                                   basic_rate, grass_rate, resubmission_of, plan_id, plan_snapshot)
    values (case when public.is_entry_check()
                 then -1 - floor(random() * 1e12)::bigint
                 else nextval(pg_get_serial_sequence('public.statements', 'entry_no')) end,
            v_type, v_road, v_week, v_section, me.full_name, me.id,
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

create or replace function public.entry_day_clashes(p_type text, p_road text, p_week date, p_lines jsonb,
                                                    p_self uuid default null, p_resub uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_start date;
  v_end date;
  v_self_resub uuid;
  v_out jsonb;
begin
  if p_road is null or p_week is null or p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or not public.can_access_road(p_road) then
    return '[]'::jsonb;
  end if;
  if p_type = 'daily' then
    v_start := p_week;
    v_end := p_week;
  else
    select f.period_start, f.period_end into v_start, v_end from public.period_for(p_week) f;
  end if;
  if p_self is not null then
    select resubmission_of into v_self_resub from public.statements where id = p_self;
  end if;
  v_self_resub := coalesce(p_resub, v_self_resub);

  with l as (
    select (x ->> 'labourer_id')::uuid as id, x -> 'days' as days
    from jsonb_array_elements(p_lines) x
    where jsonb_typeof(x) = 'object'
      and coalesce(x ->> 'labourer_id', '') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  ), ld as (
    select lab.id, lab.full_name, g::date as day
    from l
    join public.labourers lab on lab.id = l.id and lab.road_code = p_road
    cross join generate_series(v_start, v_end, interval '1 day') g
    where p_type = 'daily'
       or (jsonb_typeof(l.days) = 'object'
           and coalesce(l.days ->> (array['mon','tue','wed','thu','fri','sat','sun'])[extract(isodow from g)::int], '')
               = 'true')
  ), att as (
    -- A manual entry can't pay a day the labourer is present in attendance.
    select ld.id, ld.full_name, ld.day, 'attendance'::text as kind, rd.name as road,
           null::bigint as entry_no, null::text as entry_type, null::text as source, null::uuid as entry_id
    from ld
    join public.attendance_rows r on r.labourer_id = ld.id and r.present
    join public.attendance_sheets sh on sh.id = r.sheet_id and sh.work_date = ld.day
    join public.roads rd on rd.code = sh.road_code
  ), ent as (
    -- The same day in another entry (same rule as tg_line_no_double_day).
    select distinct on (ld.id, ld.day)
           ld.id, ld.full_name, ld.day, 'entry'::text as kind, rd.name as road,
           o.entry_no, o.entry_type, o.source, o.id as entry_id
    from ld
    join public.statement_lines l2 on l2.labourer_id = ld.id
    join public.statements o on o.id = l2.statement_id
    join public.roads rd on rd.code = o.road_code
    where o.status not in ('rejected', 'superseded')
      and o.id is distinct from p_self
      and (p_type = 'daily' or o.entry_type = 'daily' or o.source = 'attendance')
      and ld.day between o.period_start and o.period_end
      and ld.day in (select x from public.line_dates(l2, o.period_start, o.period_end) x)
      and not public.in_revision_chain(v_self_resub, o.id)
      and (p_self is null or not public.in_revision_chain(o.resubmission_of, p_self))
    order by ld.id, ld.day, o.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'labourer_id', c.id, 'labourer_name', c.full_name, 'date', c.day,
           'day', (array['mon','tue','wed','thu','fri','sat','sun'])[extract(isodow from c.day)::int],
           'kind', c.kind, 'road', c.road, 'entry_no', c.entry_no, 'entry_type', c.entry_type,
           'source', c.source, 'entry_id', c.entry_id)
         order by c.full_name, c.day, c.kind), '[]'::jsonb)
  into v_out
  from (select * from att union all select * from ent) c;
  return v_out;
end
$$;

-- Would this entry be accepted? { ok, message, code, clashes }. Nothing is saved.
create or replace function public.check_entry(p jsonb, p_edit uuid default null, p_version int default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  s public.statements;
  v_type text;
  v_road text;
  v_week date;
  v_resub uuid;
  v_clashes jsonb := '[]'::jsonb;
  v_state text;
  v_msg text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'P0001', 'message', 'The statement is empty.', 'clashes', v_clashes);
  end if;
  if p_edit is not null then
    select * into s from public.statements where id = p_edit;
  end if;
  begin
    v_type := coalesce(s.entry_type, nullif(p ->> 'entry_type', ''), 'weekly');
    v_road := coalesce(nullif(p ->> 'road_code', ''), s.road_code);
    v_week := coalesce(nullif(p ->> 'work_date', ''), nullif(p ->> 'week_ending', ''))::date;
    v_resub := nullif(p ->> 'resubmission_of', '')::uuid;
  exception when others then
    v_week := null;
  end;

  -- Bills made from attendance are rebuilt by the server; they are checked when sent.
  if coalesce(s.source, 'manual') = 'attendance'
     or exists (select 1 from public.statements where id = v_resub and source = 'attendance') then
    return jsonb_build_object('ok', true, 'clashes', v_clashes);
  end if;

  v_clashes := public.entry_day_clashes(v_type, v_road, coalesce(v_week, s.week_ending), p -> 'lines', s.id, v_resub);

  begin
    perform set_config('rick.entry_check', txid_current()::text, true);
    if p_edit is null then
      perform public.submit_statement(p);
    else
      perform public.update_statement(p_edit, p_version, p);
    end if;
    raise exception using errcode = 'RK001', message = 'entry check passed';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform set_config('rick.entry_check', '', true);

  if v_state = 'RK001' then
    return jsonb_build_object('ok', true, 'clashes', v_clashes);
  end if;
  return jsonb_build_object('ok', false, 'code', v_state, 'message', v_msg, 'clashes', v_clashes);
end
$$;

-- Mark attendance: who is already in a manual entry on that day (any road), so they can't be marked present.
create or replace function public.att_entry_locks(p_road text, p_date date)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('labourer_id', x.labourer_id, 'entry_no', x.entry_no,
                                               'entry_type', x.entry_type, 'entry_id', x.id)
                            order by x.labourer_id), '[]'::jsonb)
  from (
    select distinct on (l2.labourer_id) l2.labourer_id, o.entry_no, o.entry_type, o.id
    from public.statement_lines l2
    join public.statements o on o.id = l2.statement_id
    join public.labourers lab on lab.id = l2.labourer_id and lab.road_code = p_road
    where o.source = 'manual'
      and o.status not in ('rejected', 'superseded')
      and p_date between o.period_start and o.period_end
      and p_date in (select d from public.line_dates(l2, o.period_start, o.period_end) d)
    order by l2.labourer_id, o.created_at
  ) x
$$;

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
    'plan', public.att_plan_json(),
    'in_entries', public.att_entry_locks(p_road, d));
end
$$;

revoke all on function public.is_entry_check(), public.entry_day_clashes(text, text, date, jsonb, uuid, uuid),
  public.check_entry(jsonb, uuid, int), public.att_entry_locks(text, date) from public, anon, authenticated;
grant execute on function public.check_entry(jsonb, uuid, int) to authenticated;
grant execute on function public.is_entry_check(), public.entry_day_clashes(text, text, date, jsonb, uuid, uuid),
  public.check_entry(jsonb, uuid, int), public.att_entry_locks(text, date) to service_role;
