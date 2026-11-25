-- pgTAP tests for v2.3.x: live attendance and billing. Safe on live (rolled back).
-- The server clock is pinned with rick.now to a past week: Sun 25 Oct – Sat 31 Oct 2026 (week ending Saturday).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(77);

insert into auth.users (id, email) values
  ('a6000000-0000-0000-0000-000000000001', '919000000061@phone.rick.local'),
  ('b6000000-0000-0000-0000-000000000001', '919000000062@phone.rick.local'),
  ('b6000000-0000-0000-0000-000000000002', '919000000063@phone.rick.local'),
  ('b6000000-0000-0000-0000-000000000003', '919000000064@phone.rick.local');
insert into public.profiles (id, full_name, phone, role, road_access, active) values
  ('a6000000-0000-0000-0000-000000000001', 'T26 DGM',   '+919000000061', 'admin',      'ALL', true),
  ('b6000000-0000-0000-0000-000000000001', 'T26 SupA',  '+919000000062', 'supervisor', 'KK',  true),
  ('b6000000-0000-0000-0000-000000000002', 'T26 SupB',  '+919000000063', 'supervisor', 'KK',  true),
  ('b6000000-0000-0000-0000-000000000003', 'T26 SupVC', '+919000000064', 'supervisor', 'VC',  true);
insert into public.labourers (id, road_code, full_name) values
  ('16000000-0000-0000-0000-000000000001', 'KK', 'T26 Anil'),
  ('16000000-0000-0000-0000-000000000002', 'KK', 'T26 Biju'),
  ('16000000-0000-0000-0000-000000000003', 'KK', 'T26 Chandran');
update public.wage_plans set is_default = false where is_default;
with p as (insert into public.wage_plans (name, active, is_default) values ('T26 plan', true, true) returning id)
insert into public.wage_plan_components (plan_id, kind, code, name, rate, position)
select id, 'basic', 'BW', 'Basic wage', 800, 0 from p union all select id, 'work', 'GC', 'Grass cutting', 200, 1 from p;
set constraints statements_notify_sent immediate;

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.at(p text) returns void language sql as $$ select set_config('rick.now', p, true) $$;
-- A sheet: present labourers (A = Anil, B = Biju, C = Chandran) with "GC" and "X" (₹300 extra) flags.
create function pg_temp.rows(p text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object(
    'labourer_id', '16000000-0000-0000-0000-00000000000' || n,
    'present', position(l in p) > 0,
    'work', case when position(l || 'g' in p) > 0 then '{"GC": true}'::jsonb else '{}'::jsonb end,
    'extras', case when position(l || 'x' in p) > 0
                   then '[{"name":"Culvert","description":"Ch 1+200","amount":300}]'::jsonb else '[]'::jsonb end))
  from (values ('A', 1), ('B', 2), ('C', 3)) v(l, n)
$$;
-- Which bill a KK day is in (att_bill_for is internal, not callable by users).
create function pg_temp.bill(d date) returns public.statements language sql security definer as $$
  select public.att_bill_for('KK', d)
$$;
create function pg_temp.dgm_told(p uuid) returns boolean language sql security definer as $$
  select exists (select 1 from public.notifications where entry_id = p and recipient = 'a6000000-0000-0000-0000-000000000001'
                   and title like 'New weekly bill #% from attendance')
$$;
create function pg_temp.ver(d date) returns int language sql as $$
  select version from public.attendance_sheets where road_code = 'KK' and work_date = d
$$;

set local role authenticated;

-- ------------------------------------------------------------------ marking + deadline (Mon 26 Oct)
select pg_temp.as_user('b6000000-0000-0000-0000-000000000001');
select pg_temp.at('2026-10-26 18:00+05:30');
select is((public.save_attendance('KK', '2026-10-26', pg_temp.rows('Ag Bx')) ->> 'version')::int, 1,
  'a supervisor marks today''s sheet');
select throws_ok($$select public.save_attendance('KK', '2026-10-27', pg_temp.rows('A'))$$,
  'P0001', 'You can''t mark attendance for a day that hasn''t come yet.', 'tomorrow can''t be marked');
select throws_ok($$select public.save_attendance('KK', '2026-10-24', pg_temp.rows('A'))$$,
  'P0001', 'Attendance for Sat 24 Oct was locked at 12:00 PM on Sun 25 Oct.', 'an old day is locked');
select is((public.get_attendance('KK', '2026-10-26') ->> 'editable')::boolean, true, 'today is editable');
select is((select count(*)::int from public.attendance_rows r join public.attendance_sheets s on s.id = r.sheet_id
           where s.work_date = '2026-10-26' and s.road_code = 'KK' and r.present), 2, 'two present, one absent stored');

-- Road access, also through the API tables.
select pg_temp.as_user('b6000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.attendance_sheets where road_code = 'KK'), 0,
  'a VC supervisor can''t read KK sheets');
select is((select count(*)::int from public.attendance_rows r
           where r.labourer_id = '16000000-0000-0000-0000-000000000001'), 0, '… or their rows');
select throws_ok($$select public.save_attendance('KK', '2026-10-26', pg_temp.rows('A'), 1)$$,
  'P0001', 'You don''t have access to this road.', '… and can''t mark them');
select throws_ok($$select public.get_attendance('KK', '2026-10-26')$$,
  'P0001', 'You don''t have access to this road.', '… or open them');
select throws_ok($$insert into public.attendance_sheets (road_code, work_date, marked_by_name) values ('VC', '2026-10-26', 'x')$$,
  '42501', null, 'nobody can write sheets directly');
select throws_ok($$update public.attendance_rows set present = true$$, '42501', null, '… or rows');

-- Two supervisors share the road's sheet.
select pg_temp.as_user('b6000000-0000-0000-0000-000000000002');
select is((select marked_by_name from public.attendance_sheets where road_code = 'KK' and work_date = '2026-10-26'),
  'T26 SupA', 'the second supervisor sees the sheet (marked by the first)');
select throws_ok($$select public.save_attendance('KK', '2026-10-26', pg_temp.rows('A'))$$,
  'P0001', null, 'saving over it without the version is refused');
select is((public.save_attendance('KK', '2026-10-26', pg_temp.rows('Ag Bx'), pg_temp.ver('2026-10-26')) ->> 'edited_by_name'),
  'T26 SupB', 'with the version it is updated; last edited by is shown');
select is((select cardinality(contributors) from public.attendance_sheets where road_code = 'KK' and work_date = '2026-10-26'),
  2, 'both supervisors are recorded');
select throws_ok($$select public.save_attendance('KK', '2026-10-26', pg_temp.rows('A'), 1)$$,
  'P0001', null, 'an old version is refused (no silent overwrite)');

-- Deadline: Monday's sheet until Tuesday 12:00 IST.
select pg_temp.as_user('b6000000-0000-0000-0000-000000000001');
select pg_temp.at('2026-10-27 11:59+05:30');
select is((public.save_attendance('KK', '2026-10-26', pg_temp.rows('Ag Bx'), pg_temp.ver('2026-10-26')) ->> 'version')::int, 3,
  'Monday''s sheet can be changed on Tuesday at 11:59');
select pg_temp.at('2026-10-27 12:00+05:30');
select throws_ok($$select public.save_attendance('KK', '2026-10-26', pg_temp.rows('A'), 3)$$,
  'P0001', 'Attendance for Mon 26 Oct was locked at 12:00 PM on Tue 27 Oct.', '… and is locked at 12:00');
select is((public.get_attendance('KK', '2026-10-26') ->> 'editable')::boolean, false, 'it shows as not editable');
select pg_temp.at('2026-10-28 09:00+05:30');
select is((public.save_attendance('KK', '2026-10-27', pg_temp.rows('A')) ->> 'version')::int, 1,
  'yesterday can still be marked before 12:00');
select pg_temp.at('2026-10-28 17:00+05:30');
select is((public.save_attendance('KK', '2026-10-28', pg_temp.rows('A B')) ->> 'version')::int, 1, 'Wednesday marked');

-- ------------------------------------------------------------------ manual entries vs attendance
-- Chandran was absent Monday: a manual weekly entry for him on Thursday is fine …
select set_config('t.m1', public.submit_statement('{"road_code":"KK","week_ending":"2026-10-31","section":"T26-M",
  "lines":[{"labourer_id":"16000000-0000-0000-0000-000000000003","days":{"thu":true}}]}')::text, true);
select ok(current_setting('t.m1') <> '', 'a manual entry for a labourer not in attendance is fine');
-- … but Anil is present on Monday in attendance.
select throws_ok($$select public.submit_statement('{"road_code":"KK","week_ending":"2026-10-31","section":"T26-N",
  "lines":[{"labourer_id":"16000000-0000-0000-0000-000000000001","days":{"mon":true}}]}')$$,
  'P0001', 'T26 Anil is marked present in attendance on Mon 26 Oct (KK Road). Bill it from Live attendance instead.',
  'a manual entry can''t pay a day that is in attendance');

-- ------------------------------------------------------------------ billing on Wednesday (Sun–Wed)
select pg_temp.as_user('a6000000-0000-0000-0000-000000000001');
select throws_ok($$select public.create_attendance_bill('{"road_code":"KK","week_ending":"2026-10-31"}')$$,
  'P0001', 'Only the supervisor who took this attendance can bill it.', 'the DGM can''t bill');
select pg_temp.as_user('b6000000-0000-0000-0000-000000000003');
select throws_ok($$select public.create_attendance_bill('{"road_code":"KK","week_ending":"2026-10-31"}')$$,
  'P0001', 'You don''t have access to this road.', 'another road''s supervisor can''t bill');
select pg_temp.as_user('b6000000-0000-0000-0000-000000000001');
select is((public.attendance_week('KK', '2026-10-31') -> 'billing' ->> 'period_start'), '2026-10-25',
  'the billing period starts at the week''s first day');
select is((public.attendance_week('KK', '2026-10-31') ->> 'earned')::int, (800 + 200) + (800 + 300) + 800 + 800 + 800,
  'Live attendance shows the money earned so far (default plan)');
select throws_ok($$select public.create_attendance_bill('{"road_code":"KK","week_ending":"2026-10-30"}')$$,
  'P0001', 'Please choose the week from the list.', 'the bill is named by a week-ending date only');
select set_config('t.b1', public.create_attendance_bill('{"road_code":"KK","week_ending":"2026-10-31",
  "lines":[{"labourer_id":"16000000-0000-0000-0000-000000000003","exclude":true}]}')::text, true);
select ok((select source = 'attendance' and status = 'pending' and period_start = '2026-10-25' and period_end = '2026-10-28'
                  and week_ending = '2026-10-31' and labourer_count = 2
           from public.statements where id = current_setting('t.b1')::uuid),
  'bill #1 is a pending weekly entry for Sun 25 – Wed 28 Oct, named by the week ending');
select is((select total_net from public.statements where id = current_setting('t.b1')::uuid),
  (800 * 3 + 200) + (800 * 2 + 300), 'pay comes from the attendance (days, grass cutting, extra work)');
select ok(pg_temp.dgm_told(current_setting('t.b1')::uuid),
  'the DGM is told about the new bill from attendance');
select throws_ok($$select public.save_attendance('KK', '2026-10-28', pg_temp.rows('A'), 1)$$,
  'P0001', null, 'a billed day is locked');
select throws_ok($$select public.create_attendance_bill('{"road_code":"KK","week_ending":"2026-10-31"}')$$,
  'P0001', 'Nothing to bill for this week.', 'billed days can''t be billed again');
select throws_ok($$select public.submit_statement('{"road_code":"KK","week_ending":"2026-10-31","section":"T26-P",
  "lines":[{"labourer_id":"16000000-0000-0000-0000-000000000002","days":{"wed":true}}]}')$$,
  'P0001', null, 'a manual entry can''t pay a day that is in a bill');

-- ------------------------------------------------------------------ Thu–Sat, the second part of the week
select pg_temp.at('2026-10-29 17:00+05:30');
select throws_ok($$select public.save_attendance('KK', '2026-10-29', pg_temp.rows('A B C'))$$,
  'P0001', 'T26 Chandran is already in weekly entry #' || (select entry_no from public.statements where id = current_setting('t.m1')::uuid)
           || ' for Thu 29 Oct.', 'attendance can''t mark someone a manual entry already pays');
select lives_ok($$select public.save_attendance('KK', '2026-10-29', pg_temp.rows('Ag B'))$$, 'Thursday marked');
select pg_temp.at('2026-10-30 17:00+05:30');
select lives_ok($$select public.save_attendance('KK', '2026-10-30', pg_temp.rows('A'))$$, 'Friday marked');
select pg_temp.at('2026-10-31 18:00+05:30');
select lives_ok($$select public.save_attendance('KK', '2026-10-31', pg_temp.rows('A'))$$, 'Saturday marked');
select throws_ok($$select public.create_attendance_bill('{"road_code":"KK","week_ending":"2026-10-31",
  "lines":[{"labourer_id":"16000000-0000-0000-0000-000000000002","added_day":"2026-10-28"}]}')$$,
  'P0001', 'T26 Biju: Wed 28 Oct is outside this bill (Thu 29 Oct – Sat 31 Oct).', 'an added day must be inside the period');
select throws_ok($$select public.create_attendance_bill('{"road_code":"KK","week_ending":"2026-10-31",
  "lines":[{"labourer_id":"16000000-0000-0000-0000-000000000002","added_day":"2026-10-29"}]}')$$,
  'P0001', 'T26 Biju is already present on Thu 29 Oct.', '… and not a day they are already present');
select set_config('t.b2', public.create_attendance_bill('{"road_code":"KK","week_ending":"2026-10-31",
  "lines":[{"labourer_id":"16000000-0000-0000-0000-000000000002","added_day":"2026-10-30","added_work":{"GC":true}},
           {"labourer_id":"16000000-0000-0000-0000-000000000001","deduction":100}]}')::text, true);
select ok((select period_start = '2026-10-29' and period_end = '2026-10-31' and week_ending = '2026-10-31'
           from public.statements where id = current_setting('t.b2')::uuid),
  'bill #2 covers Thu – Sat with the same week-ending name, no overlap');
select is((select added_day from public.statement_lines where statement_id = current_setting('t.b2')::uuid
             and labourer_id = '16000000-0000-0000-0000-000000000002'), '2026-10-30'::date,
  'the added day is stored on the bill line');
select is((select net from public.statement_lines where statement_id = current_setting('t.b2')::uuid
             and labourer_id = '16000000-0000-0000-0000-000000000002'), 800 * 2 + 200,
  'Biju: Thursday + the added Friday (with grass cutting)');
select is((select net from public.statement_lines where statement_id = current_setting('t.b2')::uuid
             and labourer_id = '16000000-0000-0000-0000-000000000001'), 800 * 3 + 200 - 100,
  'Anil: three days, grass cutting once, minus the advance');
reset role;
select throws_ok(format($q$insert into public.statement_lines (statement_id, position, labourer_id, labourer_name, thu, fri, sat, plan_id, plan_snapshot)
  select '%s', 9, '16000000-0000-0000-0000-000000000003', 'T26 Chandran', false, true, true, plan_id, plan_snapshot
  from public.statements where id = '%s'$q$, current_setting('t.b2'), current_setting('t.b2')),
  'P0001', 'T26 Chandran: only one day can be added at billing.', 'a second added day is refused by the database itself');
set local role authenticated;

-- ------------------------------------------------------------------ rejection releases days; revisions keep them
select pg_temp.as_user('a6000000-0000-0000-0000-000000000001');
select public.review_statement(current_setting('t.b1')::uuid, 'rejected', 'Wrong week');
select is((pg_temp.bill('2026-10-26')).id, null, 'a rejected bill releases its days');
select pg_temp.as_user('b6000000-0000-0000-0000-000000000001');
select set_config('t.b1r', public.create_attendance_bill(format('{"resubmission_of":"%s",
  "lines":[{"labourer_id":"16000000-0000-0000-0000-000000000003","exclude":true}]}', current_setting('t.b1'))::jsonb)::text, true);
select ok((select period_start = '2026-10-25' and period_end = '2026-10-28' and resubmission_of = current_setting('t.b1')::uuid
           from public.statements where id = current_setting('t.b1r')::uuid), 'Edit & resend bills the same days again');
select is((pg_temp.bill('2026-10-26')).id::text, current_setting('t.b1r'), 'the days belong to the resent bill');

select pg_temp.as_user('a6000000-0000-0000-0000-000000000001');
select public.review_statement(current_setting('t.b2')::uuid, 'approved', null, null,
  format('[{"line_id":"%s","reason":"Not on Friday"}]', (select id from public.statement_lines
         where statement_id = current_setting('t.b2')::uuid and labourer_id = '16000000-0000-0000-0000-000000000002'))::jsonb);
select is((pg_temp.bill('2026-10-29')).id::text, current_setting('t.b2'), 'a labour-rejected bill keeps its days');
select pg_temp.as_user('b6000000-0000-0000-0000-000000000001');
select set_config('t.b2r', public.create_attendance_bill(format('{"resubmission_of":"%s",
  "lines":[{"labourer_id":"16000000-0000-0000-0000-000000000002","exclude":true}]}', current_setting('t.b2'))::jsonb)::text, true);
select is((pg_temp.bill('2026-10-29')).id::text, current_setting('t.b2r'), 'the revision takes the days');
select pg_temp.as_user('a6000000-0000-0000-0000-000000000001');
select public.review_statement(current_setting('t.b2r')::uuid, 'approved');
select ok((select status = 'superseded' from public.statements where id = current_setting('t.b2')::uuid)
          and (pg_temp.bill('2026-10-30')).status = 'approved',
  'approving the revision supersedes the original; the days stay with the approved bill');

-- ------------------------------------------------------------------ week rollover
select pg_temp.as_user('b6000000-0000-0000-0000-000000000001');
select pg_temp.at('2026-11-02 10:00+05:30');
select lives_ok($$select public.save_attendance('KK', '2026-11-01', pg_temp.rows('A'))$$, 'Sunday (new week) marked on Monday morning');
select ok((select (w ->> 'week_end') = '2026-11-07' and (w ->> 'unbilled_days')::int = 1
           from (select public.attendance_week('KK') w) x), 'the new week starts after Saturday, with its own unbilled days');
select is((public.attendance_week('KK', '2026-10-31') -> 'billing' ->> 'period_end'), null,
  'the previous week (fully billed) has nothing left to bill');
select is(public.attendance_week('KK', '2026-10-27') ->> 'week_end', '2026-10-31',
  'any day opens its week, named by the week-ending day');

-- ------------------------------------------------------------------ reminders (pg_cron runs these daily)
reset role;
select pg_temp.at('2026-11-06 18:00+05:30');
select is(public.attendance_reminders('evening'), 0, 'no reminder on a day that is not the week-ending day');
select pg_temp.at('2026-11-07 18:00+05:30');
select is(public.attendance_reminders('evening'), 1, 'Saturday 6 PM: one supervisor has unbilled attendance');
select is((select title from public.notifications where recipient = 'b6000000-0000-0000-0000-000000000001'
             and type = 'attendance.unbilled' order by id desc limit 1),
  'You have unbilled attendance for week ending 07 Nov', '… the one who took it is reminded');
select ok(not exists (select 1 from public.notifications where recipient = 'b6000000-0000-0000-0000-000000000002'
                        and type = 'attendance.unbilled'), '… not a supervisor who didn''t take it');
select pg_temp.at('2026-11-08 10:00+05:30');
select is((select count(*)::int from (select public.attendance_reminders('morning')) x), 1, 'Sunday 10 AM: reminded again');

-- A bill for a whole road (more than 10 labourers).
insert into public.labourers (road_code, full_name) select 'VC', 'T26 VC ' || g from generate_series(1, 11) g;
set local role authenticated;
select pg_temp.as_user('b6000000-0000-0000-0000-000000000003');
select pg_temp.at('2026-11-09 17:00+05:30');
select public.save_attendance('VC', '2026-11-09', (select jsonb_agg(jsonb_build_object('labourer_id', id, 'present', true))
                                                   from public.labourers where full_name like 'T26 VC %'));
select throws_ok(format($q$select public.create_attendance_bill('{"road_code":"VC","week_ending":"2026-11-14",
  "lines":[{"labourer_id":"%s","added_day":"2026-11-10"}]}')$q$,
  (select id from public.labourers where full_name = 'T26 VC 1')),
  'P0001', 'T26 VC 1: Tue 10 Nov is outside this bill (Sun 08 Nov – Mon 09 Nov).',
  'a future day can''t be added (a bill never goes past today''s last marked day)');
select set_config('t.vc', public.create_attendance_bill('{"road_code":"VC","week_ending":"2026-11-14"}')::text, true);
select is((select labourer_count from public.statements where id = current_setting('t.vc')::uuid), 11,
  'an attendance bill can have more than 10 labourers');

-- ------------------------------------------------------------------ week-ending day setting
-- From Mon 16 Nov the week ends on Wednesday: a changeover week Sun 15 – Wed 18, then Thu – Wed.
reset role;
insert into public.week_end_changes (effective_from, week_end_day) values ('2026-11-15', 3);
set local role authenticated;
select pg_temp.as_user('b6000000-0000-0000-0000-000000000001');
select pg_temp.at('2026-11-20 10:00+05:30');
select ok((select w ->> 'week_start' = '2026-11-19' and w ->> 'week_end' = '2026-11-25'
           from (select public.attendance_week('KK') w) x), 'attendance weeks follow the week-ending day setting (Thu – Wed)');
select is((public.attendance_week('KK', '2026-11-16') ->> 'week_start'), '2026-11-15', '… with the short changeover week before it');

-- ------------------------------------------------------------------ history (More → Attendance)
select pg_temp.as_user('b6000000-0000-0000-0000-000000000001');
select ok((select bool_and(x ->> 'road_code' = 'KK') and count(*) > 0
           from jsonb_array_elements(public.attendance_history(null, '2026-10-25', '2026-11-14') -> 'rows') x),
  'history: a KK supervisor gets only KK rows');
select is((select x ->> 'bill_status' from jsonb_array_elements(public.attendance_history('KK', '2026-10-26', '2026-10-26') -> 'rows') x
           where x ->> 'labourer_name' = 'T26 Anil'), 'pending', 'history rows carry the bill number and status');
select throws_ok($$select public.attendance_history('KK', '2026-01-01', '2026-12-31')$$,
  'P0001', 'Choose up to 3 months at a time.', 'history is limited to 3 months at a time');
select throws_ok($$select public.dev_attendance('{}'::jsonb)$$, '42501', null, 'developer functions are not open to app users');

-- ------------------------------------------------------------------ developer god mode (service role)
reset role;
select set_config('t.fri', (select id::text from public.attendance_sheets where road_code = 'KK' and work_date = '2026-10-30'), true);
select throws_ok(format($q$select public.dev_attendance_save('a6000000-0000-0000-0000-000000000001', %s, 1,
  pg_temp.rows('A B'))$q$, current_setting('t.fri')),
  'P0001', 'Fri 30 Oct is in APPROVED bill #' || (select entry_no from public.statements where id = current_setting('t.b2r')::uuid)
           || '. Release the day from the bill first.', 'even the developer can''t change a day in an approved bill');
select throws_ok(format($q$select public.dev_attendance_delete('a6000000-0000-0000-0000-000000000001', %s)$q$, current_setting('t.fri')),
  'P0001', null, '… or delete it');
select is((public.dev_release_days('a6000000-0000-0000-0000-000000000001', current_setting('t.b2r')::uuid,
           array['2026-10-30'::date], 'Wrong labourer marked') ->> 'released')::int, 1, 'the developer releases the day (with a reason)');
select is((public.dev_attendance_save('a6000000-0000-0000-0000-000000000001', current_setting('t.fri')::bigint, 1,
           pg_temp.rows('A B')) ->> 'present')::int, 2, '… then changes it, ignoring the deadline');
select ok(exists (select 1 from public.audit_log where action = 'dev.attendance_edited' and entity_id = current_setting('t.fri')
                    and details -> 'old' is not null and details -> 'new' is not null)
          and exists (select 1 from public.audit_log where action = 'dev.attendance_released'),
  'developer changes are in the audit log (old and new, release with reason)');
set local role authenticated;
select pg_temp.as_user('b6000000-0000-0000-0000-000000000001');
select throws_ok($$select public.create_attendance_bill('{"road_code":"KK","week_ending":"2026-10-31"}')$$,
  'P0001', 'Nothing to bill for this week.', 'a released day of an approved bill is not billed (and paid) again');
reset role;
select throws_ok($$select public.dev_attendance_delete_filtered('a6000000-0000-0000-0000-000000000001', '{"road":"KK","from":"2026-10-30","to":"2026-10-30"}', 5)$$,
  'P0001', 'The list changed since you opened it. Nothing was deleted. Please check and try again.', 'delete all needs the right count');
select is((public.dev_attendance_delete_filtered('a6000000-0000-0000-0000-000000000001', '{"road":"KK","from":"2026-10-30","to":"2026-10-30"}', 1)
           ->> 'deleted')::int, 1, 'a released day can be deleted (filtered)');

-- Audit
reset role;
select ok(exists (select 1 from public.audit_log where action = 'attendance.edited' and details -> 'old' is not null
                    and details -> 'new' is not null), 'changes to a sheet are in the audit log with old and new');

select * from finish();
rollback;
