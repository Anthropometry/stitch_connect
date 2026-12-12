-- Security review 2026-12-11, Phase B.
--
-- 1. Suspension blocks every way in, not only sign-in (finding 3). Suspending already signs the person
--    out (sessions deleted) and keeps all their data for the appeal. A token issued before that could
--    still be used on the database directly until it expired. Now:
--    a) every table: a restrictive rule lets a signed-in person through only while not suspended
--       (this also covers live updates, which follow the same rules);
--    b) every database call through the API: a check before each request refuses a suspended person,
--       including the functions that run with their own rights.
--    Nothing is deleted. Lifting the suspension gives everything back.

create function public.is_active_user() returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is null
      or not exists (select 1 from public.profiles p where p.id = auth.uid() and p.suspended_at is not null)
$$;
revoke all on function public.is_active_user() from public;
grant execute on function public.is_active_user() to anon, authenticated, service_role;

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and rowsecurity loop
    execute format(
      'create policy active_account_only on public.%I as restrictive for all to authenticated
         using ((select public.is_active_user())) with check ((select public.is_active_user()))',
      t.tablename);
  end loop;
end;
$$;

-- Runs before every API request (PostgREST db-pre-request).
create function public.check_request() returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_active_user() then
    raise exception 'account suspended' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.check_request() from public;
grant execute on function public.check_request() to anon, authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_pre_request = 'public.check_request';
    notify pgrst, 'reload config';
  end if;
end;
$$;

-- 2. Database readiness (finding 7): the latest migration applied, so /api/health can tell whether the
--    database matches the Worker just deployed. Worker only.
create function public.schema_version() returns text
language plpgsql stable security definer set search_path = ''
as $$
declare v text;
begin
  if to_regclass('supabase_migrations.schema_migrations') is null then return null; end if;
  execute 'select max(version) from supabase_migrations.schema_migrations' into v;
  return v;
end;
$$;
revoke all on function public.schema_version() from public, anon, authenticated;
grant execute on function public.schema_version() to service_role;

-- 3. A number-change check belongs to the account that started it (finding 6). The Worker refuses a
--    change whose check was started by someone else. Checks for sign-up and reset have no account yet.
alter table public.verification_challenges
  add column requested_by uuid references auth.users (id) on delete cascade,
  add constraint verification_challenges_change_owner check ((purpose = 'change') = (requested_by is not null)) not valid;

-- 4. Kept photos: the agreement can be withdrawn (finding 2). The agreement itself is now given by the
--    person: when a tailor measures, the app shows the statement for the tailor to read aloud and records
--    the person's answer. measurements.keep_photos_version holds the statement's version and
--    keep_photos_at when it was given; taken_by tells whether the person (null) or their tailor recorded it.
--
--    withdraw_kept_photos(): the signed-in person's own kept photos, whoever took them.
--    withdraw_kept_photos(walk-in ids): a tailor, for their own walk-in clients, when the client asks.
--    The photos are detached at once (no one can reach them) and their files deleted by the next clean-up.
--    The agreement is also cleared on those sets, so no more photos can be added to them.
create function public.withdraw_kept_photos(p_walk_ins uuid[] default null) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  n   integer;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_walk_ins is null then
    update public.research_photos set owner_id = null, walk_in_id = null where owner_id = uid;
    get diagnostics n = row_count;
    update public.measurements set keep_photos_at = null, keep_photos_version = null
      where owner_id = uid and keep_photos_at is not null;
  else
    if exists (select 1 from unnest(p_walk_ins) w(id)
               where not exists (select 1 from public.walk_in_clients c where c.id = w.id and c.tailor_id = uid)) then
      raise exception 'not your client' using errcode = '42501';
    end if;
    update public.research_photos set owner_id = null, walk_in_id = null where walk_in_id = any (p_walk_ins);
    get diagnostics n = row_count;
    update public.measurements set keep_photos_at = null, keep_photos_version = null
      where walk_in_id = any (p_walk_ins) and keep_photos_at is not null;
  end if;
  return n;
end;
$$;
revoke all on function public.withdraw_kept_photos(uuid[]) from public, anon;
grant execute on function public.withdraw_kept_photos(uuid[]) to authenticated;
