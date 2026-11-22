-- 0005 – The DGM can add, edit and (if unused) remove roads.
-- Road access was a fixed enum ('ALL','KK','VC'); it becomes text that must be
-- 'ALL' or an existing road code, checked by a trigger.

-- ---------------------------------------------------------------- road access → text
alter table public.profiles alter column road_access drop default;
alter table public.profiles alter column road_access type text using road_access::text;
alter table public.profiles alter column road_access set default 'ALL';
drop type public.road_access;

create or replace function public.tg_profile_road_access()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.road_access is distinct from 'ALL'
     and not exists (select 1 from public.roads where code = new.road_access) then
    raise exception using errcode = 'P0001', message = 'Please choose road access.';
  end if;
  return new;
end
$$;

create trigger profiles_road_access_check
  before insert or update of road_access on public.profiles
  for each row execute function public.tg_profile_road_access();

-- ---------------------------------------------------------------- road name check
alter table public.roads
  add constraint roads_name_len check (char_length(btrim(name)) between 2 and 60),
  add constraint roads_length_range check (length_km is null or (length_km > 0 and length_km < 10000));

-- ---------------------------------------------------------------- RPCs
create or replace function public.add_road(p_code text, p_name text, p_length_km numeric default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'Only the DGM can change roads.';
  end if;
  if v_code !~ '^[A-Z]{2,4}$' then
    raise exception using errcode = 'P0001', message = 'Road code must be 2 to 4 letters, like KK.';
  end if;
  if v_code = 'ALL' then
    raise exception using errcode = 'P0001', message = 'Please choose a different road code.';
  end if;
  if char_length(v_name) not between 2 and 60 then
    raise exception using errcode = 'P0001', message = 'Please enter the road name.';
  end if;
  if p_length_km is not null and (p_length_km <= 0 or p_length_km >= 10000) then
    raise exception using errcode = 'P0001', message = 'Length must be more than 0 km.';
  end if;
  begin
    insert into public.roads (code, name, length_km) values (v_code, v_name, round(p_length_km, 1));
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = 'A road with this code already exists.';
  end;
  perform public.write_audit('road.created', 'road', v_code,
    jsonb_build_object('code', v_code, 'name', v_name, 'length_km', round(p_length_km, 1)));
end
$$;

create or replace function public.update_road(p_code text, p_name text, p_length_km numeric default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'Only the DGM can change roads.';
  end if;
  if char_length(v_name) not between 2 and 60 then
    raise exception using errcode = 'P0001', message = 'Please enter the road name.';
  end if;
  if p_length_km is not null and (p_length_km <= 0 or p_length_km >= 10000) then
    raise exception using errcode = 'P0001', message = 'Length must be more than 0 km.';
  end if;
  update public.roads set name = v_name, length_km = round(p_length_km, 1) where code = p_code;
  if not found then
    raise exception using errcode = 'P0001', message = 'Road not found.';
  end if;
  perform public.write_audit('road.updated', 'road', p_code,
    jsonb_build_object('code', p_code, 'name', v_name, 'length_km', round(p_length_km, 1)));
end
$$;

-- Only a road nothing refers to can be removed (a mistake fixed straight away).
create or replace function public.delete_road(p_code text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_name text;
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'Only the DGM can change roads.';
  end if;
  select name into v_name from public.roads where code = p_code;
  if v_name is null then
    raise exception using errcode = 'P0001', message = 'Road not found.';
  end if;
  if exists (select 1 from public.statements where road_code = p_code)
     or exists (select 1 from public.labourers where road_code = p_code)
     or exists (select 1 from public.profiles where road_access = p_code) then
    raise exception using errcode = 'P0001',
      message = 'This road is already used by statements, labourers or users, so it can''t be removed.';
  end if;
  delete from public.roads where code = p_code;
  perform public.write_audit('road.deleted', 'road', p_code, jsonb_build_object('code', p_code, 'name', v_name));
end
$$;

revoke all on function public.add_road(text, text, numeric)    from public, anon;
revoke all on function public.update_road(text, text, numeric) from public, anon;
revoke all on function public.delete_road(text)                from public, anon;
revoke all on function public.tg_profile_road_access()         from public, anon, authenticated;
grant execute on function public.add_road(text, text, numeric)    to authenticated;
grant execute on function public.update_road(text, text, numeric) to authenticated;
grant execute on function public.delete_road(text)                to authenticated;
