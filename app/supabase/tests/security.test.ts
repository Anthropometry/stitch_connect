/** Security review 2026-12-11, Phase A: sign-in failures are counted in one step (finding 5). */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, runAs } from './helpers'

let db: PGlite
const NOW = '2026-12-12T10:00:00Z'
const fail = (key = 'k1') =>
  db.query<{ n: number }>(`select public.login_guard_fail($1, 5, 15, $2::timestamptz) as n`, [key, NOW]).then((r) => r.rows[0].n)
const row = (key = 'k1') =>
  db.query<{ failures: number; locked_until: string | null }>(`select failures, locked_until from public.login_guard where key = $1`, [key]).then((r) => r.rows[0])

beforeEach(async () => {
  db = await createDb()
})

describe('login_guard_fail', () => {
  it('DENY: signed-in users and visitors cannot call it', async () => {
    await expect(runAs(db, 'anon', `select public.login_guard_fail('x', 5, 15, now())`)).rejects.toThrow(/permission denied/)
    await expect(runAs(db, '00000000-0000-4000-8000-00000000000a', `select public.login_guard_fail('x', 5, 15, now())`)).rejects.toThrow(
      /permission denied/,
    )
  })

  it('DENY: bad input', async () => {
    await expect(db.query(`select public.login_guard_fail('', 5, 15, now())`)).rejects.toThrow(/bad input/)
    await expect(db.query(`select public.login_guard_fail('k', 0, 15, now())`)).rejects.toThrow(/bad input/)
  })

  it('counts every failure and returns the new count', async () => {
    const counts = await Promise.all([fail(), fail(), fail()])
    expect(counts.sort()).toEqual([1, 2, 3])
    expect((await row()).failures).toBe(3)
    expect((await row()).locked_until).toBeNull()
  })

  it('locks from the limit on, doubling, at most one day', async () => {
    for (let i = 0; i < 5; i++) await fail()
    const minutes = async () => (new Date((await row()).locked_until!).getTime() - new Date(NOW).getTime()) / 60000
    expect(await minutes()).toBe(15)
    await fail()
    expect(await minutes()).toBe(30)
    for (let i = 0; i < 40; i++) await fail()
    expect(await minutes()).toBe(1440)
  })

  it('keys are counted apart', async () => {
    await fail('a')
    await fail('a')
    await fail('b')
    expect((await row('a')).failures).toBe(2)
    expect((await row('b')).failures).toBe(1)
  })
})

describe('Download my data: no other person\'s phone number (finding 8)', () => {
  it('a tailor\'s export lists walk-in clients by name, without their numbers', async () => {
    const T = '00000000-0000-4000-8000-0000000000c1'
    await db.exec(
      `insert into auth.users (id) values ('${T}');
       insert into public.profiles (id, phone, name, is_tailor) values ('${T}', '+237600000099', 'Tailor', true);
       insert into public.walk_in_clients (tailor_id, name, phone, gender_set, minor, consent_version)
       values ('${T}', 'Walk-in Ama', '+233200000001', 'female', false, '0.1')`,
    )
    const d = (await db.query<{ d: { walk_in_clients: Record<string, unknown>[] } }>(`select public.export_user_data($1) as d`, [T])).rows[0].d
    expect(d.walk_in_clients).toHaveLength(1)
    expect(d.walk_in_clients[0].name).toBe('Walk-in Ama')
    expect(d.walk_in_clients[0]).not.toHaveProperty('phone')
    expect(JSON.stringify(d)).not.toContain('+233200000001')
  })
})

describe('research photo file names (unique per upload)', () => {
  const ok = (key: string) =>
    db.query(`select $1 ~ (select substring(pg_get_constraintdef(oid) from '''(.*)''') from pg_constraint where conname = 'research_photos_key_check') as ok`, [key])
      .then((r) => (r.rows[0] as { ok: boolean }).ok)
  const SET = '00000000-0000-4000-8000-0000000000aa'

  it('accepts the new name the Worker makes and the old one', async () => {
    expect(await ok(`research/${SET}/front-0123456789abcdef.jpg`)).toBe(true)
    expect(await ok(`research/${SET}/side.jpg`)).toBe(true)
  })

  it('DENY: other shapes', async () => {
    expect(await ok(`research/${SET}/front-0123.jpg`)).toBe(false)
    expect(await ok(`research/${SET}/top-0123456789abcdef.jpg`)).toBe(false)
    expect(await ok(`research/${SET}/front-0123456789abcdef.png`)).toBe(false)
  })
})

describe('suspension blocks every way in, and keeps the data (finding 3)', () => {
  const S = '00000000-0000-4000-8000-0000000000d1'
  const O = '00000000-0000-4000-8000-0000000000d2'
  beforeEach(async () => {
    await db.exec(
      `insert into auth.users (id) values ('${S}'), ('${O}');
       insert into public.profiles (id, phone, name, is_client, gender_set) values
         ('${S}', '+237600000071', 'Suspended', true, 'female'), ('${O}', '+237600000072', 'Other', true, 'male');
       insert into public.consents (profile_id, kind, version) values ('${S}', 'terms_privacy', '0.1'), ('${O}', 'terms_privacy', '0.1')`,
    )
  })
  const suspend = (on: boolean) =>
    db.query(`update public.profiles set suspended_at = ${on ? 'now()' : 'null'} where id = $1`, [S])
  const ownConsents = (who: string) => runAs(db, who, `select * from public.consents`).then((r) => r.rows.length)

  it('every table with row rules has the active-account rule', async () => {
    const { rows } = await db.query<{ tablename: string }>(
      `select t.tablename from pg_tables t where t.schemaname = 'public' and t.rowsecurity
         and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename
                         and p.policyname = 'active_account_only' and p.permissive = 'RESTRICTIVE')`,
    )
    expect(rows).toEqual([])
  })

  it('DENY: a suspended person reads nothing, even their own rows; others are not affected', async () => {
    expect(await ownConsents(S)).toBe(1)
    await suspend(true)
    expect(await ownConsents(S)).toBe(0)
    expect(await ownConsents(O)).toBe(1)
  })

  it('DENY: the before-request check refuses a suspended person', async () => {
    await suspend(true)
    await expect(runAs(db, S, `select public.check_request()`)).rejects.toThrow(/account suspended/)
    await runAs(db, O, `select public.check_request()`)
    await runAs(db, 'anon', `select public.check_request()`)
  })

  it('lifting the suspension gives everything back: nothing was deleted', async () => {
    await suspend(true)
    await suspend(false)
    expect(await ownConsents(S)).toBe(1)
    await runAs(db, S, `select public.check_request()`)
  })
})

describe('public images only while in use (owner, 2026-12-12)', () => {
  const OWNER = '00000000-0000-4000-8000-0000000000e1'
  const KEY = 'a'.repeat(32) + '.jpg'
  const live = async () => {
    await db.exec('set role service_role')
    try {
      return (await db.query<{ ok: boolean }>('select public.public_file_live($1) as ok', [KEY])).rows[0].ok
    } finally {
      await db.exec('reset role')
    }
  }
  beforeEach(async () => {
    await db.exec(
      `insert into auth.users (id) values ('${OWNER}');
       insert into public.profiles (id, phone, name, is_client, gender_set) values ('${OWNER}', '+237600000081', 'Owner', true, 'female');
       insert into public.files (key, owner_id, mime, size, bucket) values ('${KEY}', '${OWNER}', 'image/jpeg', 10, 'sc-public')`,
    )
  })

  it('only attached, not removed, owner not suspended', async () => {
    expect(await live()).toBe(false)
    await db.exec(`update public.files set attached = true where key = '${KEY}'`)
    expect(await live()).toBe(true)
    await db.exec(`update public.profiles set suspended_at = now() where id = '${OWNER}'`)
    expect(await live()).toBe(false)
    await db.exec(`update public.profiles set suspended_at = null where id = '${OWNER}'`)
    await db.exec(`update public.files set delete_after = now() where key = '${KEY}'`)
    expect(await live()).toBe(false)
  })

  it('DENY: the public and signed-in people cannot call it', async () => {
    await expect(runAs(db, 'anon', `select public.public_file_live('${KEY}')`)).rejects.toThrow(/permission denied/)
    await expect(runAs(db, OWNER, `select public.public_file_live('${KEY}')`)).rejects.toThrow(/permission denied/)
  })
})
