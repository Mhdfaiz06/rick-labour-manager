-- 0015 (v2.2.9) – Extra work outside the wage plan.
--
-- * Each labourer line can have extra items: [{name, description, qty?, amount}] (name, description and
--   a whole-rupee amount are required; quantity / days is optional and only informative).
-- * They are added to the labourer's gross (statement_lines.extra) and the entry (statements.total_extra),
--   and listed in the wage breakdown as separate 'extra' lines. The database checks and adds them up.

alter table public.statement_lines
  add column extras jsonb not null default '[]'::jsonb,
  add column extra  int   not null default 0;
alter table public.statements
  add column total_extra int not null default 0;

-- ---------------------------------------------------------------- wage maths with extras
drop function if exists public.line_compute(jsonb, int, jsonb, int, text);
create or replace function public.line_compute(
  p_snapshot jsonb, p_days int, p_work jsonb, p_extras jsonb, p_deduction int, p_name text)
returns jsonb
language plpgsql immutable
as $$
declare
  c jsonb;
  e jsonb;
  k text;
  v_qty int;
  v_basic int := 0;
  v_allow int := 0;
  v_extra int := 0;
  v_grass int := 0;
  v_gross int;
  v_bd jsonb := '[]'::jsonb;
  v_work jsonb := coalesce(p_work, '{}'::jsonb);
  v_extras jsonb := coalesce(p_extras, '[]'::jsonb);
  v_has_basic boolean := false;
  v_ename text;
  v_edesc text;
  v_eamt int;
  v_eqty numeric;
begin
  if p_snapshot is null or jsonb_typeof(p_snapshot -> 'components') <> 'array' then
    raise exception using errcode = 'P0001', message = format('%s: no wage plan.', p_name);
  end if;
  if jsonb_typeof(v_work) <> 'object' then
    raise exception using errcode = 'P0001', message = format('%s: work days are missing.', p_name);
  end if;
  for k in select jsonb_object_keys(v_work) loop
    if not exists (select 1 from jsonb_array_elements(p_snapshot -> 'components') x
                   where x ->> 'code' = k and x ->> 'kind' = 'work') then
      raise exception using errcode = 'P0001',
        message = format('%s: "%s" is not part of the wage plan %s.', p_name, k, p_snapshot ->> 'name');
    end if;
  end loop;

  for c in select value from jsonb_array_elements(p_snapshot -> 'components') loop
    if c ->> 'kind' = 'basic' then
      v_has_basic := true;
      v_basic := p_days * (c ->> 'rate')::int;
      v_bd := v_bd || jsonb_build_object('kind', 'basic', 'code', c ->> 'code', 'name', c ->> 'name',
                                         'qty', p_days, 'rate', (c ->> 'rate')::int, 'amount', v_basic);
    else
      begin
        v_qty := coalesce((v_work ->> (c ->> 'code'))::int, 0);
      exception when others then
        raise exception using errcode = 'P0001',
          message = format('%s: %s days must be a whole number.', p_name, lower(c ->> 'name'));
      end;
      if v_qty < 0 then
        raise exception using errcode = 'P0001',
          message = format('%s: %s days can''t be negative.', p_name, lower(c ->> 'name'));
      end if;
      if v_qty > p_days then
        raise exception using errcode = 'P0001',
          message = format('%s: %s days (%s) can''t be more than attendance days (%s).',
                           p_name, lower(c ->> 'name'), v_qty, p_days);
      end if;
      if v_qty > 0 then
        v_allow := v_allow + v_qty * (c ->> 'rate')::int;
        v_bd := v_bd || jsonb_build_object('kind', 'work', 'code', c ->> 'code', 'name', c ->> 'name',
                                           'qty', v_qty, 'rate', (c ->> 'rate')::int,
                                           'amount', v_qty * (c ->> 'rate')::int);
      end if;
      if c ->> 'code' = 'GC' then
        v_grass := v_qty;
      end if;
    end if;
  end loop;
  if not v_has_basic then
    raise exception using errcode = 'P0001', message = format('%s: the wage plan has no basic wage.', p_name);
  end if;

  -- Extra work outside the plan.
  if jsonb_typeof(v_extras) <> 'array' then
    raise exception using errcode = 'P0001', message = format('%s: extra work is not readable.', p_name);
  end if;
  if jsonb_array_length(v_extras) > 10 then
    raise exception using errcode = 'P0001', message = format('%s: at most 10 extra work items.', p_name);
  end if;
  for e in select value from jsonb_array_elements(v_extras) loop
    v_ename := regexp_replace(btrim(coalesce(e ->> 'name', '')), '\s+', ' ', 'g');
    v_edesc := btrim(coalesce(e ->> 'description', ''));
    if char_length(v_ename) not between 1 and 60 then
      raise exception using errcode = 'P0001',
        message = format('%s: each extra work needs a name (up to 60 letters).', p_name);
    end if;
    if char_length(v_edesc) not between 1 and 200 then
      raise exception using errcode = 'P0001',
        message = format('%s: extra work "%s" needs a short description (up to 200 letters).', p_name, v_ename);
    end if;
    begin
      v_eamt := (e ->> 'amount')::int;
      v_eqty := nullif(e ->> 'qty', '')::numeric;
    exception when others then
      raise exception using errcode = 'P0001',
        message = format('%s: extra work "%s": amount must be whole rupees and quantity a number.', p_name, v_ename);
    end;
    if v_eamt is null or v_eamt < 1 or v_eamt > 100000 then
      raise exception using errcode = 'P0001',
        message = format('%s: extra work "%s": enter an amount between ₹1 and ₹1,00,000.', p_name, v_ename);
    end if;
    if v_eqty is not null and (v_eqty < 0 or v_eqty > 999) then
      raise exception using errcode = 'P0001',
        message = format('%s: extra work "%s": quantity must be between 0 and 999.', p_name, v_ename);
    end if;
    v_extra := v_extra + v_eamt;
    v_bd := v_bd || jsonb_build_object('kind', 'extra', 'name', v_ename, 'description', v_edesc,
                                       'qty', v_eqty, 'amount', v_eamt);
  end loop;

  v_gross := v_basic + v_allow + v_extra;
  if p_deduction > v_gross then
    raise exception using errcode = 'P0001',
      message = format('%s: deduction (₹%s) can''t be more than their earnings (₹%s).', p_name, p_deduction, v_gross);
  end if;
  return jsonb_build_object('basic', v_basic, 'allowance', v_allow, 'extra', v_extra, 'gross', v_gross,
                            'net', v_gross - p_deduction, 'grass_days', v_grass, 'breakdown', v_bd);
end
$$;

create or replace function public.tg_line_compute()
returns trigger
language plpgsql
as $$
declare
  s public.statements;
  v_days int;
  r jsonb;
begin
  select * into s from public.statements where id = new.statement_id;
  if s.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'This statement is final and can''t be changed.';
  end if;
  new.plan_snapshot := coalesce(new.plan_snapshot, s.plan_snapshot);
  new.plan_id := coalesce(new.plan_id, (new.plan_snapshot ->> 'id')::bigint);
  v_days := new.mon::int + new.tue::int + new.wed::int + new.thu::int + new.fri::int + new.sat::int;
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
    total_extra      = t.extra,
    total_deduction  = t.deduction,
    total_net        = t.net
  from (
    select count(*)::int                    as cnt,
           coalesce(sum(days), 0)::int       as days,
           coalesce(sum(grass_days), 0)::int as grass,
           coalesce(sum(basic), 0)::int      as basic,
           coalesce(sum(allowance), 0)::int  as allowance,
           coalesce(sum(extra), 0)::int      as extra,
           coalesce(sum(deduction), 0)::int  as deduction,
           coalesce(sum(net), 0)::int        as net
    from public.statement_lines where statement_id = v_id
  ) t
  where s.id = v_id;
  return null;
end
$$;

-- ---------------------------------------------------------------- sending / editing keep the extras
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
                                        mon, tue, wed, thu, fri, sat, deduction,
                                        plan_id, plan_snapshot, plan_overridden, work, extras)
    values (p_id, v_pos, v_lab.id, v_lab.full_name,
            coalesce((v_days ->> 'mon')::boolean, false),
            coalesce((v_days ->> 'tue')::boolean, false),
            coalesce((v_days ->> 'wed')::boolean, false),
            coalesce((v_days ->> 'thu')::boolean, false),
            coalesce((v_days ->> 'fri')::boolean, false),
            coalesce((v_days ->> 'sat')::boolean, false),
            v_ded, v_plan, v_snap, v_plan <> p_entry_plan, v_work,
            coalesce(nullif(v_line -> 'extras', 'null'::jsonb), '[]'::jsonb));
  end loop;

  if exists (select 1 from public.statement_lines where statement_id = p_id and days = 0) then
    raise exception using errcode = 'P0001',
      message = 'Every labourer needs at least one attendance day. Remove anyone who did not work.';
  end if;
end
$$;

-- ---------------------------------------------------------------- edit history mentions extras
create or replace function public.line_words(l jsonb)
returns jsonb
language sql immutable
as $$
  select jsonb_build_object(
    'days', coalesce(nullif(concat_ws(' ',
              case when (l ->> 'mon')::boolean then 'Mon' end, case when (l ->> 'tue')::boolean then 'Tue' end,
              case when (l ->> 'wed')::boolean then 'Wed' end, case when (l ->> 'thu')::boolean then 'Thu' end,
              case when (l ->> 'fri')::boolean then 'Fri' end, case when (l ->> 'sat')::boolean then 'Sat' end), ''), 'none'),
    'work', coalesce((select string_agg(b ->> 'code' || ' ' || (b ->> 'qty'), ', ' order by ord)
                      from jsonb_array_elements(l -> 'breakdown') with ordinality as x(b, ord)
                      where b ->> 'kind' = 'work'), 'none'),
    'deduction', '₹' || (l ->> 'deduction'),
    'plan', l -> 'plan_snapshot' ->> 'name',
    'extra', coalesce((select string_agg((e ->> 'name') || ' ₹' || (e ->> 'amount'), ', ' order by ord)
                       from jsonb_array_elements(coalesce(l -> 'extras', '[]'::jsonb)) with ordinality as x(e, ord)), 'none'),
    'net', '₹' || (l ->> 'net'))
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
      out := out || jsonb_build_object('what', replace(replace(k, '_code', ''), '_', ' '), 'old', a ->> k, 'new', b ->> k);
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

revoke all on function public.line_compute(jsonb, int, jsonb, jsonb, int, text) from public, anon;
grant execute on function public.line_compute(jsonb, int, jsonb, jsonb, int, text) to authenticated, service_role;
