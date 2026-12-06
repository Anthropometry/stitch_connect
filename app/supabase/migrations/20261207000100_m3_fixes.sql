-- M3a follow-ups found in the two-account browser check (2026-12-06).

-- 1. The second person in a conversation could not delete their account: once both sides are
--    empty, "two different people" failed (empty equals empty). Now an emptied side is allowed,
--    and a conversation nobody is left in is removed with its messages (nobody can read it).
alter table public.conversations drop constraint conversations_two_people;
alter table public.conversations add constraint conversations_two_people check (client_id <> tailor_id);

create function public.drop_empty_conversation() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.client_id is null and new.tailor_id is null then
    delete from public.conversations where id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function public.drop_empty_conversation() from public, anon, authenticated;

create trigger conversations_drop_empty
  after update of client_id, tailor_id on public.conversations
  for each row execute function public.drop_empty_conversation();

-- 2. Clean-up also removes private chat files that no message points to any more and whose owner
--    is gone (after both people left). Files still in a conversation stay (owner, M3 Q6).
create or replace function public.files_to_delete(max_rows integer) returns table (id uuid, key text, bucket text)
language sql stable security definer set search_path = ''
as $$
  select f.id, f.key, f.bucket from public.files f
  where f.delete_after < now()
     or (f.owner_id is null and f.bucket = 'sc-public')
     or (f.owner_id is null and f.bucket = 'sc-private'
         and not exists (select 1 from public.messages m where m.file_id = f.id))
     or (not f.attached and f.created_at < now() - interval '24 hours')
  order by f.created_at
  limit max_rows
$$;
revoke all on function public.files_to_delete(integer) from public, anon, authenticated;
grant execute on function public.files_to_delete(integer) to service_role;

-- 3. Sharing or withdrawing a number touches the conversation row, so Realtime tells the other
--    person at once (their Call button appears or disappears without a reload).
create or replace function public.share_phone(p_conversation uuid, p_on boolean) returns void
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
  update public.conversations set id = id where id = p_conversation;
end;
$$;
revoke all on function public.share_phone(uuid, boolean) from public, anon;
grant execute on function public.share_phone(uuid, boolean) to authenticated;
