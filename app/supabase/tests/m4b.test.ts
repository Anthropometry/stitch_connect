/**
 * M4b database rules: walk-ins, invites, private notes, tailor-taken sets, orders, fittings,
 * reference pictures, the order summary's limits (T-F-16, T-F-19, T-F-20, T-SEC-01, T-SEC-04,
 * T-SEC-06, T-SEC-53). Deny cases first.
 */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, runAs, seed } from './helpers'

const C = '00000000-0000-4000-8000-0000000000c1' // client (writes to T), women's set
const C2 = '00000000-0000-4000-8000-0000000000c2' // client with no contact to T, men's set
const T = '00000000-0000-4000-8000-0000000000a1' // tailor
const T2 = '00000000-0000-4000-8000-0000000000a2' // another tailor
const FT = '00000000-0000-4000-8000-0000000000f1' // T's private PDF
const FT2 = '00000000-0000-4000-8000-0000000000f2' // T2's private PDF
const P = '00000000-0000-4000-8000-0000000000b1' // T's piece
const P2 = '00000000-0000-4000-8000-0000000000b2' // T2's piece
const C2_PHONE = '+237690000003'

let db: PGlite
const as = <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => runAs<R>(db, who, sql, params)
const one = async <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => (await as<R>(who, sql, params)).rows[0]
const id = async (who: string, sql: string, params: unknown[] = []) => (await one<{ id: string }>(who, sql, params)).id
const start = (client: string, tailor: string) => id(client, `select public.start_conversation('${tailor}') as id`)
const walkIn = (who: string, o: { name?: string; phone?: string | null; gender?: string; minor?: boolean; parent?: string | null; parentPhone?: string | null } = {}) =>
  id(who, 'select public.add_walk_in($1, $2, $3, $4, $5, $6, $7) as id', [
    o.name ?? 'Walk In',
    o.phone === undefined ? null : o.phone,
    o.gender ?? 'female',
    o.minor ?? false,
    o.parent ?? null,
    o.parentPhone ?? null,
    '0.1',
  ])
const takeSet = (who: string, o: { client?: string | null; walkIn?: string | null; id?: string | null; values?: object; file?: string | null } = {}) =>
  id(who, 'select public.save_client_measurement($1, $2, $3, $4, $5, $6, $7, $8) as id', [
    o.id ?? null,
    o.client ?? null,
    o.walkIn ?? null,
    'Tape',
    160,
    JSON.stringify(o.values ?? { waist_girth: 70 }),
    '',
    o.file ?? null,
  ])
const newOrder = (who: string, o: { client?: string | null; walkIn?: string | null; details?: object; deadline?: string | null } = {}) =>
  id(who, 'select public.create_order($1, $2, $3, $4) as id', [o.client ?? null, o.walkIn ?? null, JSON.stringify(o.details ?? { what: 'Kaba' }), o.deadline ?? null])
const invites = async (who: string) => (await as<{ id: string; workshop: string }>(who, 'select * from public.my_invites()')).rows
const clients = async (who: string) => (await as<{ kind: string; id: string; name: string; phone: string | null; sets: number }>(who, 'select * from public.my_clients()')).rows

beforeEach(async () => {
  db = await createDb()
  await seed(
    db,
    `insert into auth.users (id) values ('${C}'), ('${C2}'), ('${T}'), ('${T2}');
     insert into public.profiles (id, phone, name, is_client, gender_set, country, city, chat_language, ui_language, last_role) values
       ('${C}', '+237690000001', 'Client One', true, 'female', 'CM', 'Douala', 'en', 'en', 'client'),
       ('${C2}', '${C2_PHONE}', 'Client Two', true, 'male', 'CM', 'Douala', 'fr', 'fr', 'client');
     insert into public.profiles (id, phone, name, is_tailor, country, city, chat_language, ui_language, last_role) values
       ('${T}', '+237690000002', 'Amina', true, 'CM', 'Yaoundé', 'fr', 'fr', 'tailor'),
       ('${T2}', '+237690000004', 'Paul', true, 'CM', 'Yaoundé', 'fr', 'fr', 'tailor');
     insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, city) values
       ('${T}', 'Atelier Éclat', array['Bridal'], 'CM', 'Yaoundé'),
       ('${T2}', 'Chez Paul', array['Bridal'], 'CM', 'Yaoundé');
     insert into public.files (id, bucket, key, owner_id, mime, size) values
       ('${FT}', 'sc-private', '${'a'.repeat(32)}.pdf', '${T}', 'application/pdf', 1000),
       ('${FT2}', 'sc-private', '${'b'.repeat(32)}.pdf', '${T2}', 'application/pdf', 1000);
     insert into public.pieces (id, tailor_id, shelf, garment_type, name) values
       ('${P}', '${T}', 'make', (select id from public.garment_types limit 1), 'Kaba'),
       ('${P2}', '${T2}', 'make', (select id from public.garment_types limit 1), 'Agbada');`,
  )
})

describe('DENY: tables are closed to direct access', () => {
  it('visitors read nothing; nobody writes directly', async () => {
    for (const t of ['walk_in_clients', 'link_invites', 'client_notes', 'orders', 'order_fittings', 'order_references', 'order_nudges']) {
      await expect(as('anon', `select * from public.${t}`)).rejects.toThrow(/permission denied/)
    }
    await expect(as(T, `insert into public.orders (tailor_id, client_id) values ('${T}', '${C}')`)).rejects.toThrow(/permission denied/)
    await expect(as(T, `insert into public.walk_in_clients (tailor_id, name, gender_set, consent_version) values ('${T}', 'x', 'female', '0.1')`)).rejects.toThrow(/permission denied/)
    await expect(as(C, 'select * from public.link_invites')).rejects.toThrow(/permission denied/)
    await expect(as(T, 'select * from public.order_references')).rejects.toThrow(/permission denied/)
  })

  it('the Worker-only functions are refused to app users', async () => {
    const o = '00000000-0000-4000-8000-000000000999'
    for (const sql of [
      `select * from public.summary_order('${T}', '${o}')`,
      `select * from public.summary_messages('${o}', 10)`,
      `select public.apply_summary('${o}', '{}', null, 'ai', now())`,
      `select * from public.order_push_target('${o}')`,
      `select public.clean_details('{}')`,
      `select public.is_client_of('${T}', '${C}')`,
    ]) {
      await expect(as(T, sql)).rejects.toThrow(/permission denied/)
      await expect(as('anon', sql)).rejects.toThrow(/permission denied/)
    }
  })
})

describe('DENY: walk-ins and notes', () => {
  it('clients cannot add walk-ins; walk-ins need a name, a valid set and, for a minor, the parent', async () => {
    await expect(walkIn(C)).rejects.toThrow(/tailors only/)
    await expect(walkIn(T, { name: ' ' })).rejects.toThrow(/check/)
    await expect(walkIn(T, { gender: 'other' })).rejects.toThrow(/check/)
    await expect(walkIn(T, { phone: '0690000000' })).rejects.toThrow(/check/)
    await expect(walkIn(T, { minor: true })).rejects.toThrow(/walk_in_parent/)
    await expect(walkIn(T, { minor: true, parent: 'Mum', parentPhone: 'abc' })).rejects.toThrow(/check/)
  })

  it("a tailor never sees another tailor's walk-ins, notes or sets", async () => {
    const w = await walkIn(T, { name: 'Brenda', phone: '+237670000000' })
    await as(T, 'select public.save_client_note(null, $1, $2)', [w, 'Likes long sleeves'])
    const m = await takeSet(T, { walkIn: w })
    expect((await as(T2, 'select * from public.walk_in_clients')).rows).toHaveLength(0)
    expect((await as(T2, 'select * from public.client_notes')).rows).toHaveLength(0)
    expect((await as(T2, 'select id from public.measurements where id = $1', [m])).rows).toHaveLength(0)
    expect(await clients(T2)).toHaveLength(0)
    await expect(as(T2, 'select public.save_client_note(null, $1, $2)', [w, 'x'])).rejects.toThrow(/not your client/)
    await expect(takeSet(T2, { walkIn: w })).rejects.toThrow(/not your client/)
    await expect(newOrder(T2, { walkIn: w })).rejects.toThrow(/not your client/)
    await expect(as(T2, 'select public.invite_walk_in($1)', [w])).rejects.toThrow(/not your client/)
  })

  it('notes are never readable by the client they are about', async () => {
    await start(C, T)
    await as(T, 'select public.save_client_note($1, null, $2)', [C, 'Pays late'])
    expect((await as(C, 'select * from public.client_notes')).rows).toHaveLength(0)
    expect((await as(T, 'select body from public.client_notes')).rows).toEqual([{ body: 'Pays late' }])
  })

  it('a tailor cannot write notes, sets or orders for someone who never wrote to them', async () => {
    await expect(as(T, 'select public.save_client_note($1, null, $2)', [C2, 'x'])).rejects.toThrow(/not your client/)
    await expect(takeSet(T, { client: C2 })).rejects.toThrow(/not your client/)
    await expect(newOrder(T, { client: C2 })).rejects.toThrow(/not your client/)
    await expect(newOrder(T, { client: C })).rejects.toThrow(/not your client/)
  })
})

describe('DENY: invites never reveal an account (SEC-04)', () => {
  it('the tailor sees the same answer and nothing of the account until the client accepts', async () => {
    const w1 = await walkIn(T, { name: 'Has account', phone: C2_PHONE, gender: 'male' })
    const w2 = await walkIn(T, { name: 'No account', phone: '+237670000009', gender: 'male' })
    const rows = (await as<{ id: string; invited_at: string | null; linked_profile_id: string | null }>(T, 'select id, invited_at, linked_profile_id from public.walk_in_clients order by name')).rows
    expect(rows.every((r) => r.invited_at !== null && r.linked_profile_id === null)).toBe(true)
    expect((await clients(T)).map((c) => [c.kind, c.name]).sort()).toEqual([['walk', 'Has account'], ['walk', 'No account']])
    expect(w1).not.toBe(w2)
    // The client sees the invite with the workshop name.
    expect((await invites(C2)).map((i) => i.workshop)).toEqual(['Atelier Éclat'])
    expect(await invites(C)).toHaveLength(0)
  })

  it('no invite for a minor, nor to a tailor-only account; only the invited client can answer', async () => {
    await walkIn(T, { name: 'Child', phone: C2_PHONE, gender: 'male', minor: true, parent: 'Mum', parentPhone: '+237670000001' })
    await walkIn(T, { name: 'Tailor number', phone: '+237690000004' })
    expect(await invites(C2)).toHaveLength(0)
    await walkIn(T, { phone: C2_PHONE, gender: 'male' })
    const [inv] = await invites(C2)
    await expect(as(C, 'select public.answer_invite($1, true)', [inv.id])).rejects.toThrow(/no such invite/)
    await expect(as(T, 'select public.answer_invite($1, true)', [inv.id])).rejects.toThrow(/no such invite/)
  })

  it('declining leaves the walk-in unlinked and cannot be answered twice', async () => {
    const w = await walkIn(T, { phone: C2_PHONE, gender: 'male' })
    const [inv] = await invites(C2)
    await as(C2, 'select public.answer_invite($1, false)', [inv.id])
    expect((await one<{ linked_profile_id: string | null }>(T, 'select linked_profile_id from public.walk_in_clients where id = $1', [w])).linked_profile_id).toBeNull()
    await expect(as(C2, 'select public.answer_invite($1, true)', [inv.id])).rejects.toThrow(/no such invite/)
    // Inviting again does not bother the client who declined.
    await db.query(`update public.walk_in_clients set invited_at = now() - interval '1 hour'`)
    await as(T, 'select public.invite_walk_in($1)', [w])
    expect(await invites(C2)).toHaveLength(0)
  })
})

describe('invites: accepting', () => {
  it('the walk-in becomes the client; orders and notes follow; sets stay with the tailor while the number is unproven (Q7)', async () => {
    const w = await walkIn(T, { name: 'Two', phone: C2_PHONE, gender: 'male' })
    const m = await takeSet(T, { walkIn: w, values: { chest_girth: 100 } })
    const o = await newOrder(T, { walkIn: w })
    await as(T, 'select public.save_client_note(null, $1, $2)', [w, 'Walk-in note'])
    const [inv] = await invites(C2)
    await as(C2, 'select public.answer_invite($1, true)', [inv.id])

    const list = await clients(T)
    expect(list.map((c) => [c.kind, c.id, c.name, c.phone])).toEqual([['app', C2, 'Client Two', C2_PHONE]])
    expect(list[0].sets).toBe(1)
    expect((await one<{ client_id: string }>(T, 'select client_id from public.orders where id = $1', [o])).client_id).toBe(C2)
    expect((await as(T, 'select client_id, walk_in_id, body from public.client_notes')).rows).toEqual([{ client_id: C2, walk_in_id: null, body: 'Walk-in note' }])
    // Number not proven (AD-41): the set is not in the client's list.
    expect((await as(C2, 'select id from public.measurements where id = $1', [m])).rows).toHaveLength(0)
    // The tailor can now take sets for the client directly.
    const m2 = await takeSet(T, { client: C2, values: { chest_girth: 101 } })
    expect((await as(C2, 'select taken_by from public.measurements where id = $1', [m2])).rows).toEqual([{ taken_by: T }])
  })

  it('with a proven number the sets move to the client’s list', async () => {
    await db.query(`update public.profiles set phone_verified = true where id = '${C2}'`)
    const w = await walkIn(T, { phone: C2_PHONE, gender: 'male' })
    const m = await takeSet(T, { walkIn: w, values: { chest_girth: 100 } })
    const [inv] = await invites(C2)
    await as(C2, 'select public.answer_invite($1, true)', [inv.id])
    expect((await as(C2, 'select owner_id, taken_by from public.measurements where id = $1', [m])).rows).toEqual([{ owner_id: C2, taken_by: T }])
  })

  it('a later sign-up can be invited from the file (owner, Q7)', async () => {
    const w = await walkIn(T, { phone: '+237670000123', gender: 'male' })
    expect(await invites(C2)).toHaveLength(0)
    await db.query(`update public.profiles set phone = '+237670000123' where id = '${C2}'`)
    await expect(as(T, 'select public.invite_walk_in($1)', [w])).rejects.toThrow(/too many invites/)
    await db.query(`update public.walk_in_clients set invited_at = now() - interval '1 hour'`)
    await as(T, 'select public.invite_walk_in($1)', [w])
    expect(await invites(C2)).toHaveLength(1)
  })
})

describe('tailor-taken sets (P22, T-F-19)', () => {
  it('a set for an in-app client is the client’s: they see it, cannot edit or delete it; the tailor can', async () => {
    await start(C, T)
    const m = await takeSet(T, { client: C })
    expect((await as(C, 'select owner_id, taken_by, source, set_kind from public.measurements where id = $1', [m])).rows).toEqual([
      { owner_id: C, taken_by: T, source: 'tape', set_kind: 'women' },
    ])
    await expect(as(C, `select public.save_measurement($1, 'x', 160, '{}', '', null)`, [m])).rejects.toThrow(/cannot edit/)
    await expect(as(C, 'select public.delete_measurement($1)', [m])).rejects.toThrow(/cannot delete/)
    await expect(takeSet(T2, { id: m })).rejects.toThrow(/tailors only|cannot edit/)
    await takeSet(T, { id: m, values: { waist_girth: 72 } })
    expect((await one<{ values: object }>(C, 'select "values" from public.measurements where id = $1', [m])).values).toEqual({ waist_girth: 72 })
    await as(T, 'select public.delete_measurement($1)', [m])
    expect((await as(C, 'select id from public.measurements where id = $1', [m])).rows).toHaveLength(0)
  })

  it('checks the catalogue and the file: a men’s code on a women’s set, out of range, someone else’s file', async () => {
    await start(C, T)
    await expect(takeSet(T, { client: C, values: { chest_girth: 90 } })).rejects.toThrow(/unknown measurement/)
    await expect(takeSet(T, { client: C, values: { waist_girth: 900 } })).rejects.toThrow(/out of range/)
    await expect(takeSet(T, { client: C, values: {}, file: FT2 })).rejects.toThrow(/file not available/)
    const m = await takeSet(T, { client: C, values: {}, file: FT })
    expect((await one<{ source: string }>(C, 'select source from public.measurements where id = $1', [m])).source).toBe('upload')
    // The file opens for the client and the tailor, not for another tailor.
    expect((await db.query(`select * from public.measurement_file('${C}', '${m}')`)).rows).toHaveLength(1)
    expect((await db.query(`select * from public.measurement_file('${T}', '${m}')`)).rows).toHaveLength(1)
    expect((await db.query(`select * from public.measurement_file('${T2}', '${m}')`)).rows).toHaveLength(0)
  })
})

describe('DENY: orders (T-F-16)', () => {
  it('another tailor and the client cannot read or change the order; the client sees nothing until the first status change', async () => {
    await start(C, T)
    const o = await newOrder(T, { client: C, details: { what: 'Kaba', notes: 'Secret note' } })
    expect((await as(T2, 'select id from public.orders')).rows).toHaveLength(0)
    expect((await as(C, 'select id from public.orders')).rows).toHaveLength(0)
    expect((await as(C, 'select * from public.client_orders()')).rows).toHaveLength(0)
    for (const sql of [
      `select public.update_order('${o}', '{}', null, null, null)`,
      `select public.set_order_status('${o}', 'ready')`,
      `select public.add_fitting('${o}', current_date, 'x')`,
    ]) {
      await expect(as(T2, sql)).rejects.toThrow(/not your order/)
      await expect(as(C, sql)).rejects.toThrow(/not your order/)
    }
    await expect(as(C, 'select public.set_order_reference($1, $2, null, true)', [o, P])).rejects.toThrow(/not your order/)
    // A walk-in's order (no client account) is the tailor's alone, even once shown.
    const w = await walkIn(T)
    const ow = await newOrder(T, { walkIn: w })
    await as(T, `select public.set_order_status($1, 'sewing')`, [ow])
    for (const who of [C, T2]) {
      await expect(as(who, 'select public.set_order_reference($1, $2, null, true)', [ow, P])).rejects.toThrow(/not your order/)
    }
  })

  it('bad values are refused: status, amounts, deposit above the price, details shape', async () => {
    await start(C, T)
    const o = await newOrder(T, { client: C })
    await expect(as(T, `select public.set_order_status($1, 'lost')`, [o])).rejects.toThrow(/bad status/)
    await expect(as(T, `select public.update_order($1, '{}', null, -1, null)`, [o])).rejects.toThrow(/bad amount/)
    await expect(as(T, `select public.update_order($1, '{}', null, 1000, 2000)`, [o])).rejects.toThrow(/bad amount/)
    await expect(as(T, `select public.update_order($1, '{"what": 5}', null, null, null)`, [o])).rejects.toThrow(/bad details/)
    await expect(as(T, `select public.update_order($1, '{}', current_date + 5000, null, null)`, [o])).rejects.toThrow(/bad deadline/)
  })
})

describe('orders', () => {
  it('two orders are independent; the client sees status, what, deadline and amounts only', async () => {
    await start(C, T)
    const o1 = await newOrder(T, { client: C, details: { what: 'Kaba', fabric: 'Wax', notes: 'Private' }, deadline: '2026-12-20' })
    const o2 = await newOrder(T, { client: C, details: { what: 'Shirt' } })
    await as(T, `select public.update_order($1, $2, '2026-12-20', 25000, 10000)`, [o1, JSON.stringify({ what: 'Kaba', fabric: 'Wax', notes: 'Private' })])
    await as(T, `select public.set_order_status($1, 'sewing')`, [o1])
    const rows = (await as(C, 'select * from public.client_orders()')).rows
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: o1, tailor_id: T, status: 'sewing', what: 'Kaba', price_agreed: 25000, deposit_paid: 10000, currency: 'XAF' })
    expect(JSON.stringify(rows)).not.toMatch(/Private|Wax/)
    expect((await one<{ status: string; shown_to_client: boolean }>(T, 'select status, shown_to_client from public.orders where id = $1', [o2]))).toEqual({ status: 'new', shown_to_client: false })
  })

  it('details are cut to a fixed shape; unknown fields are dropped', async () => {
    await start(C, T)
    const o = await newOrder(T, { client: C, details: { what: 'x'.repeat(500), status: 'delivered', price_agreed: 1, asked: Array(20).fill('y'.repeat(300)) } })
    const d = (await one<{ details: { what: string; asked: string[] } & Record<string, unknown> }>(T, 'select details from public.orders where id = $1', [o])).details
    expect(Object.keys(d).sort()).toEqual(['asked', 'what'])
    expect(d.what).toHaveLength(200)
    expect(d.asked).toHaveLength(10)
    expect(d.asked[0]).toHaveLength(160)
  })

  it('fittings: the tailor adds and deletes; nobody else reads them', async () => {
    await start(C, T)
    const o = await newOrder(T, { client: C })
    const f = await id(T, `select public.add_fitting($1, '2026-12-12', 'Shorten sleeves') as id`, [o])
    expect((await as(T, 'select body from public.order_fittings')).rows).toEqual([{ body: 'Shorten sleeves' }])
    expect((await as(C, 'select * from public.order_fittings')).rows).toHaveLength(0)
    expect((await as(T2, 'select * from public.order_fittings')).rows).toHaveLength(0)
    await expect(as(T2, 'select public.delete_fitting($1)', [f])).rejects.toThrow(/not your order/)
    await as(T, 'select public.delete_fitting($1)', [f])
    expect((await as(T, 'select * from public.order_fittings')).rows).toHaveLength(0)
  })
})

describe('reference pictures (FB-C6, T-SEC-06)', () => {
  it("refuses another tailor's piece, a photo from another conversation, a 4th picture", async () => {
    const conv = await start(C, T)
    const conv2 = await start(C, T2)
    await seed(
      db,
      `insert into public.files (id, bucket, key, owner_id, mime, size, attached) values
         ('00000000-0000-4000-8000-0000000000e1', 'sc-private', '${'d'.repeat(32)}.jpg', '${C}', 'image/jpeg', 100, true),
         ('00000000-0000-4000-8000-0000000000e2', 'sc-private', '${'e'.repeat(32)}.jpg', '${C}', 'image/jpeg', 100, true),
         ('00000000-0000-4000-8000-0000000000e3', 'sc-private', '${'f'.repeat(32)}.jpg', '${C}', 'image/jpeg', 100, true);
       insert into public.messages (id, conversation_id, sender_id, kind, lang, file_id) values
         ('00000000-0000-4000-8000-0000000000d1', '${conv}', '${C}', 'photo', 'en', '00000000-0000-4000-8000-0000000000e1'),
         ('00000000-0000-4000-8000-0000000000d2', '${conv2}', '${C}', 'photo', 'en', '00000000-0000-4000-8000-0000000000e2'),
         ('00000000-0000-4000-8000-0000000000d3', '${conv}', '${C}', 'photo', 'en', '00000000-0000-4000-8000-0000000000e3');
       insert into public.messages (id, conversation_id, sender_id, kind, body, lang) values
         ('00000000-0000-4000-8000-0000000000d4', '${conv}', '${C}', 'text', 'hello', 'en');`,
    )
    const o = await newOrder(T, { client: C })
    const ref = (piece: string | null, msg: string | null, who = T) => as(who, 'select public.set_order_reference($1, $2, $3, true)', [o, piece, msg])
    await expect(ref(P2, null)).rejects.toThrow(/piece not available/)
    await expect(ref(null, '00000000-0000-4000-8000-0000000000d2')).rejects.toThrow(/photo not available/)
    await expect(ref(null, '00000000-0000-4000-8000-0000000000d4')).rejects.toThrow(/photo not available/)
    await ref(P, null)
    await ref(null, '00000000-0000-4000-8000-0000000000d1')
    // Before the order is shown, the client cannot add one; afterwards they can.
    await expect(ref(null, '00000000-0000-4000-8000-0000000000d3', C)).rejects.toThrow(/not your order/)
    await as(T, `select public.set_order_status($1, 'sewing')`, [o])
    await ref(null, '00000000-0000-4000-8000-0000000000d3', C)
    await seed(db, `insert into public.pieces (tailor_id, shelf, garment_type, name) values ('${T}', 'make', (select id from public.garment_types limit 1), 'Other')`)
    const other = (await db.query<{ id: string }>(`select id from public.pieces where name = 'Other'`)).rows[0].id
    await expect(ref(other, null)).rejects.toThrow(/too many references/)
    expect((await as(C, 'select * from public.order_refs($1)', [[o]])).rows).toHaveLength(3)
    expect((await as(T2, 'select * from public.order_refs($1)', [[o]])).rows).toHaveLength(0)
    // A photo deleted for everyone drops out.
    await db.query(`update public.messages set deleted_at = now() where id = '00000000-0000-4000-8000-0000000000d1'`)
    expect((await as(T, 'select * from public.order_refs($1)', [[o]])).rows).toHaveLength(2)
  })
})

describe('order summary limits (SEC-53)', () => {
  it('reads only the client’s text messages, for the order’s tailor only', async () => {
    const conv = await start(C, T)
    await as(C, `select public.send_message($1, 'text', 'A kaba in wax for the wedding', null, null, null, null)`, [conv])
    await as(T, `select public.send_message($1, 'text', 'Ok I can do it', null, null, null, null)`, [conv])
    const o = await newOrder(T, { client: C })
    expect((await db.query(`select * from public.summary_order('${T2}', '${o}')`)).rows).toHaveLength(0)
    const [s] = (await db.query<{ conversation_id: string }>(`select * from public.summary_order('${T}', '${o}')`)).rows
    expect(s.conversation_id).toBe(conv)
    const msgs = (await db.query<{ body: string }>(`select * from public.summary_messages('${conv}', 40)`)).rows
    expect(msgs.map((m) => m.body)).toEqual(['A kaba in wax for the wedding'])
  })

  it('a summary cannot change status, amounts, people, notes or fields the tailor edited', async () => {
    await start(C, T)
    const o = await newOrder(T, { client: C, details: { what: 'Kaba' } })
    await as(T, `select public.update_order($1, $2, '2026-12-20', 25000, 5000)`, [o, JSON.stringify({ what: 'Kaba and slit', notes: 'Mine' })])
    await db.query(`select public.apply_summary($1, $2, '2027-01-05', 'ai', now())`, [
      o,
      JSON.stringify({ what: 'Free dress', fabric: 'Lace', notes: 'Injected', status: 'delivered', price_agreed: 0, client_id: C2, tailor_id: T2 }),
    ])
    const r = (await db.query<Record<string, unknown>>(`select * from public.orders where id = '${o}'`)).rows[0]
    expect(r).toMatchObject({ status: 'new', price_agreed: 25000, deposit_paid: 5000, client_id: C, tailor_id: T, engine: 'ai' })
    expect(r.details).toEqual({ what: 'Kaba and slit', fabric: 'Lace', notes: 'Mine' })
    expect(String(r.deadline)).toMatch(/2026-12-20|Sun Dec 20 2026/)
    await expect(db.query(`select public.apply_summary($1, '{}', null, 'gpt', now())`, [o])).rejects.toThrow(/bad engine/)
  })
})

describe('clients list and push target', () => {
  it('lists writers and walk-ins, with the asked-about piece; never an in-app client’s number', async () => {
    const conv = await start(C, T)
    await as(C, `select public.send_message($1, 'text', 'Hello', null, null, null, $2)`, [conv, P])
    const w = await walkIn(T, { name: 'Brenda', phone: '+237670000000' })
    const list = await clients(T)
    const app = list.find((c) => c.kind === 'app')!
    expect(app).toMatchObject({ id: C, name: 'Client One', phone: null, piece_id: P, conversation_id: conv })
    expect(list.find((c) => c.kind === 'walk')).toMatchObject({ id: w, name: 'Brenda', phone: '+237670000000' })
    expect(await as(C, 'select * from public.my_clients()').then((r) => r.rows)).toHaveLength(0)
  })

  it('the client is told only once the order is shown', async () => {
    const conv = await start(C, T)
    const o = await newOrder(T, { client: C, details: { what: 'Kaba' } })
    expect((await db.query(`select * from public.order_push_target('${o}')`)).rows).toHaveLength(0)
    await as(T, `select public.set_order_status($1, 'ready')`, [o])
    expect((await db.query(`select * from public.order_push_target('${o}')`)).rows).toEqual([
      { recipient: C, conversation_id: conv, workshop: 'Atelier Éclat', status: 'ready', what: 'Kaba', ui_language: 'en', preview: true },
    ])
    // Lock-screen text off: the Worker then sends no status or garment (security review, finding 8).
    await db.query(`update public.profiles set notify_preview = false where id = $1`, [C])
    expect((await db.query<{ preview: boolean }>(`select preview from public.order_push_target('${o}')`)).rows[0].preview).toBe(false)
  })

  it('nudge dismissal belongs to the tailor’s side only', async () => {
    const conv = await start(C, T)
    await expect(as(C, 'select public.dismiss_nudge($1)', [conv])).rejects.toThrow(/not your conversation/)
    await expect(as(T2, 'select public.dismiss_nudge($1)', [conv])).rejects.toThrow(/not your conversation/)
    await as(T, 'select public.dismiss_nudge($1)', [conv])
    expect((await as(T, 'select conversation_id from public.order_nudges')).rows).toHaveLength(1)
    expect((await as(C, 'select * from public.order_nudges')).rows).toHaveLength(0)
  })
})

describe('account deletion (P24)', () => {
  it("a client's deletion keeps the tailor's orders; a tailor's deletion removes walk-ins, notes and orders", async () => {
    await start(C, T)
    const o = await newOrder(T, { client: C })
    const w = await walkIn(T, { name: 'Brenda' })
    await takeSet(T, { walkIn: w })
    await as(T, 'select public.save_client_note(null, $1, $2)', [w, 'note'])
    await db.query(`delete from auth.users where id = '${C}'`)
    expect((await as(T, 'select client_id from public.orders where id = $1', [o])).rows).toEqual([{ client_id: null }])
    await db.query(`delete from auth.users where id = '${T}'`)
    for (const t of ['walk_in_clients', 'client_notes', 'orders', 'measurements']) {
      expect((await db.query(`select * from public.${t}`)).rows).toHaveLength(0)
    }
  })
})
