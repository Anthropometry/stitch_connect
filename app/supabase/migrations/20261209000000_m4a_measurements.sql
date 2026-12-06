-- M4a: measurements (docs/specs/features/M4-measurements-orders.md §1.1–1.3, §2.1; F18, P8, SEC-05).
-- A client's sets are read by the client, and by a tailor only while a share is active. Every write
-- goes through the functions below, which check the catalogue, the ranges and the owner.

-- 1. The catalogue (AD-28), the same list as src/lib/measureCatalogue.ts (a test keeps them equal).
--    Ranges in cm only refuse typing mistakes. Height has its own column.
create table public.measurement_codes (
  code   text primary key check (code ~ '^[a-z_]+$'),
  sort   integer not null unique,
  women  boolean not null,
  men    boolean not null,
  min_cm numeric(5, 1) not null,
  max_cm numeric(5, 1) not null check (max_cm > min_cm)
);
alter table public.measurement_codes enable row level security;
revoke all on public.measurement_codes from anon, authenticated;

insert into public.measurement_codes (code, sort, women, men, min_cm, max_cm) values
  ('neck_girth',             1, true,  true,  20, 70),
  ('shoulder_width',         2, true,  true,  20, 70),
  ('shoulder_length',        3, true,  true,   5, 30),
  ('bust_girth',             4, true,  false, 40, 200),
  ('chest_girth',            5, false, true,  40, 200),
  ('underbust_girth',        6, true,  false, 40, 180),
  ('bust_point_distance',    7, true,  false,  5, 40),
  ('shoulder_to_bust_point', 8, true,  false, 10, 50),
  ('front_length',           9, true,  true,  15, 80),
  ('back_length',           10, true,  true,  15, 80),
  ('waist_girth',           11, true,  true,  35, 200),
  ('high_hip_girth',        12, true,  false, 40, 200),
  ('hip_girth',             13, true,  true,  40, 220),
  ('waist_to_hip',          14, true,  true,   5, 50),
  ('arm_length',            15, true,  true,  20, 100),
  ('upper_arm_girth',       16, true,  true,  10, 70),
  ('wrist_girth',           17, true,  true,   8, 30),
  ('inseam',                18, true,  true,  20, 110),
  ('outseam',               19, true,  true,  30, 140),
  ('thigh_girth',           20, true,  true,  20, 110),
  ('knee_girth',            21, true,  true,  15, 70),
  ('calf_girth',            22, true,  true,  15, 70),
  ('waist_to_knee',         23, true,  false, 20, 90),
  ('shoulder_to_knee',      24, true,  false, 40, 130);

-- 2. Measurement sets. A set belongs to the client it describes (P22). `taken_by` (a tailor) and
--    the camera fields are used from M4b/M5.
create table public.measurements (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references public.profiles (id) on delete cascade,
  taken_by       uuid references public.profiles (id) on delete set null,
  set_kind       text not null check (set_kind in ('women', 'men')),
  label          text not null check (char_length(label) between 1 and 60),
  source         text not null check (source in ('typed', 'upload', 'tape', 'camera')),
  engine_id      text check (char_length(engine_id) <= 40),
  engine_version text check (char_length(engine_version) <= 80),
  height_cm      numeric(4, 1) check (height_cm between 50 and 250),
  weight_kg      numeric(4, 1) check (weight_kg between 2 and 300),
  "values"       jsonb not null default '{}' check (jsonb_typeof("values") = 'object'),
  notes          text not null default '' check (char_length(notes) <= 1000),
  file_id        uuid references public.files (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index measurements_owner_idx on public.measurements (owner_id, created_at desc);
alter table public.measurements enable row level security;
revoke all on public.measurements from anon, authenticated;
grant select on public.measurements to authenticated;

-- 3. Shares with tailors (P8). Un-sharing keeps the row with revoked_at, so sending again reopens it.
--    seen_*: what the tailor last opened, for "Edited" and old → new (owner, M4 Q6).
create table public.measurement_shares (
  measurement_id uuid not null references public.measurements (id) on delete cascade,
  tailor_id      uuid not null references public.profiles (id) on delete cascade,
  shared_at      timestamptz not null default now(),
  revoked_at     timestamptz,
  seen_values    jsonb not null default '{}',
  seen_height    numeric(4, 1),
  seen_at        timestamptz not null default now(),
  primary key (measurement_id, tailor_id)
);
create index measurement_shares_tailor_idx on public.measurement_shares (tailor_id) where revoked_at is null;
alter table public.measurement_shares enable row level security;
revoke all on public.measurement_shares from anon, authenticated;
grant select on public.measurement_shares to authenticated;

-- Helper for the policies: is this set shared with the caller right now? (Avoids policy recursion.)
create function public.shared_with_me(p_measurement uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.measurement_shares s
                 where s.measurement_id = p_measurement and s.tailor_id = auth.uid() and s.revoked_at is null)
$$;
create function public.my_measurement(p_measurement uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.measurements m where m.id = p_measurement and m.owner_id = auth.uid())
$$;
revoke all on function public.shared_with_me(uuid) from public, anon;
revoke all on function public.my_measurement(uuid) from public, anon;
grant execute on function public.shared_with_me(uuid) to authenticated;
grant execute on function public.my_measurement(uuid) to authenticated;

create policy measurements_select on public.measurements
  for select to authenticated
  using (owner_id = (select auth.uid()) or taken_by = (select auth.uid()) or public.shared_with_me(id));

create policy measurement_shares_select on public.measurement_shares
  for select to authenticated
  using (tailor_id = (select auth.uid()) or public.my_measurement(measurement_id));

-- 4. A measurement card in chat (inventory §5).
alter table public.messages drop constraint messages_kind_check;
alter table public.messages
  add constraint messages_kind_check check (kind in ('text', 'photo', 'pdf', 'voice', 'system', 'measurement')),
  add column measurement_id uuid references public.measurements (id) on delete set null;

-- ---------- functions ----------

-- Checks a set's values against the catalogue: known code for the set, a number, within range.
-- Returns them rounded to 0.1 cm.
create function public.clean_values(p_set text, p_values jsonb) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  k   text;
  v   jsonb;
  n   numeric;
  c   public.measurement_codes;
  out jsonb := '{}';
begin
  if p_values is null then return out; end if;
  if jsonb_typeof(p_values) <> 'object' then raise exception 'bad values' using errcode = '22023'; end if;
  for k, v in select * from jsonb_each(p_values) loop
    select * into c from public.measurement_codes where code = k;
    if c.code is null or (p_set = 'women' and not c.women) or (p_set = 'men' and not c.men) then
      raise exception 'unknown measurement' using errcode = '22023';
    end if;
    if jsonb_typeof(v) <> 'number' then raise exception 'bad values' using errcode = '22023'; end if;
    n := round((v #>> '{}')::numeric, 1);
    if n < c.min_cm or n > c.max_cm then raise exception 'measurement out of range' using errcode = '22023'; end if;
    out := out || jsonb_build_object(k, n);
  end loop;
  return out;
end;
$$;

-- Saves a new set (p_id null) or changes one the caller owns and typed. A new set with a file is an
-- upload (a private PDF or photo of the caller's, not used elsewhere); without, it is typed and
-- needs at least one value or the height. At most 50 sets per person.
create function public.save_measurement(
  p_id uuid, p_label text, p_height numeric, p_values jsonb, p_notes text, p_file uuid
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid   uuid := auth.uid();
  me    public.profiles;
  cur   public.measurements;
  f     public.files;
  vals  jsonb;
  h     numeric := round(p_height, 1);
  v_label text := btrim(coalesce(p_label, ''));
  v_notes text := btrim(coalesce(p_notes, ''));
  v_set   text;
  mid   uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into me from public.profiles where id = uid;
  if not coalesce(me.is_client, false) or me.gender_set is null then
    raise exception 'clients only' using errcode = '42501';
  end if;
  if h is not null and h not between 50 and 250 then raise exception 'measurement out of range' using errcode = '22023'; end if;

  if p_id is not null then
    select * into cur from public.measurements where id = p_id;
    if cur.id is null or cur.owner_id <> uid or cur.taken_by is not null or cur.source = 'camera' then
      raise exception 'cannot edit' using errcode = '42501';
    end if;
    if p_file is not null then raise exception 'cannot edit' using errcode = '42501'; end if;
    vals := public.clean_values(cur.set_kind, p_values);
    if cur.source = 'typed' and vals = '{}' and h is null then raise exception 'no values' using errcode = '22023'; end if;
    update public.measurements set label = v_label, height_cm = h, "values" = vals, notes = v_notes, updated_at = now()
    where id = p_id;
    return p_id;
  end if;

  if (select count(*) from public.measurements where owner_id = uid) >= 50 then
    raise exception 'too many sets' using errcode = '54000';
  end if;
  v_set := case me.gender_set when 'female' then 'women' else 'men' end;
  vals := public.clean_values(v_set, p_values);
  if p_file is not null then
    select * into f from public.files where id = p_file;
    if f.id is null or f.owner_id is distinct from uid or f.bucket <> 'sc-private' or f.attached or f.delete_after is not null
       or not (f.mime = 'application/pdf' or f.mime like 'image/%') then
      raise exception 'file not available' using errcode = '42501';
    end if;
    update public.files set attached = true where id = f.id;
  elsif vals = '{}' and h is null then
    raise exception 'no values' using errcode = '22023';
  end if;

  insert into public.measurements (owner_id, set_kind, label, source, height_cm, "values", notes, file_id)
  values (uid, v_set, v_label, case when f.id is null then 'typed' else 'upload' end, h, vals, v_notes, f.id)
  returning id into mid;
  return mid;
end;
$$;

-- Deletes a set the caller owns (not one a tailor took). Its file is removed by the daily clean-up;
-- chat cards that showed it become "Measurements (removed)".
create function public.delete_measurement(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare m public.measurements;
begin
  select * into m from public.measurements where id = p_id;
  if m.id is null or m.owner_id is distinct from auth.uid() or m.taken_by is not null then
    raise exception 'cannot delete' using errcode = '42501';
  end if;
  delete from public.measurements where id = p_id;
  if m.file_id is not null then update public.files set delete_after = now() where id = m.file_id; end if;
end;
$$;

-- A client sends one of their sets in a conversation: the tailor can read it from now on (until
-- un-shared), and the thread shows a card. Sending again reopens a withdrawn share.
create function public.send_measurement(p_conversation uuid, p_measurement uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid  uuid := auth.uid();
  conv public.conversations;
  m    public.measurements;
  mid  uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into conv from public.conversations where id = p_conversation;
  if conv.id is null or conv.client_id is distinct from uid then raise exception 'not your conversation' using errcode = '42501'; end if;
  if conv.tailor_id is null then raise exception 'counterpart deleted' using errcode = '42501'; end if;
  select * into m from public.measurements where id = p_measurement;
  if m.id is null or m.owner_id <> uid then raise exception 'not your measurements' using errcode = '42501'; end if;
  if (select count(*) from public.messages where sender_id = uid and created_at > now() - interval '1 minute') >= 60 then
    raise exception 'too many messages' using errcode = '54000';
  end if;

  insert into public.measurement_shares (measurement_id, tailor_id, seen_values, seen_height)
  values (m.id, conv.tailor_id, m."values", m.height_cm)
  on conflict (measurement_id, tailor_id) do update
    set revoked_at = null, shared_at = now(), seen_values = excluded.seen_values,
        seen_height = excluded.seen_height, seen_at = now();

  insert into public.messages (conversation_id, sender_id, kind, body, lang, measurement_id)
  values (p_conversation, uid, 'measurement', '', (select chat_language from public.profiles where id = uid), m.id)
  returning id into mid;

  update public.conversations set last_message_at = now(), client_archived = false, tailor_archived = false,
    client_read_at = now()
  where id = p_conversation;
  return mid;
end;
$$;

-- The owner stops sharing a set with one tailor (P8). Access ends at once; the conversation row is
-- touched so both threads update live.
create function public.stop_sharing(p_measurement uuid, p_tailor uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.measurements where id = p_measurement and owner_id = auth.uid()) then
    raise exception 'not your measurements' using errcode = '42501';
  end if;
  update public.measurement_shares set revoked_at = now()
  where measurement_id = p_measurement and tailor_id = p_tailor and revoked_at is null;
  update public.conversations set id = id where client_id = auth.uid() and tailor_id = p_tailor;
end;
$$;

-- A tailor opened a shared set: what they saw becomes the base for "Edited" marks (owner, M4 Q6).
create function public.seen_measurement(p_measurement uuid) returns void
language sql security definer set search_path = ''
as $$
  update public.measurement_shares s
  set seen_values = m."values", seen_height = m.height_cm, seen_at = now()
  from public.measurements m
  where m.id = p_measurement and s.measurement_id = m.id and s.tailor_id = auth.uid() and s.revoked_at is null
$$;

-- Delete for everyone (M3) also withdraws a set sent in that message.
create or replace function public.delete_message(p_message uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare m public.messages;
begin
  select * into m from public.messages where id = p_message;
  if m.id is null or m.sender_id is distinct from auth.uid() or m.kind = 'system' or m.deleted_at is not null then
    raise exception 'cannot delete' using errcode = '42501';
  end if;
  if m.created_at < now() - interval '2 days' then
    raise exception 'too late to delete' using errcode = '42501';
  end if;
  update public.messages set body = '', file_id = null, file_name = '', file_size = null, duration = null,
    piece_id = null, measurement_id = null, deleted_at = now()
  where id = p_message;
  if m.file_id is not null then update public.files set delete_after = now() where id = m.file_id; end if;
  if m.measurement_id is not null then
    update public.measurement_shares set revoked_at = now()
    where measurement_id = m.measurement_id and revoked_at is null
      and tailor_id = (select tailor_id from public.conversations where id = m.conversation_id);
  end if;
  if m.body <> '' then
    delete from public.translations where hash in (
      encode(sha256(convert_to('en|fr|' || m.body, 'UTF8')), 'hex'),
      encode(sha256(convert_to('fr|en|' || m.body, 'UTF8')), 'hex'));
  end if;
end;
$$;

-- For the Worker: the file of a set, if p_user owns it, took it, or has it shared right now (SEC-05).
create function public.measurement_file(p_user uuid, p_measurement uuid) returns table (key text, mime text, name text)
language sql stable security definer set search_path = ''
as $$
  select f.key, f.mime, m.label
  from public.measurements m
  join public.files f on f.id = m.file_id
  where m.id = p_measurement and f.bucket = 'sc-private'
    and (m.owner_id = p_user or m.taken_by = p_user
         or exists (select 1 from public.measurement_shares s
                    where s.measurement_id = m.id and s.tailor_id = p_user and s.revoked_at is null))
$$;

revoke all on function public.clean_values(text, jsonb) from public, anon, authenticated;
revoke all on function public.save_measurement(uuid, text, numeric, jsonb, text, uuid) from public, anon;
revoke all on function public.delete_measurement(uuid) from public, anon;
revoke all on function public.send_measurement(uuid, uuid) from public, anon;
revoke all on function public.stop_sharing(uuid, uuid) from public, anon;
revoke all on function public.seen_measurement(uuid) from public, anon;
revoke all on function public.measurement_file(uuid, uuid) from public, anon, authenticated;

grant execute on function public.save_measurement(uuid, text, numeric, jsonb, text, uuid) to authenticated;
grant execute on function public.delete_measurement(uuid) to authenticated;
grant execute on function public.send_measurement(uuid, uuid) to authenticated;
grant execute on function public.stop_sharing(uuid, uuid) to authenticated;
grant execute on function public.seen_measurement(uuid) to authenticated;
grant execute on function public.measurement_file(uuid, uuid) to service_role;

-- 5. Live updates: an edited set and a withdrawn share reach the tailor's open thread (RLS applies).
alter publication supabase_realtime add table public.measurements, public.measurement_shares;
