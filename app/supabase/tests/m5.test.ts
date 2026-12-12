/**
 * M5 camera (docs/specs/features/M5-camera.md §2.1): camera sets with their anthro-output/1 result,
 * saved by the client or by their tailor, never for a minor walk-in; face-hidden photos kept only with
 * the agreement and only through the Worker. Deny cases first.
 */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, runAs, seed } from './helpers'

const C = '00000000-0000-4000-8000-0000000000c1' // client (writes to T)
const C2 = '00000000-0000-4000-8000-0000000000c2' // client with no tailor
const T = '00000000-0000-4000-8000-0000000000a1' // tailor
const T2 = '00000000-0000-4000-8000-0000000000a2' // another tailor

let db: PGlite
const as = <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => runAs<R>(db, who, sql, params)
const one = async <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => (await as<R>(who, sql, params)).rows[0]

const RESULT = { schema: 'anthro-output/1', model_version: 'estimate-v0/1.0.0', measurements: { waist_girth: { value_cm: 70 } } }
type Save = {
  client?: string | null
  walkIn?: string | null
  height?: number | null
  weight?: number | null
  values?: object
  engine?: string
  result?: object | null
  capture?: object | null
  keep?: string | null
  label?: string
}
const save = async (who: string, o: Save = {}) =>
  (
    await one<{ id: string }>(who, 'select public.save_camera_measurement($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) as id', [
      o.client ?? null,
      o.walkIn ?? null,
      o.label ?? 'Camera',
      o.height === undefined ? 170 : o.height,
      o.weight ?? null,
      JSON.stringify(o.values ?? { waist_girth: 70, hip_girth: 98 }),
      o.engine ?? 'estimate-v0',
      '1.0.0',
      o.result === null ? null : JSON.stringify(o.result ?? RESULT),
      o.capture === undefined ? JSON.stringify({ height_kind: 'measured', tilt: { front: { pitch: 2, roll: 1 } } }) : o.capture && JSON.stringify(o.capture),
      o.keep ?? null,
    ])
  ).id
const walkIn = async (minor = false) =>
  (
    await one<{ id: string }>(T, 'select public.add_walk_in($1, $2, $3, $4, $5, $6, $7) as id', [
      'Walk In',
      null,
      'female',
      minor,
      minor ? 'Parent' : null,
      minor ? '+237690000099' : null,
      '0.1',
    ])
  ).id
const svc = async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
  await db.exec('set role service_role')
  try {
    return (await db.query<R>(sql, params)).rows
  } finally {
    await db.exec('reset role')
  }
}
const allowed = async (user: string, m: string, view = 'front') =>
  (await svc<{ ok: boolean }>('select public.research_photo_allowed($1, $2, $3) as ok', [user, m, view]))[0].ok
const addPhoto = (user: string, m: string, view = 'front') =>
  svc('select public.add_research_photo($1, $2, $3, $4, 1000, 1)', [user, m, view, `research/${m}/${view}-0123456789abcdef.jpg`])

beforeEach(async () => {
  db = await createDb()
  await seed(
    db,
    `insert into auth.users (id) values ('${C}'), ('${C2}'), ('${T}'), ('${T2}');
     insert into public.profiles (id, phone, name, is_client, gender_set, country, city, chat_language, ui_language, last_role) values
       ('${C}', '+237690000001', 'Client One', true, 'female', 'CM', 'Douala', 'en', 'en', 'client'),
       ('${C2}', '+237690000003', 'Client Two', true, 'male', 'CM', 'Douala', 'en', 'en', 'client');
     insert into public.profiles (id, phone, name, is_tailor, country, city, chat_language, ui_language, last_role) values
       ('${T}', '+237690000002', 'Amina', true, 'CM', 'Yaoundé', 'fr', 'fr', 'tailor'),
       ('${T2}', '+237690000004', 'Paul', true, 'CM', 'Yaoundé', 'fr', 'fr', 'tailor');
     insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, city) values
       ('${T}', 'Atelier Éclat', array['Bridal'], 'CM', 'Yaoundé'),
       ('${T2}', 'Chez Paul', array['Bridal'], 'CM', 'Yaoundé');`,
  )
  await as(C, `select public.start_conversation('${T}')`)
})

describe('DENY: saving camera sets', () => {
  it('visitors cannot save; a tailor cannot save for someone who is not their client', async () => {
    await expect(save('anon')).rejects.toThrow(/permission denied/)
    await expect(save(T, { client: C2 })).rejects.toThrow(/not your client/)
    const w = await walkIn()
    await expect(save(T2, { walkIn: w })).rejects.toThrow(/not your client/)
    await expect(save(T, { client: C, walkIn: w })).rejects.toThrow(/bad client/)
    // A tailor has no camera sets of their own; a client cannot act as a tailor.
    await expect(save(T)).rejects.toThrow(/clients only/)
    await expect(save(C2, { client: C })).rejects.toThrow(/tailors only/)
  })

  it('the camera is refused for a minor walk-in (adults only)', async () => {
    const w = await walkIn(true)
    await expect(save(T, { walkIn: w })).rejects.toThrow(/adults only/)
  })

  it('heights, weights and values outside the limits are refused (T-BM-05)', async () => {
    for (const height of [99, 231, null]) await expect(save(C, { height })).rejects.toThrow(/out of range/)
    for (const weight of [19, 251]) await expect(save(C, { weight })).rejects.toThrow(/out of range/)
    await expect(save(C, { values: { waist_girth: 500 } })).rejects.toThrow(/out of range/)
    await expect(save(C, { values: { chest_girth: 90 } })).rejects.toThrow(/unknown measurement/)
    await expect(save(C, { values: {} })).rejects.toThrow(/no values/)
  })

  it('a result that is not anthro-output/1, an unknown engine or an oversized result is refused (T-BM-01)', async () => {
    await expect(save(C, { result: { ...RESULT, schema: 'anthro-output/2' } })).rejects.toThrow(/bad result/)
    await expect(save(C, { result: { schema: 'anthro-output/1' } })).rejects.toThrow(/bad result/)
    await expect(save(C, { result: null })).rejects.toThrow(/bad result/)
    await expect(save(C, { engine: 'other' })).rejects.toThrow(/bad result/)
    await expect(save(C, { result: { ...RESULT, pad: 'x'.repeat(40000) } })).rejects.toThrow(/bad result/)
    await expect(save(C, { capture: { pad: 'x'.repeat(5000) } })).rejects.toThrow(/bad result/)
    await expect(save(C, { keep: 'x'.repeat(21) })).rejects.toThrow(/bad result/)
  })

  it('a camera set cannot be edited afterwards, and other sources cannot carry a result', async () => {
    const m = await save(C)
    await expect(as(C, 'select public.save_measurement($1, $2, null, $3, $4, null)', [m, 'X', '{"waist_girth": 71}', ''])).rejects.toThrow(/cannot edit/)
    await expect(seed(db, `update public.measurements set result = '{}' where source <> 'camera'`)).resolves.toBeDefined()
    await expect(
      seed(db, `insert into public.measurements (owner_id, set_kind, label, source, result) values ('${C}', 'women', 'X', 'typed', '{}')`),
    ).rejects.toThrow(/measurements_camera_result/)
  })
})

describe('DENY: research photos', () => {
  it('no app user can read the table or call the Worker-only functions', async () => {
    const m = await save(C, { keep: '0.1' })
    await addPhoto(C, m)
    for (const who of [C, T, 'anon']) {
      await expect(as(who, 'select * from public.research_photos')).rejects.toThrow(/permission denied/)
      await expect(as(who, 'select public.research_photo_allowed($1, $2, $3)', [C, m, 'front'])).rejects.toThrow(/permission denied/)
      await expect(as(who, `select public.add_research_photo($1, $2, 'side', 'research/${m}/side.jpg', 1, 0)`, [C, m])).rejects.toThrow(
        /permission denied/,
      )
      await expect(as(who, 'select * from public.research_photos_to_delete(10)')).rejects.toThrow(/permission denied/)
      await expect(as(who, 'select public.forget_research_photos($1)', [[]])).rejects.toThrow(/permission denied/)
    }
  })

  it('photos are refused without the agreement, for someone else’s set, twice for a view, or for another source', async () => {
    const no = await save(C)
    expect(await allowed(C, no)).toBe(false)
    await expect(addPhoto(C, no)).rejects.toThrow(/not allowed/)
    const yes = await save(C, { keep: '0.1' })
    expect(await allowed(T, yes)).toBe(false)
    expect(await allowed(C, yes, 'top')).toBe(false)
    await addPhoto(C, yes)
    expect(await allowed(C, yes)).toBe(false)
    await expect(addPhoto(C, yes)).rejects.toThrow(/not allowed/)
    // Only right after saving.
    await seed(db, `update public.measurements set created_at = now() - interval '2 days' where id = '${yes}'`)
    expect(await allowed(C, yes, 'side')).toBe(false)
  })
})

describe('camera sets', () => {
  it('a client saves their own set: source camera, engine, result, capture, agreement', async () => {
    const m = await save(C, { keep: '0.1', weight: 62.25 })
    const r = (await as(C, 'select * from public.measurements where id = $1', [m])).rows[0]
    expect(r).toMatchObject({ owner_id: C, taken_by: null, set_kind: 'women', source: 'camera', engine_id: 'estimate-v0', engine_version: '1.0.0' })
    expect(Number(r.weight_kg)).toBe(62.3)
    expect(r.result).toMatchObject({ schema: 'anthro-output/1' })
    expect(r.capture).toMatchObject({ height_kind: 'measured' })
    expect(r.keep_photos_version).toBe('0.1')
    expect(r.keep_photos_at).not.toBeNull()
    const plain = await save(C)
    expect((await as(C, 'select keep_photos_at from public.measurements where id = $1', [plain])).rows[0].keep_photos_at).toBeNull()
  })

  it('a tailor saves for an in-app client (Taken by) and for an adult walk-in', async () => {
    const m = await save(T, { client: C })
    expect((await as(C, 'select taken_by, owner_id from public.measurements where id = $1', [m])).rows[0]).toEqual({ taken_by: T, owner_id: C })
    const w = await walkIn()
    const wm = await save(T, { walkIn: w, keep: '0.1' })
    expect((await as(T, 'select walk_in_id, taken_by from public.measurements where id = $1', [wm])).rows[0]).toEqual({ walk_in_id: w, taken_by: T })
    expect(await allowed(T, wm)).toBe(true)
    expect(await allowed(T, m)).toBe(false)
  })

  it('photos stay when the set is deleted and go with the person', async () => {
    const m = await save(C, { keep: '0.1' })
    await addPhoto(C, m, 'front')
    await addPhoto(C, m, 'side')
    await as(C, 'select public.delete_measurement($1)', [m])
    expect(await svc('select * from public.research_photos_to_delete(10)')).toEqual([])
    await seed(db, `delete from auth.users where id = '${C}'`)
    const gone = await svc<{ id: string; key: string }>('select * from public.research_photos_to_delete(10)')
    expect(gone.map((g) => g.key).sort()).toEqual([`research/${m}/front-0123456789abcdef.jpg`, `research/${m}/side-0123456789abcdef.jpg`])
    await svc('select public.forget_research_photos($1)', [gone.map((g) => g.id)])
    expect(await svc('select * from public.research_photos')).toEqual([])

    const w = await walkIn()
    const wm = await save(T, { walkIn: w, keep: '0.1' })
    await addPhoto(T, wm, 'back')
    await seed(db, `delete from public.walk_in_clients where id = '${w}'`)
    expect((await svc<{ key: string }>('select * from public.research_photos_to_delete(10)')).map((g) => g.key)).toEqual([`research/${wm}/back-0123456789abcdef.jpg`])
  })

  it('withdrawing: the person removes their own kept photos, also ones their tailor took (security review, finding 2)', async () => {
    const own = await save(C, { keep: 'photos-1' })
    await addPhoto(C, own, 'front')
    const byTailor = await save(T, { client: C, keep: 'photos-1' })
    await addPhoto(T, byTailor, 'side')
    const others = await save(C2, { keep: 'photos-1' })
    await addPhoto(C2, others, 'front')
    expect((await one<{ n: number }>(C, 'select public.withdraw_kept_photos() as n')).n).toBe(2)
    const gone = await svc<{ key: string }>('select * from public.research_photos_to_delete(10)')
    expect(gone.map((g) => g.key).sort()).toEqual([`research/${byTailor}/side-0123456789abcdef.jpg`, `research/${own}/front-0123456789abcdef.jpg`].sort())
    // No more photos can be added to those sets; the other person's are untouched.
    expect(await allowed(C, own, 'side')).toBe(false)
    expect(await allowed(T, byTailor, 'back')).toBe(false)
    expect(await allowed(C2, others, 'side')).toBe(true)
  })

  it('withdrawing for a walk-in: only the tailor of that walk-in (DENY others)', async () => {
    const w = await walkIn()
    const wm = await save(T, { walkIn: w, keep: 'photos-1' })
    await addPhoto(T, wm, 'front')
    await expect(as(T2, 'select public.withdraw_kept_photos($1)', [[w]])).rejects.toThrow(/not your client/)
    await expect(as(C, 'select public.withdraw_kept_photos($1)', [[w]])).rejects.toThrow(/not your client/)
    await expect(as('anon', 'select public.withdraw_kept_photos()')).rejects.toThrow(/permission denied/)
    expect(await svc('select * from public.research_photos_to_delete(10)')).toEqual([])
    expect((await one<{ n: number }>(T, 'select public.withdraw_kept_photos($1) as n', [[w]])).n).toBe(1)
    expect(await svc('select * from public.research_photos_to_delete(10)')).toHaveLength(1)
    expect(await allowed(T, wm, 'side')).toBe(false)
  })
})
