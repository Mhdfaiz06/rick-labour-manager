-- pgTAP tests for the developer (system) account, developer tools and the audit log.
-- Works on an empty database and on the live one (uses the existing developer if there is one).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(40);

-- ------------------------------------------------------------------ fixtures
insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000001', '919000000011@phone.rick.local'),
  ('b1000000-0000-0000-0000-000000000001', '919000000012@phone.rick.local');
insert into public.profiles (id, full_name, phone, role, road_access, active) values
  ('a1000000-0000-0000-0000-000000000001', 'Test DGM 2', '+919000000011', 'admin',      'ALL', true),
  ('b1000000-0000-0000-0000-000000000001', 'Test Sup 2', '+919000000012', 'supervisor', 'KK',  true);

-- A developer, created the only allowed way (unless one already exists).
insert into auth.users (id, email)
  select 'f1000000-0000-0000-0000-000000000001', '910000009895@phone.rick.local'
  where public.developer_id() is null;
select public.dev_create_developer('f1000000-0000-0000-0000-000000000001', 'Test Developer')
  where public.developer_id() is null;
select set_config('t.dev', public.developer_id()::text, true);

select ok(public.developer_id() is not null, 'a developer account exists');
select is((select phone from public.profiles where role = 'developer'), '+910000009895', 'developer has the fixed number');

-- ------------------------------------------------------------------ only one developer, only via the script
select throws_ok($$select public.dev_create_developer('b1000000-0000-0000-0000-000000000001', 'Second')$$,
  'P0001', 'A developer account already exists.', 'a second developer cannot be created');
select throws_ok($$update public.profiles set role = 'developer' where id = 'b1000000-0000-0000-0000-000000000001'$$,
  'P0001', 'The developer account is protected and can''t be changed.', 'nobody can promote a user to developer');
select throws_ok($$insert into auth.users (id, email) values ('c1000000-0000-0000-0000-000000000001', 'x@phone.rick.local');
                   insert into public.profiles (id, full_name, phone, role) values
                   ('c1000000-0000-0000-0000-000000000001', 'Sneaky', '+919000000013', 'developer')$$,
  'P0001', 'The developer account can only be created with the setup script.', 'a developer profile cannot be inserted directly');
select throws_ok($$update public.profiles set phone = '+910000009895' where id = 'b1000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'only the developer can use the 0000009895 number');

-- ------------------------------------------------------------------ protected even from service role / owner
select throws_ok(format($$update public.profiles set full_name = 'Hacked' where id = '%s'$$, current_setting('t.dev')),
  'P0001', 'The developer account is protected and can''t be changed.', 'developer name cannot be changed directly');
select throws_ok(format($$update public.profiles set active = false where id = '%s'$$, current_setting('t.dev')),
  'P0001', 'The developer account is protected and can''t be changed.', 'developer cannot be deactivated');
select throws_ok(format($$delete from public.profiles where id = '%s'$$, current_setting('t.dev')),
  'P0001', 'The developer account is protected and can''t be deleted.', 'developer profile cannot be deleted');
select throws_ok(format($$delete from auth.users where id = '%s'$$, current_setting('t.dev')),
  'P0001', 'The developer account is protected and can''t be deleted.', 'developer login cannot be deleted');

-- ------------------------------------------------------------------ DGM session
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*) from public.profiles where role = 'developer'), 1::bigint, 'DGM can see the developer in the user list');
select throws_ok(format($$update public.profiles set full_name = 'X' where id = '%s'$$, current_setting('t.dev')),
  '42501', null, 'DGM direct API update of the developer is denied');
select throws_ok(format($$delete from public.profiles where id = '%s'$$, current_setting('t.dev')),
  '42501', null, 'DGM direct API delete of the developer is denied');
select throws_ok($$select public.dev_stats()$$, '42501', null, 'DGM cannot call developer tools (stats)');
select throws_ok($$select public.dev_update('a1000000-0000-0000-0000-000000000001', 'roads', 'KK', '{"name":"X"}')$$,
  '42501', null, 'DGM cannot call developer tools (edit)');
select throws_ok($$select public.dev_set_pin_hash('x')$$, '42501', null, 'DGM cannot set the developer PIN');
select throws_ok($$select * from public.developer_credentials$$, '42501', null, 'DGM cannot read developer credentials');
select throws_ok($$delete from public.audit_log$$, '42501', null, 'DGM cannot delete audit entries');
reset role;

-- ------------------------------------------------------------------ developer session (normal app)
set local role authenticated;
select set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', current_setting('t.dev')), true);
select ok(public.is_admin(), 'developer has DGM rights in the app');
select ok(public.can_access_road('VC'), 'developer can access every road');
select throws_ok($$select public.dev_stats()$$, '42501', null, 'even the developer cannot call dev tools directly (Edge Function only)');
reset role;

-- ------------------------------------------------------------------ PIN + lockout (service role)
set local role service_role;
select throws_ok($$select public.dev_set_pin_hash('1234')$$, 'P0001', 'Bad PIN hash.', 'a plain PIN is never accepted as the hash');
select lives_ok($$select public.dev_set_pin_hash('pbkdf2-sha256$200000$c2FsdA==$aGFzaA==', 'test')$$, 'PIN hash can be set');
select public.dev_login_record(false) from generate_series(1, 4);
select is((public.dev_login_record(false, 'check') ->> 'locked_until') is not null, true, '5th wrong PIN locks the account');
select is((select failed_count from public.developer_credentials), 0, 'counter restarts after locking');
select is((public.dev_login_record(true) ->> 'locked_until'), null, 'a correct PIN clears the lock');
select lives_ok($$select public.dev_set_developer_name('Test Developer Renamed')$$, 'developer name changed through the dev function');
select is((select details -> 'new' ->> 'full_name' from public.audit_log where action = 'dev.user_updated' order by id desc limit 1),
  'Test Developer Renamed', 'name change is in the audit log with the new value');

-- ------------------------------------------------------------------ data browser
select is((select count(*) from jsonb_array_elements(public.dev_schema()) t where t ->> 'name' = 'developer_credentials'), 0::bigint,
  'credentials table is not in the data browser');
select lives_ok($$select public.dev_insert(public.developer_id(), 'roads', '{"code":"ZQ","name":"Test Road","length_km":2.5}')$$,
  'developer adds a record');
select lives_ok($$select public.dev_update(public.developer_id(), 'roads', 'ZQ', '{"name":"Test Road 2","length_km":2.5}')$$,
  'developer edits a record');
select is((select details from public.audit_log where action = 'dev.update' and entity_id = 'ZQ' order by id desc limit 1),
  '{"table":"roads","old":{"name":"Test Road"},"new":{"name":"Test Road 2"}}'::jsonb, 'edit is audited with only the changed old and new values');
select is((public.dev_rows('roads', 'Test Road 2') ->> 'total')::int, 1, 'search finds the record');
select throws_ok($$select public.dev_update(public.developer_id(), 'labourers', '00000000-0000-0000-0000-000000000000', '{"updated_at":"2020-01-01"}')$$,
  'P0001', '"updated_at" can''t be set by hand.', 'calculated columns cannot be edited');
select throws_ok($$select public.dev_update(public.developer_id(), 'profiles', 'x', '{"full_name":"x"}')$$,
  'P0001', 'Users are changed on the Users page (it keeps logins in step).', 'profiles are view-only in the data browser');
select throws_ok($$select public.dev_rows('developer_credentials')$$, 'P0001', 'Unknown table.', 'credentials cannot be browsed');
insert into public.labourers (id, road_code, full_name) values ('d1000000-0000-0000-0000-000000000001', 'ZQ', 'Dep Test');
select is((public.dev_dependents('roads', 'ZQ') -> 0 ->> 'effect'), 'blocks the delete', 'dependent records are listed before a delete');
select throws_ok($$select public.dev_delete(public.developer_id(), 'roads', 'ZQ')$$, '23503', null, 'a record still in use cannot be deleted');
reset role;

-- ------------------------------------------------------------------ audit log is permanent
select throws_ok($$update public.audit_log set action = 'x' where id = (select max(id) from public.audit_log)$$,
  'P0001', 'The audit log can''t be changed.', 'audit entries cannot be edited, even by the owner');
select throws_ok($$delete from public.audit_log where id = (select max(id) from public.audit_log)$$,
  'P0001', 'The audit log can''t be changed.', 'audit entries cannot be deleted, even by the owner');

select * from finish();
rollback;
