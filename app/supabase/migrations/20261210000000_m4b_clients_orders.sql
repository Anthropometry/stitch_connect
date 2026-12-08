-- M4b: clients, walk-ins, invites, private notes, orders (docs/specs/features/M4-measurements-orders.md
-- §1.4–1.8, §2.1; F19–F23, P5, P9, P22, SEC-04, SEC-06, SEC-53).
-- RLS stays default-deny. Every write goes through the functions below, which carry every check.

-- 1. Walk-in clients: people a tailor records in the workshop. They have no account and never get
--    messages. A minor's parent gives the consent and is recorded with a number to call (owner, Q10).
create table public.walk_in_clients (
  id                uuid primary key default gen_random_uuid(),
  tailor_id         uuid not null references public.profiles (id) on delete cascade,
  name              text not null check (char_length(btrim(name)) between 1 and 80),
  phone             text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  gender_set        text not null check (gender_set in ('female', 'male')),
  minor             boolean not null default false,
  parent_name       text check (char_length(btrim(parent_name)) between 1 and 80),
  parent_phone      text check (parent_phone ~ '^\+[1-9][0-9]{6,14}$'),
  tone              text not null default public.random_tone(),
  consent_at        timestamptz not null default now(),
  consent_version   text not null check (char_length(consent_version) between 1 and 20),
  -- The client account this walk-in became, after the client accepted an invite (SEC-04).
  linked_profile_id uuid references public.profiles (id) on delete set null,
  -- When the tailor last asked to invite this number. Says nothing about whether an account exists.
  invited_at        timestamptz,
  created_at        timestamptz not null default now(),
  constraint walk_in_parent check (not minor or (parent_name is not null and parent_phone is not null)),
  constraint walk_in_minor_unlinked check (not minor or linked_profile_id is null)
);
create index walk_in_clients_tailor_idx on public.walk_in_clients (tailor_id, created_at desc);
create index walk_in_clients_phone_idx on public.walk_in_clients (phone) where phone is not null;
alter table public.walk_in_clients enable row level security;
revoke all on public.walk_in_clients from anon, authenticated;
grant select on public.walk_in_clients to authenticated;
create policy walk_in_clients_select_own on public.walk_in_clients
  for select to authenticated using (tailor_id = (select auth.uid()));

-- 2. Invites: a walk-in's number belongs to a client account. Only the client sees and answers them;
--    the tailor never learns whether one was created (SEC-04). One invite per walk-in and account.
create table public.link_invites (
  id          uuid primary key default gen_random_uuid(),
  tailor_id   uuid not null references public.profiles (id) on delete cascade,
  walk_in_id  uuid not null references public.walk_in_clients (id) on delete cascade,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at  timestamptz not null default now(),
  answered_at timestamptz,
  unique (walk_in_id, profile_id)
);
create index link_invites_profile_idx on public.link_invites (profile_id) where status = 'pending';
alter table public.link_invites enable row level security;
revoke all on public.link_invites from anon, authenticated;

-- 3. Private notes about a client (F19, P22): only the tailor who wrote them.
create table public.client_notes (
  id         uuid primary key default gen_random_uuid(),
  tailor_id  uuid not null references public.profiles (id) on delete cascade,
  client_id  uuid references public.profiles (id) on delete cascade,
  walk_in_id uuid references public.walk_in_clients (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 4000),
  updated_at timestamptz not null default now(),
  constraint client_notes_one check ((client_id is null) <> (walk_in_id is null))
);
create unique index client_notes_client_idx on public.client_notes (tailor_id, client_id) where client_id is not null;
create unique index client_notes_walk_in_idx on public.client_notes (tailor_id, walk_in_id) where walk_in_id is not null;
alter table public.client_notes enable row level security;
revoke all on public.client_notes from anon, authenticated;
grant select on public.client_notes to authenticated;
create policy client_notes_select_own on public.client_notes
  for select to authenticated using (tailor_id = (select auth.uid()));

-- 4. Measurement sets of walk-ins (P22): a set belongs to a client account or to a walk-in.
alter table public.measurements
  alter column owner_id drop not null,
  add column walk_in_id uuid references public.walk_in_clients (id) on delete cascade,
  add constraint measurements_has_owner check (owner_id is not null or walk_in_id is not null);
create index measurements_walk_in_idx on public.measurements (walk_in_id) where walk_in_id is not null;
create index measurements_taken_by_idx on public.measurements (taken_by) where taken_by is not null;

-- 5. Orders (F21, P5). Several per client and tailor. The client sees an order only after the tailor
--    first sets its status, and only through client_orders() (no notes, fittings or edit marks).
create table public.orders (
  id              uuid primary key default gen_random_uuid(),
  tailor_id       uuid not null references public.profiles (id) on delete cascade,
  client_id       uuid references public.profiles (id) on delete set null,
  walk_in_id      uuid references public.walk_in_clients (id) on delete set null,
  status          text not null default 'new' check (status in ('new', 'sewing', 'ready', 'delivered', 'cancelled')),
  deadline        date,
  -- Whole amounts in the currency (FCFA, owner Q4); the balance is worked out.
  price_agreed    bigint check (price_agreed between 0 and 1000000000),
  deposit_paid    bigint check (deposit_paid between 0 and 1000000000),
  currency        text not null default 'XAF' check (currency ~ '^[A-Z]{3}$'),
  -- what, occasion, fabric, colours, style, size, budget, notes (text) and asked (list); see clean_details.
  details         jsonb not null default '{}' check (jsonb_typeof(details) = 'object' and octet_length(details::text) <= 8000),
  -- Fields the tailor changed by hand: a new summary never overwrites them (§1.8).
  edited          text[] not null default '{}',
  engine          text check (engine in ('ai', 'rules')),
  summarised_at   timestamptz,
  -- Time of the newest message the last summary read (nothing new → no new summary).
  summarised_upto timestamptz,
  shown_to_client boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint orders_deposit check (deposit_paid is null or price_agreed is null or deposit_paid <= price_agreed)
);
create index orders_tailor_idx on public.orders (tailor_id, created_at desc);
create index orders_client_idx on public.orders (client_id, tailor_id) where client_id is not null;
create index orders_walk_in_idx on public.orders (walk_in_id) where walk_in_id is not null;
alter table public.orders enable row level security;
revoke all on public.orders from anon, authenticated;
grant select on public.orders to authenticated;
create policy orders_select_tailor on public.orders
  for select to authenticated using (tailor_id = (select auth.uid()));

create function public.my_order(p_order uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.orders o where o.id = p_order and o.tailor_id = auth.uid()) $$;
revoke all on function public.my_order(uuid) from public, anon;
grant execute on function public.my_order(uuid) to authenticated;

-- 6. Fittings (P5): dated notes, tailor only.
create table public.order_fittings (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders (id) on delete cascade,
  on_date    date not null,
  body       text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);
create index order_fittings_order_idx on public.order_fittings (order_id, on_date);
alter table public.order_fittings enable row level security;
revoke all on public.order_fittings from anon, authenticated;
grant select on public.order_fittings to authenticated;
create policy order_fittings_select_tailor on public.order_fittings
  for select to authenticated using (public.my_order(order_id));

-- 7. Reference pictures (FB-C6): a piece of this tailor, or a photo sent in this pair's conversation
--    (SEC-06). Up to 3 per order (owner, Q5). Read through order_refs().
create table public.order_references (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders (id) on delete cascade,
  piece_id   uuid references public.pieces (id) on delete cascade,
  message_id uuid references public.messages (id) on delete cascade,
  added_by   uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint order_references_one check ((piece_id is null) <> (message_id is null))
);
create unique index order_references_piece_idx on public.order_references (order_id, piece_id) where piece_id is not null;
create unique index order_references_message_idx on public.order_references (order_id, message_id) where message_id is not null;
alter table public.order_references enable row level security;
revoke all on public.order_references from anon, authenticated;

-- 8. "Not an order" on the order nudge (owner, round 2): the tailor's side of a conversation only.
create table public.order_nudges (
  conversation_id uuid primary key references public.conversations (id) on delete cascade,
  dismissed_at    timestamptz not null default now()
);
alter table public.order_nudges enable row level security;
revoke all on public.order_nudges from anon, authenticated;
grant select on public.order_nudges to authenticated;
create policy order_nudges_select_tailor on public.order_nudges
  for select to authenticated using (exists (
    select 1 from public.conversations c where c.id = conversation_id and c.tailor_id = (select auth.uid())));

-- ---------- helpers ----------

-- Is p_client a client of p_tailor: they wrote to the tailor, or accepted the tailor's invite.
create function public.is_client_of(p_tailor uuid, p_client uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.conversations c where c.tailor_id = p_tailor and c.client_id = p_client)
      or exists (select 1 from public.walk_in_clients w where w.tailor_id = p_tailor and w.linked_profile_id = p_client)
$$;

-- Order details as a fixed shape (SEC-53): known text fields cut to their length, the "asked" list to
-- 10 items of 160 characters. Anything else is dropped.
create function public.clean_details(p jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  k   text;
  v   jsonb;
  s   text;
  n   integer := 0;
  arr jsonb := '[]';
  out jsonb := '{}';
begin
  if p is null or jsonb_typeof(p) = 'null' then return out; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'bad details' using errcode = '22023'; end if;
  foreach k in array array['what', 'occasion', 'fabric', 'colours', 'style', 'size', 'budget', 'notes'] loop
    v := p -> k;
    if v is null or jsonb_typeof(v) = 'null' then continue; end if;
    if jsonb_typeof(v) <> 'string' then raise exception 'bad details' using errcode = '22023'; end if;
    s := btrim(v #>> '{}');
    if s <> '' then out := out || jsonb_build_object(k, left(s, case when k = 'notes' then 1000 else 200 end)); end if;
  end loop;
  v := p -> 'asked';
  if v is not null and jsonb_typeof(v) <> 'null' then
    if jsonb_typeof(v) <> 'array' then raise exception 'bad details' using errcode = '22023'; end if;
    for v in select * from jsonb_array_elements(v) loop
      if jsonb_typeof(v) <> 'string' then raise exception 'bad details' using errcode = '22023'; end if;
      s := btrim(v #>> '{}');
      if s <> '' and n < 10 then
        arr := arr || to_jsonb(left(s, 160));
        n := n + 1;
      end if;
    end loop;
    if n > 0 then out := out || jsonb_build_object('asked', arr); end if;
  end if;
  return out;
end;
$$;

-- Touches the pair's conversation so both sides' screens update live (as stop_sharing does).
create function public.touch_pair(p_client uuid, p_tailor uuid) returns void
language sql security definer set search_path = ''
as $$ update public.conversations set id = id where client_id = p_client and tailor_id = p_tailor $$;

-- Creates the invite when the walk-in's number belongs to a client account, never for a minor, and
-- never says whether it did (SEC-04).
create function public.invite_for(w public.walk_in_clients) returns void
language plpgsql security definer set search_path = ''
as $$
declare pid uuid;
begin
  if w.phone is null or w.minor or w.linked_profile_id is not null then return; end if;
  select id into pid from public.profiles where phone = w.phone and is_client and id <> w.tailor_id;
  if pid is null then return; end if;
  insert into public.link_invites (tailor_id, walk_in_id, profile_id) values (w.tailor_id, w.id, pid)
    on conflict (walk_in_id, profile_id) do nothing;
end;
$$;

revoke all on function public.is_client_of(uuid, uuid) from public, anon, authenticated;
revoke all on function public.clean_details(jsonb) from public, anon, authenticated;
revoke all on function public.touch_pair(uuid, uuid) from public, anon, authenticated;
revoke all on function public.invite_for(public.walk_in_clients) from public, anon, authenticated;

-- ---------- functions for tailors ----------

-- Records a walk-in after the client (or a minor's parent) agreed to the notice (AD-34). At most
-- 100 a day and 2000 in all per tailor.
create function public.add_walk_in(
  p_name text, p_phone text, p_gender text, p_minor boolean, p_parent_name text, p_parent_phone text,
  p_consent_version text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid   uuid := auth.uid();
  w     public.walk_in_clients;
  minor boolean := coalesce(p_minor, false);
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid and is_tailor) then
    raise exception 'tailors only' using errcode = '42501';
  end if;
  if (select count(*) from public.walk_in_clients where tailor_id = uid and created_at > now() - interval '1 day') >= 100
     or (select count(*) from public.walk_in_clients where tailor_id = uid) >= 2000 then
    raise exception 'too many walk-ins' using errcode = '54000';
  end if;
  insert into public.walk_in_clients (tailor_id, name, phone, gender_set, minor, parent_name, parent_phone, consent_version)
  values (uid, btrim(coalesce(p_name, '')), nullif(btrim(coalesce(p_phone, '')), ''), p_gender, minor,
          case when minor then nullif(btrim(coalesce(p_parent_name, '')), '') end,
          case when minor then nullif(btrim(coalesce(p_parent_phone, '')), '') end,
          btrim(coalesce(p_consent_version, '')))
  returning * into w;
  if w.phone is not null and not minor then
    update public.walk_in_clients set invited_at = now() where id = w.id returning * into w;
    perform public.invite_for(w);
  end if;
  return w.id;
end;
$$;

-- "Invite to the app" for a walk-in whose number may have signed up since (owner, Q7). The answer is
-- the same whether or not the number has an account (SEC-04).
create function public.invite_walk_in(p_walk_in uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare w public.walk_in_clients;
begin
  select * into w from public.walk_in_clients where id = p_walk_in and tailor_id = auth.uid();
  if w.id is null then raise exception 'not your client' using errcode = '42501'; end if;
  if w.phone is null or w.minor or w.linked_profile_id is not null then return; end if;
  if w.invited_at > now() - interval '1 minute' then raise exception 'too many invites' using errcode = '54000'; end if;
  update public.walk_in_clients set invited_at = now() where id = w.id returning * into w;
  perform public.invite_for(w);
end;
$$;

-- Saves (or clears, when empty) the tailor's private note about a client or a walk-in.
create function public.save_client_note(p_client uuid, p_walk_in uuid, p_body text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid  uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
begin
  if (p_client is null) = (p_walk_in is null) then raise exception 'bad client' using errcode = '22023'; end if;
  if p_client is not null and not (exists (select 1 from public.profiles where id = uid and is_tailor) and public.is_client_of(uid, p_client)) then
    raise exception 'not your client' using errcode = '42501';
  end if;
  if p_walk_in is not null and not exists (select 1 from public.walk_in_clients where id = p_walk_in and tailor_id = uid) then
    raise exception 'not your client' using errcode = '42501';
  end if;
  if char_length(v_body) > 4000 then raise exception 'note too long' using errcode = '22023'; end if;
  if v_body = '' then
    delete from public.client_notes where tailor_id = uid
      and client_id is not distinct from p_client and walk_in_id is not distinct from p_walk_in;
    return;
  end if;
  update public.client_notes set body = v_body, updated_at = now()
  where tailor_id = uid and client_id is not distinct from p_client and walk_in_id is not distinct from p_walk_in;
  if not found then
    insert into public.client_notes (tailor_id, client_id, walk_in_id, body) values (uid, p_client, p_walk_in, v_body);
  end if;
end;
$$;

-- A tailor records a set for one of their clients (P22): typed from the tape, or a file. A set for
-- an in-app client belongs to the client and shows in their list; a walk-in's stays with the walk-in.
-- p_id edits a set the caller took. At most 50 sets per person.
create function public.save_client_measurement(
  p_id uuid, p_client uuid, p_walk_in uuid, p_label text, p_height numeric, p_values jsonb, p_notes text, p_file uuid
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid     uuid := auth.uid();
  cur     public.measurements;
  f       public.files;
  w       public.walk_in_clients;
  gender  text;
  vals    jsonb;
  h       numeric := round(p_height, 1);
  v_label text := btrim(coalesce(p_label, ''));
  v_notes text := btrim(coalesce(p_notes, ''));
  v_set   text;
  mid     uuid;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid and is_tailor) then
    raise exception 'tailors only' using errcode = '42501';
  end if;
  if h is not null and h not between 50 and 250 then raise exception 'measurement out of range' using errcode = '22023'; end if;

  if p_id is not null then
    select * into cur from public.measurements where id = p_id;
    if cur.id is null or cur.taken_by is distinct from uid or p_file is not null then
      raise exception 'cannot edit' using errcode = '42501';
    end if;
    vals := public.clean_values(cur.set_kind, p_values);
    if cur.source = 'tape' and vals = '{}' and h is null then raise exception 'no values' using errcode = '22023'; end if;
    update public.measurements set label = v_label, height_cm = h, "values" = vals, notes = v_notes, updated_at = now()
    where id = p_id;
    return p_id;
  end if;

  if (p_client is null) = (p_walk_in is null) then raise exception 'bad client' using errcode = '22023'; end if;
  if p_client is not null then
    if not public.is_client_of(uid, p_client) then raise exception 'not your client' using errcode = '42501'; end if;
    select gender_set into gender from public.profiles where id = p_client and is_client;
    if gender is null then raise exception 'not your client' using errcode = '42501'; end if;
    if (select count(*) from public.measurements where owner_id = p_client) >= 50 then
      raise exception 'too many sets' using errcode = '54000';
    end if;
  else
    select * into w from public.walk_in_clients where id = p_walk_in and tailor_id = uid;
    if w.id is null then raise exception 'not your client' using errcode = '42501'; end if;
    gender := w.gender_set;
    if (select count(*) from public.measurements where walk_in_id = p_walk_in) >= 50 then
      raise exception 'too many sets' using errcode = '54000';
    end if;
  end if;
  v_set := case gender when 'female' then 'women' else 'men' end;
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

  insert into public.measurements (owner_id, walk_in_id, taken_by, set_kind, label, source, height_cm, "values", notes, file_id)
  values (p_client, p_walk_in, uid, v_set, v_label, case when f.id is null then 'tape' else 'upload' end, h, vals, v_notes, f.id)
  returning id into mid;
  if p_client is not null then perform public.touch_pair(p_client, uid); end if;
  return mid;
end;
$$;

-- Deletes a set: the owner deletes their own (not one a tailor took); a tailor deletes one they took.
create or replace function public.delete_measurement(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare m public.measurements;
begin
  select * into m from public.measurements where id = p_id;
  if m.id is null or not coalesce((m.owner_id = auth.uid() and m.taken_by is null) or m.taken_by = auth.uid(), false) then
    raise exception 'cannot delete' using errcode = '42501';
  end if;
  delete from public.measurements where id = p_id;
  if m.file_id is not null then update public.files set delete_after = now() where id = m.file_id; end if;
  if m.owner_id is not null and m.taken_by is not null then perform public.touch_pair(m.owner_id, m.taken_by); end if;
end;
$$;

-- The tailor's clients (§1.4): everyone who wrote to them or accepted their invite ('app'), and the
-- walk-ins not linked to an account ('walk'). An in-app client's number is never included here; the
-- number the tailor typed for a linked walk-in is.
create function public.my_clients()
returns table (
  kind text, id uuid, name text, avatar_key text, tone text, gender_set text, chat_language text,
  phone text, minor boolean, parent_name text, parent_phone text, conversation_id uuid,
  since timestamptz, last_at timestamptz, piece_id uuid, walk_ins uuid[], invited_at timestamptz, sets integer
)
language sql stable security definer set search_path = ''
as $$
  with me as (select auth.uid() as uid where exists (select 1 from public.profiles where id = auth.uid() and is_tailor)),
  app as (
    select c.client_id as pid from public.conversations c, me where c.tailor_id = me.uid and c.client_id is not null
    union
    select w.linked_profile_id from public.walk_in_clients w, me where w.tailor_id = me.uid and w.linked_profile_id is not null
  )
  select 'app', p.id, p.name, av.key, p.tone, p.gender_set, p.chat_language,
         (select w.phone from public.walk_in_clients w where w.tailor_id = me.uid and w.linked_profile_id = p.id
            and w.phone is not null order by w.created_at limit 1),
         false, null, null, c.id,
         least(c.created_at, (select min(w.created_at) from public.walk_in_clients w where w.tailor_id = me.uid and w.linked_profile_id = p.id)),
         coalesce(c.last_message_at, (select max(w.created_at) from public.walk_in_clients w where w.tailor_id = me.uid and w.linked_profile_id = p.id)),
         (select m.piece_id from public.messages m where m.conversation_id = c.id and m.piece_id is not null
            and m.deleted_at is null order by m.created_at desc limit 1),
         array(select w.id from public.walk_in_clients w where w.tailor_id = me.uid and w.linked_profile_id = p.id order by w.created_at),
         null::timestamptz,
         (select count(*)::integer from public.measurements m
          where (m.owner_id = p.id and (m.taken_by = me.uid or exists (
                   select 1 from public.measurement_shares s where s.measurement_id = m.id and s.tailor_id = me.uid and s.revoked_at is null)))
             or (m.owner_id is null and m.walk_in_id in (
                   select w.id from public.walk_in_clients w where w.tailor_id = me.uid and w.linked_profile_id = p.id)))
  from app
  cross join me
  join public.profiles p on p.id = app.pid
  left join public.files av on av.id = p.avatar_file
  left join public.conversations c on c.client_id = p.id and c.tailor_id = me.uid
  union all
  select 'walk', w.id, w.name, null, w.tone, w.gender_set, null, w.phone, w.minor, w.parent_name, w.parent_phone, null,
         w.created_at, w.created_at, null, array[w.id], w.invited_at,
         (select count(*)::integer from public.measurements m where m.walk_in_id = w.id)
  from public.walk_in_clients w, me
  where w.tailor_id = me.uid and w.linked_profile_id is null
  limit 2000
$$;

-- Creates an order for one client or walk-in (owner, Q3: only the tailor creates orders). Nothing is
-- shown to the client until the tailor first sets its status.
create function public.create_order(p_client uuid, p_walk_in uuid, p_details jsonb, p_deadline date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid    uuid := auth.uid();
  client uuid := p_client;
  w      public.walk_in_clients;
  oid    uuid;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid and is_tailor) then
    raise exception 'tailors only' using errcode = '42501';
  end if;
  if (p_client is null) = (p_walk_in is null) then raise exception 'bad client' using errcode = '22023'; end if;
  if p_walk_in is not null then
    select * into w from public.walk_in_clients where id = p_walk_in and tailor_id = uid;
    if w.id is null then raise exception 'not your client' using errcode = '42501'; end if;
    client := w.linked_profile_id;
  elsif not public.is_client_of(uid, p_client) then
    raise exception 'not your client' using errcode = '42501';
  end if;
  if (select count(*) from public.orders where tailor_id = uid and created_at > now() - interval '1 day') >= 100 then
    raise exception 'too many orders' using errcode = '54000';
  end if;
  if p_deadline is not null and (p_deadline < current_date - 365 or p_deadline > current_date + 730) then
    raise exception 'bad deadline' using errcode = '22023';
  end if;
  insert into public.orders (tailor_id, client_id, walk_in_id, details, deadline)
  values (uid, client, p_walk_in, public.clean_details(p_details), p_deadline)
  returning id into oid;
  return oid;
end;
$$;

-- The tailor's edit sheet. Fields that differ from what was there are marked as edited, so a later
-- summary leaves them alone.
create function public.update_order(
  p_order uuid, p_details jsonb, p_deadline date, p_price bigint, p_deposit bigint
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o    public.orders;
  d    jsonb := public.clean_details(p_details);
  k    text;
  mark text[];
begin
  select * into o from public.orders where id = p_order and tailor_id = auth.uid();
  if o.id is null then raise exception 'not your order' using errcode = '42501'; end if;
  if p_deadline is not null and (p_deadline < current_date - 365 or p_deadline > current_date + 730)
     and p_deadline is distinct from o.deadline then
    raise exception 'bad deadline' using errcode = '22023';
  end if;
  if p_price is not null and p_price not between 0 and 1000000000 or p_deposit is not null and p_deposit not between 0 and 1000000000
     or (p_price is not null and p_deposit is not null and p_deposit > p_price) then
    raise exception 'bad amount' using errcode = '22023';
  end if;
  mark := o.edited;
  foreach k in array array['what', 'occasion', 'fabric', 'colours', 'style', 'size', 'budget', 'notes', 'asked'] loop
    if (o.details -> k) is distinct from (d -> k) and not k = any (mark) then mark := mark || k; end if;
  end loop;
  if o.deadline is distinct from p_deadline and not 'deadline' = any (mark) then mark := mark || 'deadline'::text; end if;
  update public.orders set details = d, deadline = p_deadline, price_agreed = p_price, deposit_paid = p_deposit,
    edited = mark, updated_at = now()
  where id = p_order;
  if o.shown_to_client and o.client_id is not null then perform public.touch_pair(o.client_id, o.tailor_id); end if;
end;
$$;

-- Update progress (§1.7). The first time, the order becomes visible to the client.
create function public.set_order_status(p_order uuid, p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order and tailor_id = auth.uid();
  if o.id is null then raise exception 'not your order' using errcode = '42501'; end if;
  if p_status is null or p_status not in ('new', 'sewing', 'ready', 'delivered', 'cancelled') then
    raise exception 'bad status' using errcode = '22023';
  end if;
  update public.orders set status = p_status, shown_to_client = true, updated_at = now() where id = p_order;
  if o.client_id is not null then perform public.touch_pair(o.client_id, o.tailor_id); end if;
end;
$$;

create function public.add_fitting(p_order uuid, p_date date, p_body text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare fid uuid;
begin
  if not public.my_order(p_order) then raise exception 'not your order' using errcode = '42501'; end if;
  if (select count(*) from public.order_fittings where order_id = p_order) >= 30 then
    raise exception 'too many fittings' using errcode = '54000';
  end if;
  insert into public.order_fittings (order_id, on_date, body) values (p_order, p_date, btrim(coalesce(p_body, '')))
  returning id into fid;
  return fid;
end;
$$;

create function public.delete_fitting(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.order_fittings f where f.id = p_id and public.my_order(f.order_id);
  if not found then raise exception 'not your order' using errcode = '42501'; end if;
end;
$$;

-- "Not an order" on the nudge: hidden until newer messages arrive.
create function public.dismiss_nudge(p_conversation uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if public.my_side(p_conversation) is distinct from 'tailor' then raise exception 'not your conversation' using errcode = '42501'; end if;
  insert into public.order_nudges (conversation_id, dismissed_at) values (p_conversation, now())
    on conflict (conversation_id) do update set dismissed_at = now();
end;
$$;

-- ---------- functions for both sides ----------

-- Adds or removes a reference picture (FB-C6): the order's tailor, or its client once the order is
-- shown. A piece must be the tailor's; a photo must be in this pair's conversation (SEC-06).
create function public.set_order_reference(p_order uuid, p_piece uuid, p_message uuid, p_on boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  o   public.orders;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or not coalesce(o.tailor_id = uid or (o.client_id = uid and o.shown_to_client), false) then
    raise exception 'not your order' using errcode = '42501';
  end if;
  if (p_piece is null) = (p_message is null) then raise exception 'bad reference' using errcode = '22023'; end if;
  if not coalesce(p_on, false) then
    delete from public.order_references
    where order_id = p_order and piece_id is not distinct from p_piece and message_id is not distinct from p_message;
  else
    if p_piece is not null and not exists (
      select 1 from public.pieces where id = p_piece and tailor_id = o.tailor_id and status = 'active') then
      raise exception 'piece not available' using errcode = '42501';
    end if;
    if p_message is not null and not exists (
      select 1 from public.messages m join public.conversations c on c.id = m.conversation_id
      where m.id = p_message and m.kind = 'photo' and m.deleted_at is null
        and o.client_id is not null and c.client_id = o.client_id and c.tailor_id = o.tailor_id) then
      raise exception 'photo not available' using errcode = '42501';
    end if;
    if exists (select 1 from public.order_references where order_id = p_order
               and piece_id is not distinct from p_piece and message_id is not distinct from p_message) then
      return;
    end if;
    if (select count(*) from public.order_references where order_id = p_order) >= 3 then
      raise exception 'too many references' using errcode = '54000';
    end if;
    insert into public.order_references (order_id, piece_id, message_id, added_by) values (p_order, p_piece, p_message, uid);
  end if;
  update public.orders set updated_at = now() where id = p_order;
  if o.client_id is not null then perform public.touch_pair(o.client_id, o.tailor_id); end if;
end;
$$;

-- Reference pictures of orders the caller may see (the tailor's own; the client's shown ones).
-- Photos deleted from the chat drop out.
create function public.order_refs(p_orders uuid[]) returns table (order_id uuid, piece_id uuid, message_id uuid)
language sql stable security definer set search_path = ''
as $$
  select r.order_id, r.piece_id, r.message_id
  from public.order_references r
  join public.orders o on o.id = r.order_id
  left join public.messages m on m.id = r.message_id
  where r.order_id = any (p_orders)
    and (o.tailor_id = auth.uid() or (o.client_id = auth.uid() and o.shown_to_client))
    and (r.message_id is null or m.deleted_at is null)
  order by r.created_at
$$;

-- ---------- functions for clients ----------

-- The client's orders, once shown (§1.7, owner Q5): status, what to make, deadline and the amounts.
-- Never the notes, fittings, edit marks or anything else of the details.
create function public.client_orders()
returns table (id uuid, tailor_id uuid, status text, what text, deadline date, price_agreed bigint,
               deposit_paid bigint, currency text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.tailor_id, o.status, coalesce(o.details ->> 'what', ''), o.deadline, o.price_agreed, o.deposit_paid,
         o.currency, o.created_at, o.updated_at
  from public.orders o
  where o.client_id = auth.uid() and o.shown_to_client
  order by o.created_at desc
  limit 500
$$;

-- The client's open invites: which workshop asks to add them (§1.6).
create function public.my_invites()
returns table (id uuid, tailor_id uuid, workshop text, avatar_key text, tone text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.tailor_id, coalesce(nullif(t.workshop_name, ''), p.name), av.key, p.tone, i.created_at
  from public.link_invites i
  join public.profiles p on p.id = i.tailor_id
  left join public.tailor_profiles t on t.profile_id = i.tailor_id
  left join public.files av on av.id = p.avatar_file
  where i.profile_id = auth.uid() and i.status = 'pending'
  order by i.created_at desc
$$;

-- Accept: the walk-in becomes this client in the tailor's list, its orders become the client's, and
-- the tailor's notes join the client's file. The sets the tailor took move to the client's list only
-- when the client's number is proven (owner, Q7); otherwise the tailor keeps them. Decline: nothing
-- changes for the tailor.
create function public.answer_invite(p_invite uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid  uuid := auth.uid();
  i    public.link_invites;
  w    public.walk_in_clients;
  note text;
begin
  select * into i from public.link_invites where id = p_invite and profile_id = uid and status = 'pending';
  if i.id is null then raise exception 'no such invite' using errcode = '42501'; end if;
  update public.link_invites set status = case when p_accept then 'accepted' else 'declined' end, answered_at = now()
  where id = i.id;
  if not coalesce(p_accept, false) then return; end if;

  select * into w from public.walk_in_clients where id = i.walk_in_id;
  if w.minor or w.linked_profile_id is not null then return; end if;
  update public.walk_in_clients set linked_profile_id = uid where id = w.id;
  update public.orders set client_id = uid where walk_in_id = w.id and client_id is null;
  if exists (select 1 from public.profiles where id = uid and phone_verified) then
    update public.measurements set owner_id = uid where walk_in_id = w.id and owner_id is null;
  end if;
  select body into note from public.client_notes where walk_in_id = w.id and tailor_id = w.tailor_id;
  if note is not null then
    delete from public.client_notes where walk_in_id = w.id and tailor_id = w.tailor_id;
    update public.client_notes set body = left(body || E'\n\n' || note, 4000), updated_at = now()
    where tailor_id = w.tailor_id and client_id = uid;
    if not found then
      insert into public.client_notes (tailor_id, client_id, body) values (w.tailor_id, uid, note);
    end if;
  end if;
  perform public.touch_pair(uid, w.tailor_id);
end;
$$;

-- ---------- functions for the Worker (server key only) ----------

-- The order to summarise, if p_user is its tailor and it has a client with a conversation.
create function public.summary_order(p_user uuid, p_order uuid)
returns table (conversation_id uuid, summarised_upto timestamptz, edited text[])
language sql stable security definer set search_path = ''
as $$
  select c.id, o.summarised_upto, o.edited
  from public.orders o
  join public.conversations c on c.client_id = o.client_id and c.tailor_id = o.tailor_id
  where o.id = p_order and o.tailor_id = p_user and o.status not in ('delivered', 'cancelled')
$$;

-- The client's recent text messages in a conversation, oldest first (§1.8).
create function public.summary_messages(p_conversation uuid, p_limit integer)
returns table (body text, lang text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select x.body, x.lang, x.created_at from (
    select m.body, m.lang, m.created_at
    from public.messages m
    join public.conversations c on c.id = m.conversation_id
    where m.conversation_id = p_conversation and m.sender_id = c.client_id and m.kind = 'text' and m.deleted_at is null
    order by m.created_at desc
    limit least(greatest(p_limit, 1), 60)
  ) x order by x.created_at
$$;

-- Writes a summary (SEC-53): only the detail fields and the deadline, never a field the tailor edited,
-- never status, amounts or people. Values are cut to the fixed shape again here.
create function public.apply_summary(p_order uuid, p_fields jsonb, p_deadline date, p_engine text, p_upto timestamptz)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.orders;
  d jsonb := public.clean_details(p_fields) - 'notes';
begin
  if p_engine not in ('ai', 'rules') then raise exception 'bad engine' using errcode = '22023'; end if;
  select * into o from public.orders where id = p_order;
  if o.id is null then return; end if;
  update public.orders set
    details = o.details || (d - o.edited),
    deadline = case when 'deadline' = any (o.edited) or p_deadline is null
                      or p_deadline < current_date - 365 or p_deadline > current_date + 730
                    then o.deadline else p_deadline end,
    engine = p_engine, summarised_at = now(), summarised_upto = p_upto, updated_at = now()
  where id = p_order;
  if o.shown_to_client and o.client_id is not null then perform public.touch_pair(o.client_id, o.tailor_id); end if;
end;
$$;

-- Who to tell about an order's status (P13): the client, once the order is shown to them.
create function public.order_push_target(p_order uuid)
returns table (recipient uuid, conversation_id uuid, workshop text, status text, what text, ui_language text)
language sql stable security definer set search_path = ''
as $$
  select o.client_id, c.id, coalesce(nullif(t.workshop_name, ''), tp.name), o.status,
         coalesce(o.details ->> 'what', ''), r.ui_language
  from public.orders o
  join public.profiles r on r.id = o.client_id
  join public.profiles tp on tp.id = o.tailor_id
  left join public.tailor_profiles t on t.profile_id = o.tailor_id
  left join public.conversations c on c.client_id = o.client_id and c.tailor_id = o.tailor_id
  where o.id = p_order and o.shown_to_client
$$;

-- Clean-up keeps files a measurement set still uses (a tailor's upload for a client who stays).
create or replace function public.files_to_delete(max_rows integer) returns table (id uuid, key text, bucket text)
language sql stable security definer set search_path = ''
as $$
  select f.id, f.key, f.bucket from public.files f
  where f.delete_after < now()
     or (f.owner_id is null and f.bucket = 'sc-public')
     or (f.owner_id is null and f.bucket = 'sc-private'
         and not exists (select 1 from public.messages m where m.file_id = f.id)
         and not exists (select 1 from public.measurements s where s.file_id = f.id))
     or (not f.attached and f.created_at < now() - interval '24 hours')
  order by f.created_at
  limit max_rows
$$;
revoke all on function public.files_to_delete(integer) from public, anon, authenticated;
grant execute on function public.files_to_delete(integer) to service_role;

revoke all on function public.add_walk_in(text, text, text, boolean, text, text, text) from public, anon;
revoke all on function public.invite_walk_in(uuid) from public, anon;
revoke all on function public.save_client_note(uuid, uuid, text) from public, anon;
revoke all on function public.save_client_measurement(uuid, uuid, uuid, text, numeric, jsonb, text, uuid) from public, anon;
revoke all on function public.delete_measurement(uuid) from public, anon;
revoke all on function public.my_clients() from public, anon;
revoke all on function public.create_order(uuid, uuid, jsonb, date) from public, anon;
revoke all on function public.update_order(uuid, jsonb, date, bigint, bigint) from public, anon;
revoke all on function public.set_order_status(uuid, text) from public, anon;
revoke all on function public.add_fitting(uuid, date, text) from public, anon;
revoke all on function public.delete_fitting(uuid) from public, anon;
revoke all on function public.dismiss_nudge(uuid) from public, anon;
revoke all on function public.set_order_reference(uuid, uuid, uuid, boolean) from public, anon;
revoke all on function public.order_refs(uuid[]) from public, anon;
revoke all on function public.client_orders() from public, anon;
revoke all on function public.my_invites() from public, anon;
revoke all on function public.answer_invite(uuid, boolean) from public, anon;
revoke all on function public.summary_order(uuid, uuid) from public, anon, authenticated;
revoke all on function public.summary_messages(uuid, integer) from public, anon, authenticated;
revoke all on function public.apply_summary(uuid, jsonb, date, text, timestamptz) from public, anon, authenticated;
revoke all on function public.order_push_target(uuid) from public, anon, authenticated;

grant execute on function public.add_walk_in(text, text, text, boolean, text, text, text) to authenticated;
grant execute on function public.invite_walk_in(uuid) to authenticated;
grant execute on function public.save_client_note(uuid, uuid, text) to authenticated;
grant execute on function public.save_client_measurement(uuid, uuid, uuid, text, numeric, jsonb, text, uuid) to authenticated;
grant execute on function public.delete_measurement(uuid) to authenticated;
grant execute on function public.my_clients() to authenticated;
grant execute on function public.create_order(uuid, uuid, jsonb, date) to authenticated;
grant execute on function public.update_order(uuid, jsonb, date, bigint, bigint) to authenticated;
grant execute on function public.set_order_status(uuid, text) to authenticated;
grant execute on function public.add_fitting(uuid, date, text) to authenticated;
grant execute on function public.delete_fitting(uuid) to authenticated;
grant execute on function public.dismiss_nudge(uuid) to authenticated;
grant execute on function public.set_order_reference(uuid, uuid, uuid, boolean) to authenticated;
grant execute on function public.order_refs(uuid[]) to authenticated;
grant execute on function public.client_orders() to authenticated;
grant execute on function public.my_invites() to authenticated;
grant execute on function public.answer_invite(uuid, boolean) to authenticated;
grant execute on function public.summary_order(uuid, uuid) to service_role;
grant execute on function public.summary_messages(uuid, integer) to service_role;
grant execute on function public.apply_summary(uuid, jsonb, date, text, timestamptz) to service_role;
grant execute on function public.order_push_target(uuid) to service_role;

-- Live updates: the tailor's orders on every device (RLS applies). The client's tracker follows the
-- conversation row, which every order change touches.
alter publication supabase_realtime add table public.orders;
