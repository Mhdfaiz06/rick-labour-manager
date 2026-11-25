-- pgTAP tests for v2.4.2: the developer's report inbox (list, status, replies, delete, audit) and who reads replies.
-- Safe on live (rolled back; its own people, and the existing developer if there is one).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(31);

insert into auth.users (id, email) values
  ('a8000000-0000-0000-0000-000000000001', '919000000081@phone.rick.local'),
  ('b8000000-0000-0000-0000-000000000001', '919000000082@phone.rick.local'),
  ('b8000000-0000-0000-0000-000000000002', '919000000083@phone.rick.local');
insert into public.profiles (id, full_name, phone, role, road_access, active) values
  ('a8000000-0000-0000-0000-000000000001', 'T28 DGM',   '+919000000081', 'admin',      'ALL', true),
  ('b8000000-0000-0000-0000-000000000001', 'T28 Sup',   '+919000000082', 'supervisor', 'KK',  true),
  ('b8000000-0000-0000-0000-000000000002', 'T28 Other', '+919000000083', 'supervisor', 'VC',  true);
insert into auth.users (id, email)
  select 'f8000000-0000-0000-0000-000000000001', '910000009895@phone.rick.local' where public.developer_id() is null;
select public.dev_create_developer('f8000000-0000-0000-0000-000000000001', 'Test Developer') where public.developer_id() is null;
select set_config('t.dev', public.developer_id()::text, true);

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true)
$$;

-- Two reports (one from the supervisor, one from the DGM).
set local role authenticated;
select pg_temp.as_user('b8000000-0000-0000-0000-000000000001');
select set_config('t.r1', public.send_report('data', 'T28 the bill total is wrong for KK', '2.4.1', '/attendance/live', 'Android', null) ->> 'id', true);
select pg_temp.as_user('a8000000-0000-0000-0000-000000000001');
select set_config('t.r2', public.send_report('suggestion', 'T28 please add a monthly summary', '2.4.0', '/', 'Windows', null) ->> 'id', true);
reset role;

-- ------------------------------------------------------------------ app users can't use the inbox functions
set local role authenticated;
select pg_temp.as_user(current_setting('t.dev')::uuid);
select throws_ok($$select public.dev_reports('{}', 50, 0)$$, '42501', null, 'inbox functions are not callable from the app (only through the developer function)');
select throws_ok(format($$select public.dev_report_reply(auth.uid(), %L, 'hi')$$, current_setting('t.r1')), '42501', null, 'nor the reply');
select pg_temp.as_user('b8000000-0000-0000-0000-000000000001');
select throws_ok(format($$select public.dev_report_set_status(auth.uid(), %L, 'resolved')$$, current_setting('t.r1')), '42501', null,
  'a supervisor can''t change a status');
reset role;

-- ------------------------------------------------------------------ list + filters (as the Edge Function: service role)
set local role service_role;
select ok((public.dev_reports('{"search":"T28"}', 50, 0) ->> 'total')::int = 2, 'the inbox lists every report (search)');
select is((public.dev_reports('{"search":"T28"}', 50, 0) -> 'rows' -> 0 ->> 'id'), current_setting('t.r2'), 'newest first');
select is((public.dev_reports('{"search":"T28","category":"data"}', 50, 0) ->> 'total')::int, 1, 'filter by category');
select is((public.dev_reports('{"search":"T28","version":"2.4.0"}', 50, 0) ->> 'total')::int, 1, 'filter by version');
select is((public.dev_reports(jsonb_build_object('search', 'T28', 'user_id', 'b8000000-0000-0000-0000-000000000001'), 50, 0) ->> 'total')::int, 1,
  'filter by user');
select is((public.dev_reports(jsonb_build_object('search', 'T28', 'from', (now() at time zone 'Asia/Kolkata')::date + 1), 50, 0) ->> 'total')::int, 0,
  'filter by date');
select is((public.dev_reports(jsonb_build_object('search', '#' || (select report_no from public.reports where id = current_setting('t.r1')::uuid)), 50, 0)
           -> 'rows' -> 0 ->> 'id'), current_setting('t.r1'), 'search by #number');
select ok((public.dev_reports('{}', 50, 0) ->> 'unread')::int >= 2, 'new reports count as unread');
select public.dev_report_open(current_setting('t.r1')::uuid);
select ok((select dev_read_at is not null from public.reports where id = current_setting('t.r1')::uuid), 'opening a report marks it read');
select is((public.dev_report_detail(current_setting('t.r1')::uuid) -> 'report' ->> 'user_name'), 'T28 Sup', 'the detail has the report');

-- ------------------------------------------------------------------ status
select is(public.dev_report_set_status(current_setting('t.dev')::uuid, current_setting('t.r1')::uuid, 'in_progress') ->> 'status', 'in_progress',
  'New → In progress');
select throws_ok(format($$select public.dev_report_set_status(%L, %L, 'done')$$, current_setting('t.dev'), current_setting('t.r1')), 'P0001',
  'Choose a status.', 'only the four statuses');
select is((select count(*) from public.audit_log where action = 'dev.report_status' and entity_id = current_setting('t.r1')
           and details -> 'old' ->> 'status' = 'new' and details -> 'new' ->> 'status' = 'in_progress'), 1::bigint,
  'the status change is in the audit log (old → new)');

-- ------------------------------------------------------------------ reply
select throws_ok(format($$select public.dev_report_reply(%L, %L, '   ')$$, current_setting('t.dev'), current_setting('t.r1')), 'P0001',
  'Write a reply first.', 'an empty reply is refused');
select ok((public.dev_report_reply(current_setting('t.dev')::uuid, current_setting('t.r1')::uuid,
          'Thanks – fixed in 2.4.3, please update.') ->> 'message_id') is not null, 'the developer replies');
select is((select count(*) from public.notifications where report_id = current_setting('t.r1')::uuid and type = 'report.reply'
           and recipient = 'b8000000-0000-0000-0000-000000000001' and title like 'Reply to your report #%'
           and body = 'Thanks – fixed in 2.4.3, please update.'), 1::bigint, 'the sender is notified: "Reply to your report …"');
select is((select count(*) from public.audit_log where action = 'dev.report_reply' and entity_id = current_setting('t.r1')), 1::bigint,
  'the reply is in the audit log');
reset role;

-- ------------------------------------------------------------------ who reads the thread
set local role authenticated;
select pg_temp.as_user('b8000000-0000-0000-0000-000000000001');
select is((select count(*) from public.report_messages where report_id = current_setting('t.r1')::uuid), 1::bigint, 'the sender reads the reply');
select is((select status from public.reports where id = current_setting('t.r1')::uuid), 'in_progress', 'and the new status');
select throws_ok(format($$insert into public.report_messages (report_id, author, body) values (%L, auth.uid(), 'x')$$, current_setting('t.r1')),
  '42501', null, 'users can''t write into the thread directly');
select pg_temp.as_user('b8000000-0000-0000-0000-000000000002');
select is((select count(*) from public.report_messages where report_id = current_setting('t.r1')::uuid), 0::bigint, 'another user can''t');
select pg_temp.as_user('a8000000-0000-0000-0000-000000000001');
select is((select count(*) from public.report_messages where report_id = current_setting('t.r1')::uuid), 0::bigint, 'the DGM can''t');
select is((select count(*) from public.reports), (select count(*) from public.reports where user_id = auth.uid()),
  'the DGM sees only their own reports (no inbox)');
select pg_temp.as_user(current_setting('t.dev')::uuid);
select is((select count(*) from public.report_messages where report_id = current_setting('t.r1')::uuid), 1::bigint, 'the developer reads it');
reset role;

-- ------------------------------------------------------------------ delete
set local role service_role;
select is(public.dev_report_delete(current_setting('t.dev')::uuid, current_setting('t.r1')::uuid) ->> 'screenshot_path', null,
  'delete returns the screenshot to remove (none here)');
select is((select count(*) from public.reports where id = current_setting('t.r1')::uuid), 0::bigint, 'the report is gone');
select is((select count(*) from public.report_messages where report_id = current_setting('t.r1')::uuid)
          + (select count(*) from public.notifications where report_id = current_setting('t.r1')::uuid), 0::bigint,
  'with its thread and notifications');
select ok((select details -> 'old' ->> 'description' = 'T28 the bill total is wrong for KK' and jsonb_array_length(details -> 'messages') = 1
           from public.audit_log where action = 'dev.report_deleted' and entity_id = current_setting('t.r1')),
  'the audit log keeps the deleted report and its thread');
reset role;

select * from finish();
rollback;
