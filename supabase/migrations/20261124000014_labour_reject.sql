-- 0014 (v2.2.8) – The DGM can reject individual labourers of an entry.
--
-- * review_statement(..., p_rejected): approving with some labourers rejected (each with a reason)
--   sets the entry to 'labour_rejected'. Not all of them: then the whole entry must be rejected.
-- * The supervisor fixes it with "Edit & resend": a revision linked to it (resubmission_of).
--   When a revision is APPROVED, every labour-rejected entry it revises (up the chain) becomes
--   'superseded'. If the revision is rejected, the original stays 'labour_rejected'.
-- * Money: only 'approved' entries count (labour-rejected pay nothing until their revision is
--   approved; superseded never count), so an original and its revision can't both be paid.
-- * One live entry per road / week / section: pending and approved entries hold the slot (unique
--   index); a labour-rejected entry also holds it, except for its own revisions (trigger).

-- ---------------------------------------------------------------- lines
alter table public.statement_lines
  add column rejected      boolean not null default false,
  add column reject_reason text,
  add constraint lines_reject_needs_reason
    check (not rejected or char_length(btrim(coalesce(reject_reason, ''))) between 1 and 300);

-- ---------------------------------------------------------------- one live entry per road / week / section
drop index if exists public.statements_one_per_week;
create unique index statements_one_per_week
  on public.statements (road_code, week_ending, lower(btrim(section)))
  where status in ('pending', 'approved');

-- Is p_ancestor reached by walking up from p_start through resubmission_of?
create or replace function public.in_revision_chain(p_start uuid, p_ancestor uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  with recursive up(id) as (
    select p_start
    union
    select s.resubmission_of from public.statements s join up on s.id = up.id where s.resubmission_of is not null
  )
  select exists (select 1 from up where id = p_ancestor)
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
  where s.status = 'labour_rejected' and s.id <> new.id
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

create trigger statements_key_free
  before insert or update of road_code, week_ending, section on public.statements
  for each row execute function public.tg_statement_key_free();

-- ---------------------------------------------------------------- final means final (+ supersede path)
create or replace function public.tg_statement_immutable()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('rick.dev_delete', true), '') = 'on' then
    return old;
  end if;
  -- An approved revision replaces its labour-rejected original: only the status changes.
  if tg_op = 'UPDATE' and old.status = 'labour_rejected' and new.status = 'superseded'
     and coalesce(current_setting('rick.supersede', true), '') = 'on'
     and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status') then
    return new;
  end if;
  if old.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'This statement is final and can''t be changed.';
  end if;
  if tg_op = 'UPDATE' then
    if new.entry_no <> old.entry_no or new.submitted_by <> old.submitted_by then
      raise exception using errcode = 'P0001', message = 'This statement''s details can''t be changed.';
    end if;
    if coalesce(current_setting('rick.edit_ok', true), '') <> 'on'
       and (new.road_code <> old.road_code or new.week_ending <> old.week_ending
            or new.section <> old.section or new.basic_rate <> old.basic_rate
            or new.grass_rate <> old.grass_rate
            or new.plan_snapshot is distinct from old.plan_snapshot) then
      raise exception using errcode = 'P0001', message = 'This statement''s details can''t be changed.';
    end if;
    return new;
  end if;
  return old;
end
$$;

-- ---------------------------------------------------------------- revisions
create or replace function public.check_resubmission(p_original uuid, p_me uuid)
returns void
language plpgsql stable security definer set search_path = public
as $$
declare
  o public.statements;
  v_child bigint;
begin
  select * into o from public.statements where id = p_original;
  if o.id is null or o.submitted_by <> p_me or o.status not in ('rejected', 'labour_rejected') then
    raise exception using errcode = 'P0001',
      message = 'Only your own rejected (or labour-rejected) statements can be fixed and resent.';
  end if;
  select entry_no into v_child from public.statements where resubmission_of = p_original;
  if v_child is not null then
    raise exception using errcode = 'P0001',
      message = format('This statement was already resent as #%s. Open that one instead.', v_child);
  end if;
end
$$;

-- ---------------------------------------------------------------- review (whole entry or some labourers)
drop function if exists public.review_statement(uuid, public.stmt_status, text, int);
create or replace function public.review_statement(
  p_id uuid, p_decision public.stmt_status, p_note text default null, p_version int default null,
  p_rejected jsonb default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  me public.profiles;
  s  public.statements;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_status public.stmt_status := p_decision;
  r jsonb;
  v_line public.statement_lines;
  v_reason text;
  v_ids uuid[] := '{}';
  v_list jsonb := '[]'::jsonb;
  v_cur uuid;
  o public.statements;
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
  if p_version is not null and p_version <> s.version then
    raise exception using errcode = 'P0001',
      message = 'The supervisor changed this entry while you were looking at it. Please check it again.';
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

  -- Rejected labourers (approve only): [{line_id, reason}].
  if p_rejected is not null and jsonb_typeof(p_rejected) = 'array' and jsonb_array_length(p_rejected) > 0 then
    if p_decision <> 'approved' then
      raise exception using errcode = 'P0001',
        message = 'Rejecting the whole entry already rejects every labourer. Clear the labourer rejections first.';
    end if;
    for r in select value from jsonb_array_elements(p_rejected) loop
      begin
        select * into v_line from public.statement_lines
        where id = (r ->> 'line_id')::uuid and statement_id = p_id;
      exception when others then
        v_line := null;
      end;
      if v_line.id is null then
        raise exception using errcode = 'P0001', message = 'A rejected labourer is not on this entry.';
      end if;
      if v_line.id = any (v_ids) then
        raise exception using errcode = 'P0001', message = format('%s is rejected twice.', v_line.labourer_name);
      end if;
      v_reason := nullif(btrim(coalesce(r ->> 'reason', '')), '');
      if v_reason is null then
        raise exception using errcode = 'P0001',
          message = format('Please give a reason for rejecting %s.', v_line.labourer_name);
      end if;
      if char_length(v_reason) > 300 then
        raise exception using errcode = 'P0001', message = 'The reason is too long (300 characters max).';
      end if;
      v_ids := v_ids || v_line.id;
      v_list := v_list || jsonb_build_object('name', v_line.labourer_name, 'reason', v_reason, 'net', v_line.net);
      update public.statement_lines set rejected = true, reject_reason = v_reason where id = v_line.id;
    end loop;
    if cardinality(v_ids) >= s.labourer_count then
      raise exception using errcode = 'P0001', message = 'All labourers are rejected. Reject the whole entry instead.';
    end if;
    v_status := 'labour_rejected';
  end if;

  update public.statements set
    status        = v_status,
    review_note   = v_note,
    reviewed_by   = me.id,
    reviewer_name = me.full_name,
    reviewed_at   = now()
  where id = p_id;

  perform public.write_audit('statement.' || v_status::text, 'statement', p_id::text,
    jsonb_build_object('road', s.road_code, 'week_ending', s.week_ending, 'section', s.section,
                       'net', s.total_net, 'note', v_note)
    || case when cardinality(v_ids) > 0 then jsonb_build_object(
         'rejected_labourers', v_list,
         'net_without_rejected', s.total_net - (select coalesce(sum(net), 0) from public.statement_lines
                                                where id = any (v_ids))) else '{}'::jsonb end);

  -- An approved revision replaces the labour-rejected entries it revises (up the chain).
  if v_status = 'approved' then
    v_cur := s.resubmission_of;
    while v_cur is not null loop
      select * into o from public.statements where id = v_cur for update;
      exit when o.id is null;
      if o.status = 'labour_rejected' then
        perform set_config('rick.supersede', 'on', true);
        update public.statements set status = 'superseded' where id = o.id;
        perform set_config('rick.supersede', '', true);
        perform public.write_audit('statement.superseded', 'statement', o.id::text,
          jsonb_build_object('road', o.road_code, 'week_ending', o.week_ending, 'section', o.section,
                             'net', o.total_net, 'by_entry', s.entry_no));
      end if;
      v_cur := o.resubmission_of;
    end loop;
  end if;
end
$$;

-- ---------------------------------------------------------------- totals: only live entries count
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
      where week_ending = v_week and status in ('pending', 'approved') and public.can_access_road(road_code)),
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

create or replace view public.labourer_last_seen
with (security_invoker = true)
as
  select l.labourer_id, max(s.week_ending) as last_week
  from public.statement_lines l
  join public.statements s on s.id = l.statement_id
  where s.status not in ('rejected', 'superseded')
  group by l.labourer_id;

revoke all on function public.in_revision_chain(uuid, uuid), public.tg_statement_key_free(),
  public.review_statement(uuid, public.stmt_status, text, int, jsonb) from public, anon, authenticated;
grant execute on function public.review_statement(uuid, public.stmt_status, text, int, jsonb) to authenticated;
