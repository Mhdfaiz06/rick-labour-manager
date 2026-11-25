-- 0023 – Help → Report a problem (v2.4.1).
-- Users send problem reports from the app (category, description, auto-attached info, optional screenshot).
-- They read only their own; the developer reads all of them and is notified of each new one.
-- Writes go through send_report() / attach_report_screenshot() only. Max 10 reports per user per IST day.
-- Screenshots live in the private Storage bucket "report-shots" at <user id>/<report id>.jpg (≤ 5 MB, images
-- only): the sender uploads it once, for their own report; only the sender and the developer can read it.

create or replace function public.is_developer()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role = 'developer')
$$;
revoke all on function public.is_developer() from public, anon;
grant execute on function public.is_developer() to authenticated;

create table public.reports (
  id              uuid primary key default gen_random_uuid(),
  report_no       bigint generated always as identity unique,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  -- Who sent it, as they were then (shown in the inbox even if the profile changes later).
  user_name       text not null,
  user_role       text not null,
  category        text not null check (category in ('bug', 'data', 'login', 'suggestion', 'other')),
  description     text not null check (char_length(description) between 10 and 4000),
  app_version     text not null default '' check (char_length(app_version) <= 20),
  -- The screen the user came from (path only) and, if it was an entry, the entry.
  page            text not null default '' check (char_length(page) <= 300),
  entry_id        uuid references public.statements (id) on delete set null,
  device          text not null default '' check (char_length(device) <= 300),
  screenshot_path text,
  status          text not null default 'new' check (status in ('new', 'in_progress', 'resolved', 'wont_fix')),
  -- When the developer first opened it (unread badge in the inbox).
  dev_read_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index reports_user_idx on public.reports (user_id, created_at desc);
create index reports_created_idx on public.reports (created_at desc);

alter table public.reports enable row level security;
create policy reports_select_own_or_developer on public.reports
  for select to authenticated using (user_id = auth.uid() or public.is_developer());
revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;
grant all on public.reports to service_role;

-- Notifications can point at a report (new report → developer; reply → sender, v2.4.2).
alter table public.notifications add column report_id uuid references public.reports (id) on delete cascade;

-- ---------------------------------------------------------------- send
create or replace function public.report_category_label(p text)
returns text
language sql immutable
as $$
  select case p when 'bug' then 'Bug' when 'data' then 'Wrong amount or data' when 'login' then 'Can''t log in'
                when 'suggestion' then 'Suggestion' else 'Other' end
$$;

create or replace function public.send_report(
  p_category text, p_description text, p_app_version text default '', p_page text default '',
  p_device text default '', p_entry uuid default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_me   public.profiles := public.current_profile();
  v_desc text := btrim(coalesce(p_description, ''));
  v_page text := left(split_part(split_part(coalesce(p_page, ''), '?', 1), '#', 1), 300);
  v_dev  uuid;
  r      public.reports;
begin
  if v_me.id is null or not v_me.active then
    raise exception using errcode = '42501', message = 'Please sign in again.';
  end if;
  if p_category is null or p_category not in ('bug', 'data', 'login', 'suggestion', 'other') then
    raise exception using errcode = 'P0001', message = 'Choose what kind of problem it is.';
  end if;
  if char_length(v_desc) < 10 then
    raise exception using errcode = 'P0001', message = 'Describe the problem in a few words (at least 10 letters).';
  end if;
  if char_length(v_desc) > 4000 then
    raise exception using errcode = 'P0001', message = 'The description is too long (4,000 letters at most).';
  end if;
  -- At most 10 a day (IST), per user.
  if (select count(*) from public.reports
      where user_id = v_me.id
        and (created_at at time zone 'Asia/Kolkata')::date = (public.att_now() at time zone 'Asia/Kolkata')::date) >= 10 then
    raise exception using errcode = 'P0001',
      message = 'You have sent 10 reports today. Please try again tomorrow, or email faiz6dev@gmail.com.';
  end if;
  -- The related entry is kept only if the sender may see it.
  if p_entry is not null and not exists (
       select 1 from public.statements s where s.id = p_entry and public.can_access_road(s.road_code)) then
    p_entry := null;
  end if;

  insert into public.reports (user_id, user_name, user_role, category, description, app_version, page, entry_id, device,
                              created_at, updated_at)
  values (v_me.id, v_me.full_name, v_me.role::text, p_category, v_desc, left(coalesce(p_app_version, ''), 20), v_page,
          p_entry, left(coalesce(p_device, ''), 300), public.att_now(), public.att_now())
  returning * into r;

  -- Tell the developer (not when the developer reports something themselves).
  select id into v_dev from public.profiles where role = 'developer' and active limit 1;
  if v_dev is not null and v_dev <> v_me.id then
    insert into public.notifications (recipient, type, title, body, actor, report_id)
    values (v_dev, 'report.new',
            left(format('Problem report #%s: %s', r.report_no, public.report_category_label(r.category)), 140),
            left(format('%s (%s): %s', v_me.full_name, r.page, v_desc), 600), v_me.id, r.id);
  end if;
  return jsonb_build_object('id', r.id, 'report_no', r.report_no);
end
$$;

-- After uploading <my id>/<report id>.jpg to the "report-shots" bucket: link it to the report (once).
create or replace function public.attach_report_screenshot(p_report uuid)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_path text := auth.uid()::text || '/' || p_report::text || '.jpg';
begin
  if not exists (select 1 from public.reports where id = p_report and user_id = auth.uid() and screenshot_path is null) then
    raise exception using errcode = 'P0001', message = 'This report can''t take a screenshot.';
  end if;
  if to_regclass('storage.objects') is null
     or not exists (select 1 from storage.objects where bucket_id = 'report-shots' and name = v_path) then
    raise exception using errcode = 'P0001', message = 'The screenshot didn''t upload. Try again.';
  end if;
  update public.reports set screenshot_path = v_path, updated_at = now() where id = p_report;
  return v_path;
end
$$;

revoke all on function public.send_report(text, text, text, text, text, uuid) from public, anon;
revoke all on function public.attach_report_screenshot(uuid) from public, anon;
revoke all on function public.report_category_label(text) from public, anon;
grant execute on function public.send_report(text, text, text, text, text, uuid) to authenticated;
grant execute on function public.attach_report_screenshot(uuid) to authenticated;
grant execute on function public.report_category_label(text) to authenticated;

-- ---------------------------------------------------------------- screenshots (Supabase Storage)
-- Guarded so the migration also runs where Storage isn't installed (local test databases).
do $storage$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage not installed: report-shots bucket skipped';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('report-shots', 'report-shots', false, 5242880, array['image/jpeg'])
  on conflict (id) do update
    set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];

  drop policy if exists report_shots_insert_own on storage.objects;
  drop policy if exists report_shots_read_own_or_developer on storage.objects;
  -- Upload: only <my id>/<report id>.jpg, for my own report that has no screenshot yet.
  create policy report_shots_insert_own on storage.objects
    for insert to authenticated
    with check (
      bucket_id = 'report-shots'
      and exists (select 1 from public.reports r
                  where r.user_id = auth.uid() and r.screenshot_path is null
                    and storage.objects.name = r.user_id::text || '/' || r.id::text || '.jpg'));
  -- Read (signed links): the sender's own folder, or the developer.
  create policy report_shots_read_own_or_developer on storage.objects
    for select to authenticated
    using (bucket_id = 'report-shots' and (split_part(name, '/', 1) = auth.uid()::text or public.is_developer()));
  -- No update / delete policies: screenshots can't be replaced; the developer deletes them with the report
  -- through the developer Edge Function (service role).
end
$storage$;
