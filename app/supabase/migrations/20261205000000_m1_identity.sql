-- M1 identity (docs/specs/features/M1-identity.md, AD-15, AD-16, AD-40).
-- RLS stays default-deny. App users may edit only the listed columns of their own rows.
-- Accounts, WhatsApp checks, lockouts, consents and audit entries are written by server code.

-- 1. Profiles: where the person is, which measurements apply, chat language, last role used.
alter table public.profiles
  add column country       text check (country ~ '^[A-Z]{2}$'),
  add column region        text not null default '' check (char_length(region) <= 80),
  add column city          text not null default '' check (char_length(city) <= 80),
  add column area          text not null default '' check (char_length(area) <= 80),
  add column gender_set    text check (gender_set in ('female', 'male')),
  add column chat_language text not null default 'en' check (chat_language in ('en', 'fr')),
  add column last_role     text check (last_role in ('client', 'tailor')),
  add column last_seen_at  timestamptz not null default now(),
  -- True only when the number was proven by the WhatsApp check. False while the check is on hold
  -- (AD-41: open sign-up for testers). Not changeable by the app user.
  add column phone_verified boolean not null default false;

alter table public.profiles
  -- Every account holds at least one role (AD-40).
  add constraint profiles_has_role check (is_client or is_tailor),
  -- Clients need a measurement set.
  add constraint profiles_client_gender check (not is_client or gender_set is not null),
  -- The last role used must be one the account holds.
  add constraint profiles_last_role_held check (
    last_role is null or (last_role = 'client' and is_client) or (last_role = 'tailor' and is_tailor)
  );

grant update (country, region, city, area, gender_set, chat_language, last_role) on public.profiles to authenticated;

-- 2. Tailor profiles: the workshop. Created by the server at sign-up or by add_tailor_role().
create table public.tailor_profiles (
  profile_id    uuid primary key references public.profiles (id) on delete cascade,
  workshop_name text not null check (char_length(btrim(workshop_name)) between 1 and 80),
  bio           text not null default '' check (char_length(bio) <= 600),
  specialties   text[] not null check (
    cardinality(specialties) between 1 and 5
    and specialties <@ array[
      'Women''s wear', 'Men''s wear', 'Bridal', 'Kids wear', 'Cultural and traditional wear', 'Kente',
      'Kaba and slit', 'Agbada and kaftans', 'Suits and tailoring', 'Shirts', 'Evening and party wear',
      'Nightwear and loungewear', 'Uniforms', 'Church wear', 'Plus size', 'Alterations and repairs',
      'Embroidery and beading'
    ]::text[]
  ),
  -- Where the shop is (may differ from where the person lives).
  country       text not null check (country ~ '^[A-Z]{2}$'),
  region        text not null default '' check (char_length(region) <= 80),
  city          text not null check (char_length(btrim(city)) between 1 and 80),
  area          text not null default '' check (char_length(area) <= 80),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.tailor_profiles enable row level security;
revoke all on public.tailor_profiles from anon, authenticated;
grant select on public.tailor_profiles to authenticated;
grant update (workshop_name, bio, specialties, country, region, city, area) on public.tailor_profiles to authenticated;
create policy tailor_profiles_select_own on public.tailor_profiles
  for select to authenticated using (profile_id = (select auth.uid()));
create policy tailor_profiles_update_own on public.tailor_profiles
  for update to authenticated using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));
create trigger tailor_profiles_touch_updated_at
  before update on public.tailor_profiles
  for each row execute function public.touch_updated_at();

-- 3. WhatsApp ownership checks (AD-16). Server only.
create table public.verification_challenges (
  id           uuid primary key default gen_random_uuid(),
  phone        text not null check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  purpose      text not null check (purpose in ('signup', 'reset', 'change')),
  code_hash    text not null,
  ip_hash      text,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  confirmed_at timestamptz,
  used_at      timestamptz
);
create index verification_challenges_phone_idx on public.verification_challenges (phone, created_at desc);
alter table public.verification_challenges enable row level security;
revoke all on public.verification_challenges from anon, authenticated;

-- 4. Sign-in lockout counters (SEC-10), keyed by a hash of the phone or of the IP. Server only.
create table public.login_guard (
  key          text primary key,
  failures     integer not null default 0,
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);
alter table public.login_guard enable row level security;
revoke all on public.login_guard from anon, authenticated;

-- 5. Adding a second role, only by the person themself, from Profile (AD-40).
create function public.add_tailor_role(
  p_workshop text, p_specialties text[], p_country text, p_region text, p_city text, p_area text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, region, city, area)
  values (uid, btrim(p_workshop), p_specialties, p_country, coalesce(p_region, ''), btrim(p_city), coalesce(p_area, ''));
  update public.profiles set is_tailor = true where id = uid;
  insert into public.audit_log (actor, action) values (uid, 'role_added_tailor');
end;
$$;

create function public.add_client_role(p_gender text) returns void
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  update public.profiles set is_client = true, gender_set = p_gender where id = uid;
  insert into public.audit_log (actor, action) values (uid, 'role_added_client');
end;
$$;

-- Marks the person as active (90-day inactivity sign-out, P3).
create function public.touch_last_seen() returns void
language sql security definer set search_path = ''
as $$ update public.profiles set last_seen_at = now() where id = auth.uid(); $$;

revoke all on function public.add_tailor_role(text, text[], text, text, text, text) from public;
revoke all on function public.add_client_role(text) from public;
revoke all on function public.touch_last_seen() from public;
grant execute on function public.add_tailor_role(text, text[], text, text, text, text) to authenticated;
grant execute on function public.add_client_role(text) to authenticated;
grant execute on function public.touch_last_seen() to authenticated;

-- 6. Sign-up: profile, workshop (tailors) and terms consent in one transaction (server key only).
create function public.create_account(
  p_id uuid, p_phone text, p_role text, p_name text,
  p_country text, p_region text, p_city text, p_area text,
  p_gender text, p_chat text, p_ui text,
  p_workshop text, p_specialties text[], p_terms_version text, p_phone_verified boolean
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles
    (id, phone, name, is_client, is_tailor, gender_set, country, region, city, area,
     chat_language, ui_language, last_role, phone_verified)
  values
    (p_id, p_phone, btrim(p_name), p_role = 'client', p_role = 'tailor',
     case when p_role = 'client' then p_gender end,
     p_country, coalesce(p_region, ''), btrim(p_city), case when p_role = 'tailor' then coalesce(p_area, '') else '' end,
     p_chat, p_ui, p_role, coalesce(p_phone_verified, false));
  if p_role = 'tailor' then
    insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, region, city, area)
    values (p_id, btrim(p_workshop), p_specialties, p_country, coalesce(p_region, ''), btrim(p_city), coalesce(p_area, ''));
  end if;
  insert into public.consents (profile_id, kind, version) values (p_id, 'terms_privacy', p_terms_version);
  insert into public.audit_log (actor, action, detail) values (p_id, 'signup', jsonb_build_object('role', p_role));
end;
$$;
revoke all on function public.create_account(uuid, text, text, text, text, text, text, text, text, text, text, text, text[], text, boolean) from public;
grant execute on function public.create_account(uuid, text, text, text, text, text, text, text, text, text, text, text, text[], text, boolean) to service_role;

-- 7. Daily job: sign out accounts inactive for `days` (server key only).
create function public.revoke_inactive_sessions(days integer) returns integer
language plpgsql security definer set search_path = ''
as $$
declare n integer;
begin
  with stale as (
    select id from public.profiles where last_seen_at < now() - make_interval(days => days)
  ), gone as (
    delete from auth.sessions s using stale where s.user_id = stale.id returning s.user_id
  )
  select count(distinct user_id) into n from gone;
  delete from auth.refresh_tokens r
    using public.profiles p
    where r.user_id = p.id::text and p.last_seen_at < now() - make_interval(days => days);
  return n;
end;
$$;
revoke all on function public.revoke_inactive_sessions(integer) from public;
grant execute on function public.revoke_inactive_sessions(integer) to service_role;
