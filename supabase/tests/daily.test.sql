-- pgTAP tests for v2.2.12: daily entries. Safe on live (rolled back); dates relative to today (IST).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);

insert into auth.users (id, email) values
  ('a4000000-0000-0000-0000-000000000001', '919000000041@phone.rick.local'),
  ('b4000000-0000-0000-0000-000000000001', '919000000042@phone.rick.local');
insert into public.profiles (id, full_name, phone, role, road_access, active) values
  ('a4000000-0000-0000-0000-000000000001', 'T24 DGM', '+919000000041', 'admin',      'ALL', true),
  ('b4000000-0000-0000-0000-000000000001', 'T24 Sup', '+919000000042', 'supervisor', 'ALL', true);
insert into public.labourers (id, road_code, full_name) values
  ('14000000-0000-0000-0000-000000000001', 'KK', 'T24 Lab One'),
  ('14000000-0000-0000-0000-000000000002', 'KK', 'T24 Lab Two'),
  ('14000000-0000-0000-0000-000000000003', 'KK', 'T24 Lab Three');
-- A known plan for the maths (BW 800, GC 200), rolled back at the end.
update public.wage_plans set is_default = false where is_default;
with p as (insert into public.wage_plans (name, active, is_default) values ('T24 plan', true, true) returning id)
insert into public.wage_plan_components (plan_id, kind, code, name, rate, position)
select id, 'basic', 'BW', 'Basic wage', 800, 0 from p union all select id, 'work', 'GC', 'Grass cutting', 200, 1 from p;
select set_config('t.today', public.today_ist()::text, true);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b4000000-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- ------------------------------------------------------------------ date window (IST)
select throws_ok(format($j$select public.submit_statement('{"entry_type":"daily","road_code":"KK","work_date":"%s","section":"T24-W",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000001"}]}')$j$, current_setting('t.today')::date + 1),
  'P0001', 'You can''t enter a day that hasn''t come yet.', 'daily: tomorrow is refused');
select throws_ok(format($j$select public.submit_statement('{"entry_type":"daily","road_code":"KK","work_date":"%s","section":"T24-W",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000001"}]}')$j$, current_setting('t.today')::date - 5),
  'P0001', 'Daily entries can only be made for today and the 4 days before.', 'daily: today − 5 is refused');
select set_config('t.d4', public.submit_statement(format($j${"entry_type":"daily","road_code":"KK","work_date":"%s","section":"T24-W",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000003"}]}$j$, current_setting('t.today')::date - 4)::jsonb)::text, true);
select ok(current_setting('t.d4') <> '', 'daily: today − 4 is allowed');

-- ------------------------------------------------------------------ a daily entry for today
select set_config('t.d1', public.submit_statement(format($j${"entry_type":"daily","road_code":"KK","work_date":"%s","section":"T24-A",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000001","days":{"mon":true,"tue":true,"wed":true},
            "work":{"GC":1},"deduction":100,
            "extras":[{"name":"Culvert","description":"Ch 1+200","amount":300,"qty":5}]}]}$j$,
  current_setting('t.today'))::jsonb)::text, true);
select ok((select entry_type = 'daily' and period_start = week_ending and period_end = week_ending
                  and week_ending = current_setting('t.today')::date
           from public.statements where id = current_setting('t.d1')::uuid), 'daily: one date is stored as its period');
select is((select days::int from public.statement_lines where statement_id = current_setting('t.d1')::uuid), 1,
  'daily: the labourer is present on that one day (days sent are ignored)');
select is((select net from public.statement_lines where statement_id = current_setting('t.d1')::uuid), 800 + 200 + 300 - 100,
  'daily: basic × 1 + grass cutting × 1 + extra − deduction');
select ok((select extras -> 0 -> 'qty' is null from public.statement_lines where statement_id = current_setting('t.d1')::uuid),
  'daily: extra work has no quantity');
select throws_ok(format($j$select public.submit_statement('{"entry_type":"daily","road_code":"KK","work_date":"%s","section":"T24-B",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000002","work":{"GC":2}}]}')$j$, current_setting('t.today')),
  'P0001', 'T24 Lab Two: grass cutting days (2) can''t be more than attendance days (1).', 'daily: a work type is Yes / No only');

-- ------------------------------------------------------------------ duplicates
select throws_ok(format($j$select public.submit_statement('{"entry_type":"daily","road_code":"KK","work_date":"%s","section":" t24-a ",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000002"}]}')$j$, current_setting('t.today')),
  'P0001', 'A daily entry for this road, date and section already exists.', 'daily: one entry per road, date and section');
select throws_ok(format($j$select public.submit_statement('{"entry_type":"daily","road_code":"KK","work_date":"%s","section":"T24-C",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000001"}]}')$j$, current_setting('t.today')),
  'P0001', format('T24 Lab One is already in daily entry #%s for %s.',
                  (select entry_no from public.statements where id = current_setting('t.d1')::uuid),
                  to_char(current_setting('t.today')::date, 'Dy DD Mon')),
  'daily / daily: the same labourer can''t be in two entries on one date');
select set_config('t.d2', public.submit_statement(format($j${"entry_type":"daily","road_code":"KK","work_date":"%s","section":"T24-C",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000002"}]}$j$, current_setting('t.today'))::jsonb)::text, true);
select ok(current_setting('t.d2') <> '', 'daily: another labourer on the same date is fine');

-- Weekly entry for the current week: Lab One present today clashes, other days are fine.
select set_config('t.cur', (select period_end::text from public.period_for(current_setting('t.today')::date)), true);
select set_config('t.dow', (array['mon','tue','wed','thu','fri','sat','sun'])[extract(isodow from current_setting('t.today')::date)::int], true);
select set_config('t.other', (array['mon','tue','wed','thu','fri','sat','sun'])[extract(isodow from current_setting('t.today')::date - 1)::int], true);
select throws_ok(format($j$select public.submit_statement('{"road_code":"KK","week_ending":"%s","section":"T24-WK",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000001","days":{"%s":true}}]}')$j$,
  current_setting('t.cur'), current_setting('t.dow')),
  'P0001', format('T24 Lab One is already in daily entry #%s for %s.',
                  (select entry_no from public.statements where id = current_setting('t.d1')::uuid),
                  to_char(current_setting('t.today')::date, 'Dy DD Mon')),
  'weekly / daily: a weekly entry can''t mark a labourer present on a day already in a daily entry');
select lives_ok(format($j$select public.submit_statement('{"road_code":"KK","week_ending":"%s","section":"T24-WK2",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000003","days":{"%s":true}}]}')$j$,
  current_setting('t.cur'), current_setting('t.dow')),
  'weekly: a labourer who is not in a daily entry that day is fine');
select throws_ok(format($j$select public.submit_statement('{"entry_type":"daily","road_code":"KK","work_date":"%s","section":"T24-E",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000003"}]}')$j$, current_setting('t.today')),
  'P0001', format('T24 Lab Three is already in weekly entry #%s for %s.',
                  (select entry_no from public.statements where section = 'T24-WK2'),
                  to_char(current_setting('t.today')::date, 'Dy DD Mon')),
  'daily / weekly: a daily entry can''t add a labourer already present that day in a weekly entry');

-- ------------------------------------------------------------------ rejected entries don't count; revisions don't clash
select set_config('request.jwt.claims', '{"sub":"a4000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.review_statement(current_setting('t.d2')::uuid, 'rejected', 'Wrong section');
select set_config('request.jwt.claims', '{"sub":"b4000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok(format($j$select public.submit_statement('{"entry_type":"daily","road_code":"KK","work_date":"%s","section":"T24-F",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000002"}]}')$j$, current_setting('t.today')),
  'a rejected entry no longer blocks the labourer');
-- A labour-rejected daily entry and its revision (same labourers, same date) don't clash.
select set_config('t.r0', public.submit_statement(format($j${"entry_type":"daily","road_code":"KK","work_date":"%s","section":"T24-R",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000001"},{"labourer_id":"14000000-0000-0000-0000-000000000002"}]}$j$,
  current_setting('t.today')::date - 1)::jsonb)::text, true);
select set_config('request.jwt.claims', '{"sub":"a4000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.review_statement(current_setting('t.r0')::uuid, 'approved', null, null,
  format('[{"line_id":"%s","reason":"Absent"}]', (select id from public.statement_lines
         where statement_id = current_setting('t.r0')::uuid and position = 2))::jsonb);
select set_config('request.jwt.claims', '{"sub":"b4000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok(format($j$select public.submit_statement('{"entry_type":"daily","road_code":"KK","work_date":"%s","section":"T24-R",
  "resubmission_of":"%s","lines":[{"labourer_id":"14000000-0000-0000-0000-000000000001"},{"labourer_id":"14000000-0000-0000-0000-000000000002"}]}')$j$,
  current_setting('t.today')::date - 1, current_setting('t.r0')),
  'a revision of a labour-rejected daily entry may list the same labourers on the same date');

-- Editing a pending daily entry: same date stays; a date outside the window is refused.
select is(public.update_statement(current_setting('t.d1')::uuid, 1, format($j${"work_date":"%s",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000001","work":{"GC":0},"deduction":0}]}$j$,
  current_setting('t.today'))::jsonb), 2, 'daily: editing keeps the date');
select throws_ok(format($j$select public.update_statement('%s', 2, '{"work_date":"%s",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000001"}]}')$j$,
  current_setting('t.d1'), current_setting('t.today')::date - 5),
  'P0001', 'Daily entries can only be made for today and the 4 days before.', 'daily: a new date must be inside the window');
select is((select changes -> 0 ->> 'what' from public.statement_edits where statement_id = current_setting('t.d1')::uuid
           order by at limit 1) <> 'week ending', true, 'daily: edit history doesn''t call the date "week ending"');

-- The DGM follows the same window.
select set_config('request.jwt.claims', '{"sub":"a4000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok(format($j$select public.submit_statement('{"entry_type":"daily","road_code":"KK","work_date":"%s","section":"T24-G",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000002"}]}')$j$, current_setting('t.today')::date - 5),
  'P0001', 'Daily entries can only be made for today and the 4 days before.', 'the DGM has the same daily window');
select throws_ok($j$select public.submit_statement('{"entry_type":"monthly","road_code":"KK","week_ending":"2026-11-21","section":"x",
  "lines":[{"labourer_id":"14000000-0000-0000-0000-000000000002"}]}')$j$,
  'P0001', 'Unknown kind of entry.', 'only daily and weekly entries exist');
reset role;

-- ------------------------------------------------------------------ totals and developer filter
select ok((public.dashboard_summary() ->> 'week_total')::int >= (select total_net from public.statements where id = current_setting('t.d1')::uuid),
  'this week''s total includes daily entries');
select is((public.dev_entries('{"type":"daily","search":"T24-"}'::jsonb, 50, 0) ->> 'total')::int,
  (select count(*)::int from public.statements where entry_type = 'daily' and section like 'T24-%'),
  'developer Entries can filter by type');
select is((public.dev_entries('{"type":"weekly","search":"T24-"}'::jsonb, 50, 0) ->> 'total')::int, 1,
  'developer Entries: weekly only');

select * from finish();
rollback;
