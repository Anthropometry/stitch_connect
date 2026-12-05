-- M0 core tables (docs/specs/features/M0-setup.md).
-- SEC-01: row-level security on every table, default deny. App users get only the column
-- rights listed below; everything else (creating profiles, writing consents and audit entries)
-- is done by server code in later milestones.

-- Profiles: one per signed-in person (id = Supabase Auth user id).
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  phone       text not null unique check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  name        text not null default '' check (char_length(name) <= 80),
  is_client   boolean not null default false,
  is_tailor   boolean not null default false,
  ui_language text not null default 'en' check (ui_language in ('en', 'fr')),
  unit        text not null default 'cm' check (unit in ('cm', 'in')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Consents: what each person accepted, with the version (AD-34, AD-36).
create table public.consents (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('terms_privacy', 'keep_photos')),
  version    text not null check (char_length(version) between 1 and 20),
  granted_at timestamptz not null default now()
);
create index consents_profile_id_idx on public.consents (profile_id);

-- Audit log: security events (SEC-80). Written by server code only; read by admins (M6).
create table public.audit_log (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  actor  uuid,
  action text not null check (char_length(action) between 1 and 60),
  detail jsonb not null default '{}'::jsonb
);

alter table public.profiles  enable row level security;
alter table public.consents  enable row level security;
alter table public.audit_log enable row level security;

-- Supabase grants broad rights on new public tables by default; start from nothing.
revoke all on public.profiles, public.consents, public.audit_log from anon, authenticated;

-- Profiles: a signed-in person reads and edits only their own row, and only these columns.
grant select on public.profiles to authenticated;
grant update (name, ui_language, unit) on public.profiles to authenticated;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));

create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Consents: a signed-in person reads only their own.
grant select on public.consents to authenticated;

create policy consents_select_own on public.consents
  for select to authenticated using (profile_id = (select auth.uid()));

-- audit_log: no rights for app users at all (no grants, no policies).

-- Keep updated_at current.
create function public.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();
