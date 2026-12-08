/**
 * M4c order flow (owner decisions 2026-12-08): an order is created from the form with its price and
 * deposit, what the tailor saved there is kept by later summaries, and an order can be deleted only
 * by its tailor and only at the first step. Deny cases first.
 */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, runAs, seed } from './helpers'

const C = '00000000-0000-4000-8000-0000000000c1' // client (writes to T)
const T = '00000000-0000-4000-8000-0000000000a1' // tailor
const T2 = '00000000-0000-4000-8000-0000000000a2' // another tailor

let db: PGlite
const as = <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => runAs<R>(db, who, sql, params)
const one = async <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => (await as<R>(who, sql, params)).rows[0]
const id = async (who: string, sql: string, params: unknown[] = []) => (await one<{ id: string }>(who, sql, params)).id
const create = (who: string, o: { details?: object; deadline?: string | null; price?: number | null; deposit?: number | null } = {}) =>
  id(who, 'select public.create_order($1, null, $2, $3, $4, $5) as id', [
    C,
    JSON.stringify(o.details ?? { what: 'Kaba' }),
    o.deadline ?? null,
    o.price ?? null,
    o.deposit ?? null,
  ])
const orderRow = async (o: string) => (await db.query<Record<string, unknown>>('select * from public.orders where id = $1', [o])).rows[0]

beforeEach(async () => {
  db = await createDb()
  await seed(
    db,
    `insert into auth.users (id) values ('${C}'), ('${T}'), ('${T2}');
     insert into public.profiles (id, phone, name, is_client, gender_set, country, city, chat_language, ui_language, last_role) values
       ('${C}', '+237690000001', 'Client One', true, 'female', 'CM', 'Douala', 'en', 'en', 'client');
     insert into public.profiles (id, phone, name, is_tailor, country, city, chat_language, ui_language, last_role) values
       ('${T}', '+237690000002', 'Amina', true, 'CM', 'Yaoundé', 'fr', 'fr', 'tailor'),
       ('${T2}', '+237690000004', 'Paul', true, 'CM', 'Yaoundé', 'fr', 'fr', 'tailor');
     insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, city) values
       ('${T}', 'Atelier Éclat', array['Bridal'], 'CM', 'Yaoundé'),
       ('${T2}', 'Chez Paul', array['Bridal'], 'CM', 'Yaoundé');`,
  )
  await as(C, `select public.start_conversation('${T}')`)
})

describe('DENY: creating and deleting orders', () => {
  it('bad amounts are refused when creating, as when editing', async () => {
    await expect(create(T, { price: -1 })).rejects.toThrow(/bad amount/)
    await expect(create(T, { price: 1000, deposit: 2000 })).rejects.toThrow(/bad amount/)
    await expect(create(T, { price: 2_000_000_000 })).rejects.toThrow(/bad amount/)
  })

  it('only the order’s tailor can delete it; the client and another tailor cannot', async () => {
    const o = await create(T)
    for (const who of [C, T2]) await expect(as(who, 'select public.delete_order($1)', [o])).rejects.toThrow(/not your order/)
    await expect(db.query('select 1 from public.orders where id = $1', [o]).then((r) => r.rows.length)).resolves.toBe(1)
    // Visitors have no access at all.
    await expect(as('anon', 'select public.delete_order($1)', [o])).rejects.toThrow(/permission denied/)
  })

  it('once sewing has started the order can only be cancelled, not deleted', async () => {
    const o = await create(T)
    for (const s of ['sewing', 'ready', 'delivered', 'cancelled']) {
      await as(T, 'select public.set_order_status($1, $2)', [o, s])
      await expect(as(T, 'select public.delete_order($1)', [o])).rejects.toThrow(/order started/)
    }
  })
})

describe('DENY: helper functions behind the M4 rules', () => {
  it('the row checks answer only for the caller; the Worker-side helpers are closed to app users', async () => {
    const o = await create(T)
    const m = await id(C, 'select public.save_measurement(null, $1, null, $2, $3, null) as id', ['Main', JSON.stringify({ waist_girth: 70 }), ''])
    const ask = async (who: string, sql: string, arg: string) => (await one<{ v: boolean }>(who, `select ${sql}($1) as v`, [arg])).v
    expect(await ask(T, 'public.my_order', o)).toBe(true)
    expect(await ask(T2, 'public.my_order', o)).toBe(false)
    expect(await ask(C, 'public.my_order', o)).toBe(false)
    expect(await ask(C, 'public.my_measurement', m)).toBe(true)
    expect(await ask(T, 'public.my_measurement', m)).toBe(false)
    expect(await ask(T, 'public.shared_with_me', m)).toBe(false)
    for (const fn of ['my_order', 'my_measurement', 'shared_with_me']) {
      await expect(as('anon', `select public.${fn}($1)`, [o])).rejects.toThrow(/permission denied/)
    }
    await expect(as(T, 'select public.touch_pair($1, $2)', [C, T])).rejects.toThrow(/permission denied/)
    await expect(as(T, 'select public.invite_for(w) from public.walk_in_clients w limit 1')).rejects.toThrow(/permission denied/)
  })
})

describe('creating from the form', () => {
  it('saves price and deposit, and marks what the tailor saved so a summary keeps it', async () => {
    const o = await create(T, { details: { what: 'Kaba', fabric: 'Wax' }, deadline: '2026-12-20', price: 25000, deposit: 10000 })
    const r = await orderRow(o)
    expect(r).toMatchObject({ price_agreed: 25000, deposit_paid: 10000, status: 'new', shown_to_client: false })
    expect([...(r.edited as string[])].sort()).toEqual(['deadline', 'fabric', 'what'])
    await db.query(`select public.apply_summary($1, $2, '2027-01-05', 'ai', now())`, [o, JSON.stringify({ what: 'Free dress', colours: 'Blue' })])
    const after = await orderRow(o)
    // The tailor's fields stay; an empty field is filled by the summary.
    expect(after.details).toEqual({ what: 'Kaba', fabric: 'Wax', colours: 'Blue' })
    expect(String(after.deadline)).toMatch(/2026-12-20|Sun Dec 20 2026/)
  })

  it('the earlier four-value call still works (open phones keep working while the app updates)', async () => {
    const o = await id(T, 'select public.create_order($1, null, $2, null) as id', [C, JSON.stringify({ what: 'Shirt' })])
    expect(await orderRow(o)).toMatchObject({ price_agreed: null, deposit_paid: null })
  })
})

describe('deleting at the first step', () => {
  it('removes the order with its fittings; the client’s tracker loses it', async () => {
    const o = await create(T)
    await as(T, `select public.add_fitting($1, current_date, 'First fitting')`, [o])
    // Shown to the client at the first step (the tailor set "To do" by hand).
    await as(T, `select public.set_order_status($1, 'new')`, [o])
    expect((await as(C, 'select * from public.client_orders()')).rows).toHaveLength(1)
    await as(T, 'select public.delete_order($1)', [o])
    expect(await orderRow(o)).toBeUndefined()
    expect((await db.query('select 1 from public.order_fittings where order_id = $1', [o])).rows).toHaveLength(0)
    expect((await as(C, 'select * from public.client_orders()')).rows).toHaveLength(0)
    await expect(as(T, 'select public.delete_order($1)', [o])).rejects.toThrow(/not your order/)
  })
})
