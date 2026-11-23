-- pgTAP tests for v2.2.11: week-ending day setting, stored periods, Sunday, changeover week.
-- Safe on live (rolled back). Dates are worked out from today's IST date, so it passes any day.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(22);

insert into auth.users (id, email) values
  ('a3000000-0000-0000-0000-000000000001', '919000000031@phone.rick.local'),
  ('b3000000-0000-0000-0000-000000000001', '919000000032@phone.rick.local');
insert into public.profiles (id, full_name, phone, role, road_access, active) values
  ('a3000000-0000-0000-0000-000000000001', 'T23 DGM', '+919000000031', 'admin',      'ALL', true),
  ('b3000000-0000-0000-0000-000000000001', 'T23 Sup', '+919000000032', 'supervisor', 'ALL', true);
insert into public.labourers (id, road_code, full_name) values
  ('13000000-0000-0000-0000-000000000001', 'KK', 'T23 Lab One'),
  ('13000000-0000-0000-0000-000000000002', 'KK', 'T23 Lab Two');
-- Start from the default rule for this test (whatever live uses), rolled back at the end.
delete from public.week_end_changes;
update public.app_settings set week_end_day = 6;

-- ------------------------------------------------------------------ periods
select is((select row(period_start, period_end)::text from public.period_for('2026-11-25')), '(2026-11-22,2026-11-28)',
  'a week is 7 days, Sunday to Saturday by default');
select is((select row(period_start, period_end)::text from public.period_for('2026-11-22')), '(2026-11-22,2026-11-28)',
  'Sunday starts the week');
select is((select period_end - period_start + 1 from public.period_for(public.today_ist())), 7,
  'the current week has 7 days');

-- Existing (older) entries keep their stored Mon–Sat period.
select ok(not exists (select 1 from public.statements where period_end <> week_ending),
  'every entry stores its period (period_end = week ending)');

-- ------------------------------------------------------------------ who can change it
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b3000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$select public.set_week_end_day(3)$$, 'P0001', 'Only the DGM can change the week-ending day.',
  'a supervisor cannot change the week-ending day');
select throws_ok($$update public.app_settings set week_end_day = 3$$, '42501', null,
  'a supervisor cannot change the setting directly');
select is((select week_end_day::int from public.app_settings), 6, 'supervisors can read the setting');

-- A Sunday-week entry by the supervisor (this week, before the change) counts Sunday.
select set_config('t.cur_end', (select period_end::text from public.period_for(public.today_ist())), true);
select set_config('t.s1', public.submit_statement(format($j${"road_code":"KK","week_ending":"%s","section":"T23-A",
  "lines":[{"labourer_id":"13000000-0000-0000-0000-000000000001","days":{"sun":true,"mon":true}}]}$j$,
  current_setting('t.cur_end'))::jsonb)::text, true);
select ok((select days = 2 and sun from public.statement_lines where statement_id = current_setting('t.s1')::uuid),
  'Sunday is a working day that counts');
select ok((select period_start = week_ending - 6 from public.statements where id = current_setting('t.s1')::uuid),
  'a new weekly entry stores its 7-day period');

-- ------------------------------------------------------------------ DGM changes it to Wednesday
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$select public.set_week_end_day(7)$$, 'P0001', 'Choose a day from Monday to Saturday.',
  'Sunday cannot be the week-ending day');
select set_config('t.r', public.set_week_end_day(3)::text, true);
select is((current_setting('t.r')::jsonb ->> 'effective_from')::date, current_setting('t.cur_end')::date + 1,
  'the change takes effect after the current week');
reset role;

select is((select row(period_start, period_end)::text from public.period_for(public.today_ist())),
  (select row(current_setting('t.cur_end')::date - 6, current_setting('t.cur_end')::date)::text),
  'the current week is not changed');
select set_config('t.eff', current_setting('t.cur_end')::date + 1 || '', true);
select set_config('t.tend', (select period_end::text from public.period_for(current_setting('t.eff')::date)), true);
select is(extract(isodow from current_setting('t.tend')::date)::int, 3, 'the changeover week ends on a Wednesday');
select ok((select period_start = current_setting('t.eff')::date and period_end - period_start between 0 and 6
           from public.period_for(current_setting('t.eff')::date)),
  'the changeover week starts the day after the old week (no gap, no overlap, at most 7 days)');
select is((select row(period_start, period_end)::text from public.period_for(current_setting('t.tend')::date + 1)),
  (select row(current_setting('t.tend')::date + 1, current_setting('t.tend')::date + 7)::text),
  'after the changeover, normal 7-day weeks end on Wednesday');
select ok((select period_end = current_setting('t.cur_end')::date and period_start = week_ending - 6
           from public.statements where id = current_setting('t.s1')::uuid),
  'existing entries keep their stored period');
select ok(exists (select 1 from public.audit_log where action = 'settings.week_end_day'
                  and details -> 'old' ->> 'week_end_day' = 'Saturday' and details -> 'new' ->> 'week_end_day' = 'Wednesday'),
  'the change is in the audit log (old → new)');
select is((public.entry_periods(3) -> 'pending' ->> 'week_end_day')::int, 3, 'the form is told about the coming change');

-- Changing it again before it takes effect replaces the pending change.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$select public.set_week_end_day(6)$$, 'back to Saturday before it took effect');
reset role;
select is((select count(*) from public.week_end_changes where effective_from > public.today_ist()), 0::bigint,
  'the pending change is cancelled');

-- ------------------------------------------------------------------ a past changeover week (shorter)
-- Simulate a change that happened in the past: weeks ended on Wednesday from 2026-10-04 (a Sunday).
insert into public.week_end_changes (effective_from, week_end_day) values ('2026-10-04', 3);
select is((select row(period_start, period_end)::text from public.period_for('2026-10-05')), '(2026-10-04,2026-10-07)',
  'a changeover week can be shorter (4 days)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b3000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($j$select public.submit_statement('{"road_code":"KK","week_ending":"2026-10-07","section":"T23-B",
  "lines":[{"labourer_id":"13000000-0000-0000-0000-000000000002","days":{"fri":true}}]}')$j$,
  'P0001', 'T23 Lab Two: Fri is not part of this week (04 Oct to 07 Oct).', 'days outside a short week are refused');
reset role;

select * from finish();
rollback;
