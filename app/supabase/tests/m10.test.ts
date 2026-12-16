/**
 * M10 measuring monitor (AD-57): only the Worker records attempts, only admins read the counts,
 * limits hold, and the alert fires at 30% of recent attempts and not again within 6 hours.
 */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, runAs, seed } from './helpers'

const C = '00000000-0000-4000-8000-0000000000c1' // client
const A = '00000000-0000-4000-8000-0000000000d1' // admin
let db: PGlite

const record = async (outcome: string, reason: string | null = null, who = C) => {
  await db.exec('set role service_role')
  try {
    const r = await db.query<{ alert: boolean; bad: number; total: number }>(
      `select * from public.record_measure_event($1, $2, $3, 'bodym-r4')`,
      [who, outcome, reason],
    )
    return r.rows[0]
  } finally {
    await db.exec('reset role')
  }
}
const measuring = async (who = A) => (await runAs<{ m: Record<string, unknown> }>(db, who, `select public.admin_measuring() as m`)).rows[0].m

beforeEach(async () => {
  db = await createDb()
  await seed(
    db,
    `insert into auth.users (id) values ('${C}'), ('${A}');
     insert into public.profiles (id, phone, name, is_client, gender_set, country, city, last_role) values
       ('${C}', '+237690000001', 'Client One', true, 'female', 'CM', 'Douala', 'client'),
       ('${A}', '+237690000009', 'Admin', true, 'female', 'CM', 'Douala', 'client');
     insert into public.admins (profile_id) values ('${A}');`,
  )
})

describe('DENY: who may write and read', () => {
  it('app users cannot record attempts or read the tables', async () => {
    for (const who of [C, A, 'anon']) {
      await expect(runAs(db, who, `select * from public.record_measure_event($1, 'refused', null, null)`, [C])).rejects.toThrow(/permission denied/)
      await expect(runAs(db, who, `select * from public.measure_events`)).rejects.toThrow(/permission denied/)
      await expect(runAs(db, who, `select * from public.measure_alerts`)).rejects.toThrow(/permission denied/)
      await expect(runAs(db, who, `select * from public.admin_ids()`)).rejects.toThrow(/permission denied/)
    }
  })
  it('only admins read the counts', async () => {
    await expect(measuring(C)).rejects.toThrow(/admins only/)
    await expect(runAs(db, 'anon', `select public.admin_measuring()`)).rejects.toThrow(/permission denied/)
  })
  it('refuses bad outcomes, reasons and a missing person', async () => {
    await expect(record('great')).rejects.toThrow(/bad outcome/)
    await expect(record('refused', 'two words')).rejects.toThrow(/bad reason/)
    await expect(record('refused', 'x'.repeat(41))).rejects.toThrow(/bad reason/)
    await expect(record('refused', null, null as unknown as string)).rejects.toThrow(/not signed in/)
  })
  it('stops the 61st attempt in an hour from one person', async () => {
    await db.exec(`insert into public.measure_events (user_id, outcome) select '${C}', 'measured' from generate_series(1, 60)`)
    await expect(record('measured')).rejects.toThrow(/too many/)
  })
})

describe('ALLOW: counts and the alert', () => {
  it('counts outcomes, reasons and hand corrections', async () => {
    await record('measured')
    await record('retake')
    await record('refused', 'bm.r.noPerson')
    await record('refused', 'bm.r.noPerson')
    await record('failed', 'memory')
    await db.exec(
      `insert into public.measurements (owner_id, set_kind, label, source, engine_id, engine_version, result, capture) values
         ('${C}', 'women', 'One', 'camera', 'bodym-r4', 'r4', '{}', '{"edited": ["waist", "hip"]}'),
         ('${C}', 'women', 'Two', 'camera', 'bodym-r4', 'r4', '{}', '{"edited": ["waist"]}'),
         ('${C}', 'women', 'Three', 'camera', 'bodym-r4', 'r4', '{}', '{"edited": []}')`,
    )
    const m = await measuring()
    expect(m).toMatchObject({ attempts: 5, measured: 1, retake: 1, refused: 2, failed: 1, recent_bad: 3, recent_total: 5, sets: 3, sets_corrected: 2 })
    expect(m.reasons).toEqual([
      { reason: 'bm.r.noPerson', count: 2 },
      { reason: 'memory', count: 1 },
    ])
    expect(m.corrected).toEqual([
      { code: 'waist', count: 2 },
      { code: 'hip', count: 1 },
    ])
  })
  it('no alert under 10 attempts, one at 30%, none again within 6 hours', async () => {
    for (let i = 0; i < 6; i++) expect((await record('refused', 'bm.r.noPerson')).alert).toBe(false)
    for (let i = 0; i < 3; i++) expect((await record('measured')).alert).toBe(false)
    const tenth = await record('measured')
    expect(tenth).toEqual({ alert: true, bad: 6, total: 10 })
    expect((await record('refused')).alert).toBe(false)
    const m = await measuring()
    expect((m.alerts as unknown[]).length).toBe(1)
  })
  it('no alert while refusals stay under 30%', async () => {
    for (let i = 0; i < 2; i++) await record('refused')
    for (let i = 0; i < 18; i++) expect((await record('measured')).alert).toBe(false)
  })
  it('admin_ids lists unsuspended admins for the Worker', async () => {
    await db.exec('set role service_role')
    const ids = (await db.query<{ admin_ids: string }>(`select * from public.admin_ids()`)).rows
    await db.exec('reset role')
    expect(ids.map((r) => r.admin_ids)).toEqual([A])
  })
})
