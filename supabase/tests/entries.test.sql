-- pgTAP tests for v2.2.x: developer entry deletion, wage plans, edits, revisions,
-- labourer rejection, extra work. Safe on the live database (everything is rolled
-- back; filters are scoped to this file's own sections, which start with "T22-").
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(90);

-- ------------------------------------------------------------------ fixtures
insert into auth.users (id, email) values
  ('a2000000-0000-0000-0000-000000000001', '919000000021@phone.rick.local'),
  ('b2000000-0000-0000-0000-000000000001', '919000000022@phone.rick.local'),
  ('c2000000-0000-0000-0000-000000000001', '919000000023@phone.rick.local');
insert into public.profiles (id, full_name, phone, role, road_access, active) values
  ('a2000000-0000-0000-0000-000000000001', 'T22 DGM',   '+919000000021', 'admin',      'ALL', true),
  ('b2000000-0000-0000-0000-000000000001', 'T22 Sup',   '+919000000022', 'supervisor', 'KK',  true),
  ('c2000000-0000-0000-0000-000000000001', 'T22 Other', '+919000000023', 'supervisor', 'ALL', true);
insert into public.labourers (id, road_code, full_name) values
  ('12000000-0000-0000-0000-000000000001', 'KK', 'T22 Lab One'),
  ('12000000-0000-0000-0000-000000000002', 'KK', 'T22 Lab Two'),
  ('12000000-0000-0000-0000-000000000003', 'KK', 'T22 Lab Three');

insert into auth.users (id, email)
  select 'f2000000-0000-0000-0000-000000000001', '910000009895@phone.rick.local'
  where public.developer_id() is null;
select public.dev_create_developer('f2000000-0000-0000-0000-000000000001', 'T22 Developer')
  where public.developer_id() is null;
select set_config('t.dev', public.developer_id()::text, true);

-- Supervisor sends three entries; the DGM approves one and rejects one.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('t.e1', public.submit_statement($j${"road_code":"KK","week_ending":"2026-10-31","section":"T22-A",
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000001","days":{"mon":true,"tue":true}}]}$j$::jsonb)::text, true);
select set_config('t.e2', public.submit_statement($j${"road_code":"KK","week_ending":"2026-10-31","section":"T22-B",
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000002","days":{"mon":true}}]}$j$::jsonb)::text, true);
select set_config('t.e3', public.submit_statement($j${"road_code":"KK","week_ending":"2026-10-31","section":"T22-C",
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000003","days":{"fri":true}}]}$j$::jsonb)::text, true);
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.review_statement(current_setting('t.e1')::uuid, 'approved', null);
select public.review_statement(current_setting('t.e2')::uuid, 'rejected', 'Wrong section');
-- The rejected one is fixed and resent (a linked resubmission).
select set_config('request.jwt.claims', '{"sub":"b2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('t.e4', public.submit_statement(format($j${"road_code":"KK","week_ending":"2026-10-31","section":"T22-B",
  "resubmission_of":"%s",
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000002","days":{"mon":true,"tue":true}}]}$j$,
  current_setting('t.e2'))::jsonb)::text, true);

-- ================================================================== v2.2.1 developer: delete entries
-- DGM (signed in) can't delete entries in any way.
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok(format($$delete from public.statements where id = '%s'$$, current_setting('t.e3')),
  '42501', null, 'v2.2.1: DGM cannot delete an entry directly');
select throws_ok(format($$select public.dev_delete_entry('a2000000-0000-0000-0000-000000000001', '%s')$$, current_setting('t.e3')),
  '42501', null, 'v2.2.1: DGM cannot call the developer delete');
select throws_ok($$select public.dev_entries('{}'::jsonb, 50, 0)$$, '42501', null, 'v2.2.1: DGM cannot list via developer tools');
reset role;

select ok((select count(distinct entry_no) = 4 from public.statements
           where id in (current_setting('t.e1')::uuid, current_setting('t.e2')::uuid,
                        current_setting('t.e3')::uuid, current_setting('t.e4')::uuid)),
  'v2.2.1: each entry gets its own number');
select is((public.dev_entries('{"search":"T22-","status":"approved"}'::jsonb, 50, 0) ->> 'total')::int, 1,
  'v2.2.1: list filters by status and search');
select is((public.dev_entries('{"search":"T22-"}'::jsonb, 50, 0) -> 'by_status' ->> 'rejected')::int, 1,
  'v2.2.1: list gives a status breakdown');
select throws_ok(format($$select public.dev_delete_entries_filtered('%s', '{}', %s, false)$$, current_setting('t.dev'),
                        public.dev_entries_filtered_impact('{}') ->> 'entries'),
  'P0001', 'No filter is set and approved entries would be deleted. Tick "Include approved entries" to go ahead.',
  'v2.2.1: delete-all without a filter needs "Include approved entries"');

-- Final entries still can't be edited or deleted by anyone without the developer tool.
select throws_ok(format($$update public.statements set section = 'X' where id = '%s'$$, current_setting('t.e1')),
  'P0001', 'This statement is final and can''t be changed.', 'v2.2.1: approved entry still cannot be edited');
select throws_ok(format($$delete from public.statements where id = '%s'$$, current_setting('t.e1')),
  'P0001', 'This statement is final and can''t be changed.', 'v2.2.1: approved entry cannot be deleted without the developer tool');

-- Single delete of an approved entry, with full data in the audit log.
select is((public.dev_delete_entry(current_setting('t.dev')::uuid, current_setting('t.e1')::uuid) ->> 'deleted')::int, 1,
  'v2.2.1: developer deletes an approved entry');
select is((select count(*) from public.statement_lines where statement_id = current_setting('t.e1')::uuid), 0::bigint,
  'v2.2.1: its lines are deleted too');
select ok((select details -> 'old' -> 'lines' -> 0 ->> 'labourer_name' = 'T22 Lab One'
             and details -> 'old' ->> 'status' = 'approved'
           from public.audit_log where action = 'dev.entry_deleted' and entity_id = current_setting('t.e1')),
  'v2.2.1: audit log keeps the full deleted entry');

-- Deleting the rejected original also deletes the resubmission made from it.
select is((public.dev_entry_detail(current_setting('t.e2')::uuid) -> 'impact' ->> 'linked')::int, 1,
  'v2.2.1: impact lists the linked resubmission');
select is((public.dev_delete_entry(current_setting('t.dev')::uuid, current_setting('t.e2')::uuid) ->> 'deleted')::int, 2,
  'v2.2.1: deleting an original removes its resubmission too');

-- Delete all (filtered): the confirmed count must match.
select throws_ok(format($$select public.dev_delete_entries_filtered('%s', '{"search":"T22-"}', 99, false)$$, current_setting('t.dev')),
  'P0001', 'The list changed since you opened it. Nothing was deleted. Please check and try again.',
  'v2.2.1: bulk delete refuses when the count changed');
select is((public.dev_delete_entries_filtered(current_setting('t.dev')::uuid, '{"search":"T22-"}', 1, false) ->> 'deleted')::int, 1,
  'v2.2.1: bulk delete removes the filtered entries');
select ok(exists (select 1 from public.audit_log where action = 'dev.entries_deleted' and (details ->> 'count')::int = 1),
  'v2.2.1: bulk delete is logged');

-- ================================================================== v2.2.2 wage plans
select ok(public.default_plan_id() is not null, 'v2.2.2: there is a default plan');
select ok(not exists (select 1 from public.statements where plan_snapshot is null)
          and not exists (select 1 from public.statement_lines where plan_snapshot is null),
  'v2.2.2: every existing entry and line has a plan copy');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('t.p1', public.create_wage_plan($j${"description":"T22 plan one","components":[
  {"kind":"basic","code":"BW","name":"Basic wage","rate":900},
  {"kind":"work","code":"GC","name":"Grass cutting","rate":300},
  {"kind":"work","code":"WD","name":"Weeding","rate":400}]}$j$)::text, true);
select set_config('t.p2', public.create_wage_plan($j${"name":"T22 Two","components":[
  {"kind":"basic","code":"BW","name":"Basic wage","rate":1000}]}$j$)::text, true);
select set_config('t.p3', public.create_wage_plan($j${"name":"T22 Off","active":false,"components":[
  {"kind":"basic","code":"BW","name":"Basic wage","rate":500}]}$j$)::text, true);
select is((select x ->> 'name' from jsonb_array_elements(public.list_wage_plans()) x where (x ->> 'id')::bigint = current_setting('t.p1')::bigint), 'BW:900; GC:300; WD:400',
  'v2.2.2: a plan without a name is named from its rates');
select throws_ok($$select public.create_wage_plan('{"components":[{"kind":"work","code":"GC","name":"Grass","rate":1}]}')$$,
  'P0001', 'A wage plan needs exactly one basic wage.', 'v2.2.2: a plan needs a basic wage');
select throws_ok($$select public.create_wage_plan('{"is_default":true,"active":false,"components":[{"kind":"basic","code":"BW","name":"B","rate":1}]}')$$,
  'P0001', 'The default plan must be active.', 'v2.2.2: the default plan must be active');

-- Supervisor: only active plans; entry plan + per-labourer override; copies stored.
select set_config('request.jwt.claims', '{"sub":"b2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select ok(not exists (select 1 from jsonb_array_elements(public.list_wage_plans()) x where x ->> 'name' = 'T22 Off')
          and exists (select 1 from jsonb_array_elements(public.list_wage_plans()) x where x ->> 'name' = 'T22 Two'),
  'v2.2.2: supervisors see only active plans');
select is((select count(*) from public.wage_plans where name = 'T22 Off'), 0::bigint,
  'v2.2.2: inactive plans are hidden from supervisors in the table too');
select set_config('t.e5', public.submit_statement(format($j${"road_code":"KK","week_ending":"2026-10-24","section":"T22-P",
  "plan_id":%s,
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000001","days":{"mon":true,"tue":true,"wed":true},
            "work":{"GC":2,"WD":1},"deduction":100},
           {"labourer_id":"12000000-0000-0000-0000-000000000002","days":{"mon":true,"tue":true},"plan_id":%s}]}$j$,
  current_setting('t.p1'), current_setting('t.p2'))::jsonb)::text, true);
select is((select net from public.statement_lines where statement_id = current_setting('t.e5')::uuid and position = 1),
  3*900 + 2*300 + 1*400 - 100, 'v2.2.2: wages from the entry plan (BW + GC + WD − deduction)');
select is((select net from public.statement_lines where statement_id = current_setting('t.e5')::uuid and position = 2),
  2*1000, 'v2.2.2: overridden labourer is paid from their own plan');
select ok((select plan_overridden and plan_snapshot ->> 'name' = 'T22 Two'
           from public.statement_lines where statement_id = current_setting('t.e5')::uuid and position = 2),
  'v2.2.2: override is marked and its plan copy stored');
select is((select total_net from public.statements where id = current_setting('t.e5')::uuid), 3*900 + 2*300 + 400 - 100 + 2000,
  'v2.2.2: entry total adds both');
select is((select jsonb_array_length(breakdown) from public.statement_lines
           where statement_id = current_setting('t.e5')::uuid and position = 1), 3,
  'v2.2.2: wage breakdown stored per work type');
select throws_ok(format($j$select public.submit_statement('{"road_code":"KK","week_ending":"2026-10-24","section":"T22-Q",
  "plan_id":%s,"lines":[{"labourer_id":"12000000-0000-0000-0000-000000000003","days":{"mon":true}}]}')$j$, current_setting('t.p3')),
  'P0001', 'That wage plan is not available any more. Choose another.', 'v2.2.2: an inactive plan cannot be used');
select throws_ok(format($j$select public.submit_statement('{"road_code":"KK","week_ending":"2026-10-24","section":"T22-R",
  "plan_id":%s,"lines":[{"labourer_id":"12000000-0000-0000-0000-000000000003","days":{"mon":true},"work":{"WD":1}}]}')$j$,
  current_setting('t.p2')),
  'P0001', 'T22 Lab Three: "WD" is not part of the wage plan T22 Two.', 'v2.2.2: work types must be in the plan');

-- ================================================================== v2.2.3 DGM edits wage plans
select throws_ok(format($$select public.update_wage_plan(%s, '{"name":"Hacked"}')$$, current_setting('t.p1')),
  'P0001', 'Only the DGM can change wage plans.', 'v2.2.3: supervisor cannot edit a plan');
select throws_ok(format($$select public.delete_wage_plan(%s)$$, current_setting('t.p3')),
  'P0001', 'Only the DGM can change wage plans.', 'v2.2.3: supervisor cannot delete a plan');
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('t.v0', (select version::text from public.wage_plans where id = current_setting('t.p1')::bigint), true);
select lives_ok(format($j$select public.update_wage_plan(%s, '{"name":"T22 Edited","components":[
  {"kind":"basic","code":"BW","name":"Basic wage","rate":1200},
  {"kind":"work","code":"GC","name":"Grass cutting","rate":300}]}')$j$, current_setting('t.p1')),
  'v2.2.3: DGM edits name and rates (weeding removed)');
select is((select version from public.wage_plans where id = current_setting('t.p1')::bigint),
  current_setting('t.v0')::int + 1, 'v2.2.3: plan version goes up when rates change');
select is((select net from public.statement_lines where statement_id = current_setting('t.e5')::uuid and position = 1),
  3*900 + 2*300 + 1*400 - 100, 'v2.2.3: a pending entry keeps the rates it was sent with');
select ok((select plan_snapshot ->> 'name' = 'BW:900; GC:300; WD:400' from public.statements where id = current_setting('t.e5')::uuid),
  'v2.2.3: and keeps its plan copy (old name)');
select ok((select details -> 'old' ->> 'rates' like '%₹900%' and details -> 'new' ->> 'rates' like '%₹1200%'
             and details -> 'new' ->> 'name' = 'T22 Edited'
           from public.audit_log where action = 'plan.updated' and entity_id = current_setting('t.p1')),
  'v2.2.3: the change is logged with old and new values');
select lives_ok(format($$select public.update_wage_plan(%s, '{"active":false}')$$, current_setting('t.p2')),
  'v2.2.3: DGM deactivates a plan');
select is((select version from public.wage_plans where id = current_setting('t.p2')::bigint), 1,
  'v2.2.3: switching a plan off does not count as a rate change');
select throws_ok(format($$select public.delete_wage_plan(%s)$$, current_setting('t.p1')),
  'P0001', 'This plan is used by 1 entry, so it can''t be deleted. Deactivate it instead.',
  'v2.2.3: a plan used by an entry cannot be deleted');
select lives_ok(format($$select public.delete_wage_plan(%s)$$, current_setting('t.p3')), 'v2.2.3: an unused plan can be deleted');
select ok(exists (select 1 from public.audit_log where action = 'plan.deleted' and entity_id = current_setting('t.p3')),
  'v2.2.3: deletion is logged');
select throws_ok(format($$select public.update_wage_plan(%s, '{"is_default":false}')$$, public.default_plan_id()),
  'P0001', 'This is the default plan. Make another plan the default first.', 'v2.2.3: there is always a default plan');
select lives_ok(format($$select public.update_wage_plan(%s, '{"is_default":true}')$$, current_setting('t.p1')),
  'v2.2.3: another plan can be made the default');
select is(public.default_plan_id(), current_setting('t.p1')::bigint, 'v2.2.3: only one default plan');

-- ================================================================== v2.2.4 work types inside a plan
select throws_ok($j$select public.create_wage_plan('{"components":[{"kind":"basic","code":"BW","name":"Basic","rate":900},
  {"kind":"work","code":"BW","name":"Again","rate":1}]}')$j$,
  'P0001', 'The short code BW is used twice.', 'v2.2.4: short codes are unique in a plan');
select throws_ok($j$select public.create_wage_plan('{"components":[{"kind":"basic","code":"BW","name":"Basic","rate":900},
  {"kind":"work","code":"1X","name":"Drains","rate":1}]}')$j$,
  'P0001', 'Drains: the short code must be 1–6 capital letters or numbers, starting with a letter.',
  'v2.2.4: short codes must be letters/numbers');
select throws_ok(format($j$select public.create_wage_plan('{"components":[{"kind":"basic","code":"BW","name":"Basic","rate":900},%s]}')$j$,
  (select string_agg(format('{"kind":"work","code":"W%s","name":"W%s","rate":1}', i, i), ',') from generate_series(1, 12) i)),
  'P0001', 'A wage plan can have at most 12 work types.', 'v2.2.4: at most 12 work types');
select set_config('t.p4', public.create_wage_plan($j${"components":[
  {"kind":"basic","code":"DW","name":"Daily wage","rate":800},
  {"kind":"work","code":"DC","name":"Drain cleaning","rate":250},
  {"kind":"work","code":"WE","name":"Weeding","rate":120}]}$j$)::text, true);
select is((select x ->> 'name' from jsonb_array_elements(public.list_wage_plans()) x
           where (x ->> 'id')::bigint = current_setting('t.p4')::bigint), 'DW:800; DC:250; WE:120',
  'v2.2.4: custom work types and codes make the auto name');
select set_config('request.jwt.claims', '{"sub":"b2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('t.e6', public.submit_statement(format($j${"road_code":"KK","week_ending":"2026-10-24","section":"T22-W",
  "plan_id":%s,"lines":[{"labourer_id":"12000000-0000-0000-0000-000000000003",
  "days":{"mon":true,"tue":true,"wed":true,"thu":true},"work":{"DC":3,"WE":4},"deduction":0}]}$j$,
  current_setting('t.p4'))::jsonb)::text, true);
select is((select net from public.statement_lines where statement_id = current_setting('t.e6')::uuid), 4*800 + 3*250 + 4*120,
  'v2.2.4: pay = daily wage × days + each work type × its days');
select is((select breakdown -> 1 ->> 'name' from public.statement_lines where statement_id = current_setting('t.e6')::uuid),
  'Drain cleaning', 'v2.2.4: breakdown names each work type');
select throws_ok(format($j$select public.submit_statement('{"road_code":"KK","week_ending":"2026-10-24","section":"T22-X",
  "plan_id":%s,"lines":[{"labourer_id":"12000000-0000-0000-0000-000000000002","days":{"mon":true},"work":{"WE":2}}]}')$j$,
  current_setting('t.p4')),
  'P0001', 'T22 Lab Two: weeding days (2) can''t be more than attendance days (1).', 'v2.2.4: work days ≤ days present');

-- ================================================================== v2.2.5 supervisor edits a pending entry
-- e6 (pending, by T22 Sup, plan p4). Edit: other section, add a labourer, change days.
select is(public.update_statement(current_setting('t.e6')::uuid, 1, format($j${"section":"T22-W2","plan_id":%s,
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000003","days":{"mon":true,"tue":true},"work":{"DC":1}},
           {"labourer_id":"12000000-0000-0000-0000-000000000001","days":{"fri":true}}]}$j$, current_setting('t.p4'))::jsonb),
  2, 'v2.2.5: the sender edits their pending entry (version 1 → 2)');
select is((select total_net from public.statements where id = current_setting('t.e6')::uuid), 2*800 + 250 + 800,
  'v2.2.5: totals are recalculated after the edit');
select ok((select section = 'T22-W2' and edit_count = 1 and labourer_count = 2 from public.statements
           where id = current_setting('t.e6')::uuid), 'v2.2.5: section and labourers changed');
select ok((select changes @> '[{"what":"section","old":"T22-W","new":"T22-W2"}]'::jsonb
                  and changes @> '[{"what":"T22 Lab Three – days","old":"Mon Tue Wed Thu","new":"Mon Tue"}]'::jsonb
                  and exists (select 1 from jsonb_array_elements(changes) c where c ->> 'what' = 'T22 Lab One')
           from public.statement_edits where statement_id = current_setting('t.e6')::uuid),
  'v2.2.5: edit history lists what changed (old → new)');
select throws_ok(format($j$select public.update_statement('%s', 1, '{"lines":[{"labourer_id":"12000000-0000-0000-0000-000000000003","days":{"mon":true}}]}')$j$,
  current_setting('t.e6')),
  'P0001', 'This entry was changed since you opened it, so your changes were not saved. Please open it again.',
  'v2.2.5: a save from an old copy is refused (version check)');
select set_config('request.jwt.claims', '{"sub":"c2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok(format($j$select public.update_statement('%s', 2, '{"lines":[{"labourer_id":"12000000-0000-0000-0000-000000000003","days":{"mon":true}}]}')$j$,
  current_setting('t.e6')),
  'P0001', 'Only the person who sent this entry can change it.', 'v2.2.5: another supervisor cannot edit it');
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*) from public.statement_edits where statement_id = current_setting('t.e6')::uuid), 1::bigint,
  'v2.2.5: the DGM can see the edit history');
select throws_ok(format($$select public.review_statement('%s', 'approved', null, 1)$$, current_setting('t.e6')),
  'P0001', 'The supervisor changed this entry while you were looking at it. Please check it again.',
  'v2.2.5: the DGM cannot approve an out-of-date view');
select lives_ok(format($$select public.review_statement('%s', 'approved', null, 2)$$, current_setting('t.e6')),
  'v2.2.5: the DGM approves the current version');
select set_config('request.jwt.claims', '{"sub":"b2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok(format($j$select public.update_statement('%s', 2, '{"lines":[{"labourer_id":"12000000-0000-0000-0000-000000000003","days":{"mon":true}}]}')$j$,
  current_setting('t.e6')),
  'P0001', 'The DGM has already approved this entry, so your changes were not saved.',
  'v2.2.5: an approved entry cannot be edited (save fails with a clear message)');
select throws_ok(format($$update public.statements set section = 'X' where id = '%s'$$, current_setting('t.e5')),
  '42501', null, 'v2.2.5: no direct edits of a pending entry');

-- ================================================================== v2.2.6 edit & resend a rejected entry
select set_config('t.e7', public.submit_statement($j${"road_code":"KK","week_ending":"2026-10-17","section":"T22-R",
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000002","days":{"mon":true,"tue":true}}]}$j$::jsonb)::text, true);
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.review_statement(current_setting('t.e7')::uuid, 'rejected', 'Tuesday is wrong');
select set_config('request.jwt.claims', '{"sub":"c2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok(format($j$select public.submit_statement('{"road_code":"KK","week_ending":"2026-10-17","section":"T22-R",
  "resubmission_of":"%s","lines":[{"labourer_id":"12000000-0000-0000-0000-000000000002","days":{"mon":true}}]}')$j$,
  current_setting('t.e7')),
  'P0001', 'Only your own rejected (or labour-rejected) statements can be fixed and resent.', 'v2.2.6: only the sender can resend');
select set_config('request.jwt.claims', '{"sub":"b2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('t.e8', public.submit_statement(format($j${"road_code":"KK","week_ending":"2026-10-17","section":"T22-R",
  "resubmission_of":"%s","lines":[{"labourer_id":"12000000-0000-0000-0000-000000000002","days":{"mon":true}}]}$j$,
  current_setting('t.e7'))::jsonb)::text, true);
select ok((select resubmission_of = current_setting('t.e7')::uuid and status = 'pending' and entry_no > 0
           from public.statements where id = current_setting('t.e8')::uuid),
  'v2.2.6: a new entry is created, linked to the original');
select ok((select status = 'rejected' and review_note = 'Tuesday is wrong' and total_days = 2
           from public.statements where id = current_setting('t.e7')::uuid),
  'v2.2.6: the rejected original is unchanged (reason kept)');
select throws_ok(format($j$select public.submit_statement('{"road_code":"KK","week_ending":"2026-10-17","section":"T22-R2",
  "resubmission_of":"%s","lines":[{"labourer_id":"12000000-0000-0000-0000-000000000002","days":{"mon":true}}]}')$j$,
  current_setting('t.e7')),
  'P0001', format('This statement was already resent as #%s. Open that one instead.',
                  (select entry_no from public.statements where id = current_setting('t.e8')::uuid)),
  'v2.2.6: a rejected entry can be resent only once');

-- ================================================================== v2.2.8 reject individual labourers
select set_config('t.l0', public.submit_statement($j${"road_code":"KK","week_ending":"2026-10-10","section":"T22-L",
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000001","days":{"mon":true,"tue":true}},
           {"labourer_id":"12000000-0000-0000-0000-000000000002","days":{"mon":true}}]}$j$::jsonb)::text, true);
select set_config('t.l0b', (select id::text from public.statement_lines
  where statement_id = current_setting('t.l0')::uuid and position = 2), true);
select set_config('t.l0a', (select id::text from public.statement_lines
  where statement_id = current_setting('t.l0')::uuid and position = 1), true);
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok(format($j$select public.review_statement('%s', 'approved', null, null, '[{"line_id":"%s","reason":" "}]')$j$,
  current_setting('t.l0'), current_setting('t.l0b')),
  'P0001', 'Please give a reason for rejecting T22 Lab Two.', 'v2.2.8: a rejected labourer needs a reason');
select throws_ok(format($j$select public.review_statement('%s', 'approved', null, null,
  '[{"line_id":"%s","reason":"x"},{"line_id":"%s","reason":"y"}]')$j$,
  current_setting('t.l0'), current_setting('t.l0a'), current_setting('t.l0b')),
  'P0001', 'All labourers are rejected. Reject the whole entry instead.', 'v2.2.8: not all labourers can be rejected');
select lives_ok(format($j$select public.review_statement('%s', 'approved', null, null, '[{"line_id":"%s","reason":"Was on leave"}]')$j$,
  current_setting('t.l0'), current_setting('t.l0b')), 'v2.2.8: DGM approves with one labourer rejected');
select is((select status::text from public.statements where id = current_setting('t.l0')::uuid), 'labour_rejected',
  'v2.2.8: the entry becomes "Labour rejected"');
select ok((select rejected and reject_reason = 'Was on leave' from public.statement_lines where id = current_setting('t.l0b')::uuid),
  'v2.2.8: the labourer is marked rejected with the reason');
select ok((select details -> 'rejected_labourers' -> 0 ->> 'reason' = 'Was on leave'
                  and (details ->> 'net_without_rejected')::int = (select sum(net) from public.statement_lines
                                                                    where statement_id = current_setting('t.l0')::uuid and not rejected)
           from public.audit_log where action = 'statement.labour_rejected' and entity_id = current_setting('t.l0')),
  'v2.2.8: logged with reasons and the adjusted total');

-- Supervisor: an unrelated entry for the same road/week/section is blocked; the revision is allowed.
select set_config('request.jwt.claims', '{"sub":"b2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($j$select public.submit_statement('{"road_code":"KK","week_ending":"2026-10-10","section":"t22-l ",
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000003","days":{"mon":true}}]}')$j$,
  'P0001', format('Entry #%s for this road, week and section has rejected labourers. Open it and use Edit & resend.',
                  (select entry_no from public.statements where id = current_setting('t.l0')::uuid)),
  'v2.2.8: a labour-rejected entry still holds its road/week/section');
select set_config('t.r1', public.submit_statement(format($j${"road_code":"KK","week_ending":"2026-10-10","section":"T22-L",
  "resubmission_of":"%s","lines":[{"labourer_id":"12000000-0000-0000-0000-000000000001","days":{"mon":true,"tue":true}}]}$j$,
  current_setting('t.l0'))::jsonb)::text, true);
select is((select status::text from public.statements where id = current_setting('t.r1')::uuid), 'pending',
  'v2.2.8: the revision is sent for approval');
-- DGM rejects the revision: the original stays labour-rejected.
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.review_statement(current_setting('t.r1')::uuid, 'rejected', 'Still wrong');
select is((select status::text from public.statements where id = current_setting('t.l0')::uuid), 'labour_rejected',
  'v2.2.8: if the revision is rejected the original stays "Labour rejected"');
-- Supervisor fixes the rejected revision; DGM approves → the original is superseded.
select set_config('request.jwt.claims', '{"sub":"b2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('t.r2', public.submit_statement(format($j${"road_code":"KK","week_ending":"2026-10-10","section":"T22-L",
  "resubmission_of":"%s","lines":[{"labourer_id":"12000000-0000-0000-0000-000000000001","days":{"mon":true}}]}$j$,
  current_setting('t.r1'))::jsonb)::text, true);
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.review_statement(current_setting('t.r2')::uuid, 'approved');
select is((select status::text from public.statements where id = current_setting('t.l0')::uuid), 'superseded',
  'v2.2.8: when the revision is approved the original becomes "Superseded"');
select is((select status::text from public.statements where id = current_setting('t.r1')::uuid), 'rejected',
  'v2.2.8: the rejected revision in between stays rejected');
select is((select count(*) from public.statements where section = 'T22-L' and status = 'approved'), 1::bigint,
  'v2.2.8: only one of original / revisions counts (approved)');
reset role;
select throws_ok(format($$update public.statements set status = 'superseded' where id = '%s'$$, current_setting('t.e6')),
  'P0001', 'This statement is final and can''t be changed.', 'v2.2.8: nobody can set "Superseded" by hand');
select throws_ok(format($$update public.statements set section = 'X' where id = '%s'$$, current_setting('t.l0')),
  'P0001', 'This statement is final and can''t be changed.', 'v2.2.8: a superseded entry is final');

-- ================================================================== v2.2.9 extra work outside the plan
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('t.x1', public.submit_statement(format($j${"road_code":"KK","week_ending":"2026-10-03","section":"T22-X",
  "plan_id":%s,"lines":[{"labourer_id":"12000000-0000-0000-0000-000000000001","days":{"mon":true},"deduction":900,
    "extras":[{"name":"Culvert cleaning","description":"Cleared culvert at Ch 3+200","amount":500,"qty":1},
              {"name":"Night watch","description":"Guarded material, Friday night","amount":300}]}]}$j$,
  current_setting('t.p4'))::jsonb)::text, true);
select is((select net from public.statement_lines where statement_id = current_setting('t.x1')::uuid), 800 + 500 + 300 - 900,
  'v2.2.9: extra work is added to the labourer''s pay (and can cover a deduction)');
select ok((select total_extra = 800 and total_net = 700 from public.statements where id = current_setting('t.x1')::uuid),
  'v2.2.9: the entry total includes extras (total_extra kept separately)');
select is((select jsonb_array_length(jsonb_path_query_array(breakdown, '$[*] ? (@.kind == "extra")'))
           from public.statement_lines where statement_id = current_setting('t.x1')::uuid), 2,
  'v2.2.9: each extra item is its own line in the breakdown');
select throws_ok($j$select public.submit_statement('{"road_code":"KK","week_ending":"2026-10-03","section":"T22-X2",
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000002","days":{"mon":true},
    "extras":[{"name":"Culvert","description":" ","amount":500}]}]}')$j$,
  'P0001', 'T22 Lab Two: extra work "Culvert" needs a short description (up to 200 letters).', 'v2.2.9: description is required');
select throws_ok($j$select public.submit_statement('{"road_code":"KK","week_ending":"2026-10-03","section":"T22-X2",
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000002","days":{"mon":true},
    "extras":[{"name":"Culvert","description":"x","amount":0}]}]}')$j$,
  'P0001', 'T22 Lab Two: extra work "Culvert": enter an amount between ₹1 and ₹1,00,000.', 'v2.2.9: amount is required (more than ₹0)');
select throws_ok($j$select public.submit_statement('{"road_code":"KK","week_ending":"2026-10-03","section":"T22-X2",
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000002","days":{"mon":true},
    "extras":[{"name":" ","description":"x","amount":5}]}]}')$j$,
  'P0001', 'T22 Lab Two: each extra work needs a name (up to 60 letters).', 'v2.2.9: name is required');
select is(public.update_statement(current_setting('t.x1')::uuid, 1, format($j${"plan_id":%s,
  "lines":[{"labourer_id":"12000000-0000-0000-0000-000000000001","days":{"mon":true},"deduction":900,
    "extras":[{"name":"Culvert cleaning","description":"Cleared culvert at Ch 3+200","amount":600,"qty":1},
              {"name":"Night watch","description":"Guarded material, Friday night","amount":300}]}]}$j$,
  current_setting('t.p4'))::jsonb), 2, 'v2.2.9: extras can be edited while pending');
select ok((select changes @> '[{"what":"T22 Lab One – extra"}]'::jsonb from public.statement_edits
           where statement_id = current_setting('t.x1')::uuid),
  'v2.2.9: the edit history shows extra work changes');
reset role;

select * from finish();
rollback;
