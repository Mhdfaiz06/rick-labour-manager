-- 0018 (v2.2.14) – Notifications: in-app (table + Realtime) and phone push (Web Push).
--
-- Who gets what (rows are created here, by triggers – never by the app):
-- * Every active DGM (role admin): each entry sent for approval – new, resent / revised – and each edit of a
--   pending entry.
-- * The supervisor who sent an entry: the DGM's decision – approved, rejected (with the reason), labour
--   rejected (which labourers and why) – and "superseded" when an approved revision replaces it.
-- * Nobody is notified about their own action (e.g. a DGM approving their own entry).
-- Users read only their own notifications and mark them read through mark_notifications_read().
-- Each new notification asks the send-push Edge Function (pg_net) to push it to the person's phones;
-- the function only sends notifications that exist and haven't been pushed yet, so no secret is needed.
-- Notifications older than 90 days are removed as new ones arrive.

create table public.notifications (
  id         bigint generated always as identity primary key,
  recipient  uuid not null references public.profiles (id) on delete cascade,
  type       text not null,
  title      text not null,
  body       text not null default '',
  entry_id   uuid references public.statements (id) on delete cascade,
  actor      uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  read_at    timestamptz,
  pushed_at  timestamptz
);
create index notifications_recipient_idx on public.notifications (recipient, created_at desc);
create index notifications_unread_idx on public.notifications (recipient) where read_at is null;
create index notifications_created_idx on public.notifications (created_at);

alter table public.notifications enable row level security;
create policy notifications_select_own on public.notifications
  for select to authenticated using (recipient = auth.uid());
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant all on public.notifications to service_role;

create table public.push_subscriptions (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  endpoint     text not null unique check (endpoint ~ '^https://'),
  p256dh       text not null,
  auth         text not null,
  user_agent   text,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());
revoke all on public.push_subscriptions from anon, authenticated;
grant select on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

-- Where to ask for pushes (set once per project after deploying send-push; null = no pushes).
alter table public.app_settings add column push_function_url text;

-- Realtime: the bell updates live (RLS still applies to what each user receives).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

-- pg_net (Supabase) lets the database call the send-push function. Not available everywhere (tests).
do $$
begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net not available: phone pushes are off here';
end $$;

-- ---------------------------------------------------------------- creating notifications
create or replace function public.notify(p_recipient uuid, p_type text, p_title text, p_body text,
                                         p_entry uuid, p_actor uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_recipient is null or p_recipient is not distinct from p_actor then
    return; -- nobody is told about their own action
  end if;
  if not exists (select 1 from public.profiles where id = p_recipient and active) then
    return;
  end if;
  insert into public.notifications (recipient, type, title, body, entry_id, actor)
  values (p_recipient, p_type, left(p_title, 140), left(coalesce(p_body, ''), 600), p_entry, p_actor);
end
$$;

-- All active DGMs (not the developer account).
create or replace function public.notify_dgms(p_type text, p_title text, p_body text, p_entry uuid, p_actor uuid)
returns void
language sql security definer set search_path = public
as $$
  select public.notify(id, p_type, p_title, p_body, p_entry, p_actor)
  from public.profiles where role = 'admin' and active
$$;

create or replace function public.entry_label(s public.statements)
returns text
language sql stable security definer set search_path = public
as $$
  select case when s.entry_type = 'daily' then 'daily' else 'weekly' end || ' entry #' || s.entry_no
$$;

create or replace function public.rupees(n int)
returns text
language sql immutable
as $$
  -- Indian grouping: 1,23,450
  select '₹' || case when n < 1000 then n::text
    else regexp_replace((n / 1000)::text, '(\d)(?=(\d\d)+$)', '\1,', 'g') || ',' || lpad((n % 1000)::text, 3, '0') end
$$;

-- New entry / resent / revised: told when the entry is complete (deferred to the end of the transaction,
-- so the total is known).
create or replace function public.tg_notify_entry_sent()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  s public.statements;
  o public.statements;
  v_type text := 'entry.submitted';
  v_title text;
begin
  select * into s from public.statements where id = new.id;
  if s.id is null or s.status <> 'pending' then
    return null;
  end if;
  if s.resubmission_of is not null then
    select * into o from public.statements where id = s.resubmission_of;
    v_type := case when o.status in ('labour_rejected', 'superseded') then 'entry.revised' else 'entry.resubmitted' end;
  end if;
  v_title := case v_type
    when 'entry.revised' then 'Revised ' || public.entry_label(s) || ' (of #' || o.entry_no || ')'
    when 'entry.resubmitted' then 'Resent ' || public.entry_label(s) || ' (was #' || o.entry_no || ')'
    else 'New ' || public.entry_label(s) end;
  perform public.notify_dgms(v_type, initcap(left(v_title, 1)) || substr(v_title, 2),
    'from ' || s.supervisor_name || ' – ' || (select name from public.roads where code = s.road_code) || ', '
      || public.rupees(s.total_net),
    s.id, s.submitted_by);
  return null;
end
$$;

create constraint trigger statements_notify_sent
  after insert on public.statements
  deferrable initially deferred
  for each row execute function public.tg_notify_entry_sent();

-- A pending entry edited by its supervisor.
create or replace function public.tg_notify_entry_edited()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  s public.statements;
begin
  select * into s from public.statements where id = new.statement_id;
  perform public.notify_dgms('entry.edited',
    initcap(left(public.entry_label(s), 1)) || substr(public.entry_label(s), 2) || ' edited',
    new.editor_name || ' changed ' || jsonb_array_length(new.changes) || ' thing'
      || case when jsonb_array_length(new.changes) = 1 then '' else 's' end || ' – now ' || public.rupees(s.total_net),
    s.id, new.edited_by);
  return null;
end
$$;

create trigger statement_edits_notify
  after insert on public.statement_edits
  for each row execute function public.tg_notify_entry_edited();

-- The DGM's decision, and "superseded", for the supervisor who sent the entry.
create or replace function public.tg_notify_entry_decided()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_label text := initcap(left(public.entry_label(new), 1)) || substr(public.entry_label(new), 2);
  v_list text;
  v_by statements;
begin
  if new.status = old.status then
    return null;
  end if;
  if new.status = 'approved' then
    perform public.notify(new.submitted_by, 'entry.approved', v_label || ' approved – ' || public.rupees(new.total_net),
      coalesce('Note: ' || new.review_note, ''), new.id, new.reviewed_by);
  elsif new.status = 'rejected' then
    perform public.notify(new.submitted_by, 'entry.rejected', v_label || ' rejected',
      'Reason: ' || coalesce(new.review_note, '—'), new.id, new.reviewed_by);
  elsif new.status = 'labour_rejected' then
    select string_agg(labourer_name || ' (' || reject_reason || ')', '; ' order by position) into v_list
    from public.statement_lines where statement_id = new.id and rejected;
    perform public.notify(new.submitted_by, 'entry.labour_rejected', v_label || ': labourers rejected – Edit & resend needed',
      coalesce(v_list, ''), new.id, new.reviewed_by);
  elsif new.status = 'superseded' then
    select * into v_by from public.statements where resubmission_of = new.id order by created_at desc limit 1;
    perform public.notify(new.submitted_by, 'entry.superseded', v_label || ' replaced by its approved revision',
      coalesce('Revision #' || v_by.entry_no || ' was approved; this entry no longer counts.', ''),
      new.id, coalesce(v_by.reviewed_by, new.reviewed_by));
  end if;
  return null;
end
$$;

create trigger statements_notify_decided
  after update of status on public.statements
  for each row execute function public.tg_notify_entry_decided();

-- Each new notification: ask send-push to push it (if configured), and drop notifications older than 90 days.
create or replace function public.tg_notification_push()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_url text := (select push_function_url from public.app_settings);
begin
  delete from public.notifications where created_at < now() - interval '90 days';
  if v_url is not null and exists (select 1 from public.push_subscriptions where user_id = new.recipient) then
    begin
      perform net.http_post(url := v_url, body := jsonb_build_object('id', new.id),
                            headers := '{"Content-Type":"application/json"}'::jsonb);
    exception when others then
      raise notice 'push request not queued: %', sqlerrm; -- in-app notification still works
    end;
  end if;
  return null;
end
$$;

create trigger notifications_push
  after insert on public.notifications
  for each row execute function public.tg_notification_push();

-- ---------------------------------------------------------------- app RPCs
create or replace function public.mark_notifications_read(p_ids bigint[] default null)
returns int
language plpgsql security definer set search_path = public
as $$
declare
  v_n int;
begin
  if auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'Please sign in again.';
  end if;
  update public.notifications set read_at = now()
  where recipient = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_active_user() then
    raise exception using errcode = 'P0001', message = 'Your access has been turned off. Please contact the DGM.';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception using errcode = 'P0001', message = 'This phone could not be set up for notifications.';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 200))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now();
end
$$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void
language sql security definer set search_path = public
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- For send-push (service role): claim one notification (only once) with the recipient's phones.
create or replace function public.claim_push(p_id bigint)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  n public.notifications;
begin
  update public.notifications set pushed_at = now()
  where id = p_id and pushed_at is null and created_at > now() - interval '1 day'
  returning * into n;
  if n.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'notification', to_jsonb(n),
    'subscriptions', coalesce((select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth))
                               from public.push_subscriptions where user_id = n.recipient), '[]'::jsonb));
end
$$;

-- ---------------------------------------------------------------- grants
revoke all on function public.notify(uuid, text, text, text, uuid, uuid), public.notify_dgms(text, text, text, uuid, uuid),
  public.entry_label(public.statements), public.tg_notify_entry_sent(), public.tg_notify_entry_edited(),
  public.tg_notify_entry_decided(), public.tg_notification_push(), public.mark_notifications_read(bigint[]),
  public.save_push_subscription(text, text, text, text), public.delete_push_subscription(text), public.claim_push(bigint)
from public, anon, authenticated;
grant execute on function public.mark_notifications_read(bigint[]), public.save_push_subscription(text, text, text, text),
  public.delete_push_subscription(text) to authenticated;
grant execute on function public.claim_push(bigint) to service_role;
grant execute on function public.rupees(int) to authenticated, service_role;

-- Developer data browser: these are view-only there.
create or replace function public.dev_tables()
returns text[]
language sql immutable
as $$
  select array['roads','profiles','wage_plans','wage_plan_components','wage_rates','labourers',
               'statements','statement_lines','statement_edits','notifications','audit_log']
$$;
create or replace function public.dev_readonly_table(p_table text)
returns text
language sql immutable
as $$
  select case p_table
    when 'audit_log' then 'The audit log can''t be changed.'
    when 'profiles'  then 'Users are changed on the Users page (it keeps logins in step).'
    when 'wage_plans' then 'Wage plans are changed on More → Wage plans (keeps the log and copies right).'
    when 'wage_plan_components' then 'Wage plans are changed on More → Wage plans (keeps the log and copies right).'
    when 'wage_rates' then 'Old wage rates are kept as history only.'
    when 'statements' then 'Entries are changed in the app. Delete them on the Entries tab.'
    when 'statement_lines' then 'Entries are changed in the app. Delete them on the Entries tab.'
    when 'statement_edits' then 'Edit history can''t be changed.'
    when 'notifications' then 'Notifications are created by the system.'
  end
$$;
