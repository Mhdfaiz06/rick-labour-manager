-- 0007 – Developer (system) account, developer tools, fuller audit trail.
--
-- * Exactly one developer, mobile 0000009895 (+910000009895). Created only by
--   scripts/create-developer.mjs. Nobody else can create, change or delete it:
--   a trigger blocks every change unless it runs inside one of the service-role
--   functions below (they set the transaction-local flag rick.dev_ok).
-- * The developer's PIN is NOT their Supabase password (that is random and unknown).
--   The PIN hash lives in developer_credentials; the dev-login Edge Function checks
--   it, counts wrong attempts and locks the account (5 wrong → 15 minutes).
-- * Developer tools (dev_* functions) are executable by service_role only, i.e.
--   only through the `developer` Edge Function, which checks role = developer first.
--   Each change and its audit row are written in the same transaction.
-- * audit_log can't be changed or deleted by anyone.

-- ================================================================ profiles
alter table public.profiles drop constraint if exists profiles_phone_check;
alter table public.profiles add constraint profiles_phone_check check (
  phone ~ '^\+91[6-9][0-9]{9}$' or (role = 'developer' and phone = '+910000009895')
);
alter table public.profiles add constraint profiles_developer_phone check (
  role <> 'developer' or phone = '+910000009895'
);
create unique index profiles_one_developer on public.profiles ((true)) where role = 'developer';

-- The developer has every DGM right in the normal app as well.
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active and p.role in ('admin', 'developer')
  )
$$;

create or replace function public.can_access_road(code text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.active
      and (p.role in ('admin', 'developer') or p.road_access = 'ALL' or p.road_access = code)
  )
$$;

create or replace function public.tg_protect_developer()
returns trigger
language plpgsql
as $$
begin
  -- Only the service-role dev_* functions below set this (transaction-local) flag.
  if coalesce(current_setting('rick.dev_ok', true), '') = 'on' then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' and new.role = 'developer' then
    raise exception using errcode = 'P0001',
      message = 'The developer account can only be created with the setup script.';
  end if;
  if tg_op = 'UPDATE' and (old.role = 'developer' or new.role = 'developer') then
    raise exception using errcode = 'P0001', message = 'The developer account is protected and can''t be changed.';
  end if;
  if tg_op = 'DELETE' and old.role = 'developer' then
    raise exception using errcode = 'P0001', message = 'The developer account is protected and can''t be deleted.';
  end if;
  return coalesce(new, old);
end
$$;

create trigger profiles_protect_developer
  before insert or update or delete on public.profiles
  for each row execute function public.tg_protect_developer();

-- ================================================================ audit_log
-- Keep the person's name on each entry, so it still reads well if a user is deleted.
alter table public.audit_log add column if not exists actor_name text;
update public.audit_log a set actor_name = p.full_name
  from public.profiles p where p.id = a.actor and a.actor_name is null;
create index if not exists audit_log_actor_idx on public.audit_log (actor);
create index if not exists audit_log_entity_idx on public.audit_log (entity);

create or replace function public.tg_audit_fill_name()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.actor is not null and new.actor_name is null then
    select full_name into new.actor_name from public.profiles where id = new.actor;
  end if;
  return new;
end
$$;

create trigger audit_log_fill_name
  before insert on public.audit_log
  for each row execute function public.tg_audit_fill_name();

-- Nobody can edit or delete audit entries. The only update allowed is the
-- automatic "actor → null" when a user is deleted (foreign key on delete set null).
create or replace function public.tg_audit_immutable()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and new.actor is null and old.actor is not null
     and new.id = old.id and new.at = old.at and new.action = old.action
     and new.entity is not distinct from old.entity
     and new.entity_id is not distinct from old.entity_id
     and new.details is not distinct from old.details
     and new.actor_name is not distinct from old.actor_name then
    return new;
  end if;
  raise exception using errcode = 'P0001', message = 'The audit log can''t be changed.';
end
$$;

create trigger audit_log_immutable
  before update or delete on public.audit_log
  for each row execute function public.tg_audit_immutable();
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.tg_audit_immutable();

-- Sign-ins (called by the app right after a successful PIN sign-in).
create or replace function public.log_sign_in()
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if public.is_active_user() then
    perform public.write_audit('auth.login', 'user', auth.uid()::text, null);
  end if;
end
$$;

-- Labourer adds / edits by app users (developer changes are logged by dev_* instead).
create or replace function public.tg_labourer_audit()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'authenticated' then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform public.write_audit('labourer.created', 'labourers', new.id::text,
      jsonb_build_object('full_name', new.full_name, 'road', new.road_code));
  else
    perform public.write_audit('labourer.updated', 'labourers', new.id::text,
      jsonb_build_object('full_name', new.full_name, 'road', new.road_code,
        'old', jsonb_build_object('full_name', old.full_name, 'phone', old.phone, 'active', old.active),
        'new', jsonb_build_object('full_name', new.full_name, 'phone', new.phone, 'active', new.active)));
  end if;
  return null;
end
$$;

create trigger labourers_audit
  after insert or update on public.labourers
  for each row execute function public.tg_labourer_audit();

-- ================================================================ developer credentials
create table public.developer_credentials (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  pin_hash     text not null,
  failed_count int  not null default 0,
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);
alter table public.developer_credentials enable row level security;
-- No policies: only service_role (Edge Functions / setup script) can reach it.
revoke all on public.developer_credentials from anon, authenticated;

-- ================================================================ service-role functions
-- Helper: the developer's id (null if none yet).
create or replace function public.developer_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select id from public.profiles where role = 'developer'
$$;

create or replace function public.dev_audit(p_actor uuid, p_action text, p_entity text, p_entity_id text, p_details jsonb)
returns void
language sql security definer set search_path = public
as $$
  insert into public.audit_log (actor, action, entity, entity_id, details)
  values (p_actor, p_action, p_entity, p_entity_id, p_details)
$$;

-- ---------------------------------------------------------------- setup / account
create or replace function public.dev_create_developer(p_id uuid, p_full_name text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
begin
  if public.developer_id() is not null then
    raise exception using errcode = 'P0001', message = 'A developer account already exists.';
  end if;
  perform set_config('rick.dev_ok', 'on', true);
  insert into public.profiles (id, full_name, phone, role, road_access, must_change_pin)
  values (p_id, v_name, '+910000009895', 'developer', 'ALL', false);
  perform set_config('rick.dev_ok', '', true);
  perform public.dev_audit(p_id, 'user.created', 'user', p_id::text,
    jsonb_build_object('full_name', v_name, 'role', 'developer', 'via', 'create-developer script'));
end
$$;

create or replace function public.dev_set_pin_hash(p_hash text, p_via text default 'developer')
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid := public.developer_id();
begin
  if v_id is null then
    raise exception using errcode = 'P0001', message = 'There is no developer account.';
  end if;
  if p_hash is null or p_hash !~ '^pbkdf2-sha256\$[0-9]+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$' then
    raise exception using errcode = 'P0001', message = 'Bad PIN hash.';
  end if;
  insert into public.developer_credentials (user_id, pin_hash) values (v_id, p_hash)
  on conflict (user_id) do update
    set pin_hash = excluded.pin_hash, failed_count = 0, locked_until = null, updated_at = now();
  perform public.dev_audit(v_id, 'user.pin_changed', 'user', v_id::text, jsonb_build_object('via', p_via));
end
$$;

create or replace function public.dev_set_developer_name(p_full_name text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid := public.developer_id();
  v_old text;
  v_name text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
begin
  if char_length(v_name) not between 2 and 80 then
    raise exception using errcode = 'P0001', message = 'Please enter a name (2 to 80 letters).';
  end if;
  select full_name into v_old from public.profiles where id = v_id;
  perform set_config('rick.dev_ok', 'on', true);
  update public.profiles set full_name = v_name where id = v_id;
  perform set_config('rick.dev_ok', '', true);
  perform public.dev_audit(v_id, 'dev.user_updated', 'profiles', v_id::text,
    jsonb_build_object('table', 'profiles', 'old', jsonb_build_object('full_name', v_old),
                       'new', jsonb_build_object('full_name', v_name)));
end
$$;

-- ---------------------------------------------------------------- login + lockout
create or replace function public.dev_login_state()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'user_id', p.id, 'active', p.active, 'pin_hash', c.pin_hash,
    'locked_until', c.locked_until, 'now', now())
  from public.profiles p
  left join public.developer_credentials c on c.user_id = p.id
  where p.role = 'developer'
$$;

-- Record one PIN attempt. 5 wrong in a row → locked for 15 minutes.
create or replace function public.dev_login_record(p_ok boolean, p_what text default 'login')
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  c public.developer_credentials;
begin
  update public.developer_credentials set
    failed_count = case when p_ok or failed_count + 1 >= 5 then 0 else failed_count + 1 end,
    locked_until = case when p_ok then null
                        when failed_count + 1 >= 5 then now() + interval '15 minutes'
                        else locked_until end,
    updated_at = now()
  where user_id = public.developer_id()
  returning * into c;
  if c.user_id is null then
    raise exception using errcode = 'P0001', message = 'There is no developer account.';
  end if;
  if p_what = 'login' then
    perform public.dev_audit(c.user_id, case when p_ok then 'auth.login' else 'auth.login_failed' end,
      'user', c.user_id::text, jsonb_build_object('via', 'developer PIN'));
  end if;
  if c.locked_until is not null and not p_ok then
    perform public.dev_audit(c.user_id, 'auth.locked', 'user', c.user_id::text,
      jsonb_build_object('until', c.locked_until));
  end if;
  return jsonb_build_object('locked_until', c.locked_until, 'failed_count', c.failed_count, 'now', now(),
                            'remaining', case when c.locked_until is null then 5 - c.failed_count else 0 end);
end
$$;

-- ---------------------------------------------------------------- data browser
-- Tables the developer can browse. developer_credentials is deliberately absent.
create or replace function public.dev_tables()
returns text[]
language sql immutable
as $$
  select array['roads','profiles','wage_rates','labourers','statements','statement_lines','audit_log']
$$;

-- Whole tables that are view-only in the data browser.
create or replace function public.dev_readonly_table(p_table text)
returns text
language sql immutable
as $$
  select case p_table
    when 'audit_log' then 'The audit log can''t be changed.'
    when 'profiles'  then 'Users are changed on the Users page (it keeps logins in step).'
  end
$$;

-- Columns the database calculates or manages itself.
create or replace function public.dev_readonly_column(p_table text, p_column text)
returns boolean
language sql immutable
as $$
  select p_column in ('updated_at')
      or (p_table = 'statements' and p_column in ('labourer_count','total_days','total_grass_days',
            'total_basic','total_allowance','total_deduction','total_net'))
      or (p_table = 'statement_lines' and p_column in ('days','basic','allowance','gross','net'))
$$;

create or replace function public.dev_check_table(p_table text)
returns void
language plpgsql immutable
as $$
begin
  if p_table is null or not (p_table = any (public.dev_tables())) then
    raise exception using errcode = 'P0001', message = 'Unknown table.';
  end if;
end
$$;

create or replace function public.dev_pk(p_table text)
returns text
language sql stable security definer set search_path = public
as $$
  select a.attname::text
  from pg_index i
  join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
  where i.indrelid = format('public.%I', p_table)::regclass and i.indisprimary
$$;

create or replace function public.dev_schema()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_agg(jsonb_build_object(
    'name', t.name,
    'pk', public.dev_pk(t.name),
    'readonly', public.dev_readonly_table(t.name),
    'columns', (
      select jsonb_agg(jsonb_build_object(
        'name', a.attname,
        'type', format_type(a.atttypid, a.atttypmod),
        'udt', ty.typname,
        'nullable', not a.attnotnull,
        'has_default', a.atthasdef or a.attidentity <> '',
        'readonly', a.attgenerated <> '' or a.attidentity <> '' or public.dev_readonly_column(t.name, a.attname),
        'enum', case when ty.typtype = 'e' then
                  (select jsonb_agg(e.enumlabel order by e.enumsortorder) from pg_enum e where e.enumtypid = ty.oid) end,
        'fk', (
          select jsonb_build_object('table', rc.relname, 'column', ra.attname)
          from pg_constraint c
          join pg_class rc on rc.oid = c.confrelid
          join pg_attribute ra on ra.attrelid = c.confrelid and ra.attnum = c.confkey[1]
          where c.conrelid = a.attrelid and c.contype = 'f' and c.conkey[1] = a.attnum
            and array_length(c.conkey, 1) = 1
          limit 1)
      ) order by a.attnum)
      from pg_attribute a
      join pg_type ty on ty.oid = a.atttypid
      where a.attrelid = format('public.%I', t.name)::regclass and a.attnum > 0 and not a.attisdropped)
  ) order by t.ord)
  from unnest(public.dev_tables()) with ordinality as t(name, ord)
$$;

create or replace function public.dev_order(p_table text)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when exists (select 1 from pg_attribute where attrelid = format('public.%I', p_table)::regclass
                 and attname = 'created_at' and not attisdropped) then 'created_at desc'
    when p_table = 'audit_log' then 'at desc, id desc'
    when p_table = 'statement_lines' then 'statement_id, position'
    else format('%I', public.dev_pk(p_table))
  end
$$;

create or replace function public.dev_rows(p_table text, p_search text default '', p_limit int default 25, p_offset int default 0)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_rows jsonb;
  v_total bigint;
  v_where text := 'where ($1 = '''' or to_jsonb(t)::text ilike ''%'' || $1 || ''%'')';
begin
  perform public.dev_check_table(p_table);
  p_search := btrim(coalesce(p_search, ''));
  p_limit := least(greatest(coalesce(p_limit, 25), 1), 200);
  p_offset := greatest(coalesce(p_offset, 0), 0);
  execute format('select count(*) from public.%I t %s', p_table, v_where) into v_total using p_search;
  execute format(
    'select coalesce(jsonb_agg(r.j order by r.n), ''[]''::jsonb) from (
       select to_jsonb(t) as j, row_number() over (order by %2$s) as n
       from public.%1$I t %3$s order by %2$s limit $2 offset $3) r',
    p_table, public.dev_order(p_table), v_where)
  into v_rows using p_search, p_limit, p_offset;
  return jsonb_build_object('rows', v_rows, 'total', v_total);
end
$$;

-- Readable labels for foreign-key values (used for display and drop-downs).
create or replace function public.dev_fk_options(p_table text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_label text;
  v_out jsonb;
begin
  perform public.dev_check_table(p_table);
  v_label := case p_table
    when 'roads'      then $l$code || ' – ' || name$l$
    when 'profiles'   then $l$full_name || ' (' || role || ')'$l$
    when 'labourers'  then $l$full_name || ' · ' || road_code$l$
    when 'statements' then $l$road_code || ' · ' || week_ending || ' · ' || section || ' · ' || status$l$
    when 'wage_rates' then $l$'from ' || effective_from || ': ₹' || basic_rate || ' + ₹' || grass_rate$l$
    else format('%I::text', public.dev_pk(p_table))
  end;
  execute format('select coalesce(jsonb_agg(jsonb_build_object(''value'', %1$I::text, ''label'', %2$s) order by %2$s), ''[]''::jsonb)
                  from (select * from public.%3$I limit 2000) x',
                 public.dev_pk(p_table), v_label, p_table)
  into v_out;
  return v_out;
end
$$;

-- What else refers to this record (shown before a delete).
create or replace function public.dev_dependents(p_table text, p_pk text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  r record;
  v_count bigint;
  v_out jsonb := '[]'::jsonb;
begin
  perform public.dev_check_table(p_table);
  for r in
    select c.conrelid::regclass::text as tbl, a.attname::text as col,
           case c.confdeltype when 'c' then 'deleted too' when 'n' then 'unlinked (kept)' else 'blocks the delete' end as effect
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = format('public.%I', p_table)::regclass
  loop
    execute format('select count(*) from %s where %I::text = $1', r.tbl, r.col) into v_count using p_pk;
    if v_count > 0 then
      v_out := v_out || jsonb_build_object('table', replace(r.tbl, 'public.', ''), 'column', r.col,
                                           'count', v_count, 'effect', r.effect);
    end if;
  end loop;
  return v_out;
end
$$;

create or replace function public.dev_check_columns(p_table text, p_values jsonb)
returns text[]
language plpgsql stable security definer set search_path = public
as $$
declare
  k text;
  v_cols text[] := '{}';
begin
  if p_values is null or jsonb_typeof(p_values) <> 'object' then
    raise exception using errcode = 'P0001', message = 'Nothing to save.';
  end if;
  for k in select jsonb_object_keys(p_values) loop
    if not exists (select 1 from pg_attribute where attrelid = format('public.%I', p_table)::regclass
                   and attname = k and attnum > 0 and not attisdropped and attgenerated = '' and attidentity = '')
       or public.dev_readonly_column(p_table, k) then
      raise exception using errcode = 'P0001', message = format('"%s" can''t be set by hand.', k);
    end if;
    v_cols := v_cols || k;
  end loop;
  if cardinality(v_cols) = 0 then
    raise exception using errcode = 'P0001', message = 'Nothing to save.';
  end if;
  return v_cols;
end
$$;

create or replace function public.dev_insert(p_actor uuid, p_table text, p_values jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_cols text[];
  v_list text;
  v_new jsonb;
  v_pk text;
begin
  perform public.dev_check_table(p_table);
  if public.dev_readonly_table(p_table) is not null then
    raise exception using errcode = 'P0001', message = public.dev_readonly_table(p_table);
  end if;
  v_cols := public.dev_check_columns(p_table, p_values);
  select string_agg(format('%I', c), ', ') into v_list from unnest(v_cols) c;
  execute format('insert into public.%1$I as t (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1) returning to_jsonb(t)',
                 p_table, v_list)
  into v_new using p_values;
  v_pk := public.dev_pk(p_table);
  perform public.dev_audit(p_actor, 'dev.insert', p_table, v_new ->> v_pk,
    jsonb_build_object('table', p_table, 'new', v_new));
  return v_new;
end
$$;

create or replace function public.dev_update(p_actor uuid, p_table text, p_pk text, p_values jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_cols text[];
  v_list text;
  v_pkcol text := public.dev_pk(p_table);
  v_old jsonb;
  v_new jsonb;
  v_o jsonb := '{}';
  v_n jsonb := '{}';
  c text;
begin
  perform public.dev_check_table(p_table);
  if public.dev_readonly_table(p_table) is not null then
    raise exception using errcode = 'P0001', message = public.dev_readonly_table(p_table);
  end if;
  v_cols := public.dev_check_columns(p_table, p_values);
  execute format('select to_jsonb(t) from public.%I t where %I::text = $1', p_table, v_pkcol) into v_old using p_pk;
  if v_old is null then
    raise exception using errcode = 'P0001', message = 'That record no longer exists.';
  end if;
  select string_agg(format('%I', x), ', ') into v_list from unnest(v_cols) x;
  execute format('update public.%1$I as t set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $1))
                  where t.%3$I::text = $2 returning to_jsonb(t)',
                 p_table, v_list, v_pkcol)
  into v_new using p_values, p_pk;
  foreach c in array v_cols loop
    if v_old -> c is distinct from v_new -> c then
      v_o := v_o || jsonb_build_object(c, v_old -> c);
      v_n := v_n || jsonb_build_object(c, v_new -> c);
    end if;
  end loop;
  perform public.dev_audit(p_actor, 'dev.update', p_table, p_pk,
    jsonb_build_object('table', p_table, 'old', v_o, 'new', v_n));
  return v_new;
end
$$;

create or replace function public.dev_delete(p_actor uuid, p_table text, p_pk text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_pkcol text := public.dev_pk(p_table);
  v_old jsonb;
begin
  perform public.dev_check_table(p_table);
  if public.dev_readonly_table(p_table) is not null then
    raise exception using errcode = 'P0001', message = public.dev_readonly_table(p_table);
  end if;
  execute format('delete from public.%I t where %I::text = $1 returning to_jsonb(t)', p_table, v_pkcol)
  into v_old using p_pk;
  if v_old is null then
    raise exception using errcode = 'P0001', message = 'That record no longer exists.';
  end if;
  perform public.dev_audit(p_actor, 'dev.delete', p_table, p_pk, jsonb_build_object('table', p_table, 'old', v_old));
end
$$;

-- ---------------------------------------------------------------- overview
create or replace function public.dev_stats()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  t text;
  v_tables jsonb := '[]';
  v_total bigint;
  v_today bigint;
  v_week bigint;
  v_month bigint;
  v_col text;
  v_day date := public.today_ist();
begin
  foreach t in array public.dev_tables() loop
    v_col := case when t = 'audit_log' then 'at'
                  when exists (select 1 from pg_attribute where attrelid = format('public.%I', t)::regclass
                               and attname = 'created_at' and not attisdropped) then 'created_at' end;
    execute format('select count(*) from public.%I', t) into v_total;
    if v_col is not null then
      execute format('select count(*) filter (where (%1$I at time zone ''Asia/Kolkata'')::date = $1),
                             count(*) filter (where (%1$I at time zone ''Asia/Kolkata'')::date >= $1 - (extract(isodow from $1)::int - 1)),
                             count(*) filter (where (%1$I at time zone ''Asia/Kolkata'')::date >= date_trunc(''month'', $1)::date)
                      from public.%2$I', v_col, t)
      into v_today, v_week, v_month using v_day;
    else
      v_today := null; v_week := null; v_month := null;
    end if;
    v_tables := v_tables || jsonb_build_object('table', t, 'total', v_total,
      'today', v_today, 'week', v_week, 'month', v_month);
  end loop;
  return jsonb_build_object(
    'tables', v_tables,
    'roles', (select coalesce(jsonb_object_agg(role, n), '{}') from
                (select role::text, count(*) n from public.profiles group by role) x),
    'active_users', (select count(*) from public.profiles where active),
    'inactive_users', (select count(*) from public.profiles where not active),
    'last_activity', (select max(at) from public.audit_log),
    'db_size', pg_size_pretty(pg_database_size(current_database())));
end
$$;

-- ================================================================ grants
revoke all on function
  public.tg_protect_developer(), public.tg_audit_fill_name(), public.tg_audit_immutable(),
  public.tg_labourer_audit(), public.developer_id(),
  public.dev_audit(uuid, text, text, text, jsonb),
  public.dev_create_developer(uuid, text), public.dev_set_pin_hash(text, text), public.dev_set_developer_name(text),
  public.dev_login_state(), public.dev_login_record(boolean, text),
  public.dev_tables(), public.dev_readonly_table(text), public.dev_readonly_column(text, text),
  public.dev_check_table(text), public.dev_pk(text), public.dev_schema(), public.dev_order(text),
  public.dev_rows(text, text, int, int), public.dev_fk_options(text), public.dev_dependents(text, text),
  public.dev_check_columns(text, jsonb), public.dev_insert(uuid, text, jsonb),
  public.dev_update(uuid, text, text, jsonb), public.dev_delete(uuid, text, text), public.dev_stats()
from public, anon, authenticated;

grant execute on function
  public.dev_audit(uuid, text, text, text, jsonb),
  public.dev_create_developer(uuid, text), public.dev_set_pin_hash(text, text), public.dev_set_developer_name(text),
  public.dev_login_state(), public.dev_login_record(boolean, text),
  public.dev_schema(), public.dev_rows(text, text, int, int), public.dev_fk_options(text),
  public.dev_dependents(text, text), public.dev_insert(uuid, text, jsonb),
  public.dev_update(uuid, text, text, jsonb), public.dev_delete(uuid, text, text), public.dev_stats()
to service_role;
grant all on public.developer_credentials to service_role;

revoke all on function public.log_sign_in() from public, anon;
grant execute on function public.log_sign_in() to authenticated;
