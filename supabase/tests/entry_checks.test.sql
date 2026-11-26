-- pgTAP tests for v2.4.4: checking an entry before it is sent. Safe on live (rolled back).
-- The server clock is pinned with rick.now to a past week: Sun 25 Oct – Sat 31 Oct 2026 (week ending Saturday).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(31);

insert into auth.users (id, email) values
  ('a7000000-0000-0000-0000-000000000001', '919000000071@phone.rick.local'),
  ('b7000000-0000-0000-0000-000000000001', '919000000072@phone.rick.local'),
  ('b7000000-0000-0000-0000-000000000002', '919000000073@phone.rick.local');
insert into public.profiles (id, full_name, phone, role, road_access, active) values
  ('a7000000-0000-0000-0000-000000000001', 'T27 DGM',  '+919000000071', 'admin',      'ALL', true),
  ('b7000000-0000-0000-0000-000000000001', 'T27 SupA', '+919000000072', 'supervisor', 'VC',  true),
  ('b7000000-0000-0000-0000-000000000002', 'T27 SupK', '+919000000073', 'supervisor', 'KK',  true);
insert into public.labourers (id, road_code, full_name) values
  ('17000000-0000-0000-0000-000000000001', 'VC', 'T27 Abhijit'),
  ('17000000-0000-0000-0000-000000000002', 'VC', 'T27 Nintu'),
  ('17000000-0000-0000-0000-000000000003', 'VC', 'T27 Victor');
update public.wage_plans set is_default = false where is_default;
with p as (insert into public.wage_plans (name, active, is_default) values ('T27 plan', true, true) returning id)
insert into public.wage_plan_components (plan_id, kind, code, name, rate, position)
select id, 'basic', 'BW', 'Basic wage', 850, 0 from p union all select id, 'work', 'GC', 'Grass cutting', 150, 1 from p;

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.at(p text) returns void language sql as $$ select set_config('rick.now', p, true) $$;
create function pg_temp.entry(p_section text, p_lines text) returns jsonb language sql as $$
  select jsonb_build_object('road_code', 'VC', 'week_ending', '2026-10-31', 'section', p_section, 'lines', p_lines::jsonb)
$$;
create function pg_temp.counts() returns text language sql security definer as $$
  select (select count(*) from public.statements) || '/' || (select count(*) from public.audit_log)
      || '/' || (select count(*) from public.notifications)
$$;
create function pg_temp.next_no() returns bigint language sql security definer as $$
  select coalesce(pg_sequence_last_value(q.r), (select seqstart - 1 from pg_sequence where seqrelid = q.r))
  from (select pg_get_serial_sequence('public.statements', 'entry_no')::regclass as r) q
$$;

set local role authenticated;
select pg_temp.as_user('b7000000-0000-0000-0000-000000000001');
select pg_temp.at('2026-10-29 13:20+05:30');

-- Thursday 29 Oct: Abhijit and Nintu present in VC attendance (like the real case).
select is((public.save_attendance('VC', '2026-10-29', jsonb_build_array(
  jsonb_build_object('labourer_id', '17000000-0000-0000-0000-000000000001', 'present', true),
  jsonb_build_object('labourer_id', '17000000-0000-0000-0000-000000000002', 'present', true),
  jsonb_build_object('labourer_id', '17000000-0000-0000-0000-000000000003', 'present', false))) ->> 'version')::int,
  1, 'attendance marked for Thursday');

-- ------------------------------------------------------------------ the clash is found before sending
select set_config('t.before', pg_temp.counts(), true);
select set_config('t.no', pg_temp.next_no()::text, true);
select set_config('t.r', public.check_entry(pg_temp.entry('T27-A',
  '[{"labourer_id":"17000000-0000-0000-0000-000000000001","days":{"mon":true,"wed":true,"thu":true}},
    {"labourer_id":"17000000-0000-0000-0000-000000000002","days":{"thu":true,"fri":true}},
    {"labourer_id":"17000000-0000-0000-0000-000000000003","days":{"thu":true}}]'))::text, true);
select is(current_setting('t.r')::jsonb ->> 'ok', 'false', 'check: the entry would be refused');
select is(current_setting('t.r')::jsonb ->> 'message',
  'T27 Abhijit is marked present in attendance on Thu 29 Oct (VC Road). Bill it from Live attendance instead.',
  '… with the server''s own message');
select is(jsonb_array_length(current_setting('t.r')::jsonb -> 'clashes'), 2, 'every clashing day is listed (not only the first)');
select is((select string_agg(c ->> 'labourer_name' || ' ' || (c ->> 'day') || ' ' || (c ->> 'kind') || ' ' || (c ->> 'road'), ', '
           order by c ->> 'labourer_name')
           from jsonb_array_elements(current_setting('t.r')::jsonb -> 'clashes') c),
  'T27 Abhijit thu attendance VC Road, T27 Nintu thu attendance VC Road', '… with labourer, day, kind and road');
select is(pg_temp.counts(), current_setting('t.before'), 'a check saves nothing (no entry, no log, no notification)');
select is(pg_temp.next_no()::text, current_setting('t.no'), 'a check uses up no entry number');

select set_config('t.ok', public.check_entry(pg_temp.entry('T27-A',
  '[{"labourer_id":"17000000-0000-0000-0000-000000000001","days":{"mon":true,"wed":true}},
    {"labourer_id":"17000000-0000-0000-0000-000000000002","days":{"fri":true}},
    {"labourer_id":"17000000-0000-0000-0000-000000000003","days":{"thu":true}}]'))::text, true);
select is(current_setting('t.ok')::jsonb ->> 'ok', 'true', 'with those days removed the check passes');
select is(jsonb_array_length(current_setting('t.ok')::jsonb -> 'clashes'), 0, '… and lists no clashes');
select is(pg_temp.counts(), current_setting('t.before'), '… and still saves nothing');

-- Any other refusal is reported the same way.
select is(public.check_entry(pg_temp.entry('', '[]')) ->> 'message', 'Please enter the section / chainage.',
  'a missing section is reported');
select is(public.check_entry(pg_temp.entry('T27-A', '[{"labourer_id":"17000000-0000-0000-0000-000000000003","days":{}}]')) ->> 'message',
  'Every labourer needs at least one attendance day. Remove anyone who did not work.', 'a labourer with no days is reported');
select is(public.check_entry('{"road_code":"VC","week_ending":"2026-10-30","section":"x","lines":[]}'::jsonb) ->> 'ok', 'false',
  'a wrong week-ending day is reported');
select is(public.check_entry(null) ->> 'message', 'The statement is empty.', 'an empty payload is reported');

-- The real send matches the check.
select throws_ok($$select public.submit_statement(pg_temp.entry('T27-A',
  '[{"labourer_id":"17000000-0000-0000-0000-000000000001","days":{"thu":true}}]'))$$,
  'P0001', 'T27 Abhijit is marked present in attendance on Thu 29 Oct (VC Road). Bill it from Live attendance instead.',
  'sending the clashing entry is still refused');
-- (a refused send uses up a number, as before; the checks above did not)
select set_config('t.no', pg_temp.next_no()::text, true);
select set_config('t.m1', public.submit_statement(pg_temp.entry('T27-A',
  '[{"labourer_id":"17000000-0000-0000-0000-000000000003","days":{"mon":true,"thu":true}}]'))::text, true);
select is((select entry_no from public.statements where id = current_setting('t.m1')::uuid)::text,
  (current_setting('t.no')::bigint + 1)::text, 'the next real entry gets the next number');
select ok((select entry_no from public.statements where id = current_setting('t.m1')::uuid) > 0,
  'real entries keep positive numbers');

-- A second entry with the same key is reported.
select is(public.check_entry(pg_temp.entry('T27-A',
  '[{"labourer_id":"17000000-0000-0000-0000-000000000002","days":{"mon":true}}]')) ->> 'message',
  'A statement for this road, week and section already exists.', 'the same road, week and section is reported');

-- A daily entry clashing with the weekly entry above (Victor, Thursday).
select pg_temp.at('2026-10-29 18:00+05:30');
select set_config('t.d', public.check_entry('{"entry_type":"daily","road_code":"VC","work_date":"2026-10-29","section":"T27-D",
  "lines":[{"labourer_id":"17000000-0000-0000-0000-000000000003"}]}'::jsonb)::text, true);
select is(current_setting('t.d')::jsonb -> 'clashes' -> 0 ->> 'kind', 'entry', 'a daily entry: the other entry is listed');
select is((current_setting('t.d')::jsonb -> 'clashes' -> 0 ->> 'entry_no')::bigint,
  (select entry_no from public.statements where id = current_setting('t.m1')::uuid), '… with its number');

-- ------------------------------------------------------------------ editing my pending entry
select set_config('t.v', (select version from public.statements where id = current_setting('t.m1')::uuid)::text, true);
select is(public.check_entry(pg_temp.entry('T27-A',
  '[{"labourer_id":"17000000-0000-0000-0000-000000000003","days":{"mon":true,"thu":true}}]'),
  current_setting('t.m1')::uuid, current_setting('t.v')::int) ->> 'message', 'Nothing has changed.',
  'edit: no change yet is reported');
select is(public.check_entry(pg_temp.entry('T27-A',
  '[{"labourer_id":"17000000-0000-0000-0000-000000000003","days":{"mon":true}}]'),
  current_setting('t.m1')::uuid, current_setting('t.v')::int) ->> 'ok', 'true', 'edit: a real change passes');
select is((select version from public.statements where id = current_setting('t.m1')::uuid)::text, current_setting('t.v'),
  '… and the entry is not changed by the check');
select is((select count(*)::int from public.statement_lines where statement_id = current_setting('t.m1')::uuid and thu), 1,
  '… its lines neither');
select is(public.check_entry(pg_temp.entry('T27-A',
  '[{"labourer_id":"17000000-0000-0000-0000-000000000001","days":{"mon":true,"thu":true}}]'),
  current_setting('t.m1')::uuid, current_setting('t.v')::int) -> 'clashes' -> 0 ->> 'labourer_name', 'T27 Abhijit',
  'edit: a clash in the changed entry is listed');
select is(public.check_entry(pg_temp.entry('T27-A', '[]'), current_setting('t.m1')::uuid, 0) ->> 'message',
  'This entry was changed since you opened it, so your changes were not saved. Please open it again.',
  'edit: an old version is reported');

-- ------------------------------------------------------------------ attendance: who is already in an entry
select is((public.get_attendance('VC', '2026-10-26') -> 'in_entries' -> 0 ->> 'labourer_id'),
  '17000000-0000-0000-0000-000000000003', 'Mark attendance lists who is already in an entry that day');
select is(jsonb_array_length(public.get_attendance('VC', '2026-10-27') -> 'in_entries'), 0, '… and nobody on a free day');

-- ------------------------------------------------------------------ access
select pg_temp.as_user('b7000000-0000-0000-0000-000000000002');
select throws_ok($$select public.entry_day_clashes('weekly', 'VC', '2026-10-31', '[]'::jsonb)$$, '42501', null,
  'the clash list is not callable directly');
select is(public.check_entry(pg_temp.entry('T27-B',
  '[{"labourer_id":"17000000-0000-0000-0000-000000000001","days":{"thu":true}}]')) -> 'clashes', '[]'::jsonb,
  'check_entry on a road I can''t access lists no clashes');
select is(public.check_entry(pg_temp.entry('T27-B',
  '[{"labourer_id":"17000000-0000-0000-0000-000000000001","days":{"thu":true}}]')) ->> 'message',
  'You don''t have access to this road.', '… and says so');

select * from finish();
rollback;
