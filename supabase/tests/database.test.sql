-- pgTAP tests for every DB-enforced item of docs/SPEC.md §9.
-- Run with: npx supabase test db   (local, needs Docker)
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(63);

-- ------------------------------------------------------------------ fixtures
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', '919000000001@phone.rick.local'),
  ('b0000000-0000-0000-0000-000000000001', '919000000002@phone.rick.local'),
  ('c0000000-0000-0000-0000-000000000001', '919000000003@phone.rick.local'),
  ('d0000000-0000-0000-0000-000000000001', '919000000004@phone.rick.local'),
  ('e0000000-0000-0000-0000-000000000001', '919000000005@phone.rick.local');

insert into public.profiles (id, full_name, phone, role, road_access, active) values
  ('a0000000-0000-0000-0000-000000000001', 'Test DGM',      '+919000000001', 'admin',      'ALL', true),
  ('b0000000-0000-0000-0000-000000000001', 'All Roads Sup', '+919000000002', 'supervisor', 'ALL', true),
  ('c0000000-0000-0000-0000-000000000001', 'KK Sup',        '+919000000003', 'supervisor', 'KK',  true),
  ('d0000000-0000-0000-0000-000000000001', 'VC Sup',        '+919000000004', 'supervisor', 'VC',  true),
  ('e0000000-0000-0000-0000-000000000001', 'Old Sup',       '+919000000005', 'supervisor', 'ALL', false);

-- The wage examples below use ₹850 / ₹150. Make that the default plan for this test only
-- (the live default may differ; everything here is rolled back).
update public.wage_plans set is_default = false where is_default;
with p as (
  insert into public.wage_plans (name, active, is_default, created_by) values ('Test 850/150', true, true, null)
  returning id)
insert into public.wage_plan_components (plan_id, kind, code, name, rate, position)
select id, 'basic', 'BW', 'Basic wage', 850, 0 from p
union all select id, 'work', 'GC', 'Grass cutting', 150, 1 from p;

insert into public.labourers (id, road_code, full_name) values
  ('11111111-0000-0000-0000-000000000001', 'KK', 'Ravi K'),
  ('11111111-0000-0000-0000-000000000002', 'KK', 'Suresh M'),
  ('11111111-0000-0000-0000-000000000003', 'KK', 'Anil P'),
  ('22222222-0000-0000-0000-000000000001', 'VC', 'Biju V');

-- ------------------------------------------------------------------ seed
select is((select count(*) from public.roads), 2::bigint, 'seed: two roads');
select is((select basic_rate from public.rate_for('2026-11-14')), 850, 'seed: basic rate 850');
select is((select grass_rate from public.rate_for('2026-11-14')), 150, 'seed: grass rate 150');

-- ------------------------------------------------------------------ anon
set local role anon;
select throws_ok('select * from public.statements', '42501', null, 'anon cannot read statements');
select throws_ok('select * from public.profiles', '42501', null, 'anon cannot read profiles');
select throws_ok($$select public.submit_statement('{}'::jsonb)$$, '42501', null, 'anon cannot call submit_statement');
reset role;

-- ------------------------------------------------------------------ KK supervisor
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- Wage maths: 6 days + 2 grass + 500 deduction = 6*850 + 2*150 - 500 = 4900.
-- Tampered totals in the payload must be ignored.
select ok(set_config('t.s1', public.submit_statement($j${
  "road_code":"KK","week_ending":"2026-11-14","section":"Ch 12+400 – 14+000",
  "total_net": 999999,
  "lines":[{"labourer_id":"11111111-0000-0000-0000-000000000001",
            "days":{"mon":true,"tue":true,"wed":true,"thu":true,"fri":true,"sat":true},
            "grass_days":2,"deduction":500,"net":999999,"gross":999999}]
}$j$::jsonb)::text, true) is not null, 'KK supervisor submits a KK statement');

select is((select total_net from public.statements where id = current_setting('t.s1')::uuid), 4900,
  'wages: 6 days + 2 grass − ₹500 = ₹4,900 (tampered totals ignored)');
select is((select net from public.statement_lines where statement_id = current_setting('t.s1')::uuid), 4900,
  'line net computed by DB');
select is((select status::text from public.statements where id = current_setting('t.s1')::uuid), 'pending',
  'new statement is pending');
select is((select supervisor_name from public.statements where id = current_setting('t.s1')::uuid), 'KK Sup',
  'supervisor name copied from profile');

-- Road isolation (DB-enforced)
select throws_ok($$select public.submit_statement('{"road_code":"VC","week_ending":"2026-11-14","section":"A",
  "lines":[{"labourer_id":"22222222-0000-0000-0000-000000000001","days":{"mon":true}}]}'::jsonb)$$,
  'P0001', 'You don''t have access to this road.', 'KK supervisor cannot submit for VC');
select throws_ok($$select public.submit_statement('{"road_code":"KK","week_ending":"2026-11-14","section":"B",
  "lines":[{"labourer_id":"22222222-0000-0000-0000-000000000001","days":{"mon":true}}]}'::jsonb)$$,
  'P0001', 'Labourer 1 is not on the KK list.', 'VC labourer cannot be used on a KK statement');
select is((select count(*) from public.labourers where road_code = 'VC'), 0::bigint, 'KK supervisor cannot see VC labourers');
select lives_ok($$insert into public.labourers (road_code, full_name) values ('KK', 'New Person')$$, 'KK supervisor can add a KK labourer');
select throws_ok($$insert into public.labourers (road_code, full_name) values ('KK', ' new person ')$$, '23505', null, 'duplicate labourer name on a road blocked');
select throws_ok($$insert into public.labourers (road_code, full_name) values ('VC', 'Sneaky')$$,
  '42501', null, 'KK supervisor cannot add a VC labourer');

-- Business-rule validation (client bypassed)
select throws_ok($$select public.submit_statement('{"road_code":"KK","week_ending":"2026-11-14","section":"C",
  "lines":[{"labourer_id":"11111111-0000-0000-0000-000000000002","days":{"mon":true},"grass_days":2}]}'::jsonb)$$,
  'P0001', 'Suresh M: grass cutting days (2) can''t be more than attendance days (1).', 'grass days > attendance days rejected');
select throws_ok($$select public.submit_statement('{"road_code":"KK","week_ending":"2026-11-14","section":"C",
  "lines":[{"labourer_id":"11111111-0000-0000-0000-000000000002","days":{"mon":true},"deduction":851}]}'::jsonb)$$,
  'P0001', 'Suresh M: deduction (₹851) can''t be more than their earnings (₹850).', 'deduction > gross rejected');
select throws_ok($$select public.submit_statement('{"road_code":"KK","week_ending":"2026-11-14","section":"C",
  "lines":[{"labourer_id":"11111111-0000-0000-0000-000000000002","days":{"mon":true}},
           {"labourer_id":"11111111-0000-0000-0000-000000000002","days":{"tue":true}}]}'::jsonb)$$,
  'P0001', 'Suresh M is added twice.', 'same labourer twice rejected');
select throws_ok($$select public.submit_statement('{"road_code":"KK","week_ending":"2026-11-14","section":"C","lines":[]}'::jsonb)$$,
  'P0001', 'Add at least one labourer.', 'empty statement rejected');
select throws_ok($$select public.submit_statement('{"road_code":"KK","week_ending":"2026-11-13","section":"C",
  "lines":[{"labourer_id":"11111111-0000-0000-0000-000000000002","days":{"mon":true}}]}'::jsonb)$$,
  'P0001', 'That date is not a week-ending day. Please choose a week from the list.', 'non-week-ending day rejected');
select throws_ok(format($$select public.submit_statement('{"road_code":"KK","week_ending":"%s","section":"C",
  "lines":[{"labourer_id":"11111111-0000-0000-0000-000000000002","days":{"mon":true}}]}'::jsonb)$$,
  public.upcoming_saturday() + 7),
  'P0001', 'You can''t enter a week that hasn''t started yet.', 'future week rejected');

-- Duplicates
select throws_ok($$select public.submit_statement('{"road_code":"KK","week_ending":"2026-11-14","section":"  ch 12+400 – 14+000 ",
  "lines":[{"labourer_id":"11111111-0000-0000-0000-000000000002","days":{"mon":true}}]}'::jsonb)$$,
  'P0001', 'A statement for this road, week and section already exists.', 'duplicate (road, week, section) blocked, case/space-insensitive');

-- No direct writes
select throws_ok($$insert into public.statements (road_code, week_ending, section, supervisor_name, submitted_by, basic_rate, grass_rate)
  values ('KK','2026-11-07','X','x','c0000000-0000-0000-0000-000000000001',1,1)$$, '42501', null, 'direct INSERT on statements denied');
select throws_ok($$update public.statements set total_net = 1$$, '42501', null, 'direct UPDATE on statements denied');
select throws_ok($$update public.statement_lines set deduction = 0$$, '42501', null, 'direct UPDATE on statement_lines denied');
select throws_ok($$delete from public.statements$$, '42501', null, 'direct DELETE on statements denied');
select throws_ok($$update public.profiles set role = 'admin'$$, '42501', null, 'user cannot promote themselves');
select throws_ok($$update public.labourers set road_code = 'VC'$$, '42501', null, 'labourer road cannot be changed');

-- Review blocked for non-admin
select throws_ok(format($$select public.review_statement('%s', 'approved', null)$$, current_setting('t.s1')),
  'P0001', 'Only the DGM can approve or reject statements.', 'supervisor cannot review');
select throws_ok($$select public.create_wage_plan('{"components":[{"kind":"basic","code":"BW","name":"Basic wage","rate":900}]}')$$,
  'P0001', 'Only the DGM can change wage plans.', 'supervisor cannot add a wage plan');
select is((select count(*) from public.audit_log), 0::bigint, 'supervisor cannot read audit log');
select is((select jsonb_array_length(public.dashboard_summary() -> 'roads')), 1, 'KK supervisor dashboard shows only KK');
reset role;

-- ------------------------------------------------------------------ VC supervisor
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d0000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*) from public.statements where road_code = 'KK'), 0::bigint, 'VC supervisor cannot see KK statements');
select is((select count(*) from public.statement_lines where statement_id = current_setting('t.s1')::uuid), 0::bigint, 'VC supervisor cannot see KK statement lines');
reset role;

-- ------------------------------------------------------------------ deactivated user
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e0000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*) from public.statements), 0::bigint, 'deactivated user sees no statements');
select is((select count(*) from public.roads), 0::bigint, 'deactivated user sees no roads');
select throws_ok($$select public.submit_statement('{"road_code":"KK","week_ending":"2026-11-14","section":"Z",
  "lines":[{"labourer_id":"11111111-0000-0000-0000-000000000003","days":{"mon":true}}]}'::jsonb)$$,
  'P0001', 'Your access has been turned off. Please contact the DGM.', 'deactivated user cannot submit');
reset role;

-- ------------------------------------------------------------------ admin
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}', true);

select throws_ok(format($$select public.review_statement('%s', 'rejected', '  ')$$, current_setting('t.s1')),
  'P0001', 'Please give a reason for rejecting.', 'reject needs a reason');
select lives_ok(format($$select public.review_statement('%s', 'rejected', 'Attendance mismatch')$$, current_setting('t.s1')),
  'admin rejects with reason');
select throws_ok(format($$select public.review_statement('%s', 'approved', null)$$, current_setting('t.s1')),
  'P0001', 'This statement has already been reviewed.', 'rejected statement is final');
select is((select count(*) from public.audit_log where action = 'statement.rejected'
                             and actor = 'a0000000-0000-0000-0000-000000000001'), 1::bigint, 'rejection is in the audit log');

-- Rate change does not alter existing statements
select lives_ok($$select public.create_wage_plan('{"is_default":true,"components":[
  {"kind":"basic","code":"BW","name":"Basic wage","rate":900},{"kind":"work","code":"GC","name":"Grass cutting","rate":200}]}')$$,
  'admin adds a new default wage plan');
select is((select basic_rate from public.statements where id = current_setting('t.s1')::uuid), 850,
  'existing statement keeps its snapshot rate');
reset role;

-- ------------------------------------------------------------------ resend after rejection
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select ok(set_config('t.s2', public.submit_statement(format($j${
  "road_code":"KK","week_ending":"2026-11-14","section":"Ch 12+400 – 14+000","resubmission_of":"%s",
  "lines":[{"labourer_id":"11111111-0000-0000-0000-000000000001",
            "days":{"mon":true,"tue":true,"wed":true,"thu":true,"fri":true,"sat":true},
            "grass_days":2,"deduction":500}]}$j$, current_setting('t.s1'))::jsonb)::text, true) is not null,
  'same road/week/section allowed again after rejection (fix and resend)');
select is((select total_net from public.statements where id = current_setting('t.s2')::uuid), 6*900 + 2*200 - 500,
  'new statement uses the new default plan');
reset role;

-- ------------------------------------------------------------------ approve + immutability
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok(format($$select public.review_statement('%s', 'approved', 'OK')$$, current_setting('t.s2')), 'admin approves');
select is((select jsonb_array_length(public.dashboard_summary() -> 'roads')), 2, 'admin dashboard shows both roads');
select is((select count(*) from public.audit_log where action in ('statement.submitted','statement.approved','plan.created')
  and actor::text ~ '^[a-e]0000000-0000-0000-0000-000000000001$'), 4::bigint,
  'submit, approve and plan change are in the audit log');
reset role;

-- Even the database owner / service role can't change an approved statement.
select throws_ok(format($$update public.statements set total_net = 1 where id = '%s'$$, current_setting('t.s2')),
  'P0001', 'This statement is final and can''t be changed.', 'approved statement cannot be updated by anyone');
select throws_ok(format($$update public.statement_lines set deduction = 0 where statement_id = '%s'$$, current_setting('t.s2')),
  'P0001', 'This statement is final and can''t be changed.', 'approved statement lines cannot be updated by anyone');

-- ------------------------------------------------------------------ roads (DGM)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$select public.add_road('MR', 'Main Road', 5)$$,
  'P0001', 'Only the DGM can change roads.', 'supervisor cannot add a road');
select throws_ok($$insert into public.roads (code, name) values ('ZZ', 'Direct')$$,
  '42501', null, 'direct INSERT on roads denied');
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$select public.add_road(' mr ', '  Main   Road ', 12.34)$$, 'admin adds a road');
select is((select name || '|' || length_km from public.roads where code = 'MR'), 'Main Road|12.3', 'road code upper-cased, name tidied, length rounded');
select throws_ok($$select public.add_road('MR', 'Again', null)$$,
  'P0001', 'A road with this code already exists.', 'duplicate road code blocked');
select throws_ok($$select public.add_road('M1', 'Bad', null)$$,
  'P0001', 'Road code must be 2 to 4 letters, like KK.', 'road code must be letters');
select lives_ok($$select public.update_road('MR', 'Main Road East', 13)$$, 'admin renames a road');
select throws_ok($$select public.delete_road('KK')$$,
  'P0001', 'This road is already used by statements, labourers or users, so it can''t be removed.', 'a used road cannot be removed');
reset role;
-- Road access accepts the new road, and rejects one that doesn't exist.
update public.profiles set road_access = 'MR' where id = 'b0000000-0000-0000-0000-000000000001';
select is((select road_access from public.profiles where id = 'b0000000-0000-0000-0000-000000000001'), 'MR', 'supervisor can be given the new road');
select throws_ok($$update public.profiles set road_access = 'QQ' where id = 'b0000000-0000-0000-0000-000000000001'$$,
  'P0001', 'Please choose road access.', 'road access must be an existing road');
update public.profiles set road_access = 'ALL' where id = 'b0000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$select public.delete_road('MR')$$, 'an unused road can be removed');
reset role;

select * from finish();
rollback;
