-- 0010 (v2.2.3) – The DGM can edit and delete wage plans.
--
-- * Edits change the plan for entries sent AFTER the change only: entries already sent keep the
--   copy of the rates they were sent with (see 0009). The plan's version goes up whenever what is
--   copied into entries changes (name, description, work types, rates), so the review screen can say
--   "Plan changed since submission".
-- * A plan used by any entry can't be deleted (deactivate it instead). The default plan can't be
--   deleted or un-defaulted until another plan is made the default.
-- * Every change is in the audit log with the old and new values.

-- Readable form of a plan for the audit log: {name, description, rates, active, is_default}.
create or replace function public.plan_audit_view(p_plan bigint)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'name', coalesce(nullif(btrim(p.name), ''), public.plan_auto_name(p.id)),
    'description', p.description,
    'rates', (select string_agg(c.name || ' (' || c.code || ') ₹' || c.rate, '; '
                                order by (c.kind = 'basic') desc, c.position, c.id)
              from public.wage_plan_components c where c.plan_id = p.id),
    'active', p.active,
    'is_default', p.is_default)
  from public.wage_plans p where p.id = p_plan
$$;

create or replace function public.update_wage_plan(p_id bigint, p jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  w public.wage_plans;
  v_name text;
  v_desc text;
  v_active boolean;
  v_default boolean;
  v_old_snap jsonb;
  v_new_snap jsonb;
  v_old jsonb;
  v_new jsonb;
  v_o jsonb := '{}';
  v_n jsonb := '{}';
  k text;
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'Only the DGM can change wage plans.';
  end if;
  select * into w from public.wage_plans where id = p_id for update;
  if w.id is null then
    raise exception using errcode = 'P0001', message = 'That wage plan no longer exists.';
  end if;
  -- Keys left out of p keep their current value.
  v_name := case when p ? 'name'
                 then nullif(regexp_replace(btrim(coalesce(p ->> 'name', '')), '\s+', ' ', 'g'), '')
                 else w.name end;
  v_desc := case when p ? 'description' then nullif(btrim(coalesce(p ->> 'description', '')), '')
                 else w.description end;
  v_active := coalesce((p ->> 'active')::boolean, w.active);
  v_default := coalesce((p ->> 'is_default')::boolean, w.is_default);
  if v_name is not null and char_length(v_name) > 80 then
    raise exception using errcode = 'P0001', message = 'Plan name is too long (80 characters max).';
  end if;
  if v_desc is not null and char_length(v_desc) > 500 then
    raise exception using errcode = 'P0001', message = 'Description is too long (500 characters max).';
  end if;
  if v_default and not v_active then
    raise exception using errcode = 'P0001', message = 'The default plan must be active.';
  end if;
  if w.is_default and not v_default then
    raise exception using errcode = 'P0001',
      message = 'This is the default plan. Make another plan the default first.';
  end if;

  v_old_snap := public.plan_snapshot(p_id) - 'version' - 'id';
  v_old := public.plan_audit_view(p_id);

  if v_default and not w.is_default then
    update public.wage_plans set is_default = false where is_default;
  end if;
  update public.wage_plans set
    name = v_name, description = v_desc, active = v_active, is_default = v_default,
    updated_by = auth.uid(), updated_at = now()
  where id = p_id;
  if p ? 'components' then
    perform public.plan_put_components(p_id, p -> 'components');
  end if;

  v_new_snap := public.plan_snapshot(p_id) - 'version' - 'id';
  if v_new_snap is distinct from v_old_snap then
    update public.wage_plans set version = version + 1 where id = p_id;
  end if;

  v_new := public.plan_audit_view(p_id);
  for k in select jsonb_object_keys(v_new) loop
    if v_old -> k is distinct from v_new -> k then
      v_o := v_o || jsonb_build_object(k, v_old -> k);
      v_n := v_n || jsonb_build_object(k, v_new -> k);
    end if;
  end loop;
  if v_n <> '{}'::jsonb then
    perform public.write_audit('plan.updated', 'wage_plan', p_id::text,
      jsonb_build_object('name', v_new ->> 'name', 'old', v_o, 'new', v_n));
  end if;
end
$$;

create or replace function public.delete_wage_plan(p_id bigint)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  w public.wage_plans;
  v_view jsonb;
  v_used bigint;
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'Only the DGM can change wage plans.';
  end if;
  select * into w from public.wage_plans where id = p_id for update;
  if w.id is null then
    raise exception using errcode = 'P0001', message = 'That wage plan no longer exists.';
  end if;
  if w.is_default then
    raise exception using errcode = 'P0001',
      message = 'The default plan can''t be deleted. Make another plan the default first.';
  end if;
  select count(*) into v_used from (
    select id from public.statements where plan_id = p_id
    union select statement_id from public.statement_lines where plan_id = p_id) x;
  if v_used > 0 then
    raise exception using errcode = 'P0001',
      message = format('This plan is used by %s entr%s, so it can''t be deleted. Deactivate it instead.',
                       v_used, case when v_used = 1 then 'y' else 'ies' end);
  end if;
  v_view := public.plan_audit_view(p_id);
  delete from public.wage_plans where id = p_id;
  perform public.write_audit('plan.deleted', 'wage_plan', p_id::text,
    jsonb_build_object('name', v_view ->> 'name', 'old', v_view));
end
$$;

-- list_wage_plans: also say how many entries use each plan (DGM only).
create or replace function public.list_wage_plans()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_admin boolean := public.is_admin();
begin
  if not public.is_active_user() then
    raise exception using errcode = 'P0001', message = 'Your access has been turned off. Please contact the DGM.';
  end if;
  return coalesce((
    select jsonb_agg(public.plan_snapshot(p.id) || jsonb_build_object(
             'custom_name', p.name, 'auto_name', public.plan_auto_name(p.id),
             'active', p.active, 'is_default', p.is_default, 'updated_at', p.updated_at,
             'used', case when v_admin then (
                       select count(*) from (
                         select id from public.statements where plan_id = p.id
                         union select statement_id from public.statement_lines where plan_id = p.id) x) > 0 end,
             'used_count', case when v_admin then (
                       select count(*) from (
                         select id from public.statements where plan_id = p.id
                         union select statement_id from public.statement_lines where plan_id = p.id) x) end)
           order by p.is_default desc, p.active desc, p.created_at)
    from public.wage_plans p
    where p.active or v_admin), '[]'::jsonb);
end
$$;

revoke all on function public.plan_audit_view(bigint), public.update_wage_plan(bigint, jsonb),
  public.delete_wage_plan(bigint) from public, anon, authenticated;
grant execute on function public.update_wage_plan(bigint, jsonb), public.delete_wage_plan(bigint) to authenticated;
grant execute on function public.default_plan_id() to authenticated;
