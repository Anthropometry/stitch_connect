/**
 * Shared PGlite setup for database-rule tests (pattern from anthro-collect): small stand-ins for
 * what Supabase provides (roles, auth schema), then every real migration applied in order.
 * Runs in memory; no real data is touched.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'

const MIGRATIONS = join(import.meta.dirname, '..', 'migrations')

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  create role supabase_auth_admin nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null);
  create table auth.refresh_tokens (id bigserial primary key, user_id varchar(255), token text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  create publication supabase_realtime;
  -- Supabase's own default: every new table, view and function in public is granted to the API roles.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`

export async function createDb(): Promise<PGlite> {
  const pg = new PGlite()
  await pg.exec(SUPABASE_STUB)
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await pg.exec(readFileSync(join(MIGRATIONS, file), 'utf8'))
  }
  return pg
}

/** Run SQL as the database owner (like server code with the secret key). */
export const seed = (pg: PGlite, sql: string) => pg.exec(sql)

/** Run SQL as a signed-in user (role authenticated, auth.uid() = id) or as 'anon'. */
export async function runAs<T = Record<string, unknown>>(pg: PGlite, who: string, sql: string, params: unknown[] = []) {
  const role = who === 'anon' ? 'anon' : 'authenticated'
  await pg.exec(`set role ${role}`)
  await pg.query(`select set_config('request.jwt.claim.sub', $1, false)`, [who === 'anon' ? '' : who])
  try {
    return await pg.query<T>(sql, params)
  } finally {
    await pg.exec('reset role')
    await pg.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
