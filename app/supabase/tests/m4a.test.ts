/**
 * M4a database rules: measurement sets, sharing and un-sharing (T-F-18, T-SEC-01, T-SEC-05).
 * Deny cases first.
 */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { CODES } from '../../src/lib/measureCatalogue'
import { createDb, runAs, seed } from './helpers'

const C = '00000000-0000-4000-8000-0000000000c1' // client, women's set
const C2 = '00000000-0000-4000-8000-0000000000c2' // another client, men's set
const T = '00000000-0000-4000-8000-0000000000a1' // tailor
const T2 = '00000000-0000-4000-8000-0000000000a2' // another tailor
const F = '00000000-0000-4000-8000-0000000000f1' // C's private PDF
const FX = '00000000-0000-4000-8000-0000000000f2' // C2's private PDF
const FP = '00000000-0000-4000-8000-0000000000f3' // C's public image

let db: PGlite
const as = <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => runAs<R>(db, who, sql, params)
const save = async (who: string, o: { id?: string | null; label?: string; height?: number | null; values?: object; notes?: string; file?: string | null } = {}) =>
  (
    await as<{ id: string }>(who, 'select public.save_measurement($1, $2, $3, $4, $5, $6) as id', [
      o.id ?? null,
      o.label ?? 'My sizes',
      o.height === undefined ? 165 : o.height,
      JSON.stringify(o.values ?? { waist_girth: 76.04, hip_girth: 100 }),
      o.notes ?? '',
      o.file ?? null,
    ])
  ).rows[0].id
const start = async (client: string, tailor: string) =>
  (await as<{ id: string }>(client, `select public.start_conversation('${tailor}') as id`)).rows[0].id
const sendSet = async (who: string, conv: string, m: string) =>
  (await as<{ id: string }>(who, 'select public.send_measurement($1, $2) as id', [conv, m])).rows[0].id
const visible = async (who: string, m: string) => (await as(who, 'select id from public.measurements where id = $1', [m])).rows.length
const fileFor = async (user: string, m: string) => (await db.query(`select * from public.measurement_file('${user}', '${m}')`)).rows

beforeEach(async () => {
  db = await createDb()
  await seed(
    db,
    `insert into auth.users (id) values ('${C}'), ('${C2}'), ('${T}'), ('${T2}');
     insert into public.profiles (id, phone, name, is_client, gender_set, country, city, chat_language, ui_language, last_role) values
       ('${C}', '+237690000001', 'Client One', true, 'female', 'CM', 'Douala', 'en', 'en', 'client'),
       ('${C2}', '+237690000003', 'Client Two', true, 'male', 'CM', 'Douala', 'fr', 'fr', 'client');
     insert into public.profiles (id, phone, name, is_tailor, country, city, chat_language, ui_language, last_role) values
       ('${T}', '+237690000002', 'Amina', true, 'CM', 'Yaoundé', 'fr', 'fr', 'tailor'),
       ('${T2}', '+237690000004', 'Paul', true, 'CM', 'Yaoundé', 'fr', 'fr', 'tailor');
     insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, city) values
       ('${T}', 'Atelier Éclat', array['Bridal'], 'CM', 'Yaoundé'),
       ('${T2}', 'Chez Paul', array['Bridal'], 'CM', 'Yaoundé');
     insert into public.files (id, bucket, key, owner_id, mime, size) values
       ('${F}', 'sc-private', '${'a'.repeat(32)}.pdf', '${C}', 'application/pdf', 1000),
       ('${FX}', 'sc-private', '${'b'.repeat(32)}.pdf', '${C2}', 'application/pdf', 1000),
       ('${FP}', 'sc-public', '${'c'.repeat(32)}.jpg', '${C}', 'image/jpeg', 1000);`,
  )
})

describe('catalogue', () => {
  it('the database list equals the app catalogue (codes, sets, ranges, order)', async () => {
    const rows = (await db.query<{ code: string; women: boolean; men: boolean; min_cm: string; max_cm: string }>(
      'select code, women, men, min_cm, max_cm from public.measurement_codes order by sort',
    )).rows
    expect(rows.map((r) => ({ code: r.code, women: r.women, men: r.men, min: Number(r.min_cm), max: Number(r.max_cm) }))).toEqual(
      CODES.map(({ code, women, men, min, max }) => ({ code, women, men, min, max })),
    )
  })
})

describe('DENY: sets', () => {
  it('nobody else reads a set: visitors, other clients, tailors without a share', async () => {
    const m = await save(C)
    await expect(as('anon', 'select * from public.measurements')).rejects.toThrow(/permission denied/)
    expect(await visible(C2, m)).toBe(0)
    expect(await visible(T, m)).toBe(0)
    expect(await fileFor(T, m)).toHaveLength(0)
  })

  it('no direct writes, and the catalogue table is closed', async () => {
    const m = await save(C)
    await expect(as(C, `insert into public.measurements (owner_id, set_kind, label, source) values ('${C}', 'women', 'x', 'typed')`)).rejects.toThrow(/permission denied/)
    await expect(as(C, `update public.measurements set label = 'x' where id = '${m}'`)).rejects.toThrow(/permission denied/)
    await expect(as(C, `delete from public.measurements where id = '${m}'`)).rejects.toThrow(/permission denied/)
    await expect(as(C, `insert into public.measurement_shares (measurement_id, tailor_id) values ('${m}', '${T}')`)).rejects.toThrow(/permission denied/)
    await expect(as(C, 'select * from public.measurement_codes')).rejects.toThrow(/permission denied/)
    await expect(as(C, `select public.clean_values('women', '{}')`)).rejects.toThrow(/permission denied/)
    await expect(as(C, `select * from public.measurement_file('${C}', '${m}')`)).rejects.toThrow(/permission denied/)
  })

  it('only clients save sets; values must be known for the set, numbers, in range', async () => {
    await expect(save(T)).rejects.toThrow(/clients only/)
    await expect(save('anon')).rejects.toThrow(/permission denied/)
    await expect(save(C, { values: { belly_girth: 80 } })).rejects.toThrow(/unknown measurement/)
    await expect(save(C, { values: { chest_girth: 90 } })).rejects.toThrow(/unknown measurement/) // women's set
    await expect(save(C2, { values: { bust_girth: 90 } })).rejects.toThrow(/unknown measurement/) // men's set
    await expect(save(C, { values: { waist_girth: '76' } })).rejects.toThrow(/bad values/)
    await expect(save(C, { values: { waist_girth: 760 } })).rejects.toThrow(/out of range/)
    await expect(save(C, { height: 16.5 })).rejects.toThrow(/out of range/)
    await expect(save(C, { values: {}, height: null })).rejects.toThrow(/no values/)
    await expect(save(C, { label: '' })).rejects.toThrow(/check/)
  })

  it('an upload needs the caller\'s own unused private PDF or photo', async () => {
    await expect(save(C, { file: FX, values: {} })).rejects.toThrow(/file not available/)
    await expect(save(C, { file: FP, values: {} })).rejects.toThrow(/file not available/)
    await save(C, { file: F, values: {} })
    await expect(save(C, { file: F, values: {} })).rejects.toThrow(/file not available/) // already used
  })

  it('nobody edits or deletes someone else\'s set; a file cannot be swapped in', async () => {
    const m = await save(C)
    await expect(save(C2, { id: m, values: { waist_girth: 80 } })).rejects.toThrow(/cannot edit/)
    await expect(save(C, { id: m, file: F })).rejects.toThrow(/cannot edit/)
    await expect(as(C2, `select public.delete_measurement('${m}')`)).rejects.toThrow(/cannot delete/)
    await expect(as(T, `select public.delete_measurement('${m}')`)).rejects.toThrow(/cannot delete/)
  })

  it('at most 50 sets per person', async () => {
    for (let i = 0; i < 50; i++) await save(C)
    await expect(save(C)).rejects.toThrow(/too many sets/)
  })
})

describe('DENY: sharing', () => {
  it('only the owner sends a set, only in their own client conversation', async () => {
    const conv = await start(C, T)
    const conv2 = await start(C2, T)
    const m = await save(C)
    await expect(sendSet(C2, conv2, m)).rejects.toThrow(/not your measurements/)
    await expect(sendSet(C, conv2, m)).rejects.toThrow(/not your conversation/)
    await expect(sendSet(T, conv, m)).rejects.toThrow(/not your conversation/)
    await expect(
      as(C, `select public.send_message('${conv}', 'measurement', '', null, null, null, null)`),
    ).rejects.toThrow(/bad kind/)
  })

  it('stop sharing ends the tailor\'s access at once, file included (T-SEC-05)', async () => {
    const conv = await start(C, T)
    const m = await save(C, { file: F, values: { waist_girth: 76 } })
    await sendSet(C, conv, m)
    expect(await visible(T, m)).toBe(1)
    expect(await fileFor(T, m)).toHaveLength(1)
    await expect(as(T, `select public.stop_sharing('${m}', '${T}')`)).rejects.toThrow(/not your measurements/)
    await as(C, `select public.stop_sharing('${m}', '${T}')`)
    expect(await visible(T, m)).toBe(0)
    expect(await fileFor(T, m)).toHaveLength(0)
    expect(await fileFor(T2, m)).toHaveLength(0)
  })

  it('deleting the message for everyone also withdraws the set', async () => {
    const conv = await start(C, T)
    const m = await save(C)
    const msg = await sendSet(C, conv, m)
    await as(C, `select public.delete_message('${msg}')`)
    expect(await visible(T, m)).toBe(0)
  })

  it('a tailor\'s seen marker only moves for an active share of their own', async () => {
    const conv = await start(C, T)
    const m = await save(C)
    await sendSet(C, conv, m)
    await save(C, { id: m, values: { waist_girth: 80, hip_girth: 100 } })
    await as(T2, `select public.seen_measurement('${m}')`)
    await as(C, `select public.seen_measurement('${m}')`)
    const seen = (await db.query<{ seen_values: Record<string, number> }>(`select seen_values from public.measurement_shares`)).rows[0]
    expect(seen.seen_values).toEqual({ waist_girth: 76, hip_girth: 100 })
  })
})

describe('sets and sharing', () => {
  it('saves a typed set rounded to 0.1 cm, with the set from the profile', async () => {
    const m = await save(C, { values: { waist_girth: 76.04, bust_girth: 92.26 } })
    const row = (await as<{ set_kind: string; source: string; values: object; height_cm: string }>(
      C,
      'select set_kind, source, "values", height_cm from public.measurements where id = $1',
      [m],
    )).rows[0]
    expect(row).toMatchObject({ set_kind: 'women', source: 'typed', values: { waist_girth: 76, bust_girth: 92.3 } })
    expect(Number(row.height_cm)).toBe(165)
    const m2 = await save(C2, { values: { chest_girth: 100 } })
    expect((await as<{ set_kind: string }>(C2, 'select set_kind from public.measurements where id = $1', [m2])).rows[0].set_kind).toBe('men')
  })

  it('an upload marks its file used and is readable by its owner', async () => {
    const m = await save(C, { file: F, values: {}, height: null })
    expect((await db.query<{ attached: boolean }>(`select attached from public.files where id = '${F}'`)).rows[0].attached).toBe(true)
    expect(await fileFor(C, m)).toMatchObject([{ mime: 'application/pdf', name: 'My sizes' }])
  })

  it('sending shares the set and adds a card; the tailor sees edits marked against what they last opened', async () => {
    const conv = await start(C, T)
    const m = await save(C)
    const msg = await sendSet(C, conv, m)
    expect((await as(T, 'select kind, measurement_id from public.messages where id = $1', [msg])).rows).toEqual([{ kind: 'measurement', measurement_id: m }])
    expect(await visible(T, m)).toBe(1)
    expect(await visible(T2, m)).toBe(0)

    await save(C, { id: m, values: { waist_girth: 80, hip_girth: 100 } })
    const share = async () =>
      (await as<{ seen_values: object }>(T, 'select seen_values from public.measurement_shares where measurement_id = $1', [m])).rows[0]
    expect((await share()).seen_values).toEqual({ waist_girth: 76, hip_girth: 100 })
    await as(T, `select public.seen_measurement('${m}')`)
    expect((await share()).seen_values).toEqual({ waist_girth: 80, hip_girth: 100 })
  })

  it('sending again after stopping reopens the share', async () => {
    const conv = await start(C, T)
    const m = await save(C)
    await sendSet(C, conv, m)
    await as(C, `select public.stop_sharing('${m}', '${T}')`)
    expect(await visible(T, m)).toBe(0)
    await sendSet(C, conv, m)
    expect(await visible(T, m)).toBe(1)
  })

  it('deleting a set empties its chat cards and queues its file for removal', async () => {
    const conv = await start(C, T)
    const m = await save(C, { file: F, values: {} })
    const msg = await sendSet(C, conv, m)
    await as(C, `select public.delete_measurement('${m}')`)
    expect((await db.query(`select measurement_id from public.messages where id = '${msg}'`)).rows).toEqual([{ measurement_id: null }])
    expect((await db.query(`select id from public.files_to_delete(10)`)).rows).toEqual([{ id: F }])
  })

  it('sets, shares and their files go with the account', async () => {
    const conv = await start(C, T)
    const m = await save(C, { file: F, values: {} })
    await sendSet(C, conv, m)
    await seed(db, `delete from auth.users where id = '${C}'`)
    expect((await db.query('select 1 from public.measurements')).rows).toHaveLength(0)
    expect((await db.query('select 1 from public.measurement_shares')).rows).toHaveLength(0)
    expect((await db.query(`select id from public.files_to_delete(10)`)).rows.map((r) => (r as { id: string }).id)).toContain(F)
  })
})
