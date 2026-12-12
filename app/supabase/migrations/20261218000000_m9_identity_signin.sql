-- M9: sign in with Google or email (AD-53, spec M9-email-google-signin.md).
--
-- Two kinds of account from now on:
-- - phone accounts (as before): `phone` is the sign-in number (unique), PIN through the Worker;
-- - identity accounts (Google or email code): `email` is proven by Supabase Auth, `phone` is null,
--   and the number the person typed is kept in `contact_phone`: NOT verified, NOT unique, never used
--   to sign in and never used to link walk-in records or invites (R3). Every function that matches or
--   shows a person by `profiles.phone` therefore never sees it (null never matches).

alter table public.profiles alter column phone drop not null;

alter table public.profiles
  add column email text check (email = lower(btrim(email)) and char_length(email) between 3 and 254 and email like '%_@_%'),
  add column contact_phone text check (contact_phone ~ '^\+[1-9][0-9]{6,14}$');

create unique index profiles_email_key on public.profiles (email) where email is not null;

-- Each account is exactly one kind.
alter table public.profiles add constraint profiles_one_kind check (
  (phone is not null and email is null and contact_phone is null)
  or (phone is null and email is not null and contact_phone is not null)
);

-- Sign-up of an identity account: profile, workshop (tailors) and terms consent in one transaction.
-- Server key only: the Worker calls it after checking the session, the proven email and the input.
create function public.create_identity_account(
  p_id uuid, p_email text, p_contact_phone text, p_role text, p_name text,
  p_country text, p_region text, p_city text, p_area text,
  p_gender text, p_chat text, p_ui text,
  p_workshop text, p_specialties text[], p_terms_version text
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles
    (id, phone, email, contact_phone, name, is_client, is_tailor, gender_set, country, region, city, area,
     chat_language, ui_language, last_role, phone_verified)
  values
    (p_id, null, lower(btrim(p_email)), p_contact_phone, btrim(p_name), p_role = 'client', p_role = 'tailor',
     case when p_role = 'client' then p_gender end,
     p_country, coalesce(p_region, ''), btrim(p_city), case when p_role = 'tailor' then coalesce(p_area, '') else '' end,
     p_chat, p_ui, p_role, false);
  if p_role = 'tailor' then
    insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, region, city, area)
    values (p_id, btrim(p_workshop), p_specialties, p_country, coalesce(p_region, ''), btrim(p_city), coalesce(p_area, ''));
  end if;
  insert into public.consents (profile_id, kind, version) values (p_id, 'terms_privacy', p_terms_version);
  insert into public.audit_log (actor, action, detail) values (p_id, 'signup', jsonb_build_object('role', p_role, 'with', 'identity'));
end;
$$;
revoke all on function public.create_identity_account(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text[], text) from public, anon, authenticated;
grant execute on function public.create_identity_account(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text[], text) to service_role;

-- A suspended person cannot get a session (R8). Phone accounts are already refused by the Worker,
-- which shows the reason and the appeal; Google and email sign-in go straight to Supabase Auth, so
-- this Auth hook (Custom Access Token) refuses them there, at sign-in and at every token refresh.
-- The owner turns it on in the Supabase dashboard (SETUP.md §14).
create function public.custom_access_token_hook(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid uuid := (event ->> 'user_id')::uuid;
begin
  if exists (select 1 from public.profiles p where p.id = uid and p.suspended_at is not null and p.phone is null) then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'suspended'));
  end if;
  return event;
end;
$$;
revoke all on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
grant usage on schema public to supabase_auth_admin;
