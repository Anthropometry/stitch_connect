-- M3b: push notifications (spec §1.6, §2.4, AD-20, AD-45).
-- Subscriptions are handled only by the Worker with the server key: the app never reads another
-- device's address. A new message reaches the Worker through a Supabase database webhook.

-- 1. Lock-screen text (owner, M3 Q5): first words shown by default, a Profile switch hides them.
alter table public.profiles add column notify_preview boolean not null default true;
grant update (notify_preview) on public.profiles to authenticated;

-- 2. One row per device that allowed notifications. Removed with the account.
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  endpoint   text not null unique check (char_length(endpoint) <= 1000 and endpoint like 'https://%'),
  p256dh     text not null check (char_length(p256dh) between 80 and 100),
  auth       text not null check (char_length(auth) between 16 and 30),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id, created_at desc);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant all on public.push_subscriptions to service_role;

-- 3. What the Worker needs to notify the other person about one message, or nothing when there
--    is nobody to tell (system note, deleted message, the other person gone).
create function public.push_target(p_message uuid)
returns table (recipient uuid, conversation_id uuid, recipient_role text, sender_name text,
               kind text, body text, ui_language text, preview boolean)
language sql stable security definer set search_path = ''
as $$
  select r.id,
         c.id,
         case when r.id = c.tailor_id then 'tailor' else 'client' end,
         case when m.sender_id = c.tailor_id then coalesce(nullif(t.workshop_name, ''), s.name) else s.name end,
         m.kind, m.body, r.ui_language, r.notify_preview
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  join public.profiles s on s.id = m.sender_id
  join public.profiles r on r.id = case when m.sender_id = c.client_id then c.tailor_id else c.client_id end
  left join public.tailor_profiles t on t.profile_id = c.tailor_id
  where m.id = p_message and m.kind <> 'system' and m.deleted_at is null
$$;
revoke all on function public.push_target(uuid) from public, anon, authenticated;
grant execute on function public.push_target(uuid) to service_role;
