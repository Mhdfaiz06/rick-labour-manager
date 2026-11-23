-- pgTAP tests for v2.2.14: notifications. Safe on live (rolled back; counts only this file's people).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);

insert into auth.users (id, email) values
  ('a5000000-0000-0000-0000-000000000001', '919000000051@phone.rick.local'),
  ('a5000000-0000-0000-0000-000000000002', '919000000052@phone.rick.local'),
  ('b5000000-0000-0000-0000-000000000001', '919000000053@phone.rick.local'),
  ('c5000000-0000-0000-0000-000000000001', '919000000054@phone.rick.local');
insert into public.profiles (id, full_name, phone, role, road_access, active) values
  ('a5000000-0000-0000-0000-000000000001', 'T25 DGM One', '+919000000051', 'admin',      'ALL', true),
  ('a5000000-0000-0000-0000-000000000002', 'T25 DGM Two', '+919000000052', 'admin',      'ALL', true),
  ('b5000000-0000-0000-0000-000000000001', 'T25 Sup',     '+919000000053', 'supervisor', 'ALL', true),
  ('c5000000-0000-0000-0000-000000000001', 'T25 Other',   '+919000000054', 'supervisor', 'ALL', true);
insert into public.labourers (id, road_code, full_name) values
  ('15000000-0000-0000-0000-000000000001', 'KK', 'T25 Lab One'),
  ('15000000-0000-0000-0000-000000000002', 'KK', 'T25 Lab Two');
-- "Entry sent" notifications are made at commit; tests never commit, so make them immediate.
set constraints statements_notify_sent immediate;

select is(public.rupees(11460), '₹11,460', 'money in notifications: ₹11,460');
select is(public.rupees(123450), '₹1,23,450', 'money in notifications: Indian grouping');

-- ------------------------------------------------------------------ supervisor sends → every DGM is told
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b5000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('t.e1', public.submit_statement($j${"road_code":"KK","week_ending":"2026-11-14","section":"T25-A",
  "lines":[{"labourer_id":"15000000-0000-0000-0000-000000000001","days":{"mon":true}},
           {"labourer_id":"15000000-0000-0000-0000-000000000002","days":{"mon":true}}]}$j$::jsonb)::text, true);
reset role;
select set_config('t.no', (select entry_no::text from public.statements where id = current_setting('t.e1')::uuid), true);
select is((select count(*) from public.notifications where entry_id = current_setting('t.e1')::uuid and type = 'entry.submitted'
           and recipient in ('a5000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000002')), 2::bigint,
  'both DGMs are told about a new entry');
select ok((select title = 'New weekly entry #' || current_setting('t.no') and body like 'from T25 Sup – KK Road, ₹%'
           from public.notifications where entry_id = current_setting('t.e1')::uuid
           and recipient = 'a5000000-0000-0000-0000-000000000001'),
  'the message names the entry, the supervisor, the road and the total');
select is((select count(*) from public.notifications where entry_id = current_setting('t.e1')::uuid
           and recipient = 'b5000000-0000-0000-0000-000000000001'), 0::bigint, 'the sender is not told about their own entry');
select ok(not exists (select 1 from public.notifications n join public.profiles p on p.id = n.recipient
                      where n.entry_id = current_setting('t.e1')::uuid and p.role = 'developer'),
  'the developer account is not notified');

-- ------------------------------------------------------------------ only your own
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c5000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*) from public.notifications where entry_id = current_setting('t.e1')::uuid), 0::bigint,
  'another user can''t read someone else''s notifications');
select is(public.mark_notifications_read((select array_agg(id) from public.notifications)), 0,
  'another user can''t mark someone else''s notifications read');
select throws_ok($$update public.notifications set read_at = now()$$, '42501', null, 'no direct updates');
select throws_ok($$insert into public.notifications (recipient, type, title) values (auth.uid(), 'x', 'x')$$, '42501', null,
  'the app can''t create notifications');

-- ------------------------------------------------------------------ edit → DGMs
select set_config('request.jwt.claims', '{"sub":"b5000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.update_statement(current_setting('t.e1')::uuid, 1, $j${"lines":[
  {"labourer_id":"15000000-0000-0000-0000-000000000001","days":{"mon":true,"tue":true}},
  {"labourer_id":"15000000-0000-0000-0000-000000000002","days":{"mon":true}}]}$j$::jsonb);
reset role;
select is((select count(*) from public.notifications where entry_id = current_setting('t.e1')::uuid and type = 'entry.edited'
           and recipient::text like 'a5%'), 2::bigint, 'DGMs are told when a pending entry is edited');

-- ------------------------------------------------------------------ DGM's decisions → the sender
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a5000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(public.mark_notifications_read(null) >= 2, true, 'a DGM marks all their notifications read');
select public.review_statement(current_setting('t.e1')::uuid, 'approved', null, null,
  format('[{"line_id":"%s","reason":"Absent Monday"}]', (select id from public.statement_lines
         where statement_id = current_setting('t.e1')::uuid and position = 2))::jsonb);
reset role;
select ok((select type = 'entry.labour_rejected' and body like '%T25 Lab Two (Absent Monday)%' and title like '%Edit & resend needed'
           from public.notifications where entry_id = current_setting('t.e1')::uuid and recipient = 'b5000000-0000-0000-0000-000000000001'),
  'labour rejected: the sender is told which labourers and why');

-- Revision approved → original superseded; the sender is told both.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b5000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('t.e2', public.submit_statement(format($j${"road_code":"KK","week_ending":"2026-11-14","section":"T25-A",
  "resubmission_of":"%s","lines":[{"labourer_id":"15000000-0000-0000-0000-000000000001","days":{"mon":true,"tue":true}}]}$j$,
  current_setting('t.e1'))::jsonb)::text, true);
reset role;
select ok((select title like 'Revised weekly entry #% (of #' || current_setting('t.no') || ')'
           from public.notifications where entry_id = current_setting('t.e2')::uuid and recipient = 'a5000000-0000-0000-0000-000000000002'),
  'DGMs are told about a revision');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a5000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select public.review_statement(current_setting('t.e2')::uuid, 'approved', 'OK');
reset role;
select ok((select title like 'Weekly entry #% approved – ₹%' and body = 'Note: OK' from public.notifications
           where entry_id = current_setting('t.e2')::uuid and recipient = 'b5000000-0000-0000-0000-000000000001'),
  'approved: the sender is told, with the total');
select ok((select type = 'entry.superseded' from public.notifications
           where entry_id = current_setting('t.e1')::uuid and recipient = 'b5000000-0000-0000-0000-000000000001'
           order by id desc limit 1), 'superseded: the sender is told the original no longer counts');

-- Rejected with a reason.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b5000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('t.e3', public.submit_statement($j${"road_code":"KK","week_ending":"2026-11-14","section":"T25-B",
  "lines":[{"labourer_id":"15000000-0000-0000-0000-000000000002","days":{"wed":true}}]}$j$::jsonb)::text, true);
select set_config('request.jwt.claims', '{"sub":"a5000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.review_statement(current_setting('t.e3')::uuid, 'rejected', 'Wrong section');
reset role;
select ok((select type = 'entry.rejected' and body = 'Reason: Wrong section' from public.notifications
           where entry_id = current_setting('t.e3')::uuid and recipient = 'b5000000-0000-0000-0000-000000000001'),
  'rejected: the sender gets the DGM''s reason');

-- A DGM approving their own entry is not told; the other DGM is told it was sent.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a5000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('t.e4', public.submit_statement($j${"road_code":"KK","week_ending":"2026-11-14","section":"T25-C",
  "lines":[{"labourer_id":"15000000-0000-0000-0000-000000000002","days":{"thu":true}}]}$j$::jsonb)::text, true);
select public.review_statement(current_setting('t.e4')::uuid, 'approved');
reset role;
select is((select count(*) from public.notifications where entry_id = current_setting('t.e4')::uuid
           and recipient = 'a5000000-0000-0000-0000-000000000001'), 0::bigint, 'no notification about your own entry or approval');
select is((select count(*) from public.notifications where entry_id = current_setting('t.e4')::uuid
           and recipient = 'a5000000-0000-0000-0000-000000000002'), 1::bigint, 'the other DGM is told it was sent');

-- ------------------------------------------------------------------ push subscriptions and claiming
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b5000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$select public.save_push_subscription('https://push.example/abc', 'p256', 'auth1', 'test')$$,
  'a user registers this phone for pushes');
select throws_ok($$select public.save_push_subscription('http://insecure', 'p', 'a')$$, 'P0001',
  'This phone could not be set up for notifications.', 'only https push endpoints');
select throws_ok($$select public.claim_push(1)$$, '42501', null, 'only the push function can claim notifications');
reset role;
select set_config('t.n', (select id::text from public.notifications where recipient = 'b5000000-0000-0000-0000-000000000001'
                          order by id desc limit 1), true);
select is(jsonb_array_length(public.claim_push(current_setting('t.n')::bigint) -> 'subscriptions'), 1,
  'the push function gets the notification and the phone');
select ok(public.claim_push(current_setting('t.n')::bigint) is null, 'a notification is pushed only once');

select * from finish();
rollback;
