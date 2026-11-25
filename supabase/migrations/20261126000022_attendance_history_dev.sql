-- 0022 (v2.3.3) – Attendance history (More → Attendance) and the developer's Attendance page.
--
-- * attendance_history(road, from, to, labourer): one row per labourer per date for the roads the user can
--   see (max 3 months) – the "By labourer" table and the CSV export. Read-only.
-- * Developer (service role only, through the developer Edge Function, every change in audit_log with old and
--   new values): list / open any sheet, change it without the deadline, delete one or all filtered sheets
--   (confirm by count), release days from a bill.
--   - A day in an APPROVED bill can't be changed until it is released (strong warning in the app).
--   - A day in any bill can't be deleted until it is released.
--   - Releasing lets the attendance be changed; it does not change the bill's money. Labourers already paid
--     in an approved bill still can't be billed again for those days (the duplicate check).

-- ---------------------------------------------------------------- history (any signed-in user, own roads)
create or replace function public.attendance_history(p_road text, p_from date, p_to date, p_labourer uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me public.profiles := public.current_profile();
begin
  if me.id is null or not me.active then
    raise exception using errcode = 'P0001', message = 'Your access has been turned off. Please contact the DGM.';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception using errcode = 'P0001', message = 'Please choose the dates.';
  end if;
  if p_to - p_from > 92 then
    raise exception using errcode = 'P0001', message = 'Choose up to 3 months at a time.';
  end if;
  if p_road is not null then
    perform public.att_check_reader(p_road);
  end if;
  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
          'road_code', sh.road_code, 'date', sh.work_date, 'labourer_id', r.labourer_id, 'labourer_name', r.labourer_name,
          'present', r.present, 'work', r.work,
          'extras_total', coalesce((select sum((e ->> 'amount')::int) from jsonb_array_elements(r.extras) e), 0),
          'bill_no', b.entry_no, 'bill_status', b.status)
        order by sh.road_code, sh.work_date, r.labourer_name)
      from public.attendance_sheets sh
      join public.attendance_rows r on r.sheet_id = sh.id
      left join lateral (select x.entry_no, x.status from public.att_bill_for(sh.road_code, sh.work_date) x) b on true
      where sh.work_date between p_from and p_to
        and public.can_access_road(sh.road_code)
        and (p_road is null or sh.road_code = p_road)
        and (p_labourer is null or r.labourer_id = p_labourer)), '[]'::jsonb));
end
$$;

-- ---------------------------------------------------------------- developer
-- Filter: road, from, to, status ('billed' | 'unbilled'), search (who marked / changed it).
create or replace function public.dev_att_ids(p_filter jsonb)
returns setof bigint
language plpgsql stable security definer set search_path = public
as $$
declare
  f jsonb := coalesce(p_filter, '{}'::jsonb);
  v_road text := nullif(btrim(f ->> 'road'), '');
  v_status text := nullif(btrim(f ->> 'status'), '');
  v_q text := nullif(btrim(f ->> 'search'), '');
  v_from date;
  v_to date;
begin
  begin
    v_from := nullif(f ->> 'from', '')::date;
    v_to := nullif(f ->> 'to', '')::date;
  exception when others then
    raise exception using errcode = 'P0001', message = 'Please enter the dates as YYYY-MM-DD.';
  end;
  return query
    select sh.id from public.attendance_sheets sh
    where (v_road is null or sh.road_code = v_road)
      and (v_from is null or sh.work_date >= v_from)
      and (v_to is null or sh.work_date <= v_to)
      and (v_q is null or sh.marked_by_name ilike '%' || v_q || '%' or coalesce(sh.edited_by_name, '') ilike '%' || v_q || '%')
      and (v_status is null
           or (v_status = 'billed' and (public.att_bill_for(sh.road_code, sh.work_date)).id is not null)
           or (v_status = 'unbilled' and (public.att_bill_for(sh.road_code, sh.work_date)).id is null));
end
$$;

create or replace function public.dev_att_row(p_id bigint)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', sh.id, 'road_code', sh.road_code, 'work_date', sh.work_date, 'version', sh.version,
    'marked_by_name', sh.marked_by_name, 'marked_at', sh.marked_at,
    'edited_by_name', sh.edited_by_name, 'edited_at', sh.edited_at,
    'present', (select count(*) from public.attendance_rows r where r.sheet_id = sh.id and r.present),
    'labourers', (select count(*) from public.attendance_rows r where r.sheet_id = sh.id),
    'bill', (select case when b.id is null then null
                         else jsonb_build_object('id', b.id, 'entry_no', b.entry_no, 'status', b.status) end
             from public.att_bill_for(sh.road_code, sh.work_date) b),
    'released', (select coalesce(jsonb_agg(jsonb_build_object('entry_no', s.entry_no, 'status', s.status,
                                                              'reason', x.reason, 'at', x.released_at)), '[]'::jsonb)
                 from public.attendance_released x join public.statements s on s.id = x.statement_id
                 where x.road_code = sh.road_code and x.work_date = sh.work_date))
  from public.attendance_sheets sh where sh.id = p_id
$$;

create or replace function public.dev_attendance(p_filter jsonb, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_ids bigint[];
begin
  select coalesce(array_agg(i), '{}') into v_ids from public.dev_att_ids(p_filter) i;
  p_limit := least(greatest(coalesce(p_limit, 50), 1), 200);
  p_offset := greatest(coalesce(p_offset, 0), 0);
  return jsonb_build_object(
    'total', cardinality(v_ids),
    'billed', (select count(*) from public.attendance_sheets sh where sh.id = any (v_ids)
                 and (public.att_bill_for(sh.road_code, sh.work_date)).id is not null),
    'rows', (select coalesce(jsonb_agg(public.dev_att_row(q.id) order by q.work_date desc, q.road_code), '[]'::jsonb)
             from (select sh.id, sh.work_date, sh.road_code from public.attendance_sheets sh where sh.id = any (v_ids)
                   order by sh.work_date desc, sh.road_code limit p_limit offset p_offset) q));
end
$$;

-- One sheet with everything the editor needs (all labourers of the road, the default plan's work types).
create or replace function public.dev_attendance_detail(p_id bigint)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  sh public.attendance_sheets;
begin
  select * into sh from public.attendance_sheets where id = p_id;
  if sh.id is null then
    raise exception using errcode = 'P0001', message = 'That sheet no longer exists.';
  end if;
  return public.dev_att_row(p_id) || jsonb_build_object(
    'sheet', public.att_sheet_json(p_id),
    'road_labourers', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'full_name', l.full_name, 'active', l.active)
                                            order by l.full_name)
                           from public.labourers l where l.road_code = sh.road_code), '[]'::jsonb),
    'plan', public.att_plan_json(),
    -- Bills that cover this day (for "Release days"): pending / approved / labour-rejected.
    'bills', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'entry_no', s.entry_no, 'status', s.status,
                                                           'period_start', s.period_start, 'period_end', s.period_end))
                       from public.statements s
                       where s.source = 'attendance' and s.road_code = sh.road_code
                         and s.status in ('pending', 'approved', 'labour_rejected')
                         and sh.work_date between s.period_start and s.period_end
                         and not exists (select 1 from public.attendance_released x
                                         where x.statement_id = s.id and x.road_code = sh.road_code
                                           and x.work_date = sh.work_date)), '[]'::jsonb));
end
$$;

-- Change a sheet, ignoring the deadline. Not while the day is in an APPROVED bill (release it first).
create or replace function public.dev_attendance_save(p_actor uuid, p_id bigint, p_version int, p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  sh public.attendance_sheets;
  b public.statements;
  v_new jsonb;
  v_before jsonb;
  v_name text := (select full_name from public.profiles where id = p_actor);
begin
  select * into sh from public.attendance_sheets where id = p_id for update;
  if sh.id is null then
    raise exception using errcode = 'P0001', message = 'That sheet no longer exists.';
  end if;
  perform pg_advisory_xact_lock(hashtext('att-bill:' || sh.road_code));
  if p_version is null or p_version <> sh.version then
    raise exception using errcode = 'P0001', message = 'The sheet was changed since you opened it. Open it again.';
  end if;
  b := public.att_bill_for(sh.road_code, sh.work_date);
  if b.status = 'approved' then
    raise exception using errcode = 'P0001',
      message = format('%s is in APPROVED bill #%s. Release the day from the bill first.',
                       public.att_day_label(sh.work_date), b.entry_no);
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception using errcode = 'P0001', message = 'Mark at least one labourer.';
  end if;
  v_new := public.att_clean_rows(sh.road_code, sh.work_date, p_rows, sh.id);
  v_before := public.att_sheet_json(sh.id);
  update public.attendance_sheets set
    version = version + 1, edited_by = p_actor, edited_by_name = coalesce(v_name, 'Developer'), edited_at = now()
  where id = sh.id;
  delete from public.attendance_rows where sheet_id = sh.id;
  insert into public.attendance_rows (sheet_id, labourer_id, labourer_name, present, work, extras)
  select sh.id, (x ->> 'labourer_id')::uuid, x ->> 'labourer_name', (x ->> 'present')::boolean, x -> 'work', x -> 'extras'
  from jsonb_array_elements(v_new) x;
  perform public.dev_audit(p_actor, 'dev.attendance_edited', 'attendance', sh.id::text,
    jsonb_build_object('road', sh.road_code, 'date', sh.work_date,
                       'bill', case when b.id is null then null else jsonb_build_object('entry_no', b.entry_no, 'status', b.status) end,
                       'old', v_before, 'new', public.att_sheet_json(sh.id)));
  return public.dev_att_row(sh.id);
end
$$;

create or replace function public.dev_att_delete_set(p_actor uuid, p_ids bigint[], p_how text)
returns int
language plpgsql security definer set search_path = public
as $$
declare
  sh public.attendance_sheets;
  b public.statements;
  n int := 0;
begin
  for sh in select * from public.attendance_sheets where id = any (p_ids) order by work_date for update loop
    b := public.att_bill_for(sh.road_code, sh.work_date);
    if b.id is not null then
      raise exception using errcode = 'P0001',
        message = format('%s %s is in bill #%s (%s). Release the day from the bill first. Nothing was deleted.',
                         sh.road_code, public.att_day_label(sh.work_date), b.entry_no, b.status);
    end if;
    perform public.dev_audit(p_actor, 'dev.attendance_deleted', 'attendance', sh.id::text,
      jsonb_build_object('road', sh.road_code, 'date', sh.work_date, 'how', p_how, 'old', public.att_sheet_json(sh.id)));
    delete from public.attendance_sheets where id = sh.id;
    n := n + 1;
  end loop;
  return n;
end
$$;

create or replace function public.dev_attendance_delete(p_actor uuid, p_id bigint)
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.attendance_sheets where id = p_id) then
    raise exception using errcode = 'P0001', message = 'That sheet no longer exists.';
  end if;
  return jsonb_build_object('deleted', public.dev_att_delete_set(p_actor, array[p_id], 'single'));
end
$$;

-- "Delete all (filtered)": p_expected is the count the developer typed to confirm; if the list changed,
-- nothing is deleted.
create or replace function public.dev_attendance_delete_filtered(p_actor uuid, p_filter jsonb, p_expected int)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_ids bigint[];
begin
  select coalesce(array_agg(i), '{}') into v_ids from public.dev_att_ids(p_filter) i;
  if cardinality(v_ids) = 0 then
    raise exception using errcode = 'P0001', message = 'No sheets match these filters.';
  end if;
  if cardinality(v_ids) <> coalesce(p_expected, -1) then
    raise exception using errcode = 'P0001',
      message = 'The list changed since you opened it. Nothing was deleted. Please check and try again.';
  end if;
  return jsonb_build_object('deleted', public.dev_att_delete_set(p_actor, v_ids, 'filtered'));
end
$$;

-- Release days from a bill: they count as unbilled for it again, so their attendance can be changed.
create or replace function public.dev_release_days(p_actor uuid, p_statement uuid, p_dates date[], p_reason text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  s public.statements;
  d date;
  n int := 0;
begin
  select * into s from public.statements where id = p_statement for update;
  if s.id is null or s.source <> 'attendance' then
    raise exception using errcode = 'P0001', message = 'That bill was not found.';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then
    raise exception using errcode = 'P0001', message = 'Please write why the days are released.';
  end if;
  if p_dates is null or cardinality(p_dates) = 0 then
    raise exception using errcode = 'P0001', message = 'Choose the days to release.';
  end if;
  foreach d in array p_dates loop
    if d < s.period_start or d > s.period_end then
      raise exception using errcode = 'P0001',
        message = format('%s is not in bill #%s.', public.att_day_label(d), s.entry_no);
    end if;
    insert into public.attendance_released (road_code, work_date, statement_id, released_by, reason)
    values (s.road_code, d, s.id, p_actor, btrim(p_reason))
    on conflict do nothing;
    if found then
      n := n + 1;
    end if;
  end loop;
  perform public.dev_audit(p_actor, 'dev.attendance_released', 'statement', s.id::text,
    jsonb_build_object('entry_no', s.entry_no, 'status', s.status, 'road', s.road_code,
                       'dates', to_jsonb(p_dates), 'reason', btrim(p_reason)));
  return jsonb_build_object('released', n);
end
$$;

-- Data browser: the attendance tables are shown, changed only on the Attendance page.
create or replace function public.dev_tables()
returns text[]
language sql immutable
as $$
  select array['roads','profiles','wage_plans','wage_plan_components','wage_rates','labourers',
               'statements','statement_lines','statement_edits','attendance_sheets','attendance_rows',
               'attendance_released','notifications','audit_log']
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
    when 'notifications' then 'Notifications are created by the system.'
    when 'attendance_sheets' then 'Attendance is changed on the Attendance tab (keeps the log and bills right).'
    when 'attendance_rows' then 'Attendance is changed on the Attendance tab (keeps the log and bills right).'
    when 'attendance_released' then 'Days are released on the Attendance tab.'
  end
$$;

revoke all on function public.attendance_history(text, date, date, uuid), public.dev_att_ids(jsonb), public.dev_att_row(bigint),
  public.dev_attendance(jsonb, int, int), public.dev_attendance_detail(bigint), public.dev_attendance_save(uuid, bigint, int, jsonb),
  public.dev_att_delete_set(uuid, bigint[], text), public.dev_attendance_delete(uuid, bigint),
  public.dev_attendance_delete_filtered(uuid, jsonb, int), public.dev_release_days(uuid, uuid, date[], text)
  from public, anon, authenticated;
grant execute on function public.attendance_history(text, date, date, uuid) to authenticated, service_role;
grant execute on function public.dev_att_ids(jsonb), public.dev_att_row(bigint),
  public.dev_attendance(jsonb, int, int), public.dev_attendance_detail(bigint), public.dev_attendance_save(uuid, bigint, int, jsonb),
  public.dev_att_delete_set(uuid, bigint[], text), public.dev_attendance_delete(uuid, bigint),
  public.dev_attendance_delete_filtered(uuid, jsonb, int), public.dev_release_days(uuid, uuid, date[], text)
  to service_role;
