-- Public images are served only while in use (owner, 2026-12-12): attached to a profile, cover or
-- piece, not replaced or removed, and their owner not suspended. A removed piece's photo stops being
-- served at once, not only after the clean-up deletes the file. Worker only (server key).
create function public.public_file_live(p_key text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.files f
    join public.profiles p on p.id = f.owner_id
    where f.key = p_key
      and f.bucket = 'sc-public'
      and f.attached
      and f.delete_after is null
      and p.suspended_at is null
  )
$$;
revoke all on function public.public_file_live(text) from public, anon, authenticated;
grant execute on function public.public_file_live(text) to service_role;
