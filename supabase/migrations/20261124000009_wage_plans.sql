-- 0009 (v2.2.2) – Wage plans (several, selectable) with a copy (snapshot) of the plan kept on every entry.
--
-- * A plan has a Basic wage (BW, always there) and work types such as Grass cutting (GC),
--   each with a rate per day. Name is optional (auto name like "BW:850; GC:150").
-- * One plan can be the Default. Only active plans are shown to supervisors and can be used.
-- * On send, the entry stores a copy of its plan; each labourer line stores a copy of the plan
--   used for them (the entry's plan, or an override). Wages are always worked out from these
--   copies, never from the live plan, so later plan edits never change sent entries.
-- * Pay per labourer = BW rate × days present + Σ (work rate × work days), each work's days
--   ≤ days present; minus deduction. The database calculates everything (trigger).
-- * The dated wage_rates table is kept as read-only history. Each distinct old rate becomes a plan
--   named from its rates: the one in force today is the active Default, older ones are inactive
--   plans. Existing entries get a matching copy (and link) so they read the same as before.

-- ================================================================ tables
create table public.wage_plans (
  id          bigint generated always as identity primary key,
  name        text check (name is null or char_length(btrim(name)) between 1 and 80),
  description text check (description is null or char_length(description) <= 500),
  active      boolean not null default true,
  is_default  boolean not null default false,
  version     int not null default 1,
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now(),
  constraint wage_plans_default_is_active check (not is_default or active)
);
create unique index wage_plans_one_default on public.wage_plans ((true)) where is_default;

create table public.wage_plan_components (
  id       bigint generated always as identity primary key,
  plan_id  bigint not null references public.wage_plans (id) on delete cascade,
  kind     text not null check (kind in ('basic', 'work')),
  code     text not null check (code ~ '^[A-Z][A-Z0-9]{0,5}$'),
  name     text not null check (char_length(btrim(name)) between 1 and 40),
  rate     int  not null check (rate between 0 and 100000),
  position smallint not null default 0,
  constraint wage_plan_components_basic_rate check (kind <> 'basic' or rate > 0),
  constraint wage_plan_components_code_uq unique (plan_id, code)
);
create unique index wage_plan_components_one_basic on public.wage_plan_components (plan_id) where kind = 'basic';

alter table public.statements
  add column plan_id       bigint references public.wage_plans (id),
  add column plan_snapshot jsonb;
alter table public.statement_lines
  add column plan_id        bigint references public.wage_plans (id),
  add column plan_snapshot  jsonb,
  add column plan_overridden boolean not null default false,
  add column work           jsonb not null default '{}'::jsonb,
  add column breakdown      jsonb not null default '[]'::jsonb;
create index statements_plan_idx on public.statements (plan_id);
create index statement_lines_plan_idx on public.statement_lines (plan_id);

-- ================================================================ plan helpers
create or replace function public.plan_auto_name(p_plan bigint)
returns text
language sql stable security definer set search_path = public
as $$
  select string_agg(code || ':' || rate, '; ' order by (kind = 'basic') desc, position, id)
  from public.wage_plan_components where plan_id = p_plan
$$;

-- The copy of a plan that is stored with an entry / labourer line.
create or replace function public.plan_snapshot(p_plan bigint)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id,
    'version', p.version,
    'name', coalesce(nullif(btrim(p.name), ''), public.plan_auto_name(p.id)),
    'description', p.description,
    'components', coalesce((
      select jsonb_agg(jsonb_build_object('kind', c.kind, 'code', c.code, 'name', c.name, 'rate', c.rate)
                       order by (c.kind = 'basic') desc, c.position, c.id)
      from public.wage_plan_components c where c.plan_id = p.id), '[]'::jsonb))
  from public.wage_plans p where p.id = p_plan
$$;

create or replace function public.default_plan_id()
returns bigint
language sql stable security definer set search_path = public
as $$
  select id from public.wage_plans where is_default and active
$$;

-- ================================================================ wage maths (from a plan copy)
-- Returns {basic, allowance, gross, net, grass_days, breakdown}. Raises plain-English errors.
-- allowance = everything above the basic wage (all work types).
create or replace function public.line_compute(
  p_snapshot jsonb, p_days int, p_work jsonb, p_deduction int, p_name text)
returns jsonb
language plpgsql immutable
as $$
declare
  c jsonb;
  k text;
  v_qty int;
  v_basic int := 0;
  v_allow int := 0;
  v_grass int := 0;
  v_gross int;
  v_bd jsonb := '[]'::jsonb;
  v_work jsonb := coalesce(p_work, '{}'::jsonb);
  v_has_basic boolean := false;
begin
  if p_snapshot is null or jsonb_typeof(p_snapshot -> 'components') <> 'array' then
    raise exception using errcode = 'P0001', message = format('%s: no wage plan.', p_name);
  end if;
  if jsonb_typeof(v_work) <> 'object' then
    raise exception using errcode = 'P0001', message = format('%s: work days are missing.', p_name);
  end if;
  -- Every work entry must belong to the plan.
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

  v_gross := v_basic + v_allow;
  if p_deduction > v_gross then
    raise exception using errcode = 'P0001',
      message = format('%s: deduction (₹%s) can''t be more than their earnings (₹%s).', p_name, p_deduction, v_gross);
  end if;
  return jsonb_build_object('basic', v_basic, 'allowance', v_allow, 'gross', v_gross,
                            'net', v_gross - p_deduction, 'grass_days', v_grass, 'breakdown', v_bd);
end
$$;

-- Per-line wage maths from the line's plan copy (or the entry's, for old rows).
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
  r := public.line_compute(new.plan_snapshot, v_days, new.work, new.deduction, new.labourer_name);
  new.basic      := (r ->> 'basic')::int;
  new.allowance  := (r ->> 'allowance')::int;
  new.gross      := (r ->> 'gross')::int;
  new.net        := (r ->> 'net')::int;
  new.grass_days := (r ->> 'grass_days')::int;
  new.breakdown  := r -> 'breakdown';
  return new;
end
$$;

-- ================================================================ old wage rates become plans
-- Plan with exactly these basic / grass rates (made by this migration), or null.
create or replace function public.plan_for_rates(p_bw int, p_gc int)
returns bigint
language sql stable security definer set search_path = public
as $$
  select p.id from public.wage_plans p
  where (select rate from public.wage_plan_components where plan_id = p.id and code = 'BW' and kind = 'basic') = p_bw
    and (select rate from public.wage_plan_components where plan_id = p.id and code = 'GC') = p_gc
    and (select count(*) from public.wage_plan_components where plan_id = p.id) = 2
  order by p.id
  limit 1
$$;

do $$
declare
  v_rate public.wage_rates;
  v_now  public.wage_rates := public.rate_for(public.today_ist());
  v_plan bigint;
begin
  if v_now.id is null then
    select * into v_now from public.wage_rates order by effective_from desc limit 1;
  end if;
  for v_rate in select * from public.wage_rates order by effective_from loop
    if public.plan_for_rates(v_rate.basic_rate, v_rate.grass_rate) is null then
      insert into public.wage_plans (name, description, active, is_default, created_by)
      values (null, 'Created from the wage rate that started on ' || to_char(v_rate.effective_from, 'DD Mon YYYY') || '.',
              false, false, null)
      returning id into v_plan;
      insert into public.wage_plan_components (plan_id, kind, code, name, rate, position) values
        (v_plan, 'basic', 'BW', 'Basic wage', v_rate.basic_rate, 0),
        (v_plan, 'work', 'GC', 'Grass cutting', v_rate.grass_rate, 1);
    end if;
  end loop;
  -- The rate in force today is the active Default.
  if v_now.id is not null then
    update public.wage_plans set active = true, is_default = true
    where id = public.plan_for_rates(v_now.basic_rate, v_now.grass_rate);
  end if;
end $$;

-- Existing entries: a plan copy built from the rates they were sent with (money unchanged),
-- linked to the plan made from those rates.
alter table public.statements disable trigger user;
alter table public.statement_lines disable trigger user;

update public.statements s set
  plan_id = public.plan_for_rates(s.basic_rate, s.grass_rate),
  plan_snapshot = jsonb_build_object(
    'id', public.plan_for_rates(s.basic_rate, s.grass_rate),
    'version', 1,
    'name', 'BW:' || s.basic_rate || '; GC:' || s.grass_rate,
    'description', null,
    'components', jsonb_build_array(
      jsonb_build_object('kind', 'basic', 'code', 'BW', 'name', 'Basic wage', 'rate', s.basic_rate),
      jsonb_build_object('kind', 'work', 'code', 'GC', 'name', 'Grass cutting', 'rate', s.grass_rate)))
where s.plan_snapshot is null;

update public.statement_lines l set
  plan_id = s.plan_id,
  plan_snapshot = s.plan_snapshot,
  work = case when l.grass_days > 0 then jsonb_build_object('GC', l.grass_days) else '{}'::jsonb end,
  breakdown = public.line_compute(s.plan_snapshot, l.days,
                case when l.grass_days > 0 then jsonb_build_object('GC', l.grass_days) else '{}'::jsonb end,
                l.deduction, l.labourer_name) -> 'breakdown'
from public.statements s
where s.id = l.statement_id and l.plan_snapshot is null;

alter table public.statements enable trigger user;
alter table public.statement_lines enable trigger user;

-- ================================================================ RLS
alter table public.wage_plans enable row level security;
alter table public.wage_plan_components enable row level security;

create policy wage_plans_select on public.wage_plans
  for select to authenticated
  using (public.is_active_user() and (active or public.is_admin()));
create policy wage_plan_components_select on public.wage_plan_components
  for select to authenticated
  using (exists (select 1 from public.wage_plans p where p.id = plan_id));

revoke all on public.wage_plans, public.wage_plan_components from anon, authenticated;
grant select on public.wage_plans, public.wage_plan_components to authenticated;
grant all on public.wage_plans, public.wage_plan_components to service_role;

-- ================================================================ RPCs
-- Plans for the app: the DGM sees all, others only active ones.
create or replace function public.list_wage_plans()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_active_user() then
    raise exception using errcode = 'P0001', message = 'Your access has been turned off. Please contact the DGM.';
  end if;
  return coalesce((
    select jsonb_agg(public.plan_snapshot(p.id) || jsonb_build_object(
             'custom_name', p.name, 'auto_name', public.plan_auto_name(p.id),
             'active', p.active, 'is_default', p.is_default, 'updated_at', p.updated_at,
             'used', case when public.is_admin() then
                       exists (select 1 from public.statements s where s.plan_id = p.id)
                       or exists (select 1 from public.statement_lines l where l.plan_id = p.id) end)
           order by p.is_default desc, p.active desc, p.created_at)
    from public.wage_plans p
    where p.active or public.is_admin()), '[]'::jsonb);
end
$$;

-- Checks and writes a plan's components from JSON: [{kind, code, name, rate}].
create or replace function public.plan_put_components(p_plan bigint, p_components jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  c jsonb;
  v_pos int := 0;
  v_codes text[] := '{}';
  v_basic int := 0;
  v_code text;
  v_name text;
  v_rate int;
  v_kind text;
begin
  if p_components is null or jsonb_typeof(p_components) <> 'array' or jsonb_array_length(p_components) = 0 then
    raise exception using errcode = 'P0001', message = 'A wage plan needs a basic wage.';
  end if;
  if jsonb_array_length(p_components) > 12 then
    raise exception using errcode = 'P0001', message = 'A wage plan can have at most 12 work types.';
  end if;
  delete from public.wage_plan_components where plan_id = p_plan;
  for c in select value from jsonb_array_elements(p_components) loop
    v_kind := coalesce(c ->> 'kind', 'work');
    v_code := upper(btrim(coalesce(c ->> 'code', '')));
    v_name := regexp_replace(btrim(coalesce(c ->> 'name', '')), '\s+', ' ', 'g');
    begin
      v_rate := (c ->> 'rate')::int;
    exception when others then
      v_rate := null;
    end;
    if v_kind not in ('basic', 'work') then
      raise exception using errcode = 'P0001', message = 'Unknown kind of work.';
    end if;
    if v_kind = 'basic' then
      v_basic := v_basic + 1;
    end if;
    if char_length(v_name) not between 1 and 40 then
      raise exception using errcode = 'P0001', message = 'Each work type needs a name (up to 40 letters).';
    end if;
    if v_code !~ '^[A-Z][A-Z0-9]{0,5}$' then
      raise exception using errcode = 'P0001',
        message = format('%s: the short code must be 1–6 capital letters or numbers, starting with a letter.', v_name);
    end if;
    if v_code = any (v_codes) then
      raise exception using errcode = 'P0001', message = format('The short code %s is used twice.', v_code);
    end if;
    v_codes := v_codes || v_code;
    if v_rate is null or v_rate < 0 or v_rate > 100000 then
      raise exception using errcode = 'P0001', message = format('%s: enter a rate between ₹0 and ₹1,00,000.', v_name);
    end if;
    if v_kind = 'basic' and v_rate <= 0 then
      raise exception using errcode = 'P0001', message = 'Basic wage must be more than ₹0.';
    end if;
    insert into public.wage_plan_components (plan_id, kind, code, name, rate, position)
    values (p_plan, v_kind, v_code, v_name, v_rate, v_pos);
    v_pos := v_pos + 1;
  end loop;
  if v_basic <> 1 then
    raise exception using errcode = 'P0001', message = 'A wage plan needs exactly one basic wage.';
  end if;
end
$$;

-- Create a plan (DGM). p: {name?, description?, active, is_default, components:[...]}.
create or replace function public.create_wage_plan(p jsonb)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_id bigint;
  v_name text := nullif(regexp_replace(btrim(coalesce(p ->> 'name', '')), '\s+', ' ', 'g'), '');
  v_desc text := nullif(btrim(coalesce(p ->> 'description', '')), '');
  v_active boolean := coalesce((p ->> 'active')::boolean, true);
  v_default boolean := coalesce((p ->> 'is_default')::boolean, false);
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'Only the DGM can change wage plans.';
  end if;
  if v_name is not null and char_length(v_name) > 80 then
    raise exception using errcode = 'P0001', message = 'Plan name is too long (80 characters max).';
  end if;
  if v_desc is not null and char_length(v_desc) > 500 then
    raise exception using errcode = 'P0001', message = 'Description is too long (500 characters max).';
  end if;
  if v_default and not v_active then
    raise exception using errcode = 'P0001', message = 'The default plan must be active.';
  end if;
  if v_default then
    update public.wage_plans set is_default = false where is_default;
  end if;
  insert into public.wage_plans (name, description, active, is_default, created_by, updated_by)
  values (v_name, v_desc, v_active, v_default, auth.uid(), auth.uid())
  returning id into v_id;
  perform public.plan_put_components(v_id, p -> 'components');
  perform public.write_audit('plan.created', 'wage_plan', v_id::text, public.plan_snapshot(v_id)
    || jsonb_build_object('active', v_active, 'is_default', v_default));
  return v_id;
end
$$;

-- Dated rates are replaced by plans (kept only as history).
create or replace function public.add_wage_rate(p_effective_from date, p_basic int, p_grass int)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  raise exception using errcode = 'P0001', message = 'Wage rates are now set in wage plans (More → Wage plans).';
end
$$;

-- ================================================================ send a statement (now with plans)
-- Inserts the lines of statement p_id. Each line may override the entry's plan.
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
                                        plan_id, plan_snapshot, plan_overridden, work)
    values (p_id, v_pos, v_lab.id, v_lab.full_name,
            coalesce((v_days ->> 'mon')::boolean, false),
            coalesce((v_days ->> 'tue')::boolean, false),
            coalesce((v_days ->> 'wed')::boolean, false),
            coalesce((v_days ->> 'thu')::boolean, false),
            coalesce((v_days ->> 'fri')::boolean, false),
            coalesce((v_days ->> 'sat')::boolean, false),
            v_ded, v_plan, v_snap, v_plan <> p_entry_plan, v_work);
  end loop;

  if exists (select 1 from public.statement_lines where statement_id = p_id and days = 0) then
    raise exception using errcode = 'P0001',
      message = 'Every labourer needs at least one attendance day. Remove anyone who did not work.';
  end if;
end
$$;

-- The entry's plan: the chosen one (must be active), or the default.
create or replace function public.entry_plan(p jsonb)
returns bigint
language plpgsql stable security definer set search_path = public
as $$
declare
  v_plan bigint;
begin
  begin
    v_plan := nullif(p ->> 'plan_id', '')::bigint;
  exception when others then
    v_plan := null;
  end;
  if v_plan is null then
    v_plan := public.default_plan_id();
    if v_plan is null then
      raise exception using errcode = 'P0001', message = 'Please choose a wage plan.';
    end if;
  elsif not exists (select 1 from public.wage_plans where id = v_plan and active) then
    raise exception using errcode = 'P0001', message = 'That wage plan is not available any more. Choose another.';
  end if;
  return v_plan;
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
    if not exists (
      select 1 from public.statements
      where id = v_resub and submitted_by = me.id and status = 'rejected'
    ) then
      raise exception using errcode = 'P0001', message = 'Only your own rejected statements can be fixed and resent.';
    end if;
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

-- ================================================================ developer data browser
create or replace function public.dev_tables()
returns text[]
language sql immutable
as $$
  select array['roads','profiles','wage_plans','wage_plan_components','wage_rates','labourers',
               'statements','statement_lines','audit_log']
$$;

create or replace function public.dev_readonly_table(p_table text)
returns text
language sql immutable
as $$
  select case p_table
    when 'audit_log' then 'The audit log can''t be changed.'
    when 'profiles'  then 'Users are changed on the Users page (it keeps logins in step).'
    when 'wage_plans' then 'Wage plans are changed on More → Wage plans (keeps the log and copies right).'
    when 'wage_plan_components' then 'Wage plans are changed on More → Wage plans (keeps the log and copies right).'
    when 'wage_rates' then 'Old wage rates are kept as history only.'
    when 'statements' then 'Entries are changed in the app. Delete them on the Entries tab.'
    when 'statement_lines' then 'Entries are changed in the app. Delete them on the Entries tab.'
  end
$$;

create or replace function public.dev_fk_options(p_table text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_label text;
  v_out jsonb;
begin
  perform public.dev_check_table(p_table);
  v_label := case p_table
    when 'roads'      then $l$code || ' – ' || name$l$
    when 'profiles'   then $l$full_name || ' (' || role || ')'$l$
    when 'labourers'  then $l$full_name || ' · ' || road_code$l$
    when 'statements' then $l$'#' || entry_no || ' · ' || road_code || ' · ' || week_ending || ' · ' || section || ' · ' || status$l$
    when 'wage_rates' then $l$'from ' || effective_from || ': ₹' || basic_rate || ' + ₹' || grass_rate$l$
    when 'wage_plans' then $l$coalesce(name, public.plan_auto_name(id))$l$
    else format('%I::text', public.dev_pk(p_table))
  end;
  execute format('select coalesce(jsonb_agg(jsonb_build_object(''value'', %1$I::text, ''label'', %2$s) order by %2$s), ''[]''::jsonb)
                  from (select * from public.%3$I limit 2000) x',
                 public.dev_pk(p_table), v_label, p_table)
  into v_out;
  return v_out;
end
$$;

-- ================================================================ grants
revoke all on function
  public.plan_auto_name(bigint), public.plan_snapshot(bigint), public.default_plan_id(),
  public.line_compute(jsonb, int, jsonb, int, text), public.list_wage_plans(),
  public.plan_put_components(bigint, jsonb), public.create_wage_plan(jsonb),
  public.put_statement_lines(uuid, text, jsonb, bigint), public.entry_plan(jsonb), public.plan_for_rates(int, int)
from public, anon, authenticated;
grant execute on function public.list_wage_plans() to authenticated;
grant execute on function public.create_wage_plan(jsonb) to authenticated;
grant execute on function public.add_wage_rate(date, int, int) to authenticated;
grant execute on function public.line_compute(jsonb, int, jsonb, int, text) to authenticated, service_role;
