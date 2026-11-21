-- 0003 – Triggers (wage maths, totals, immutability) and RPC functions.
-- Business-rule failures use errcode P0001 with a plain-English message that
-- the app shows to the user as-is.

-- ================================================================ triggers

-- Per-line wage maths from the parent's snapshot rates.
create or replace function public.tg_line_compute()
returns trigger
language plpgsql
as $$
declare
  s public.statements;
  v_days int;
begin
  select * into s from public.statements where id = new.statement_id;
  if s.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'This statement is final and can''t be changed.';
  end if;

  v_days := new.mon::int + new.tue::int + new.wed::int + new.thu::int + new.fri::int + new.sat::int;
  if new.grass_days > v_days then
    raise exception using errcode = 'P0001',
      message = format('%s: grass-cutting days (%s) can''t be more than attendance days (%s).',
                       new.labourer_name, new.grass_days, v_days);
  end if;

  new.basic     := v_days * s.basic_rate;
  new.allowance := new.grass_days * s.grass_rate;
  new.gross     := new.basic + new.allowance;
  if new.deduction > new.gross then
    raise exception using errcode = 'P0001',
      message = format('%s: deduction (₹%s) can''t be more than their earnings (₹%s).',
                       new.labourer_name, new.deduction, new.gross);
  end if;
  new.net := new.gross - new.deduction;
  return new;
end
$$;

create trigger statement_lines_compute
  before insert or update on public.statement_lines
  for each row execute function public.tg_line_compute();

-- Roll line totals up to the statement.
create or replace function public.tg_line_rollup()
returns trigger
language plpgsql
as $$
declare
  v_id uuid := coalesce(new.statement_id, old.statement_id);
begin
  update public.statements s set
    labourer_count   = t.cnt,
    total_days       = t.days,
    total_grass_days = t.grass,
    total_basic      = t.basic,
    total_allowance  = t.allowance,
    total_deduction  = t.deduction,
    total_net        = t.net
  from (
    select count(*)::int                    as cnt,
           coalesce(sum(days), 0)::int       as days,
           coalesce(sum(grass_days), 0)::int as grass,
           coalesce(sum(basic), 0)::int      as basic,
           coalesce(sum(allowance), 0)::int  as allowance,
           coalesce(sum(deduction), 0)::int  as deduction,
           coalesce(sum(net), 0)::int        as net
    from public.statement_lines where statement_id = v_id
  ) t
  where s.id = v_id;
  return null;
end
$$;

create trigger statement_lines_rollup
  after insert or update or delete on public.statement_lines
  for each row execute function public.tg_line_rollup();

-- Lines of a reviewed statement can't be deleted either.
create or replace function public.tg_line_guard_delete()
returns trigger
language plpgsql
as $$
begin
  if exists (select 1 from public.statements where id = old.statement_id and status <> 'pending') then
    raise exception using errcode = 'P0001', message = 'This statement is final and can''t be changed.';
  end if;
  return old;
end
$$;

create trigger statement_lines_guard_delete
  before delete on public.statement_lines
  for each row execute function public.tg_line_guard_delete();

-- Approved / rejected statements are final, for every role.
create or replace function public.tg_statement_immutable()
returns trigger
language plpgsql
as $$
begin
  if old.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'This statement is final and can''t be changed.';
  end if;
  if tg_op = 'UPDATE' then
    -- Identity and rates are fixed once created.
    if new.road_code <> old.road_code or new.week_ending <> old.week_ending
       or new.section <> old.section or new.submitted_by <> old.submitted_by
       or new.basic_rate <> old.basic_rate or new.grass_rate <> old.grass_rate then
      raise exception using errcode = 'P0001', message = 'This statement''s details can''t be changed.';
    end if;
    return new;
  end if;
  return old;
end
$$;

create trigger statements_immutable
  before update or delete on public.statements
  for each row execute function public.tg_statement_immutable();

-- ================================================================ audit helper
create or replace function public.write_audit(p_action text, p_entity text, p_entity_id text, p_details jsonb)
returns void
language sql security definer set search_path = public
as $$
  insert into public.audit_log (actor, action, entity, entity_id, details)
  values (auth.uid(), p_action, p_entity, p_entity_id, p_details)
$$;

-- ================================================================ RPCs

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
  v_rate    public.wage_rates;
  v_id      uuid;
  v_lines   jsonb;
  v_line    jsonb;
  v_pos     int := 0;
  v_lab     public.labourers;
  v_lab_id  uuid;
  v_days    jsonb;
  v_grass   int;
  v_ded     int;
  v_seen    uuid[] := '{}';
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

  v_lines := p -> 'lines';
  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception using errcode = 'P0001', message = 'Add at least one labourer.';
  end if;
  if jsonb_array_length(v_lines) > 10 then
    raise exception using errcode = 'P0001', message = 'A statement can have at most 10 labourers.';
  end if;

  if nullif(p ->> 'resubmission_of', '') is not null then
    begin
      v_resub := (p ->> 'resubmission_of')::uuid;
    exception when others then
      raise exception using errcode = 'P0001', message = 'The statement being resent was not found.';
    end;
    if not exists (
      select 1 from public.statements
      where id = v_resub and submitted_by = me.id and status = 'rejected'
    ) then
      raise exception using errcode = 'P0001', message = 'Only your own rejected statements can be fixed and resent.';
    end if;
  end if;

  v_rate := public.rate_for(v_week);
  if v_rate.id is null then
    raise exception using errcode = 'P0001', message = 'No wage rate is set for this week. Please contact the DGM.';
  end if;

  begin
    insert into public.statements (road_code, week_ending, section, supervisor_name, submitted_by,
                                   basic_rate, grass_rate, resubmission_of)
    values (v_road, v_week, v_section, me.full_name, me.id,
            v_rate.basic_rate, v_rate.grass_rate, v_resub)
    returning id into v_id;
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = 'A statement for this road, week and section already exists.';
  end;

  for v_line in select value from jsonb_array_elements(v_lines)
  loop
    v_pos := v_pos + 1;
    begin
      v_lab_id := (v_line ->> 'labourer_id')::uuid;
    exception when others then
      v_lab_id := null;
    end;
    select * into v_lab from public.labourers where id = v_lab_id;
    if v_lab.id is null or v_lab.road_code <> v_road then
      raise exception using errcode = 'P0001',
        message = format('Labourer %s is not on the %s list.', v_pos, v_road);
    end if;
    if not v_lab.active then
      raise exception using errcode = 'P0001',
        message = format('%s is marked inactive. Turn them back on in Labourers first.', v_lab.full_name);
    end if;
    if v_lab_id = any (v_seen) then
      raise exception using errcode = 'P0001',
        message = format('%s is added twice.', v_lab.full_name);
    end if;
    v_seen := v_seen || v_lab_id;

    v_days := coalesce(v_line -> 'days', '{}'::jsonb);
    if jsonb_typeof(v_days) <> 'object' then
      raise exception using errcode = 'P0001', message = format('%s: attendance days are missing.', v_lab.full_name);
    end if;

    begin
      v_grass := coalesce((v_line ->> 'grass_days')::int, 0);
      v_ded   := coalesce((v_line ->> 'deduction')::int, 0);
    exception when others then
      raise exception using errcode = 'P0001',
        message = format('%s: grass-cutting days and deduction must be whole numbers.', v_lab.full_name);
    end;
    if v_grass < 0 or v_grass > 6 then
      raise exception using errcode = 'P0001',
        message = format('%s: grass-cutting days must be between 0 and 6.', v_lab.full_name);
    end if;
    if v_ded < 0 then
      raise exception using errcode = 'P0001',
        message = format('%s: deduction can''t be negative.', v_lab.full_name);
    end if;

    -- basic/allowance/gross/net are computed by trigger; nothing from the payload is trusted.
    insert into public.statement_lines (statement_id, position, labourer_id, labourer_name,
                                        mon, tue, wed, thu, fri, sat, grass_days, deduction)
    values (v_id, v_pos, v_lab.id, v_lab.full_name,
            coalesce((v_days ->> 'mon')::boolean, false),
            coalesce((v_days ->> 'tue')::boolean, false),
            coalesce((v_days ->> 'wed')::boolean, false),
            coalesce((v_days ->> 'thu')::boolean, false),
            coalesce((v_days ->> 'fri')::boolean, false),
            coalesce((v_days ->> 'sat')::boolean, false),
            v_grass, v_ded);
  end loop;

  if exists (select 1 from public.statement_lines where statement_id = v_id and days = 0) then
    raise exception using errcode = 'P0001',
      message = 'Every labourer needs at least one attendance day. Remove anyone who did not work.';
  end if;

  perform public.write_audit('statement.submitted', 'statement', v_id::text,
    (select jsonb_build_object('road', road_code, 'week_ending', week_ending, 'section', section,
                               'net', total_net, 'labourers', labourer_count,
                               'resubmission_of', resubmission_of)
     from public.statements where id = v_id));

  return v_id;
end
$$;

create or replace function public.review_statement(p_id uuid, p_decision public.stmt_status, p_note text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  me public.profiles;
  s  public.statements;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'Only the DGM can approve or reject statements.';
  end if;
  me := public.current_profile();

  select * into s from public.statements where id = p_id for update;
  if s.id is null then
    raise exception using errcode = 'P0001', message = 'Statement not found.';
  end if;
  if s.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'This statement has already been reviewed.';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception using errcode = 'P0001', message = 'Choose approve or reject.';
  end if;
  if p_decision = 'rejected' and v_note is null then
    raise exception using errcode = 'P0001', message = 'Please give a reason for rejecting.';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception using errcode = 'P0001', message = 'The note is too long (500 characters max).';
  end if;

  update public.statements set
    status        = p_decision,
    review_note   = v_note,
    reviewed_by   = me.id,
    reviewer_name = me.full_name,
    reviewed_at   = now()
  where id = p_id;

  perform public.write_audit('statement.' || p_decision::text, 'statement', p_id::text,
    jsonb_build_object('road', s.road_code, 'week_ending', s.week_ending, 'section', s.section,
                       'net', s.total_net, 'note', v_note));
end
$$;

create or replace function public.add_wage_rate(p_effective_from date, p_basic int, p_grass int)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'Only the DGM can change wage rates.';
  end if;
  if p_effective_from is null then
    raise exception using errcode = 'P0001', message = 'Please choose the date the new rate starts.';
  end if;
  if p_basic is null or p_basic <= 0 then
    raise exception using errcode = 'P0001', message = 'Basic wage must be more than ₹0.';
  end if;
  if p_grass is null or p_grass < 0 then
    raise exception using errcode = 'P0001', message = 'Grass-cutting allowance can''t be negative.';
  end if;
  begin
    insert into public.wage_rates (effective_from, basic_rate, grass_rate, created_by)
    values (p_effective_from, p_basic, p_grass, auth.uid());
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = 'A rate already starts on that date.';
  end;
  perform public.write_audit('rate.created', 'wage_rate', p_effective_from::text,
    jsonb_build_object('effective_from', p_effective_from, 'basic', p_basic, 'grass', p_grass));
end
$$;

create or replace function public.clear_must_change_pin()
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'Please sign in again.';
  end if;
  update public.profiles set must_change_pin = false where id = auth.uid() and active;
  perform public.write_audit('user.pin_changed', 'user', auth.uid()::text, null);
end
$$;

create or replace function public.dashboard_summary()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_week   date := public.upcoming_saturday();
  v_today  date := public.today_ist();
  v_mstart date := date_trunc('month', v_today)::date;
  v_mend   date := (date_trunc('month', v_today) + interval '1 month')::date;
begin
  if not public.is_active_user() then
    raise exception using errcode = 'P0001', message = 'Your access has been turned off. Please contact the DGM.';
  end if;

  return jsonb_build_object(
    'week_ending', v_week,
    'week_total', (
      select coalesce(sum(total_net), 0) from public.statements
      where week_ending = v_week and status <> 'rejected' and public.can_access_road(road_code)),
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

-- Last week each labourer appeared in (for the Labourers screen).
create or replace view public.labourer_last_seen
with (security_invoker = true)
as
  select l.labourer_id, max(s.week_ending) as last_week
  from public.statement_lines l
  join public.statements s on s.id = l.statement_id
  where s.status <> 'rejected'
  group by l.labourer_id;

-- ================================================================ grants
revoke all on all functions in schema public from anon, authenticated, public;
revoke all on public.labourer_last_seen from anon, authenticated;

grant execute on function public.current_profile()       to authenticated;
grant execute on function public.is_active_user()        to authenticated;
grant execute on function public.is_admin()              to authenticated;
grant execute on function public.can_access_road(text)   to authenticated;
grant execute on function public.today_ist()             to authenticated;
grant execute on function public.upcoming_saturday(date) to authenticated;
grant execute on function public.rate_for(date)          to authenticated;
grant execute on function public.submit_statement(jsonb) to authenticated;
grant execute on function public.review_statement(uuid, public.stmt_status, text) to authenticated;
grant execute on function public.add_wage_rate(date, int, int) to authenticated;
grant execute on function public.clear_must_change_pin() to authenticated;
grant execute on function public.dashboard_summary()     to authenticated;
grant select on public.labourer_last_seen to authenticated;
