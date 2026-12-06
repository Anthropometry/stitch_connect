-- Security fix (found while building M2): Supabase grants EXECUTE on every new public function to
-- anon and authenticated by default. M1 revoked only from PUBLIC, so server-only functions
-- (create_account, revoke_inactive_sessions) were callable by app users and visitors.
-- Start from nothing, then grant back only what app users are meant to call.

revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.add_tailor_role(text, text[], text, text, text, text) to authenticated;
grant execute on function public.add_client_role(text) to authenticated;
grant execute on function public.touch_last_seen() to authenticated;

-- From now on, new tables and functions get no rights for app users until a migration grants them.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
