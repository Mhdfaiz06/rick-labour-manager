-- 0024 – Developer report inbox (v2.4.2).
-- The developer lists, filters and opens reports, sets their status (New → In progress → Resolved / Won't fix),
-- replies (a thread; the sender is notified and reads it in Help → My reports) and deletes them. Every change is
-- in audit_log. All changes are dev_* functions called by the developer Edge Function (service role).

create table public.report_messages (
  id         bigint generated always as identity primary key,
  report_id  uuid not null references public.reports (id) on delete cascade,
  author     uuid references public.profiles (id) on delete set null,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index report_messages_report_idx on public.report_messages (report_id, created_at);

alter table public.report_messages enable row level security;
-- The report's sender and the developer read the thread (the DGM only for their own reports).
create policy report_messages_select on public.report_messages
  for select to authenticated using (
    public.is_developer()
    or exists (select 1 from public.reports r where r.id = report_id and r.user_id = auth.uid()));
revoke all on public.report_messages from anon, authenticated;
grant select on public.report_messages to authenticated;
grant all on public.report_messages to service_role;

create or replace function public.dev_report_status_label(p text)
returns text
language sql immutable
as $$
  select case p when 'new' then 'New' when 'in_progress' then 'In progress' when 'resolved' then 'Resolved'
                when 'wont_fix' then 'Won''t fix' else p end
$$;

-- ---------------------------------------------------------------- list / detail
-- Filter keys (all optional): status, category, user_id, version, from, to (IST dates), search (text or #number).
create or replace function public.dev_reports(p_filter jsonb default '{}', p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  f      jsonb := coalesce(p_filter, '{}');
  v_q    text := nullif(btrim(f ->> 'search'), '');
  v_no   bigint := case when v_q ~ '^#?\d{1,9}$' then ltrim(v_q, '#')::bigint end;
  v_rows jsonb;
  v_total int;
begin
  with m as (
    select r.* from public.reports r
    where (f ->> 'status' is null or r.status = f ->> 'status')
      and (f ->> 'category' is null or r.category = f ->> 'category')
      and (f ->> 'user_id' is null or r.user_id::text = f ->> 'user_id')
      and (f ->> 'version' is null or r.app_version = f ->> 'version')
      and (f ->> 'from' is null or (r.created_at at time zone 'Asia/Kolkata')::date >= (f ->> 'from')::date)
      and (f ->> 'to' is null or (r.created_at at time zone 'Asia/Kolkata')::date <= (f ->> 'to')::date)
      and (v_q is null or r.report_no = v_no or r.description ilike '%' || v_q || '%' or r.user_name ilike '%' || v_q || '%'
           or r.page ilike '%' || v_q || '%')
  )
  select (select count(*) from m),
         coalesce((select jsonb_agg(x order by x.created_at desc, x.report_no desc) from (
           select m.id, m.report_no, m.user_id, m.user_name, m.user_role, m.category, left(m.description, 200) as description,
                  m.app_version, m.page, m.status, m.screenshot_path is not null as has_screenshot, m.dev_read_at,
                  m.created_at, m.updated_at,
                  (select count(*) from public.report_messages x where x.report_id = m.id) as replies
           from m order by m.created_at desc, m.report_no desc limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)) x), '[]')
    into v_total, v_rows;
  return jsonb_build_object(
    'rows', v_rows,
    'total', v_total,
    'unread', (select count(*) from public.reports where dev_read_at is null),
    'users', coalesce((select jsonb_agg(u order by u.name) from (
               select distinct on (user_id) user_id as id, user_name as name from public.reports
               order by user_id, created_at desc) u), '[]'),
    'versions', coalesce((select jsonb_agg(v order by v desc) from (
               select distinct app_version as v from public.reports where app_version <> '') vv), '[]'));
end
$$;

create or replace function public.dev_report_detail(p_id uuid)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'report', to_jsonb(r) || jsonb_build_object(
      'entry_no', (select s.entry_no from public.statements s where s.id = r.entry_id),
      'user_phone', (select p.phone from public.profiles p where p.id = r.user_id),
      'user_active', (select p.active from public.profiles p where p.id = r.user_id)),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'body', m.body, 'created_at', m.created_at,
                                                             'author', m.author, 'author_name', p.full_name) order by m.created_at)
                          from public.report_messages m left join public.profiles p on p.id = m.author
                          where m.report_id = r.id), '[]'))
  from public.reports r where r.id = p_id
$$;

-- Opening a report marks it read (the unread badge). Not a change to the report, so not audited.
create or replace function public.dev_report_open(p_id uuid)
returns void
language sql security definer set search_path = public
as $$
  update public.reports set dev_read_at = now() where id = p_id and dev_read_at is null
$$;

-- ---------------------------------------------------------------- changes (audited)
create or replace function public.dev_report_set_status(p_actor uuid, p_id uuid, p_status text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  r public.reports;
begin
  if p_status is null or p_status not in ('new', 'in_progress', 'resolved', 'wont_fix') then
    raise exception using errcode = 'P0001', message = 'Choose a status.';
  end if;
  select * into r from public.reports where id = p_id for update;
  if r.id is null then
    raise exception using errcode = 'P0001', message = 'That report was not found.';
  end if;
  if r.status = p_status then
    return jsonb_build_object('status', r.status);
  end if;
  update public.reports set status = p_status, updated_at = now(), dev_read_at = coalesce(dev_read_at, now()) where id = p_id;
  perform public.dev_audit(p_actor, 'dev.report_status', 'report', p_id::text,
    jsonb_build_object('report_no', r.report_no, 'old', jsonb_build_object('status', r.status),
                       'new', jsonb_build_object('status', p_status)));
  return jsonb_build_object('status', p_status);
end
$$;

create or replace function public.dev_report_reply(p_actor uuid, p_id uuid, p_body text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  r      public.reports;
  v_body text := btrim(coalesce(p_body, ''));
  v_msg  bigint;
begin
  if char_length(v_body) = 0 then
    raise exception using errcode = 'P0001', message = 'Write a reply first.';
  end if;
  if char_length(v_body) > 2000 then
    raise exception using errcode = 'P0001', message = 'The reply is too long (2,000 letters at most).';
  end if;
  select * into r from public.reports where id = p_id for update;
  if r.id is null then
    raise exception using errcode = 'P0001', message = 'That report was not found.';
  end if;
  insert into public.report_messages (report_id, author, body) values (r.id, p_actor, v_body) returning id into v_msg;
  update public.reports set updated_at = now(), dev_read_at = coalesce(dev_read_at, now()) where id = r.id;
  -- The sender is told (in the app and on the phone); not if they are the developer themselves.
  if r.user_id <> p_actor and exists (select 1 from public.profiles where id = r.user_id and active) then
    insert into public.notifications (recipient, type, title, body, actor, report_id)
    values (r.user_id, 'report.reply', left(format('Reply to your report #%s', r.report_no), 140), left(v_body, 600),
            p_actor, r.id);
  end if;
  perform public.dev_audit(p_actor, 'dev.report_reply', 'report', r.id::text,
    jsonb_build_object('report_no', r.report_no, 'message_id', v_msg, 'new', jsonb_build_object('body', v_body)));
  return jsonb_build_object('message_id', v_msg);
end
$$;

-- Deletes a report with its thread and notifications. Returns the screenshot path so the Edge Function can
-- remove the file from Storage. The audit entry keeps the full report and thread.
create or replace function public.dev_report_delete(p_actor uuid, p_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  r public.reports;
  v_thread jsonb;
begin
  select * into r from public.reports where id = p_id for update;
  if r.id is null then
    raise exception using errcode = 'P0001', message = 'That report was not found.';
  end if;
  select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at), '[]') into v_thread
  from public.report_messages m where m.report_id = r.id;
  delete from public.reports where id = r.id;
  perform public.dev_audit(p_actor, 'dev.report_deleted', 'report', r.id::text,
    jsonb_build_object('report_no', r.report_no, 'old', to_jsonb(r), 'messages', v_thread));
  return jsonb_build_object('deleted', r.report_no, 'screenshot_path', r.screenshot_path);
end
$$;

revoke all on function public.dev_reports(jsonb, int, int), public.dev_report_detail(uuid), public.dev_report_open(uuid),
  public.dev_report_set_status(uuid, uuid, text), public.dev_report_reply(uuid, uuid, text),
  public.dev_report_delete(uuid, uuid), public.dev_report_status_label(text)
  from public, anon, authenticated;
grant execute on function public.dev_reports(jsonb, int, int), public.dev_report_detail(uuid), public.dev_report_open(uuid),
  public.dev_report_set_status(uuid, uuid, text), public.dev_report_reply(uuid, uuid, text),
  public.dev_report_delete(uuid, uuid), public.dev_report_status_label(text)
  to service_role;

-- Data browser: reports and their threads are listed but changed only in the inbox.
create or replace function public.dev_tables()
returns text[]
language sql immutable
as $$
  select array['roads','profiles','wage_plans','wage_plan_components','wage_rates','labourers',
               'statements','statement_lines','statement_edits','attendance_sheets','attendance_rows',
               'attendance_released','notifications','audit_log','reports','report_messages']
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
    when 'reports' then 'Reports are handled on the Reports tab (keeps the log and the screenshot right).'
    when 'report_messages' then 'Replies are written on the Reports tab.'
  end
$$;
