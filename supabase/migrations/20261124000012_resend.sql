-- 0012 (v2.2.6) – "Edit & resend" for rejected entries.
--
-- Resending a rejected entry creates a NEW entry linked to it (statements.resubmission_of); the
-- rejected original is never changed and stays in history. Each rejected entry can be resent once
-- (to fix it again, fix the newest one). Checked in check_resubmission() and by a unique index.

create unique index if not exists statements_one_resubmission
  on public.statements (resubmission_of) where resubmission_of is not null;

-- May `p_me` resend `p_original`? Raises a plain-English reason if not.
create or replace function public.check_resubmission(p_original uuid, p_me uuid)
returns void
language plpgsql stable security definer set search_path = public
as $$
declare
  o public.statements;
  v_child bigint;
begin
  select * into o from public.statements where id = p_original;
  if o.id is null or o.submitted_by <> p_me then
    raise exception using errcode = 'P0001', message = 'Only your own rejected statements can be fixed and resent.';
  end if;
  if o.status <> 'rejected' then
    raise exception using errcode = 'P0001', message = 'Only your own rejected statements can be fixed and resent.';
  end if;
  select entry_no into v_child from public.statements where resubmission_of = p_original;
  if v_child is not null then
    raise exception using errcode = 'P0001',
      message = format('This statement was already resent as #%s. Open that one instead.', v_child);
  end if;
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
    raise exception using errcode = 'P0001', message = 'Please choose the week-ending Saturday.';
  end if;
  if extract(isodow from v_week) <> 6 then
    raise exception using errcode = 'P0001', message = 'The week must end on a Saturday.';
  end if;
  if v_week > public.upcoming_saturday() then
    raise exception using errcode = 'P0001', message = 'You can''t enter a week that hasn''t started yet.';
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


revoke all on function public.check_resubmission(uuid, uuid) from public, anon, authenticated;
