// Quick database check WITHOUT Docker: runs supabase/migrations + supabase/tests
// in PGlite (Postgres in WebAssembly) with a minimal Supabase stand-in
// (auth.users, auth.uid(), API roles) and a tiny pgTAP shim.
// The real check is still `npx supabase test db` (Docker) — this is a fast safety net.
// Usage: npm run test:db
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const proj = process.argv[2] ?? process.cwd()
const db = new PGlite()

const stub = `
create schema auth; create schema extensions;
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::json->>'sub','')::uuid $$;
grant usage on schema auth, extensions to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- Supabase's default: everything in public granted to API roles.
grant all on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
-- Supabase Storage stand-in (the columns the migrations use; RLS on objects like the real one).
create schema storage;
create table storage.buckets (id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[], owner uuid, created_at timestamptz default now(), updated_at timestamptz default now());
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id),
  name text, owner uuid, metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now(), unique (bucket_id, name));
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.objects to anon, authenticated, service_role;
grant select on storage.buckets to anon, authenticated, service_role;
`

const tapShim = `
create table if not exists pg_temp.__tap (n serial, ok boolean, descr text, diag text);
grant all on pg_temp.__tap to public;
grant all on sequence pg_temp.__tap_n_seq to public;
create or replace function extensions.plan(int) returns text language sql as $$ select '1..' || $1 $$;
create or replace function extensions.ok(boolean, text) returns text language plpgsql as $$
begin insert into pg_temp.__tap(ok, descr) values (coalesce($1,false), $2); return case when $1 then 'ok ' else 'not ok ' end || $2; end $$;
create or replace function extensions.is(anyelement, anyelement, text) returns text language plpgsql as $$
begin insert into pg_temp.__tap(ok, descr, diag) values ($1 is not distinct from $2, $3, format('have %s want %s', $1, $2)); return $3; end $$;
create or replace function extensions.throws_ok(text, text, text, text) returns text language plpgsql as $$
begin
  begin execute $1;
  exception when others then
    insert into pg_temp.__tap(ok, descr, diag) values (sqlstate = $2 and ($3 is null or sqlerrm = $3), $4,
      format('got %s: %s', sqlstate, sqlerrm));
    return $4;
  end;
  insert into pg_temp.__tap(ok, descr, diag) values (false, $4, 'no exception'); return $4;
end $$;
create or replace function extensions.lives_ok(text, text) returns text language plpgsql as $$
begin
  begin execute $1;
  exception when others then
    insert into pg_temp.__tap(ok, descr, diag) values (false, $2, format('died %s: %s', sqlstate, sqlerrm)); return $2;
  end;
  insert into pg_temp.__tap(ok, descr) values (true, $2); return $2;
end $$;
create or replace function extensions.finish() returns setof text language sql as $$ select 'done' $$;
grant execute on all functions in schema extensions to public;
`

await db.exec(stub)
const migDir = join(proj, 'supabase', 'migrations')
for (const f of readdirSync(migDir).sort()) {
  try {
    await db.exec(readFileSync(join(migDir, f), 'utf8'))
    console.log('migration ok:', f)
  } catch (e) {
    console.error('MIGRATION FAILED:', f, e.message, e.position ?? '')
    process.exit(1)
  }
}
// Re-run seed to prove it is idempotent.
await db.exec(readFileSync(join(migDir, readdirSync(migDir).find((f) => f.includes('_seed'))), 'utf8'))

const testDir = join(proj, 'supabase', 'tests')
let failed = 0
for (const f of readdirSync(testDir).filter((x) => x.endsWith('.sql')).sort()) {
  let sql = readFileSync(join(testDir, f), 'utf8')
    .replace(/create extension if not exists pgtap[^;]*;/, () => tapShim)
    .replace(/^rollback;\s*$/m, '')
  const planned = Number(/select plan\((\d+)\)/.exec(sql)?.[1])
  try {
    await db.exec(sql)
  } catch (e) {
    console.error('TEST SCRIPT ERROR in', f, ':', e.message)
    const r = await db.query('select n, ok, descr, diag from pg_temp.__tap order by n').catch(() => ({ rows: [] }))
    console.error('last test reached:', r.rows.at(-1))
    process.exit(1)
  }
  await db.exec('reset role')
  const r = await db.query('select n, ok, descr, diag from pg_temp.__tap order by n')
  for (const row of r.rows) {
    if (!row.ok) failed++
    console.log(`${row.ok ? 'ok' : 'NOT OK'} ${row.n} - ${row.descr}${row.ok ? '' : '  # ' + row.diag}`)
  }
  if (r.rows.length !== planned) {
    console.log(`PLAN MISMATCH: planned ${planned}, ran ${r.rows.length}`)
    failed++
  }
  await db.exec('rollback')
}
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED')
await db.close()
process.exitCode = failed ? 1 : 0
