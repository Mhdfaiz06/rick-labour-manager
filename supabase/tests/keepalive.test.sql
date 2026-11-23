-- pgTAP tests for v2.2.15: keep-alive. Safe on live (rolled back).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

set local role anon;
select ok(public.keepalive_ping() > now() - interval '1 minute', 'the public key can run the keep-alive ping');
select throws_ok($$select * from public.keepalive$$, '42501', null, 'the public key can''t read the keep-alive table');
select throws_ok($$update public.keepalive set last_ping_at = null$$, '42501', null, 'the public key can''t change it directly');
select throws_ok($$select public.dev_stats()$$, '42501', null, 'the public key can''t run anything else (e.g. developer stats)');
select throws_ok($$select * from public.statements$$, '42501', null, 'the public key still can''t read entries');
reset role;
select ok((public.dev_stats() ->> 'last_keepalive')::timestamptz > now() - interval '1 minute',
  'the developer dashboard gets the last ping time');

select * from finish();
rollback;
