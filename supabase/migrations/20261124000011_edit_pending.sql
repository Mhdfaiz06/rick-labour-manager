-- 0011 (v2.2.5) – The supervisor who sent an entry can edit it while it is pending.
--
-- * update_statement(id, version, p): only the sender, only while pending. The caller passes the
--   version they opened; if the entry was edited or reviewed since, nothing is saved and a clear
--   message is returned (no lost updates, no edits after approval/rejection).
-- * review_statement takes the version the DGM is looking at, so the DGM can't approve an entry
--   that changed under them either.
-- * Every edit is kept in statement_edits (who, when, what changed: old → new), readable by
--   everyone who can see the entry, and in the audit log.

alter table public.statements
  add column version    int not null default 1,
  add column updated_at timestamptz,
  add column edit_count int not null default 0;

create table public.statement_edits (
  id           bigint generated always as identity primary key,
  statement_id uuid not null references public.statements (id) on delete cascade,
  at           timestamptz not null default now(),
  edited_by    uuid references public.profiles (id) on delete set null,
  editor_name  text not null,
  changes      jsonb not null
);
create index statement_edits_statement_idx on public.statement_edits (statement_id, at);

alter table public.statement_edits enable row level security;
create policy statement_edits_select on public.statement_edits
  for select to authenticated
  using (exists (select 1 from public.statements s where s.id = statement_id));
revoke all on public.statement_edits from anon, authenticated;
grant select on public.statement_edits to authenticated;
grant all on public.statement_edits to service_role;

-- ---------------------------------------------------------------- immutability, with the edit path
create or replace function public.tg_statement_immutable()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('rick.dev_delete', true), '') = 'on' then
    return old;
  end if;
  if old.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'This statement is final and can''t be changed.';
  end if;
  if tg_op = 'UPDATE' then
    if new.entry_no <> old.entry_no or new.submitted_by <> old.submitted_by then
      raise exception using errcode = 'P0001', message = 'This statement''s details can''t be changed.';
    end if;
    -- Road, week, section and plan change only through update_statement (the sender's edit).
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

-- ---------------------------------------------------------------- readable differences
-- One labourer line as plain words, for comparing before / after an edit.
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
    'net', '₹' || (l ->> 'net'))
$$;

-- What changed between two entry_json() values: [{what, old, new}].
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
      foreach k in array array['days', 'work', 'deduction', 'plan'] loop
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

-- ---------------------------------------------------------------- edit a pending entry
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
    raise exception using errcode = 'P0001', message = 'Please choose the week-ending Saturday.';
  end;
  if extract(isodow from v_week) <> 6 then
    raise exception using errcode = 'P0001', message = 'The week must end on a Saturday.';
  end if;
  if v_week > public.upcoming_saturday() then
    raise exception using errcode = 'P0001', message = 'You can''t enter a week that hasn''t started yet.';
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

-- ---------------------------------------------------------------- review, with the version check
drop function if exists public.review_statement(uuid, public.stmt_status, text);
create or replace function public.review_statement(
  p_id uuid, p_decision public.stmt_status, p_note text default null, p_version int default null)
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

-- Everything stored for one entry (audit copy on developer delete) now includes its edit history.
create or replace function public.entry_json(p_id uuid)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select to_jsonb(s) || jsonb_build_object(
    'lines', coalesce((select jsonb_agg(to_jsonb(l) order by l.position)
                       from public.statement_lines l where l.statement_id = s.id), '[]'::jsonb),
    'edits', coalesce((select jsonb_agg(to_jsonb(e) order by e.at)
                       from public.statement_edits e where e.statement_id = s.id), '[]'::jsonb))
  from public.statements s where s.id = p_id
$$;

-- Developer data browser: edit history is view-only; version / edit counters are managed by the database.
create or replace function public.dev_tables()
returns text[]
language sql immutable
as $$
  select array['roads','profiles','wage_plans','wage_plan_components','wage_rates','labourers',
               'statements','statement_lines','statement_edits','audit_log']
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
    when 'statement_edits' then 'Edit history can''t be changed.'
  end
$$;

revoke all on function public.line_words(jsonb), public.entry_diff(jsonb, jsonb),
  public.update_statement(uuid, int, jsonb),
  public.review_statement(uuid, public.stmt_status, text, int) from public, anon, authenticated;
grant execute on function public.update_statement(uuid, int, jsonb) to authenticated;
grant execute on function public.review_statement(uuid, public.stmt_status, text, int) to authenticated;
