-- 0001 – Types, tables, indexes, checks.
-- See docs/DATABASE.md. Money is whole rupees (int). Weeks are identified by
-- their week-ending Saturday.


create type public.user_role   as enum ('admin', 'supervisor');
create type public.road_access as enum ('ALL', 'KK', 'VC');
create type public.stmt_status as enum ('pending', 'approved', 'rejected');

-- ---------------------------------------------------------------- roads
create table public.roads (
  code      text primary key check (code ~ '^[A-Z]{2,4}$'),
  name      text not null,
  length_km numeric(5, 1)
);

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  full_name       text not null check (char_length(btrim(full_name)) between 2 and 80),
  phone           text not null unique check (phone ~ '^\+91[6-9][0-9]{9}$'),
  role            public.user_role   not null default 'supervisor',
  road_access     public.road_access not null default 'ALL',
  active          boolean not null default true,
  must_change_pin boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------- wage_rates
create table public.wage_rates (
  id             bigint generated always as identity primary key,
  effective_from date not null unique,
  basic_rate     int  not null check (basic_rate > 0),
  grass_rate     int  not null check (grass_rate >= 0),
  created_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------- labourers
create table public.labourers (
  id         uuid primary key default gen_random_uuid(),
  road_code  text not null references public.roads (code),
  full_name  text not null check (char_length(btrim(full_name)) between 2 and 80),
  phone      text check (phone is null or phone ~ '^\+91[6-9][0-9]{9}$'),
  active     boolean not null default true,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index labourers_road_name_uq on public.labourers (road_code, lower(btrim(full_name)));

-- ---------------------------------------------------------------- statements
create table public.statements (
  id               uuid primary key default gen_random_uuid(),
  road_code        text not null references public.roads (code),
  week_ending      date not null check (extract(isodow from week_ending) = 6),
  section          text not null check (char_length(btrim(section)) between 1 and 120),
  supervisor_name  text not null,
  submitted_by     uuid not null references public.profiles (id),
  status           public.stmt_status not null default 'pending',
  basic_rate       int not null check (basic_rate > 0),
  grass_rate       int not null check (grass_rate >= 0),
  labourer_count   int not null default 0,
  total_days       int not null default 0,
  total_grass_days int not null default 0,
  total_basic      int not null default 0,
  total_allowance  int not null default 0,
  total_deduction  int not null default 0,
  total_net        int not null default 0,
  resubmission_of  uuid references public.statements (id),
  review_note      text,
  reviewed_by      uuid references public.profiles (id),
  reviewer_name    text,
  reviewed_at      timestamptz,
  created_at       timestamptz not null default now(),
  constraint statements_reject_needs_reason
    check (status <> 'rejected' or char_length(btrim(coalesce(review_note, ''))) > 0)
);

-- One non-rejected statement per (road, week, section).
create unique index statements_one_per_week
  on public.statements (road_code, week_ending, lower(btrim(section)))
  where status <> 'rejected';
create index statements_week_idx on public.statements (week_ending desc);
create index statements_status_idx on public.statements (status, created_at);
create index statements_submitted_by_idx on public.statements (submitted_by);

-- ---------------------------------------------------------------- statement_lines
create table public.statement_lines (
  id            uuid primary key default gen_random_uuid(),
  statement_id  uuid not null references public.statements (id) on delete cascade,
  position      smallint not null check (position between 1 and 10),
  labourer_id   uuid not null references public.labourers (id),
  labourer_name text not null,
  mon boolean not null default false,
  tue boolean not null default false,
  wed boolean not null default false,
  thu boolean not null default false,
  fri boolean not null default false,
  sat boolean not null default false,
  grass_days smallint not null default 0 check (grass_days between 0 and 6),
  deduction  int not null default 0 check (deduction >= 0),
  days smallint generated always as (
    (mon::int + tue::int + wed::int + thu::int + fri::int + sat::int)::smallint
  ) stored,
  basic     int not null default 0,
  allowance int not null default 0,
  gross     int not null default 0,
  net       int not null default 0,
  constraint lines_grass_le_days check (grass_days <= days),
  constraint lines_deduction_le_gross check (deduction <= gross),
  constraint lines_position_uq unique (statement_id, position),
  constraint lines_labourer_uq unique (statement_id, labourer_id)
);
create index statement_lines_labourer_idx on public.statement_lines (labourer_id);

-- ---------------------------------------------------------------- audit_log
create table public.audit_log (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default now(),
  actor     uuid references public.profiles (id) on delete set null,
  action    text not null,
  entity    text,
  entity_id text,
  details   jsonb
);
create index audit_log_at_idx on public.audit_log (at desc);
create index audit_log_action_idx on public.audit_log (action);
