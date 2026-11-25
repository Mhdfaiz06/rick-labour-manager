-- pgTAP tests for v2.4.1: Help → Report a problem (reports table, send_report, screenshots in Storage).
-- Safe on live (rolled back; uses its own people, and the existing developer if there is one).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(37);

insert into auth.users (id, email) values
  ('a7000000-0000-0000-0000-000000000001', '919000000071@phone.rick.local'),
  ('b7000000-0000-0000-0000-000000000001', '919000000072@phone.rick.local'),
  ('b7000000-0000-0000-0000-000000000002', '919000000073@phone.rick.local');
insert into public.profiles (id, full_name, phone, role, road_access, active) values
  ('a7000000-0000-0000-0000-000000000001', 'T27 DGM',   '+919000000071', 'admin',      'ALL', true),
  ('b7000000-0000-0000-0000-000000000001', 'T27 Sup',   '+919000000072', 'supervisor', 'KK',  true),
  ('b7000000-0000-0000-0000-000000000002', 'T27 Other', '+919000000073', 'supervisor', 'VC',  true);
insert into auth.users (id, email)
  select 'f7000000-0000-0000-0000-000000000001', '910000009895@phone.rick.local' where public.developer_id() is null;
select public.dev_create_developer('f7000000-0000-0000-0000-000000000001', 'Test Developer') where public.developer_id() is null;
select set_config('t.dev', public.developer_id()::text, true);

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true)
$$;
-- Notifications and reports seen by nobody in particular (checked as the table owner).
create function pg_temp.dev_told(p_report uuid) returns bigint language sql security definer as $$
  select count(*) from public.notifications where report_id = p_report and type = 'report.new' and recipient = public.developer_id()
$$;

-- ------------------------------------------------------------------ send
set local role authenticated;
select pg_temp.as_user('b7000000-0000-0000-0000-000000000001');
select set_config('t.r1', (public.send_report('bug', '  The total on entry #12 looks wrong.  ', '2.4.1',
  '/statements/abc?x=1#top', 'Android 14 · Chrome 131 · installed', null)) ->> 'id', true);
select ok(current_setting('t.r1') <> '', 'a supervisor sends a report');
select is((select row(category, description, app_version, page, user_name, user_role, status)::text
           from public.reports where id = current_setting('t.r1')::uuid),
  row('bug', 'The total on entry #12 looks wrong.', '2.4.1', '/statements/abc', 'T27 Sup', 'supervisor', 'new')::text,
  'stored trimmed, with the page path only and the sender as they are now');
select ok((select report_no > 0 from public.reports where id = current_setting('t.r1')::uuid), 'reports get a number');
select throws_ok($$select public.send_report('bug', 'too short', '', '', '', null)$$, 'P0001',
  'Describe the problem in a few words (at least 10 letters).', 'a description needs 10 letters');
select throws_ok($$select public.send_report('bug', '          x         ', '', '', '', null)$$, 'P0001',
  'Describe the problem in a few words (at least 10 letters).', 'spaces don''t count');
select throws_ok($$select public.send_report('nonsense', 'Something went wrong here', '', '', '', null)$$, 'P0001',
  'Choose what kind of problem it is.', 'an unknown category is refused');
select throws_ok(format($$select public.send_report('other', %L, '', '', '', null)$$, repeat('x', 4001)), 'P0001',
  'The description is too long (4,000 letters at most).', 'at most 4,000 letters');
select is((public.send_report('data', 'Entry I cannot see should not be linked', '', '/statements/x', '',
           'deadbeef-0000-0000-0000-000000000000') ->> 'id') is not null, true, 'an entry that doesn''t exist is ignored...');
select is((select count(*) from public.reports where entry_id is not null and user_id = auth.uid()), 0::bigint, '...and not linked');
select throws_ok($$insert into public.reports (user_id, user_name, user_role, category, description)
                   values (auth.uid(), 'x', 'x', 'bug', 'direct insert attempt')$$, '42501', null, 'no direct inserts');
select throws_ok($$update public.reports set status = 'resolved'$$, '42501', null, 'no direct updates (status is the developer''s)');
select throws_ok($$delete from public.reports$$, '42501', null, 'no direct deletes');
reset role;

select is(pg_temp.dev_told(current_setting('t.r1')::uuid), 1::bigint, 'the developer is notified of a new report');
select ok((select title like 'Problem report #% Bug' and body like 'T27 Sup (/statements/abc): The total%'
           from public.notifications where report_id = current_setting('t.r1')::uuid),
  'the notification names the report, the sender, the page and the problem');

set local role anon;
select throws_ok($$select public.send_report('bug', 'anonymous report attempt', '', '', '', null)$$, '42501', null,
  'signed-out visitors can''t send reports');
reset role;

-- ------------------------------------------------------------------ who can read
set local role authenticated;
select pg_temp.as_user('b7000000-0000-0000-0000-000000000001');
select is((select count(*) from public.reports where id = current_setting('t.r1')::uuid), 1::bigint, 'the sender reads their report');
select pg_temp.as_user('b7000000-0000-0000-0000-000000000002');
select is((select count(*) from public.reports where id = current_setting('t.r1')::uuid), 0::bigint, 'another user can''t');
select pg_temp.as_user('a7000000-0000-0000-0000-000000000001');
select is((select count(*) from public.reports where id = current_setting('t.r1')::uuid), 0::bigint, 'the DGM can''t (no inbox)');
select is((select count(*) from public.notifications where report_id = current_setting('t.r1')::uuid), 0::bigint,
  'nor the developer''s notification about it');
select pg_temp.as_user(current_setting('t.dev')::uuid);
select is((select count(*) from public.reports where id = current_setting('t.r1')::uuid), 1::bigint, 'the developer reads every report');
-- The developer reporting something is not notified about it.
select set_config('t.rd', public.send_report('other', 'Developer testing the report form', '', '', '', null) ->> 'id', true);
reset role;
select is(pg_temp.dev_told(current_setting('t.rd')::uuid), 0::bigint, 'nobody is told about their own report');

-- ------------------------------------------------------------------ 10 a day (IST)
set local role authenticated;
select pg_temp.as_user('b7000000-0000-0000-0000-000000000001');
select public.send_report('suggestion', 'Suggestion number ' || n, '', '', '', null) from generate_series(3, 10) n;
select is((select count(*) from public.reports where user_id = auth.uid()), 10::bigint, '10 reports in one day are fine');
select throws_ok($$select public.send_report('bug', 'The eleventh report today', '', '', '', null)$$, 'P0001',
  'You have sent 10 reports today. Please try again tomorrow, or email faiz6dev@gmail.com.', 'the 11th the same day is refused');
select pg_temp.as_user('b7000000-0000-0000-0000-000000000002');
select ok((public.send_report('bug', 'Another user is not limited', '', '', '', null) ->> 'id') is not null, 'the limit is per user');
select pg_temp.as_user('b7000000-0000-0000-0000-000000000001');
select set_config('rick.now', ((now() at time zone 'Asia/Kolkata')::date + 1 || ' 09:00 Asia/Kolkata'), true);
select ok((public.send_report('bug', 'Next day the count starts again', '', '', '', null) ->> 'id') is not null,
  'the next IST day the count starts again');
select set_config('rick.now', '', true);

-- ------------------------------------------------------------------ screenshots (Storage)
reset role;
select is((select row(public, file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'report-shots'),
  row(false, 5242880::bigint, array['image/jpeg'])::text, 'the screenshot bucket is private, 5 MB, JPEG only');
select set_config('t.shot', 'b7000000-0000-0000-0000-000000000001/' || current_setting('t.r1') || '.jpg', true);
set local role authenticated;
select pg_temp.as_user('b7000000-0000-0000-0000-000000000001');
select throws_ok(format($$select public.attach_report_screenshot(%L)$$, current_setting('t.r1')), 'P0001',
  'The screenshot didn''t upload. Try again.', 'a screenshot must be uploaded before it is attached');
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('report-shots', %L)$$, current_setting('t.shot')),
  'the sender uploads <my id>/<report id>.jpg');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('report-shots', %L)$$,
  'b7000000-0000-0000-0000-000000000001/' || current_setting('t.r1') || '.png'), '42501', null, 'any other name is refused');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('report-shots', %L)$$,
  'b7000000-0000-0000-0000-000000000002/' || current_setting('t.r1') || '.jpg'), '42501', null, 'someone else''s folder is refused');
select is(public.attach_report_screenshot(current_setting('t.r1')::uuid), current_setting('t.shot'), 'the screenshot is linked');
select throws_ok(format($$select public.attach_report_screenshot(%L)$$, current_setting('t.r1')), 'P0001',
  'This report can''t take a screenshot.', 'only once');
select is((select count(*) from storage.objects where name = current_setting('t.shot')), 1::bigint, 'the sender can open it');
select pg_temp.as_user('b7000000-0000-0000-0000-000000000002');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('report-shots', %L)$$,
  'b7000000-0000-0000-0000-000000000002/' || current_setting('t.r1') || '.jpg'), '42501', null,
  'nobody can upload for someone else''s report');
select is((select count(*) from storage.objects where name = current_setting('t.shot')), 0::bigint, 'another user can''t open it');
select pg_temp.as_user('a7000000-0000-0000-0000-000000000001');
select is((select count(*) from storage.objects where name = current_setting('t.shot')), 0::bigint, 'the DGM can''t open it');
select pg_temp.as_user(current_setting('t.dev')::uuid);
select is((select count(*) from storage.objects where name = current_setting('t.shot')), 1::bigint, 'the developer can open it');
reset role;

select * from finish();
rollback;
