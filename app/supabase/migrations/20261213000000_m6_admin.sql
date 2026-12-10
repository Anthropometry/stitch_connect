-- M6 admin, moderation and privacy (docs/specs/features/M6-admin-privacy.md, P15, P20 §17.1, P24).
-- RLS stays default-deny. Admin actions go through functions that check public.is_admin() and
-- write the audit log (SEC-07). Admins never read chats unless a report attaches messages (P15).

-- 1. Admins: listed here only by the database owner (no app screen makes admins).
create table public.admins (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  added_at   timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admins where profile_id = auth.uid()) $$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create function public.need_admin() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return auth.uid();
end;
$$;
revoke all on function public.need_admin() from public, anon, authenticated;

-- 2. Suspension (admin) and sample accounts (owner, 2026-12-10: tagged "Sample" on the live app).
alter table public.profiles
  add column suspended_at     timestamptz,
  add column suspended_reason text check (char_length(suspended_reason) <= 300),
  add column is_sample        boolean not null default false;

-- 3. Blocks (F30): one person blocks another; both directions stop messages, new conversations
--    and phone numbers. The blocked person is not told.
create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);
alter table public.blocks enable row level security;
revoke all on public.blocks from anon, authenticated;

create function public.blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select a is not null and b is not null and exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a))
$$;
revoke all on function public.blocked_between(uuid, uuid) from public, anon, authenticated;

-- A tailor's workshop and pieces are visible unless the tailor is suspended or has blocked the viewer.
create function public.tailor_visible(p_tailor uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = p_tailor and p.suspended_at is null)
     and not exists (select 1 from public.blocks b where b.blocker_id = p_tailor and b.blocked_id = auth.uid())
$$;
revoke all on function public.tailor_visible(uuid) from public;
grant execute on function public.tailor_visible(uuid) to anon, authenticated;

create function public.set_block(p_person uuid, p_on boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_person is null or p_person = uid or not exists (select 1 from public.profiles where id = p_person) then
    raise exception 'no such person' using errcode = '42501';
  end if;
  if p_on then
    insert into public.blocks (blocker_id, blocked_id) values (uid, p_person) on conflict do nothing;
  else
    delete from public.blocks where blocker_id = uid and blocked_id = p_person;
  end if;
end;
$$;

create function public.my_blocks()
returns table (id uuid, name text, workshop text, avatar_key text, tone text, blocked_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.name, coalesce(t.workshop_name, ''), av.key, p.tone, b.created_at
  from public.blocks b
  join public.profiles p on p.id = b.blocked_id
  left join public.tailor_profiles t on t.profile_id = p.id
  left join public.files av on av.id = p.avatar_file
  where b.blocker_id = auth.uid()
  order by b.created_at desc
$$;

-- Whether the caller blocked the other person in a conversation (for the chat menu).
create function public.i_blocked(p_person uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.blocks where blocker_id = auth.uid() and blocked_id = p_person) $$;

revoke all on function public.set_block(uuid, boolean) from public, anon;
revoke all on function public.my_blocks() from public, anon;
revoke all on function public.i_blocked(uuid) from public, anon;
grant execute on function public.set_block(uuid, boolean) to authenticated;
grant execute on function public.my_blocks() to authenticated;
grant execute on function public.i_blocked(uuid) to authenticated;

-- Blocks stop new messages and new conversations, whatever path inserts them.
create function public.messages_block_check() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare c public.conversations;
begin
  if new.kind = 'system' then return new; end if;
  select * into c from public.conversations where id = new.conversation_id;
  if public.blocked_between(c.client_id, c.tailor_id) then
    raise exception 'blocked' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger messages_block_check before insert on public.messages
  for each row execute function public.messages_block_check();

create function public.conversations_block_check() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.blocked_between(new.client_id, new.tailor_id) then
    raise exception 'blocked' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger conversations_block_check before insert on public.conversations
  for each row execute function public.conversations_block_check();

-- Numbers are never given across a block.
create or replace function public.tailor_phone(p_tailor uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select p.phone from public.profiles p
  join public.tailor_profiles t on t.profile_id = p.id
  where p.id = p_tailor and t.show_phone and auth.uid() is not null
    and p.suspended_at is null and not public.blocked_between(p.id, auth.uid())
$$;

create or replace function public.other_phone(p_conversation uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select p.phone
  from public.conversations c
  join public.profiles p on p.id = case when c.client_id = auth.uid() then c.tailor_id else c.client_id end
  where c.id = p_conversation and (c.client_id = auth.uid() or c.tailor_id = auth.uid())
    and not public.blocked_between(c.client_id, c.tailor_id)
    and (exists (select 1 from public.phone_shares s where s.conversation_id = c.id and s.sharer_id = p.id)
         or (p.id = c.tailor_id and exists (select 1 from public.tailor_profiles t where t.profile_id = p.id and t.show_phone)))
$$;

-- 4. What the public sees: suspended tailors and tailors who blocked the viewer disappear; sample
--    accounts carry their tag.
create or replace view public.public_tailors as
  select t.profile_id as id, p.name, t.workshop_name, t.bio, t.specialties,
         t.country, t.region, t.city, t.area, p.tone,
         av.key as avatar_key, cv.key as cover_key, t.created_at as joined_at, t.show_phone,
         p.is_sample
  from public.tailor_profiles t
  join public.profiles p on p.id = t.profile_id
  left join public.files av on av.id = p.avatar_file
  left join public.files cv on cv.id = t.cover_file
  where p.suspended_at is null
    and not exists (select 1 from public.blocks b where b.blocker_id = t.profile_id and b.blocked_id = auth.uid());

-- 5. Pieces: the admin can hide a listing; the clothing check on the phone can flag it (§17.1).
alter table public.pieces drop constraint pieces_status_check;
alter table public.pieces add constraint pieces_status_check check (status in ('active', 'removed', 'hidden'));
alter table public.pieces
  add column flag_label text check (char_length(flag_label) <= 60),
  add column flagged_at timestamptz;

drop policy pieces_select_active on public.pieces;
create policy pieces_select_active on public.pieces
  for select to anon, authenticated using (status = 'active' and public.tailor_visible(tailor_id));

-- A tailor cannot bring back a piece the admin hid. Runs with the caller's rights, so current_user
-- is the app role for app users and the owner inside the admin functions.
create function public.pieces_hidden_guard() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.status = 'hidden' and new.status is distinct from old.status and not public.is_admin()
     and current_user not in ('postgres', 'service_role') then
    raise exception 'piece hidden by the admin' using errcode = '42501';
  end if;
  if new.status = 'hidden' and old.status <> 'hidden' and not public.is_admin()
     and current_user not in ('postgres', 'service_role') then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger pieces_hidden_guard before update of status on public.pieces
  for each row execute function public.pieces_hidden_guard();

-- The tailor's own phone flags a piece it thinks is not clothing (soft check, F32).
create function public.flag_piece(p_piece uuid, p_label text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.pieces set flag_label = left(btrim(coalesce(p_label, '')), 60), flagged_at = now()
  where id = p_piece and tailor_id = auth.uid() and status = 'active';
  if not found then raise exception 'piece not found' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.flag_piece(uuid, text) from public, anon;
grant execute on function public.flag_piece(uuid, text) to authenticated;

-- Search leaves out suspended tailors and tailors who blocked the viewer.
create or replace function public.search_catalogue(q text, p_countries text[] default '{}')
returns table (kind text, id uuid, tailor_id uuid)
language plpgsql stable security definer set search_path = ''
as $$
declare
  needle text := public.fold(btrim(coalesce(q, '')));
  pat text;
begin
  if char_length(needle) < 2 or char_length(needle) > 60 then return; end if;
  pat := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
    (select 'piece'::text, pc.id, pc.tailor_id
       from public.pieces pc
       left join public.garment_types g on g.id = pc.garment_type
      where pc.status = 'active' and public.tailor_visible(pc.tailor_id)
        and (public.fold(pc.name) like pat or public.fold(pc.description) like pat
             or public.fold(g.name_en) like pat or public.fold(g.name_fr) like pat)
      order by pc.created_at desc
      limit 60)
    union all
    (select 'tailor'::text, t.profile_id, t.profile_id
       from public.tailor_profiles t
       join public.profiles p on p.id = t.profile_id
      where public.tailor_visible(t.profile_id)
        and (public.fold(t.workshop_name) like pat or public.fold(p.name) like pat
         or public.fold(array_to_string(t.specialties, ' ')) like pat
         or public.fold(t.city) like pat or public.fold(t.region) like pat or public.fold(t.area) like pat
         or t.country = any (coalesce(p_countries, '{}')))
      order by t.created_at desc
      limit 60);
end;
$$;

-- 6. Reports (F30). A listing, a workshop, or a person from a shared conversation (with the
--    message that prompted it). Reasons are a fixed list.
create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  kind        text not null check (kind in ('piece', 'workshop', 'person')),
  piece_id    uuid references public.pieces (id) on delete cascade,
  person_id   uuid references public.profiles (id) on delete cascade,
  message_id  uuid references public.messages (id) on delete set null,
  reason      text not null check (reason in ('not_clothing', 'offensive', 'fraud', 'harassment', 'other')),
  note        text not null default '' check (char_length(note) <= 300),
  status      text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  constraint reports_target check (
    (kind = 'piece' and piece_id is not null and person_id is not null)
    or (kind in ('workshop', 'person') and piece_id is null and person_id is not null)),
  constraint reports_message check (message_id is null or kind = 'person')
);
create index reports_open_idx on public.reports (status, created_at desc);
create unique index reports_once_idx on public.reports (reporter_id, kind, coalesce(piece_id, person_id)) where status = 'open';
alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;

create function public.report(p_kind text, p_target uuid, p_message uuid, p_reason text, p_note text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  owner uuid;
  piece uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if (select count(*) from public.reports where reporter_id = uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many reports today' using errcode = '54000';
  end if;
  if p_kind = 'piece' then
    select tailor_id into owner from public.pieces where id = p_target and status = 'active';
    piece := p_target;
  elsif p_kind = 'workshop' then
    select profile_id into owner from public.tailor_profiles where profile_id = p_target;
  elsif p_kind = 'person' then
    -- Only someone the caller shares a conversation with.
    select case when c.client_id = uid then c.tailor_id else c.client_id end into owner
    from public.conversations c
    where (c.client_id = uid and c.tailor_id = p_target) or (c.tailor_id = uid and c.client_id = p_target)
    limit 1;
    if p_message is not null and not exists (
      select 1 from public.messages m join public.conversations c on c.id = m.conversation_id
      where m.id = p_message and m.sender_id = p_target
        and ((c.client_id = uid and c.tailor_id = p_target) or (c.tailor_id = uid and c.client_id = p_target))) then
      raise exception 'message not found' using errcode = '42501';
    end if;
  else
    raise exception 'bad kind' using errcode = '22023';
  end if;
  if owner is null or owner = uid then raise exception 'nothing to report' using errcode = '42501'; end if;
  insert into public.reports (reporter_id, kind, piece_id, person_id, message_id, reason, note)
  values (uid, p_kind, piece, owner, case when p_kind = 'person' then p_message end, p_reason,
          left(btrim(coalesce(p_note, '')), 300))
  on conflict do nothing;
end;
$$;
revoke all on function public.report(text, uuid, uuid, text, text) from public, anon;
grant execute on function public.report(text, uuid, uuid, text, text) to authenticated;

-- 7. Admin functions (F31). Each checks is_admin and writes the audit log; none returns a phone
--    number, a PIN, a measurement or a chat outside an attached report.
create function public.admin_reports(p_status text default 'open')
returns table (
  id uuid, kind text, reason text, note text, status text, created_at timestamptz,
  piece_id uuid, piece_name text, piece_status text, person_id uuid, person_name text, workshop text,
  person_suspended boolean, has_message boolean, same_target integer
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.need_admin();
  return query
    select r.id, r.kind, r.reason, r.note, r.status, r.created_at,
           r.piece_id, pc.name, pc.status, r.person_id, coalesce(p.name, ''), coalesce(t.workshop_name, ''),
           p.suspended_at is not null, r.message_id is not null,
           (select count(*)::integer from public.reports r2
             where r2.status = 'open' and r2.kind = r.kind and coalesce(r2.piece_id, r2.person_id) = coalesce(r.piece_id, r.person_id))
    from public.reports r
    left join public.pieces pc on pc.id = r.piece_id
    left join public.profiles p on p.id = r.person_id
    left join public.tailor_profiles t on t.profile_id = r.person_id
    where r.status = coalesce(p_status, 'open')
    order by r.created_at desc
    limit 200;
end;
$$;

-- The reported message and the ten before it in that conversation. Logged.
create function public.admin_report_messages(p_report uuid)
returns table (id uuid, from_reported boolean, kind text, body text, created_at timestamptz, deleted boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  admin uuid := public.need_admin();
  r public.reports;
  m public.messages;
begin
  select * into r from public.reports where reports.id = p_report;
  if r.message_id is null then return; end if;
  select * into m from public.messages where messages.id = r.message_id;
  if m.id is null then return; end if;
  insert into public.audit_log (actor, action, detail) values (admin, 'admin_read_report', jsonb_build_object('report', p_report));
  return query
    select x.id, x.sender_id = r.person_id, x.kind, case when x.deleted_at is null then x.body else '' end,
           x.created_at, x.deleted_at is not null
    from (select mm.* from public.messages mm
          where mm.conversation_id = m.conversation_id and mm.created_at <= m.created_at
          order by mm.created_at desc limit 11) x
    order by x.created_at;
end;
$$;

create function public.admin_resolve_report(p_report uuid, p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
declare admin uuid := public.need_admin();
begin
  if p_status not in ('dismissed', 'actioned', 'open') then raise exception 'bad status' using errcode = '22023'; end if;
  update public.reports set status = p_status,
    resolved_at = case when p_status = 'open' then null else now() end,
    resolved_by = case when p_status = 'open' then null else admin end
  where id = p_report;
  insert into public.audit_log (actor, action, detail) values (admin, 'admin_report_' || p_status, jsonb_build_object('report', p_report));
end;
$$;

create function public.admin_set_piece_hidden(p_piece uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare admin uuid := public.need_admin();
begin
  update public.pieces set status = case when p_hidden then 'hidden' else 'active' end,
    flag_label = null, flagged_at = null
  where id = p_piece and status in ('active', 'hidden');
  if not found then raise exception 'piece not found' using errcode = '42501'; end if;
  if p_hidden then
    update public.reports set status = 'actioned', resolved_at = now(), resolved_by = admin
    where piece_id = p_piece and status = 'open';
  end if;
  insert into public.audit_log (actor, action, detail)
  values (admin, case when p_hidden then 'admin_hide_piece' else 'admin_show_piece' end, jsonb_build_object('piece', p_piece));
end;
$$;

create function public.admin_flagged_pieces()
returns table (id uuid, name text, flag_label text, flagged_at timestamptz, tailor_id uuid, workshop text,
               photo_key text, garment_type text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.need_admin();
  return query
    select pc.id, pc.name, pc.flag_label, pc.flagged_at, pc.tailor_id, t.workshop_name, f.key, pc.garment_type
    from public.pieces pc
    join public.tailor_profiles t on t.profile_id = pc.tailor_id
    left join public.files f on f.id = pc.photo_front
    where pc.flagged_at is not null and pc.status = 'active'
    order by pc.flagged_at desc
    limit 200;
end;
$$;

create function public.admin_keep_piece(p_piece uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare admin uuid := public.need_admin();
begin
  update public.pieces set flag_label = null, flagged_at = null where id = p_piece;
  insert into public.audit_log (actor, action, detail) values (admin, 'admin_keep_piece', jsonb_build_object('piece', p_piece));
end;
$$;

-- Suspend: no sign-in, every session ended, workshop and pieces hidden (spec §2). The reason is shown
-- to the person when they try to sign in, with a way to appeal (owner, 2026-12-10).
create function public.admin_suspend(p_person uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare admin uuid := public.need_admin();
begin
  if p_person = admin then raise exception 'not yourself' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason needed' using errcode = '22023'; end if;
  update public.profiles set suspended_at = now(), suspended_reason = left(btrim(coalesce(p_reason, '')), 300)
  where id = p_person and suspended_at is null;
  if not found then raise exception 'person not found' using errcode = '42501'; end if;
  delete from auth.sessions where user_id = p_person;
  delete from auth.refresh_tokens where user_id = p_person::text;
  update public.reports set status = 'actioned', resolved_at = now(), resolved_by = admin
  where person_id = p_person and status = 'open';
  insert into public.audit_log (actor, action, detail) values (admin, 'admin_suspend', jsonb_build_object('person', p_person));
end;
$$;

create function public.admin_unsuspend(p_person uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare admin uuid := public.need_admin();
begin
  update public.profiles set suspended_at = null, suspended_reason = null where id = p_person;
  update public.appeals set status = 'accepted', resolved_at = now(), resolved_by = admin where person_id = p_person and status = 'open';
  insert into public.audit_log (actor, action, detail) values (admin, 'admin_unsuspend', jsonb_build_object('person', p_person));
end;
$$;

-- Appeals (owner, 2026-12-10): a suspended person can ask the admin to look again, one open appeal at a time.
-- Written only by the Worker after it checks the person's PIN (they cannot sign in).
create table public.appeals (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid not null references public.profiles (id) on delete cascade,
  text        text not null check (char_length(btrim(text)) between 3 and 1000),
  status      text not null default 'open' check (status in ('open', 'accepted', 'rejected')),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null
);
create unique index appeals_one_open on public.appeals (person_id) where status = 'open';
alter table public.appeals enable row level security;
revoke all on public.appeals from anon, authenticated;

-- Returns 'sent', 'open' (one already waiting) or 'not_suspended'.
create function public.submit_appeal(p_person uuid, p_text text) returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where id = p_person and suspended_at is not null) then return 'not_suspended'; end if;
  if exists (select 1 from public.appeals where person_id = p_person and status = 'open') then return 'open'; end if;
  insert into public.appeals (person_id, text) values (p_person, left(btrim(p_text), 1000));
  insert into public.audit_log (actor, action, detail) values (p_person, 'appeal_sent', '{}'::jsonb);
  return 'sent';
end;
$$;

-- The latest appeal's status since the suspension, for the sign-in screen ('' when none).
create function public.appeal_status(p_person uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((select a.status from public.appeals a join public.profiles p on p.id = a.person_id
                   where a.person_id = p_person and a.created_at >= p.suspended_at
                   order by a.created_at desc limit 1), '')
$$;

create function public.admin_reject_appeal(p_person uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare admin uuid := public.need_admin();
begin
  update public.appeals set status = 'rejected', resolved_at = now(), resolved_by = admin where person_id = p_person and status = 'open';
  if not found then raise exception 'no open appeal' using errcode = '22023'; end if;
  insert into public.audit_log (actor, action, detail) values (admin, 'admin_reject_appeal', jsonb_build_object('person', p_person));
end;
$$;

-- The audit log is kept one year (owner, 2026-12-10); the daily cron removes older entries.
create function public.purge_audit_log() returns integer
language plpgsql security definer set search_path = ''
as $$
declare n integer;
begin
  delete from public.audit_log where at < now() - interval '1 year';
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.submit_appeal(uuid, text) from public, anon, authenticated;
revoke all on function public.appeal_status(uuid) from public, anon, authenticated;
revoke all on function public.purge_audit_log() from public, anon, authenticated;
grant execute on function public.submit_appeal(uuid, text) to service_role;
grant execute on function public.appeal_status(uuid) to service_role;
grant execute on function public.purge_audit_log() to service_role;
revoke all on function public.admin_reject_appeal(uuid) from public, anon;
grant execute on function public.admin_reject_appeal(uuid) to authenticated;

create function public.admin_suspended()
returns table (id uuid, name text, workshop text, suspended_at timestamptz, reason text,
               appeal_text text, appeal_at timestamptz, appeal_status text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.need_admin();
  return query
    select p.id, p.name, coalesce(t.workshop_name, ''), p.suspended_at, coalesce(p.suspended_reason, ''),
           a.text, a.created_at, a.status
    from public.profiles p
    left join public.tailor_profiles t on t.profile_id = p.id
    left join lateral (select ap.text, ap.created_at, ap.status from public.appeals ap
                       where ap.person_id = p.id and ap.created_at >= p.suspended_at
                       order by ap.created_at desc limit 1) a on true
    where p.suspended_at is not null
    order by (a.status = 'open') desc nulls last, p.suspended_at desc;
end;
$$;

-- Counts (no names): sign-ups, activity, open work for the admin.
create function public.admin_counts() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.need_admin();
  return jsonb_build_object(
    'clients', (select count(*) from public.profiles where is_client and not is_sample),
    'tailors', (select count(*) from public.profiles where is_tailor and not is_sample),
    'samples', (select count(*) from public.profiles where is_sample),
    'signups_today', (select count(*) from public.profiles where created_at >= current_date and not is_sample),
    'signups_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days' and not is_sample),
    'signups_30d', (select count(*) from public.profiles where created_at > now() - interval '30 days' and not is_sample),
    'active_7d', (select count(*) from public.profiles where last_seen_at > now() - interval '7 days' and not is_sample),
    'pieces', (select count(*) from public.pieces where status = 'active'),
    'sets_7d', (select count(*) from public.measurements where created_at > now() - interval '7 days'),
    'orders_7d', (select count(*) from public.orders where created_at > now() - interval '7 days'),
    'messages_7d', (select count(*) from public.messages where created_at > now() - interval '7 days'),
    'open_reports', (select count(*) from public.reports where status = 'open'),
    'open_appeals', (select count(*) from public.appeals where status = 'open'),
    'flagged', (select count(*) from public.pieces where flagged_at is not null and status = 'active'),
    'suspended', (select count(*) from public.profiles where suspended_at is not null),
    'type_requests', (select count(*) from public.type_suggestions)
  );
end;
$$;

-- Weekly digest (SEC-82): security events of the last 7 days, counted by kind. No personal data.
create function public.admin_digest()
returns table (action text, events integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.need_admin();
  return query
    select a.action, count(*)::integer from public.audit_log a
    where a.at > now() - interval '7 days'
    group by a.action order by count(*) desc;
end;
$$;

create function public.admin_type_requests()
returns table (id uuid, text text, workshop text, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.need_admin();
  return query
    select s.id, s.text, t.workshop_name, s.created_at
    from public.type_suggestions s join public.tailor_profiles t on t.profile_id = s.tailor_id
    order by s.created_at desc limit 200;
end;
$$;

create function public.admin_add_type(p_request uuid, p_id text, p_en text, p_fr text) returns void
language plpgsql security definer set search_path = ''
as $$
declare admin uuid := public.need_admin();
begin
  if p_id is not null then
    insert into public.garment_types (id, name_en, name_fr, sort)
    values (p_id, btrim(p_en), btrim(p_fr), (select coalesce(max(sort), 0) + 1 from public.garment_types));
    insert into public.audit_log (actor, action, detail) values (admin, 'admin_add_type', jsonb_build_object('type', p_id));
  end if;
  if p_request is not null then delete from public.type_suggestions where id = p_request; end if;
end;
$$;

revoke all on function public.admin_reports(text) from public, anon;
revoke all on function public.admin_report_messages(uuid) from public, anon;
revoke all on function public.admin_resolve_report(uuid, text) from public, anon;
revoke all on function public.admin_set_piece_hidden(uuid, boolean) from public, anon;
revoke all on function public.admin_flagged_pieces() from public, anon;
revoke all on function public.admin_keep_piece(uuid) from public, anon;
revoke all on function public.admin_suspend(uuid, text) from public, anon;
revoke all on function public.admin_unsuspend(uuid) from public, anon;
revoke all on function public.admin_suspended() from public, anon;
revoke all on function public.admin_counts() from public, anon;
revoke all on function public.admin_digest() from public, anon;
revoke all on function public.admin_type_requests() from public, anon;
revoke all on function public.admin_add_type(uuid, text, text, text) from public, anon;
grant execute on function public.admin_reports(text) to authenticated;
grant execute on function public.admin_report_messages(uuid) to authenticated;
grant execute on function public.admin_resolve_report(uuid, text) to authenticated;
grant execute on function public.admin_set_piece_hidden(uuid, boolean) to authenticated;
grant execute on function public.admin_flagged_pieces() to authenticated;
grant execute on function public.admin_keep_piece(uuid) to authenticated;
grant execute on function public.admin_suspend(uuid, text) to authenticated;
grant execute on function public.admin_unsuspend(uuid) to authenticated;
grant execute on function public.admin_suspended() to authenticated;
grant execute on function public.admin_counts() to authenticated;
grant execute on function public.admin_digest() to authenticated;
grant execute on function public.admin_type_requests() to authenticated;
grant execute on function public.admin_add_type(uuid, text, text, text) to authenticated;

-- 8. Download my data (F33, Privacy Policy §"see and download"): the caller's own data as one JSON
--    document. No other person's phone number; other people appear by name only.
-- Called only by the Worker, after it checks the person's PIN (spec §4); never by the app directly.
create function public.export_user_data(uid uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if uid is null then raise exception 'no user' using errcode = '22023'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'id' - 'avatar_file' - 'tone' - 'suspended_reason' from public.profiles p where p.id = uid),
    'workshop', (select to_jsonb(t) - 'profile_id' - 'cover_file' from public.tailor_profiles t where t.profile_id = uid),
    'pieces', coalesce((select jsonb_agg(jsonb_build_object(
        'shelf', pc.shelf, 'garment_type', pc.garment_type, 'name', pc.name, 'description', pc.description,
        'price', pc.price, 'currency', pc.currency, 'price_unit', pc.price_unit, 'status', pc.status,
        'sizes', (select coalesce(jsonb_agg(jsonb_build_object('size', s.size, 'sold', s.sold)), '[]') from public.piece_sizes s where s.piece_id = pc.id),
        'created_at', pc.created_at) order by pc.created_at)
      from public.pieces pc where pc.tailor_id = uid and pc.status <> 'removed'), '[]'),
    'measurement_sets', coalesce((select jsonb_agg(jsonb_build_object(
        'label', m.label, 'set_kind', m.set_kind, 'source', m.source, 'height_cm', m.height_cm, 'weight_kg', m.weight_kg,
        'values', m."values", 'notes', m.notes, 'engine', m.engine_id, 'created_at', m.created_at,
        'taken_by', (select name from public.profiles where id = m.taken_by),
        'shared_with', (select coalesce(jsonb_agg(t.workshop_name), '[]') from public.measurement_shares sh
                        join public.tailor_profiles t on t.profile_id = sh.tailor_id
                        where sh.measurement_id = m.id and sh.revoked_at is null)) order by m.created_at)
      from public.measurements m where m.owner_id = uid), '[]'),
    'walk_in_clients', coalesce((select jsonb_agg(jsonb_build_object(
        'name', w.name, 'phone', w.phone, 'gender_set', w.gender_set, 'minor', w.minor, 'created_at', w.created_at,
        'measurement_sets', (select coalesce(jsonb_agg(jsonb_build_object('label', m.label, 'values', m."values",
            'height_cm', m.height_cm, 'created_at', m.created_at)), '[]') from public.measurements m where m.walk_in_id = w.id))
        order by w.created_at)
      from public.walk_in_clients w where w.tailor_id = uid), '[]'),
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'as', case when o.tailor_id = uid then 'tailor' else 'client' end,
        'with', case when o.tailor_id = uid then coalesce((select name from public.profiles where id = o.client_id),
                                                          (select name from public.walk_in_clients where id = o.walk_in_id))
                     else (select workshop_name from public.tailor_profiles where profile_id = o.tailor_id) end,
        'status', o.status, 'deadline', o.deadline, 'price_agreed', o.price_agreed, 'deposit_paid', o.deposit_paid,
        'currency', o.currency, 'details', o.details, 'created_at', o.created_at) order by o.created_at)
      from public.orders o where o.tailor_id = uid or (o.client_id = uid and o.shown_to_client)), '[]'),
    'messages_sent', coalesce((select jsonb_agg(jsonb_build_object(
        'to', coalesce((select name from public.profiles where id = case when c.client_id = uid then c.tailor_id else c.client_id end), 'Deleted user'),
        'kind', m.kind, 'text', m.body, 'file_name', m.file_name, 'sent_at', m.created_at) order by m.created_at)
      from public.messages m join public.conversations c on c.id = m.conversation_id
      where m.sender_id = uid and m.deleted_at is null), '[]'),
    'consents', coalesce((select jsonb_agg(jsonb_build_object('kind', c.kind, 'version', c.version, 'granted_at', c.granted_at)
        order by c.granted_at) from public.consents c where c.profile_id = uid), '[]'),
    'blocked', coalesce((select jsonb_agg(p.name) from public.blocks b join public.profiles p on p.id = b.blocked_id
      where b.blocker_id = uid), '[]')
  );
end;
$$;
revoke all on function public.export_user_data(uuid) from public, anon, authenticated;
grant execute on function public.export_user_data(uuid) to service_role;

-- 9. Sample accounts (owner, 2026-12-10): marked and removed by server code only.
create function public.mark_sample(p_id uuid) returns void
language sql security definer set search_path = ''
as $$ update public.profiles set is_sample = true where id = p_id $$;
create function public.sample_ids() returns setof uuid
language sql stable security definer set search_path = ''
as $$ select id from public.profiles where is_sample $$;
revoke all on function public.mark_sample(uuid) from public, anon, authenticated;
revoke all on function public.sample_ids() from public, anon, authenticated;
grant execute on function public.mark_sample(uuid) to service_role;
grant execute on function public.sample_ids() to service_role;
