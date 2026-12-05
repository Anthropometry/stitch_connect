/**
 * M1 database rules: profiles' new columns, tailor profiles, WhatsApp checks, lockouts,
 * role functions and the inactivity job. Deny cases first.
 */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, runAs, seed } from './helpers'

const C = '00000000-0000-4000-8000-0000000000c1' // client
const T = '00000000-0000-4000-8000-0000000000a1' // tailor

let db: PGlite
const as = <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => runAs<R>(db, who, sql, params)

beforeEach(async () => {
  db = await createDb()
  await seed(
    db,
    `insert into auth.users (id) values ('${C}'), ('${T}');
     insert into public.profiles (id, phone, name, is_client, gender_set, country, city, last_role) values
       ('${C}', '+237690000001', 'Client', true, 'female', 'CM', 'Douala', 'client');
     insert into public.profiles (id, phone, name, is_tailor, country, city, last_role) values
       ('${T}', '+237690000002', 'Tailor', true, 'CM', 'Yaoundé', 'tailor');
     insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, city) values
       ('${T}', 'Atelier T', array['Bridal'], 'CM', 'Yaoundé');
     insert into public.verification_challenges (phone, purpose, code_hash, expires_at)
       values ('+237690000001', 'signup', 'x', now() + interval '10 minutes');
     insert into public.login_guard (key, failures) values ('k', 1);`,
  )
})

describe('server-only tables', () => {
  for (const table of ['verification_challenges', 'login_guard']) {
    it(`DENY: no app user can read or write ${table}`, async () => {
      await expect(as(C, `select * from public.${table}`)).rejects.toThrow(/permission denied/)
      await expect(as('anon', `select * from public.${table}`)).rejects.toThrow(/permission denied/)
      await expect(as(C, `delete from public.${table}`)).rejects.toThrow(/permission denied/)
    })
  }
})

describe('tailor_profiles', () => {
  it('DENY: a client cannot read a tailor profile yet (public browsing comes in M2)', async () => {
    const { rows } = await as(C, 'select * from public.tailor_profiles')
    expect(rows).toHaveLength(0)
  })

  it('DENY: anonymous visitors cannot read tailor profiles', async () => {
    await expect(as('anon', 'select * from public.tailor_profiles')).rejects.toThrow(/permission denied/)
  })

  it("DENY: a client cannot change a tailor's workshop", async () => {
    const res = await as(C, `update public.tailor_profiles set workshop_name = 'X' where profile_id = $1`, [T])
    expect(res.affectedRows).toBe(0)
  })

  it('DENY: users cannot create tailor profiles directly', async () => {
    await expect(
      as(C, `insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, city)
             values ('${C}', 'Mine', array['Bridal'], 'CM', 'Douala')`),
    ).rejects.toThrow(/permission denied/)
  })

  it('a tailor reads and edits their own workshop', async () => {
    const res = await as(T, `update public.tailor_profiles set bio = 'Hello', specialties = array['Bridal','Shirts'] where profile_id = $1`, [T])
    expect(res.affectedRows).toBe(1)
  })

  it('rejects specialties outside the list (no bags/accessories) or more than five', async () => {
    await expect(
      as(T, `update public.tailor_profiles set specialties = array['Bags and accessories'] where profile_id = $1`, [T]),
    ).rejects.toThrow(/check constraint/)
    await expect(
      as(T, `update public.tailor_profiles set specialties = array['Bridal','Shirts','Kente','Uniforms','Plus size','Church wear'] where profile_id = $1`, [T]),
    ).rejects.toThrow(/check constraint/)
  })
})

describe('profiles (M1 columns)', () => {
  it('a person updates their own place, chat language and measurement set', async () => {
    const res = await as(C, `update public.profiles set country='CM', region='Littoral', city='Douala', chat_language='fr', gender_set='male' where id = $1`, [C])
    expect(res.affectedRows).toBe(1)
  })

  it('DENY: switching to a role the account does not hold', async () => {
    await expect(as(C, `update public.profiles set last_role = 'tailor' where id = $1`, [C])).rejects.toThrow(/check constraint/)
  })

  it('DENY: marking one\'s own number as verified', async () => {
    await expect(as(C, 'update public.profiles set phone_verified = true where id = $1', [C])).rejects.toThrow(
      /permission denied/,
    )
  })

  it('DENY: changing roles or phone directly', async () => {
    await expect(as(C, 'update public.profiles set is_tailor = true where id = $1', [C])).rejects.toThrow(/permission denied/)
    await expect(as(C, 'update public.profiles set is_client = false where id = $1', [C])).rejects.toThrow(/permission denied/)
  })

  it('an account must keep at least one role, and a client needs a measurement set', async () => {
    await expect(seed(db, `update public.profiles set is_client = false where id = '${C}'`)).rejects.toThrow()
    await expect(seed(db, `update public.profiles set gender_set = null where id = '${C}'`)).rejects.toThrow()
  })
})

describe('adding a second role (AD-40)', () => {
  it('a client adds a tailor profile for themself', async () => {
    await as(C, `select public.add_tailor_role('Atelier C', array['Bridal'], 'CM', 'Littoral', 'Douala', 'Akwa')`)
    const p = await db.query<{ is_client: boolean; is_tailor: boolean }>('select is_client, is_tailor from public.profiles where id = $1', [C])
    expect(p.rows[0]).toEqual({ is_client: true, is_tailor: true })
    const tp = await db.query('select workshop_name from public.tailor_profiles where profile_id = $1', [C])
    expect(tp.rows).toEqual([{ workshop_name: 'Atelier C' }])
    const audit = await db.query(`select action from public.audit_log where actor = $1`, [C])
    expect(audit.rows).toEqual([{ action: 'role_added_tailor' }])
  })

  it('a tailor adds a client profile with a measurement set', async () => {
    await as(T, `select public.add_client_role('male')`)
    const p = await db.query('select is_client, gender_set from public.profiles where id = $1', [T])
    expect(p.rows[0]).toEqual({ is_client: true, gender_set: 'male' })
  })

  it('DENY: anonymous visitors cannot call the role functions', async () => {
    await expect(as('anon', `select public.add_client_role('male')`)).rejects.toThrow(/permission denied/)
  })

  it('invalid workshop details are refused', async () => {
    await expect(as(C, `select public.add_tailor_role('', array['Bridal'], 'CM', '', 'Douala', '')`)).rejects.toThrow()
  })
})

describe('create_account (sign-up, server only)', () => {
  const N = '00000000-0000-4000-8000-0000000000e1'
  const call = (role: string, gender: string | null, workshop: string, specialties: string) =>
    `select public.create_account('${N}', '+237690000009', '${role}', 'New Person', 'CM', 'Littoral', 'Douala', 'Akwa',
       ${gender ? `'${gender}'` : 'null'}, 'fr', 'fr', '${workshop}', ${specialties}, '0.1', false)`

  it('creates a tailor with workshop and terms consent in one go', async () => {
    await seed(db, `insert into auth.users (id) values ('${N}')`)
    await seed(db, call('tailor', null, 'Atelier N', `array['Bridal']`))
    const p = await db.query('select is_client, is_tailor, last_role, chat_language from public.profiles where id = $1', [N])
    expect(p.rows[0]).toEqual({ is_client: false, is_tailor: true, last_role: 'tailor', chat_language: 'fr' })
    const v = await db.query('select phone_verified from public.profiles where id = $1', [N])
    expect(v.rows[0]).toEqual({ phone_verified: false })
    const c = await db.query('select kind, version from public.consents where profile_id = $1', [N])
    expect(c.rows).toEqual([{ kind: 'terms_privacy', version: '0.1' }])
    const tp = await db.query('select workshop_name, city, area from public.tailor_profiles where profile_id = $1', [N])
    expect(tp.rows).toEqual([{ workshop_name: 'Atelier N', city: 'Douala', area: 'Akwa' }])
  })

  it('a bad workshop rolls back everything (no half-made account)', async () => {
    await seed(db, `insert into auth.users (id) values ('${N}')`)
    await expect(seed(db, call('tailor', null, '', `array['Bridal']`))).rejects.toThrow()
    const p = await db.query('select id from public.profiles where id = $1', [N])
    expect(p.rows).toHaveLength(0)
  })

  it('DENY: app users cannot call create_account', async () => {
    await expect(as(C, call('client', 'female', '', `array[]::text[]`))).rejects.toThrow(/permission denied/)
  })
})

describe('inactivity sign-out (P3)', () => {
  it('removes sessions of accounts inactive for 90 days, keeps active ones', async () => {
    await seed(
      db,
      `update public.profiles set last_seen_at = now() - interval '91 days' where id = '${C}';
       insert into auth.sessions (user_id) values ('${C}'), ('${T}');
       insert into auth.refresh_tokens (user_id, token) values ('${C}', 'a'), ('${T}', 'b');`,
    )
    await db.exec('set role service_role')
    const { rows } = await db.query<{ n: number }>('select public.revoke_inactive_sessions(90) as n')
    await db.exec('reset role')
    expect(rows[0].n).toBe(1)
    const s = await db.query<{ user_id: string }>('select user_id from auth.sessions')
    expect(s.rows.map((r) => r.user_id)).toEqual([T])
    const r = await db.query<{ user_id: string }>('select user_id from auth.refresh_tokens')
    expect(r.rows.map((x) => x.user_id)).toEqual([T])
  })

  it('DENY: app users cannot run the inactivity job', async () => {
    await expect(as(C, 'select public.revoke_inactive_sessions(0)')).rejects.toThrow(/permission denied/)
  })

  it('touch_last_seen updates only the caller', async () => {
    await seed(db, `update public.profiles set last_seen_at = now() - interval '5 days'`)
    await as(C, 'select public.touch_last_seen()')
    const { rows } = await db.query<{ id: string; fresh: boolean }>(
      `select id, last_seen_at > now() - interval '1 minute' as fresh from public.profiles order by id`,
    )
    expect(rows.find((r) => r.id === C)?.fresh).toBe(true)
    expect(rows.find((r) => r.id === T)?.fresh).toBe(false)
  })
})
