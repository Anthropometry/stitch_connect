-- M3a messaging (docs/specs/features/M3-messaging.md, AD-14, AD-19, AD-44, P24, audit S-1/S-10).
-- RLS stays default-deny. Conversations and messages are read by their two participants only and
-- are written only through the functions below, which carry every check.

-- 1. Private files (chat photos, PDFs, voice notes) in the sc-private bucket. The Worker serves
-- them only to the two participants (SEC-03). Public catalogue images stay as in M2.
alter table public.files drop constraint files_bucket_check;
alter table public.files drop constraint files_key_check;
alter table public.files drop constraint files_mime_check;
alter table public.files drop constraint files_size_check;
alter table public.files
  add constraint files_bucket_check check (bucket in ('sc-public', 'sc-private')),
  add constraint files_key_check check (key ~ '^[a-z0-9]{32}\.(jpg|png|webp|pdf|webm|ogg|m4a)$'),
  add constraint files_mime_check check (mime in (
    'image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'audio/webm', 'audio/ogg', 'audio/mp4')),
  -- 8 MB for catalogue images (M2), 15 MB for chat files (owner, M3 Q3).
  add constraint files_size_check check (size between 1 and 15728640),
  add constraint files_public_images check (bucket = 'sc-private' or (mime like 'image/%' and size <= 8388608));

-- Only attached PUBLIC files are visible to everyone; private ones only to their owner.
drop policy files_select_public on public.files;
create policy files_select_public on public.files
  for select to anon, authenticated
  using ((bucket = 'sc-public' and attached) or owner_id = (select auth.uid()));

-- Clean-up: after an account is deleted, its public images go, but files it sent in conversations
-- stay for the other person (owner, M3 Q6). Returns the bucket so the Worker deletes from the right one.
drop function public.files_to_delete(integer);
create function public.files_to_delete(max_rows integer) returns table (id uuid, key text, bucket text)
language sql stable security definer set search_path = ''
as $$
  select f.id, f.key, f.bucket from public.files f
  where f.delete_after < now()
     or (f.owner_id is null and f.bucket = 'sc-public')
     or (not f.attached and f.created_at < now() - interval '24 hours')
  order by f.created_at
  limit max_rows
$$;
revoke all on function public.files_to_delete(integer) from public, anon, authenticated;
grant execute on function public.files_to_delete(integer) to service_role;

-- 2. Phone numbers shared by choice (AD-44). A tailor may show theirs on the workshop (off by default).
alter table public.tailor_profiles add column show_phone boolean not null default false;
grant update (show_phone) on public.tailor_profiles to authenticated;

create or replace view public.public_tailors as
  select t.profile_id as id, p.name, t.workshop_name, t.bio, t.specialties,
         t.country, t.region, t.city, t.area, p.tone,
         av.key as avatar_key, cv.key as cover_key, t.created_at as joined_at, t.show_phone
  from public.tailor_profiles t
  join public.profiles p on p.id = t.profile_id
  left join public.files av on av.id = p.avatar_file
  left join public.files cv on cv.id = t.cover_file;

-- Replaces the M2 rule (any signed-in person): only when the tailor chose to show it.
create or replace function public.tailor_phone(p_tailor uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select p.phone from public.profiles p
  join public.tailor_profiles t on t.profile_id = p.id
  where p.id = p_tailor and t.show_phone and auth.uid() is not null
$$;

-- 3. Conversations: one per client-tailor pair (spec 1.1). A deleted person's side becomes null;
-- the other person keeps the conversation (P24).
create table public.conversations (
  id              uuid primary key default gen_random_uuid(),
  client_id       uuid references public.profiles (id) on delete set null,
  tailor_id       uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  client_archived boolean not null default false,
  tailor_archived boolean not null default false,
  client_read_at  timestamptz not null default now(),
  tailor_read_at  timestamptz not null default '-infinity',
  constraint conversations_two_people check (client_id is distinct from tailor_id)
);
create unique index conversations_pair_idx on public.conversations (client_id, tailor_id);
create index conversations_tailor_idx on public.conversations (tailor_id, last_message_at desc);
create index conversations_client_idx on public.conversations (client_id, created_at desc);
alter table public.conversations enable row level security;
revoke all on public.conversations from anon, authenticated;
grant select on public.conversations to authenticated;
create policy conversations_select_participant on public.conversations
  for select to authenticated
  using (client_id = (select auth.uid()) or tailor_id = (select auth.uid()));

-- 4. Messages. No edits; "delete for everyone" only through delete_message (owner, M3 Q4).
create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid references public.profiles (id) on delete set null,
  kind            text not null check (kind in ('text', 'photo', 'pdf', 'voice', 'system')),
  body            text not null default '' check (char_length(body) <= 4000),
  -- The sender's chat language when sent; the reader's app translates when theirs differs (F16).
  lang            text not null check (lang in ('en', 'fr')),
  file_id         uuid references public.files (id) on delete set null,
  file_name       text not null default '' check (char_length(file_name) <= 120),
  file_size       integer check (file_size between 1 and 15728640),
  duration        numeric(5, 1) check (duration between 0.8 and 300),
  piece_id        uuid references public.pieces (id) on delete set null,
  created_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);
create index messages_sender_idx on public.messages (sender_id, created_at desc);
alter table public.messages enable row level security;
revoke all on public.messages from anon, authenticated;
-- Whole rows, so Realtime can deliver them. A file id alone opens nothing: files are fetched by
-- message id through the Worker, which checks the participant.
grant select on public.messages to authenticated;
create policy messages_select_participant on public.messages
  for select to authenticated
  using (exists (
    select 1 from public.conversations c
    where c.id = conversation_id and (c.client_id = (select auth.uid()) or c.tailor_id = (select auth.uid()))));

-- 5. Numbers shared inside a conversation (AD-44).
create table public.phone_shares (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sharer_id       uuid not null references public.profiles (id) on delete cascade,
  created_at      timestamptz not null default now(),
  primary key (conversation_id, sharer_id)
);
alter table public.phone_shares enable row level security;
revoke all on public.phone_shares from anon, authenticated;

-- 6. Translation cache (AD-19) and per-person daily AI use (SEC-62). Worker only.
create table public.translations (
  hash       text primary key check (hash ~ '^[0-9a-f]{64}$'),
  result     text not null check (char_length(result) <= 8000),
  created_at timestamptz not null default now()
);
alter table public.translations enable row level security;
revoke all on public.translations from anon, authenticated;

create table public.ai_usage (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  day        date not null default current_date,
  uses       integer not null default 0,
  primary key (profile_id, day)
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- ---------- functions for app users ----------

-- The caller's side of a conversation: 'client', 'tailor', or null when not a participant.
create function public.my_side(p_conversation uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select case when c.client_id = auth.uid() then 'client' when c.tailor_id = auth.uid() then 'tailor' end
  from public.conversations c where c.id = p_conversation
$$;

-- A client opens (or reopens) the conversation with a tailor. Tailors cannot start conversations
-- (audit S-10). At most 20 new conversations per client per day (AD-44).
create function public.start_conversation(p_tailor uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  cid uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = uid and is_client) then
    raise exception 'clients only' using errcode = '42501';
  end if;
  if p_tailor = uid or not exists (select 1 from public.tailor_profiles where profile_id = p_tailor) then
    raise exception 'no such tailor' using errcode = '42501';
  end if;
  select id into cid from public.conversations where client_id = uid and tailor_id = p_tailor;
  if cid is not null then return cid; end if;
  if (select count(*) from public.conversations
      where client_id = uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many new conversations today' using errcode = '54000';
  end if;
  insert into public.conversations (client_id, tailor_id) values (uid, p_tailor) returning id into cid;
  return cid;
end;
$$;

-- Sends one message as the caller. Files must be the caller's own, private and unused; a piece must
-- belong to this conversation's tailor (SEC-06). At most 60 messages a minute per person.
create function public.send_message(
  p_conversation uuid, p_kind text, p_body text, p_file uuid, p_file_name text, p_duration numeric, p_piece uuid
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid  uuid := auth.uid();
  conv public.conversations;
  f    public.files;
  side text;
  mid  uuid;
  body text := btrim(coalesce(p_body, ''));
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into conv from public.conversations where id = p_conversation;
  side := case when conv.client_id = uid then 'client' when conv.tailor_id = uid then 'tailor' end;
  if side is null then raise exception 'not your conversation' using errcode = '42501'; end if;
  if conv.client_id is null or conv.tailor_id is null then
    raise exception 'counterpart deleted' using errcode = '42501';
  end if;
  if (select count(*) from public.messages where sender_id = uid and created_at > now() - interval '1 minute') >= 60 then
    raise exception 'too many messages' using errcode = '54000';
  end if;

  if p_kind = 'text' then
    if char_length(body) not between 1 and 4000 or p_file is not null then
      raise exception 'bad text message' using errcode = '22023';
    end if;
  elsif p_kind in ('photo', 'pdf', 'voice') then
    select * into f from public.files where id = p_file;
    if f.id is null or f.owner_id is distinct from uid or f.bucket <> 'sc-private' or f.attached or f.delete_after is not null then
      raise exception 'file not available' using errcode = '42501';
    end if;
    if (p_kind = 'photo' and f.mime not like 'image/%') or (p_kind = 'pdf' and f.mime <> 'application/pdf')
       or (p_kind = 'voice' and f.mime not like 'audio/%') then
      raise exception 'wrong file type' using errcode = '22023';
    end if;
    if p_kind = 'voice' and (p_duration is null or p_duration not between 0.8 and 300) then
      raise exception 'bad voice length' using errcode = '22023';
    end if;
    body := '';
    update public.files set attached = true where id = f.id;
  else
    raise exception 'bad kind' using errcode = '22023';
  end if;

  if p_piece is not null and not exists (
    select 1 from public.pieces where id = p_piece and tailor_id = conv.tailor_id and status = 'active') then
    raise exception 'piece not available' using errcode = '42501';
  end if;

  insert into public.messages (conversation_id, sender_id, kind, body, lang, file_id, file_name, file_size, duration, piece_id)
  values (p_conversation, uid, p_kind, body, (select chat_language from public.profiles where id = uid),
          f.id, case when f.id is null then '' else left(btrim(coalesce(p_file_name, '')), 120) end, f.size,
          case when p_kind = 'voice' then round(p_duration, 1) end, p_piece)
  returning id into mid;

  update public.conversations set
    last_message_at = now(), client_archived = false, tailor_archived = false,
    client_read_at = case when side = 'client' then now() else client_read_at end,
    tailor_read_at = case when side = 'tailor' then now() else tailor_read_at end
  where id = p_conversation;
  return mid;
end;
$$;

-- "Delete for everyone", by the sender, up to 2 days after sending (owner, M3 Q4). The text, the
-- file and any cached translation are removed; both sides see "Message deleted".
create function public.delete_message(p_message uuid) returns void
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
    piece_id = null, deleted_at = now()
  where id = p_message;
  if m.file_id is not null then update public.files set delete_after = now() where id = m.file_id; end if;
  if m.body <> '' then
    delete from public.translations where hash in (
      encode(sha256(convert_to('en|fr|' || m.body, 'UTF8')), 'hex'),
      encode(sha256(convert_to('fr|en|' || m.body, 'UTF8')), 'hex'));
  end if;
end;
$$;

-- Marks the conversation read for the caller, on every device (D2).
create function public.mark_read(p_conversation uuid) returns void
language sql security definer set search_path = ''
as $$
  update public.conversations set
    client_read_at = case when client_id = auth.uid() then now() else client_read_at end,
    tailor_read_at = case when tailor_id = auth.uid() then now() else tailor_read_at end
  where id = p_conversation and (client_id = auth.uid() or tailor_id = auth.uid())
$$;

-- Archives or unarchives the conversation for the caller only (F17).
create function public.set_archived(p_conversation uuid, p_archived boolean) returns void
language sql security definer set search_path = ''
as $$
  update public.conversations set
    client_archived = case when client_id = auth.uid() then p_archived else client_archived end,
    tailor_archived = case when tailor_id = auth.uid() then p_archived else tailor_archived end
  where id = p_conversation and (client_id = auth.uid() or tailor_id = auth.uid())
$$;

-- Shares or withdraws the caller's number in one conversation (AD-44).
create function public.share_phone(p_conversation uuid, p_on boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if public.my_side(p_conversation) is null then raise exception 'not your conversation' using errcode = '42501'; end if;
  if p_on then
    insert into public.phone_shares (conversation_id, sharer_id) values (p_conversation, auth.uid())
      on conflict do nothing;
  else
    delete from public.phone_shares where conversation_id = p_conversation and sharer_id = auth.uid();
  end if;
end;
$$;

-- The other person's number, only if they shared it here, or (for a tailor) chose to show it on
-- their workshop. Empty otherwise.
create function public.other_phone(p_conversation uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select p.phone
  from public.conversations c
  join public.profiles p on p.id = case when c.client_id = auth.uid() then c.tailor_id else c.client_id end
  where c.id = p_conversation and (c.client_id = auth.uid() or c.tailor_id = auth.uid())
    and (exists (select 1 from public.phone_shares s where s.conversation_id = c.id and s.sharer_id = p.id)
         or (p.id = c.tailor_id and exists (select 1 from public.tailor_profiles t where t.profile_id = p.id and t.show_phone)))
$$;

-- The caller's conversations in one role (Messages for clients, Requests for tailors), or one
-- conversation when p_id is given. Includes what the inbox and the thread header show.
create function public.my_conversations(p_role text, p_id uuid default null)
returns table (
  id uuid, other_id uuid, other_name text, other_workshop text, other_avatar_key text, other_tone text,
  other_lang text, other_deleted boolean, other_shared boolean, i_shared boolean, other_has_phone boolean,
  last_at timestamptz, last_kind text, last_body text, last_mine boolean, last_deleted boolean,
  unread boolean, archived boolean
)
language sql stable security definer set search_path = ''
as $$
  select c.id, o.id, coalesce(o.name, ''), coalesce(t.workshop_name, ''), av.key, coalesce(o.tone, '#5a3e33'),
         coalesce(o.chat_language, 'en'), o.id is null,
         exists (select 1 from public.phone_shares s where s.conversation_id = c.id and s.sharer_id = o.id),
         exists (select 1 from public.phone_shares s where s.conversation_id = c.id and s.sharer_id = auth.uid()),
         coalesce(p_role = 'client' and t.show_phone, false),
         c.last_message_at, lm.kind, lm.body, lm.sender_id = auth.uid(), lm.deleted_at is not null,
         coalesce(lm.sender_id is distinct from auth.uid()
           and lm.created_at > case when p_role = 'client' then c.client_read_at else c.tailor_read_at end, false),
         case when p_role = 'client' then c.client_archived else c.tailor_archived end
  from public.conversations c
  left join public.profiles o on o.id = case when p_role = 'client' then c.tailor_id else c.client_id end
  left join public.tailor_profiles t on p_role = 'client' and t.profile_id = o.id
  left join public.files av on av.id = o.avatar_file
  left join lateral (
    select m.kind, m.body, m.sender_id, m.created_at, m.deleted_at from public.messages m
    where m.conversation_id = c.id order by m.created_at desc limit 1
  ) lm on true
  where auth.uid() is not null
    and ((p_role = 'client' and c.client_id = auth.uid()) or (p_role = 'tailor' and c.tailor_id = auth.uid()))
    and (p_id is null or c.id = p_id)
  order by c.last_message_at desc
  limit 500
$$;

-- Conversations whose messages contain the words (F17), accent- and case-insensitive.
create function public.search_messages(p_role text, q text) returns setof uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  needle text := public.fold(btrim(coalesce(q, '')));
  pat text;
begin
  if char_length(needle) < 2 or char_length(needle) > 60 then return; end if;
  pat := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
    select distinct m.conversation_id from public.messages m
    join public.conversations c on c.id = m.conversation_id
    where m.deleted_at is null and public.fold(m.body) like pat
      and ((p_role = 'client' and c.client_id = auth.uid()) or (p_role = 'tailor' and c.tailor_id = auth.uid()))
    limit 100;
end;
$$;

-- "Recommend to a friend" tells the tailor in the recommender's conversation with them, at most once
-- per 6 hours (prototype rule). Only people who can hold a client conversation leave the note.
create function public.recommend_tailor(p_tailor uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  cid uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_tailor = uid or not exists (select 1 from public.profiles where id = uid and is_client)
     or not exists (select 1 from public.tailor_profiles where profile_id = p_tailor) then
    return;
  end if;
  select id into cid from public.conversations where client_id = uid and tailor_id = p_tailor;
  if cid is null then
    insert into public.conversations (client_id, tailor_id) values (uid, p_tailor) returning id into cid;
  elsif exists (select 1 from public.messages where conversation_id = cid and sender_id = uid
                and kind = 'system' and created_at > now() - interval '6 hours') then
    return;
  end if;
  insert into public.messages (conversation_id, sender_id, kind, body, lang)
  values (cid, uid, 'system', 'recommend', 'en');
  update public.conversations set last_message_at = now() where id = cid;
end;
$$;

-- ---------- functions for the Worker (server key only) ----------

-- The storage key of a message's file, if p_user takes part in the conversation (SEC-03).
create function public.message_file(p_user uuid, p_message uuid) returns table (key text, mime text, name text)
language sql stable security definer set search_path = ''
as $$
  select f.key, f.mime, m.file_name
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  join public.files f on f.id = m.file_id
  where m.id = p_message and m.deleted_at is null and f.bucket = 'sc-private'
    and (c.client_id = p_user or c.tailor_id = p_user)
$$;

-- A text message to translate for p_user: its text, its language and the reader's language.
create function public.message_for_reader(p_user uuid, p_message uuid) returns table (body text, from_lang text, to_lang text)
language sql stable security definer set search_path = ''
as $$
  select m.body, m.lang, r.chat_language
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  join public.profiles r on r.id = p_user
  where m.id = p_message and m.kind = 'text' and m.deleted_at is null
    and (c.client_id = p_user or c.tailor_id = p_user)
$$;

-- Counts one AI use for today; false when the person has reached the daily limit.
create function public.use_ai(p_user uuid, p_limit integer) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare n integer;
begin
  insert into public.ai_usage (profile_id, day, uses) values (p_user, current_date, 1)
    on conflict (profile_id, day) do update set uses = public.ai_usage.uses + 1
    returning uses into n;
  delete from public.ai_usage where day < current_date - 7;
  return n <= p_limit;
end;
$$;

revoke all on function public.my_side(uuid) from public, anon, authenticated;
revoke all on function public.start_conversation(uuid) from public, anon;
revoke all on function public.send_message(uuid, text, text, uuid, text, numeric, uuid) from public, anon;
revoke all on function public.delete_message(uuid) from public, anon;
revoke all on function public.mark_read(uuid) from public, anon;
revoke all on function public.set_archived(uuid, boolean) from public, anon;
revoke all on function public.share_phone(uuid, boolean) from public, anon;
revoke all on function public.other_phone(uuid) from public, anon;
revoke all on function public.my_conversations(text, uuid) from public, anon;
revoke all on function public.search_messages(text, text) from public, anon;
revoke all on function public.recommend_tailor(uuid) from public, anon;
revoke all on function public.message_file(uuid, uuid) from public, anon, authenticated;
revoke all on function public.message_for_reader(uuid, uuid) from public, anon, authenticated;
revoke all on function public.use_ai(uuid, integer) from public, anon, authenticated;

grant execute on function public.start_conversation(uuid) to authenticated;
grant execute on function public.send_message(uuid, text, text, uuid, text, numeric, uuid) to authenticated;
grant execute on function public.delete_message(uuid) to authenticated;
grant execute on function public.mark_read(uuid) to authenticated;
grant execute on function public.set_archived(uuid, boolean) to authenticated;
grant execute on function public.share_phone(uuid, boolean) to authenticated;
grant execute on function public.other_phone(uuid) to authenticated;
grant execute on function public.my_conversations(text, uuid) to authenticated;
grant execute on function public.search_messages(text, text) to authenticated;
grant execute on function public.recommend_tailor(uuid) to authenticated;
grant execute on function public.message_file(uuid, uuid) to service_role;
grant execute on function public.message_for_reader(uuid, uuid) to service_role;
grant execute on function public.use_ai(uuid, integer) to service_role;
grant all on public.translations to service_role;

-- 7. Live updates (F12): new messages and read/archive changes reach the two participants through
-- Supabase Realtime, which applies the select policies above.
alter publication supabase_realtime add table public.messages, public.conversations;
