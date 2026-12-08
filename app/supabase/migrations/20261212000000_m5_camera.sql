-- M5 camera measurement (docs/specs/features/M5-camera.md §2.1).
-- 1. Camera sets keep the engine's anthro-output/1 result, how it was taken, and the Keep my photos agreement.
-- 2. save_camera_measurement: the client for themselves, or a tailor for their client (never a minor walk-in).
-- 3. research_photos: face-hidden photos kept with agreement (AD-36). No app user can read them; the Worker
--    stores them in the private sc-research bucket and the daily clean-up deletes them with the person.

-- 1. Columns. No camera sets exist yet, so the camera rule can be a plain check.
alter table public.measurements
  add column result jsonb
    check (result is null or (jsonb_typeof(result) = 'object' and pg_column_size(result) <= 32768)),
  add column capture jsonb
    check (capture is null or (jsonb_typeof(capture) = 'object' and pg_column_size(capture) <= 4096)),
  add column keep_photos_at timestamptz,
  add column keep_photos_version text check (char_length(keep_photos_version) between 1 and 20),
  add constraint measurements_camera_result check ((source = 'camera') = (result is not null)),
  add constraint measurements_keep_photos check ((keep_photos_at is null) = (keep_photos_version is null));

-- 2. Saving a camera set.
create function public.save_camera_measurement(
  p_client uuid, p_walk_in uuid, p_label text, p_height numeric, p_weight numeric, p_values jsonb,
  p_engine text, p_engine_version text, p_result jsonb, p_capture jsonb, p_keep_photos text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid     uuid := auth.uid();
  me      public.profiles;
  w       public.walk_in_clients;
  gender  text;
  v_owner uuid;
  v_walk  uuid;
  v_set   text;
  vals    jsonb;
  h       numeric := round(p_height, 1);
  wt      numeric := round(p_weight, 1);
  v_label text := btrim(coalesce(p_label, ''));
  mid     uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into me from public.profiles where id = uid;
  if p_client is not null and p_walk_in is not null then raise exception 'bad client' using errcode = '22023'; end if;

  if p_client is null and p_walk_in is null then
    -- A client measuring themselves.
    if not coalesce(me.is_client, false) or me.gender_set is null then raise exception 'clients only' using errcode = '42501'; end if;
    gender := me.gender_set;
    v_owner := uid;
    if (select count(*) from public.measurements where owner_id = uid) >= 50 then raise exception 'too many sets' using errcode = '54000'; end if;
  else
    if not coalesce(me.is_tailor, false) then raise exception 'tailors only' using errcode = '42501'; end if;
    if p_client is not null then
      if not public.is_client_of(uid, p_client) then raise exception 'not your client' using errcode = '42501'; end if;
      select gender_set into gender from public.profiles where id = p_client and is_client;
      if gender is null then raise exception 'not your client' using errcode = '42501'; end if;
      v_owner := p_client;
      if (select count(*) from public.measurements where owner_id = p_client) >= 50 then raise exception 'too many sets' using errcode = '54000'; end if;
    else
      select * into w from public.walk_in_clients where id = p_walk_in and tailor_id = uid;
      if w.id is null then raise exception 'not your client' using errcode = '42501'; end if;
      -- The camera is for adults only (AD-28, SEC-105); minors are measured by hand.
      if w.minor then raise exception 'adults only' using errcode = '42501'; end if;
      gender := w.gender_set;
      v_walk := p_walk_in;
      if (select count(*) from public.measurements where walk_in_id = p_walk_in) >= 50 then raise exception 'too many sets' using errcode = '54000'; end if;
    end if;
  end if;

  -- Inputs (T-BM-05, SEC-103) and the engine's result (AD-28).
  if h is null or h not between 100 and 230 then raise exception 'measurement out of range' using errcode = '22023'; end if;
  if wt is not null and wt not between 20 and 250 then raise exception 'measurement out of range' using errcode = '22023'; end if;
  if p_engine is null or p_engine not in ('estimate-v0', 'bodym-r4')
     or p_engine_version is null or char_length(p_engine_version) not between 1 and 80 then
    raise exception 'bad result' using errcode = '22023';
  end if;
  if p_result is null or jsonb_typeof(p_result) <> 'object' or p_result ->> 'schema' is distinct from 'anthro-output/1'
     or jsonb_typeof(p_result -> 'measurements') is distinct from 'object' or pg_column_size(p_result) > 32768 then
    raise exception 'bad result' using errcode = '22023';
  end if;
  if p_capture is not null and (jsonb_typeof(p_capture) <> 'object' or pg_column_size(p_capture) > 4096) then
    raise exception 'bad result' using errcode = '22023';
  end if;
  if p_keep_photos is not null and char_length(p_keep_photos) not between 1 and 20 then
    raise exception 'bad result' using errcode = '22023';
  end if;

  v_set := case gender when 'female' then 'women' else 'men' end;
  vals := public.clean_values(v_set, p_values);
  if vals = '{}' then raise exception 'no values' using errcode = '22023'; end if;

  insert into public.measurements (
    owner_id, walk_in_id, taken_by, set_kind, label, source, engine_id, engine_version, height_cm, weight_kg,
    "values", notes, result, capture, keep_photos_at, keep_photos_version
  ) values (
    v_owner, v_walk, case when v_owner = uid then null else uid end, v_set, v_label, 'camera', p_engine, p_engine_version, h, wt,
    vals, '', p_result, p_capture, case when p_keep_photos is null then null else now() end, p_keep_photos
  ) returning id into mid;
  if p_client is not null then perform public.touch_pair(p_client, uid); end if;
  return mid;
end;
$$;

-- 3. Face-hidden photos (AD-36). Linked to the person, not only the set: they stay until the person's
--    account (or the tailor's walk-in record) is deleted (Privacy Policy §5).
create table public.research_photos (
  id             uuid primary key default gen_random_uuid(),
  measurement_id uuid references public.measurements (id) on delete set null,
  owner_id       uuid references public.profiles (id) on delete set null,
  walk_in_id     uuid references public.walk_in_clients (id) on delete set null,
  view           text not null check (view in ('front', 'side', 'back')),
  key            text not null unique check (key ~ '^research/[0-9a-f-]{36}/(front|side|back)\.jpg$'),
  bytes          integer not null check (bytes between 1 and 4194304),
  faces          smallint not null check (faces between 0 and 20),
  created_at     timestamptz not null default now(),
  unique (measurement_id, view)
);
alter table public.research_photos enable row level security;
revoke all on public.research_photos from anon, authenticated;

-- May this user store this view of this set? Only right after saving a camera set they took, with the
-- agreement on, once per view.
create function public.research_photo_allowed(p_user uuid, p_measurement uuid, p_view text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.measurements m
    where m.id = p_measurement
      and m.source = 'camera'
      and m.keep_photos_at is not null
      and m.created_at > now() - interval '1 day'
      and coalesce(m.taken_by, m.owner_id) = p_user
      and p_view in ('front', 'side', 'back')
      and not exists (select 1 from public.research_photos r where r.measurement_id = m.id and r.view = p_view)
  )
$$;

create function public.add_research_photo(p_user uuid, p_measurement uuid, p_view text, p_key text, p_bytes integer, p_faces integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m public.measurements;
begin
  if not public.research_photo_allowed(p_user, p_measurement, p_view) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into m from public.measurements where id = p_measurement;
  insert into public.research_photos (measurement_id, owner_id, walk_in_id, view, key, bytes, faces)
  values (m.id, m.owner_id, m.walk_in_id, p_view, p_key, p_bytes, p_faces);
end;
$$;

-- Photos whose person is gone (account or walk-in record deleted).
create function public.research_photos_to_delete(max_rows integer) returns table (id uuid, key text)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.key from public.research_photos r
  where r.owner_id is null and r.walk_in_id is null
  order by r.created_at
  limit max_rows
$$;

create function public.forget_research_photos(ids uuid[]) returns void
language sql security definer set search_path = ''
as $$ delete from public.research_photos where id = any (ids) $$;

revoke all on function public.save_camera_measurement(uuid, uuid, text, numeric, numeric, jsonb, text, text, jsonb, jsonb, text) from public, anon;
revoke all on function public.research_photo_allowed(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.add_research_photo(uuid, uuid, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.research_photos_to_delete(integer) from public, anon, authenticated;
revoke all on function public.forget_research_photos(uuid[]) from public, anon, authenticated;

grant execute on function public.save_camera_measurement(uuid, uuid, text, numeric, numeric, jsonb, text, text, jsonb, jsonb, text) to authenticated;
grant execute on function public.research_photo_allowed(uuid, uuid, text) to service_role;
grant execute on function public.add_research_photo(uuid, uuid, text, text, integer, integer) to service_role;
grant execute on function public.research_photos_to_delete(integer) to service_role;
grant execute on function public.forget_research_photos(uuid[]) to service_role;
