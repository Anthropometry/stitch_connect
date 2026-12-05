/**
 * Database-rule tests (T-SEC-01 starter). Every migration is applied to an in-memory PGlite
 * database. Deny cases come first: that is where security bugs hide.
 */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, runAs, seed } from './helpers'

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'

let db: PGlite
const as = <T = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => runAs<T>(db, who, sql, params)

beforeEach(async () => {
  db = await createDb()
  await seed(
    db,
    `insert into auth.users (id) values ('${A}'), ('${B}');
     insert into public.profiles (id, phone, name, is_client, gender_set) values
       ('${A}', '+237600000001', 'Client A', true, 'female'),
       ('${B}', '+237600000002', 'Client B', true, 'male');
     insert into public.consents (profile_id, kind, version) values
       ('${A}', 'terms_privacy', '0.1'), ('${B}', 'terms_privacy', '0.1');
     insert into public.audit_log (actor, action) values ('${A}', 'test')`,
  )
})

describe('every table is protected', () => {
  it('no table in public is without row-level security', async () => {
    const { rows } = await db.query<{ tablename: string }>(
      `select tablename from pg_tables where schemaname = 'public' and not rowsecurity`,
    )
    expect(rows).toEqual([])
  })
})

describe('profiles', () => {
  it('DENY: anonymous visitors cannot read profiles', async () => {
    await expect(as('anon', 'select * from public.profiles')).rejects.toThrow(/permission denied/)
  })

  it('a signed-in person sees only their own profile', async () => {
    const { rows } = await as<{ id: string }>(A, 'select id from public.profiles')
    expect(rows.map((r) => r.id)).toEqual([A])
  })

  it("DENY: A cannot read B's profile by id", async () => {
    const { rows } = await as(A, 'select id from public.profiles where id = $1', [B])
    expect(rows).toHaveLength(0)
  })

  it('A can change their own name, language and unit', async () => {
    const res = await as(A, `update public.profiles set name = 'New', ui_language = 'fr', unit = 'in' where id = $1`, [A])
    expect(res.affectedRows).toBe(1)
  })

  it("DENY: A cannot change B's profile (no rows touched)", async () => {
    const res = await as(A, `update public.profiles set name = 'Hacked' where id = $1`, [B])
    expect(res.affectedRows).toBe(0)
    const { rows } = await db.query<{ name: string }>('select name from public.profiles where id = $1', [B])
    expect(rows[0].name).toBe('Client B')
  })

  it('DENY: A cannot change their own phone number directly', async () => {
    await expect(as(A, `update public.profiles set phone = '+237600000009' where id = $1`, [A])).rejects.toThrow(
      /permission denied/,
    )
  })

  it('DENY: A cannot make themselves a tailor directly', async () => {
    await expect(as(A, 'update public.profiles set is_tailor = true where id = $1', [A])).rejects.toThrow(
      /permission denied/,
    )
  })

  it('DENY: signed-in users cannot create or delete profiles', async () => {
    await expect(
      as(A, `insert into public.profiles (id, phone) values ('${crypto.randomUUID()}', '+237600000003')`),
    ).rejects.toThrow(/permission denied/)
    await expect(as(A, 'delete from public.profiles where id = $1', [A])).rejects.toThrow(/permission denied/)
  })

  it('rejects invalid values even from server code', async () => {
    await expect(seed(db, `update public.profiles set ui_language = 'de' where id = '${A}'`)).rejects.toThrow()
    await expect(seed(db, `update public.profiles set phone = '0600000001' where id = '${A}'`)).rejects.toThrow()
  })

  it('updated_at moves forward on change', async () => {
    const before = await db.query<{ updated_at: Date }>('select updated_at from public.profiles where id = $1', [A])
    await new Promise((r) => setTimeout(r, 5))
    await as(A, `update public.profiles set name = 'Later' where id = $1`, [A])
    const after = await db.query<{ updated_at: Date }>('select updated_at from public.profiles where id = $1', [A])
    expect(after.rows[0].updated_at.getTime()).toBeGreaterThan(before.rows[0].updated_at.getTime())
  })
})

describe('consents', () => {
  it('a signed-in person sees only their own consents', async () => {
    const { rows } = await as<{ profile_id: string }>(A, 'select profile_id from public.consents')
    expect(rows.map((r) => r.profile_id)).toEqual([A])
  })

  it('DENY: users cannot write consents directly (server only)', async () => {
    await expect(
      as(A, `insert into public.consents (profile_id, kind, version) values ('${A}', 'keep_photos', '0.1')`),
    ).rejects.toThrow(/permission denied/)
  })

  it('DENY: anonymous visitors cannot read consents', async () => {
    await expect(as('anon', 'select * from public.consents')).rejects.toThrow(/permission denied/)
  })
})

describe('audit_log', () => {
  it('DENY: no app user can read or write the audit log', async () => {
    await expect(as(A, 'select * from public.audit_log')).rejects.toThrow(/permission denied/)
    await expect(as('anon', 'select * from public.audit_log')).rejects.toThrow(/permission denied/)
    await expect(as(A, `insert into public.audit_log (action) values ('x')`)).rejects.toThrow(/permission denied/)
  })
})
