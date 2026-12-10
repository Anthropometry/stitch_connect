-- M7 fixes (owner, 2026-12-10).
-- 1. A client cannot start a chat with, or recommend, a suspended tailor or one who blocked them.
-- 2. "Unsuspend" on an unknown account says so instead of doing nothing.
-- 3. Tailor privacy ("yes enforce the tailor privacy"): the public sees the workshop name and the
--    town, never the tailor's personal name or area. Search no longer matches them either.

-- 1. No new conversation with a suspended tailor. (A block is still refused by the conversations
--    trigger, with its own "blocked" error.) An existing conversation is still returned, so its history
--    stays readable.
create or replace function public.start_conversation(p_tailor uuid) returns uuid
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
  if exists (select 1 from public.profiles where id = p_tailor and suspended_at is not null) then
    raise exception 'no such tailor' using errcode = '42501';
  end if;
  if (select count(*) from public.conversations
      where client_id = uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many new conversations today' using errcode = '54000';
  end if;
  insert into public.conversations (client_id, tailor_id) values (uid, p_tailor) returning id into cid;
  return cid;
end;
$$;

create or replace function public.recommend_tailor(p_tailor uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  cid uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_tailor = uid or not exists (select 1 from public.profiles where id = uid and is_client)
     or not exists (select 1 from public.tailor_profiles where profile_id = p_tailor)
     or not public.tailor_visible(p_tailor) then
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

-- 2. Unsuspend: only a suspended account; anything else is an error the admin sees.
create or replace function public.admin_unsuspend(p_person uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare admin uuid := public.need_admin();
begin
  update public.profiles set suspended_at = null, suspended_reason = null
  where id = p_person and suspended_at is not null;
  if not found then raise exception 'person not found' using errcode = '42501'; end if;
  update public.appeals set status = 'accepted', resolved_at = now(), resolved_by = admin where person_id = p_person and status = 'open';
  insert into public.audit_log (actor, action, detail) values (admin, 'admin_unsuspend', jsonb_build_object('person', p_person));
end;
$$;

-- 3. The public view keeps its columns (the app reads them) but `name` is now the workshop name and
--    `area` is empty. The personal name and area stay in tailor_profiles / profiles, readable only by
--    the tailor (own-row policies).
create or replace view public.public_tailors as
  select t.profile_id as id, t.workshop_name as name, t.workshop_name, t.bio, t.specialties,
         t.country, t.region, t.city, null::text as area, p.tone,
         av.key as avatar_key, cv.key as cover_key, t.created_at as joined_at, t.show_phone,
         p.is_sample
  from public.tailor_profiles t
  join public.profiles p on p.id = t.profile_id
  left join public.files av on av.id = p.avatar_file
  left join public.files cv on cv.id = t.cover_file
  where p.suspended_at is null
    and not exists (select 1 from public.blocks b where b.blocker_id = t.profile_id and b.blocked_id = auth.uid());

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
      where public.tailor_visible(t.profile_id)
        and (public.fold(t.workshop_name) like pat
         or public.fold(array_to_string(t.specialties, ' ')) like pat
         or public.fold(t.city) like pat or public.fold(t.region) like pat
         or t.country = any (coalesce(p_countries, '{}')))
      order by t.created_at desc
      limit 60);
end;
$$;
