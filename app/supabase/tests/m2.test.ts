/**
 * M2 database rules: files, photos, garment types, suggestions, pieces, sizes, public tailors,
 * phone visibility, search, clean-up and the function-grants fix. Deny cases first.
 */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, runAs, seed } from './helpers'

const C = '00000000-0000-4000-8000-0000000000c1' // client
const T = '00000000-0000-4000-8000-0000000000a1' // tailor
const T2 = '00000000-0000-4000-8000-0000000000a2' // another tailor
const F1 = '00000000-0000-4000-8000-0000000000f1' // T's files
const F2 = '00000000-0000-4000-8000-0000000000f2'
const F3 = '00000000-0000-4000-8000-0000000000f3'
const FX = '00000000-0000-4000-8000-0000000000f9' // T2's file
const key = (n: number) => `${String(n).padStart(32, 'a')}.jpg`

let db: PGlite
const as = <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => runAs<R>(db, who, sql, params)

const SAVE = `select public.save_piece($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) as id`
type PieceArgs = {
  id?: string | null; shelf: string; type?: string | null; name?: string; desc?: string; price?: number | null
  currency?: string | null; unit?: string | null; chart?: string | null; front?: string | null; back?: string | null
  sizes?: string[]; sold?: string[]
}
const save = (who: string, a: PieceArgs) =>
  as<{ id: string }>(who, SAVE, [
    a.id ?? null, a.shelf, a.type ?? null, a.name ?? 'Kaba et slit', a.desc ?? '', a.price ?? null, a.currency ?? null,
    a.unit ?? null, a.chart ?? null, a.front ?? null, a.back ?? null, a.sizes ?? [], a.sold ?? [],
  ])
const ready = (extra: Partial<PieceArgs> = {}) =>
  ({ shelf: 'ready', type: 'kaba', price: 15000, currency: 'XAF', chart: 'women', sizes: ['M'], ...extra }) as PieceArgs

beforeEach(async () => {
  db = await createDb()
  await seed(
    db,
    `insert into auth.users (id) values ('${C}'), ('${T}'), ('${T2}');
     insert into public.profiles (id, phone, name, is_client, gender_set, country, city, last_role) values
       ('${C}', '+237690000001', 'Client', true, 'female', 'CM', 'Douala', 'client');
     insert into public.profiles (id, phone, name, is_tailor, country, city, last_role) values
       ('${T}', '+237690000002', 'Amina Tailleur', true, 'CM', 'Yaoundé', 'tailor'),
       ('${T2}', '+237690000003', 'Other', true, 'GH', 'Accra', 'tailor');
     insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, city) values
       ('${T}', 'Atelier Éclat', array['Bridal'], 'CM', 'Yaoundé'),
       ('${T2}', 'Accra Stitches', array['Kente'], 'GH', 'Accra');
     insert into public.files (id, key, owner_id, mime, size) values
       ('${F1}', '${key(1)}', '${T}', 'image/jpeg', 1000),
       ('${F2}', '${key(2)}', '${T}', 'image/jpeg', 1000),
       ('${F3}', '${key(3)}', '${T}', 'image/jpeg', 1000),
       ('${FX}', '${key(9)}', '${T2}', 'image/jpeg', 1000);`,
  )
})

describe('function grants fix', () => {
  it('DENY: app users and visitors cannot run server-only functions', async () => {
    for (const who of [C, 'anon']) {
      await expect(as(who, 'select public.revoke_inactive_sessions(0)')).rejects.toThrow(/permission denied/)
      await expect(as(who, 'select * from public.files_to_delete(10)')).rejects.toThrow(/permission denied/)
      await expect(as(who, `select public.forget_files(array['${F1}']::uuid[])`)).rejects.toThrow(/permission denied/)
      await expect(as(who, `select public.swap_file(null, '${F1}', '${T}')`)).rejects.toThrow(/permission denied/)
    }
    await expect(
      as('anon', `select public.create_account('${C}', '+237690000009', 'client', 'X', 'CM', '', 'Douala', '', 'female',
        'en', 'en', null, null, 'v1', false)`),
    ).rejects.toThrow(/permission denied/)
  })

  it('DENY: visitors cannot run signed-in functions', async () => {
    await expect(as('anon', 'select public.touch_last_seen()')).rejects.toThrow(/permission denied/)
    await expect(as('anon', `select public.tailor_phone('${T}')`)).rejects.toThrow(/permission denied/)
    await expect(as('anon', SAVE, [null, 'make', 'kaba', 'x', '', null, null, null, null, null, null, [], []]))
      .rejects.toThrow(/permission denied/)
  })

  it('signed-in users can still run their own functions', async () => {
    await expect(as(C, 'select public.touch_last_seen()')).resolves.toBeTruthy()
  })
})

describe('files', () => {
  it('DENY: app users cannot add, change or delete file records', async () => {
    await expect(as(T, `insert into public.files (key, owner_id, mime, size) values ('${key(5)}', '${T}', 'image/jpeg', 1)`))
      .rejects.toThrow(/permission denied/)
    await expect(as(T, `update public.files set size = 1`)).rejects.toThrow(/permission denied/)
    await expect(as(T, `delete from public.files`)).rejects.toThrow(/permission denied/)
  })

  it('DENY: owner and size are not readable; unattached files are visible only to their owner', async () => {
    await expect(as(T, 'select owner_id from public.files')).rejects.toThrow(/permission denied/)
    expect((await as('anon', 'select id from public.files')).rows).toHaveLength(0)
    expect((await as(C, 'select id from public.files')).rows).toHaveLength(0)
    expect((await as(T, 'select id from public.files')).rows).toHaveLength(3)
  })

  it("DENY: nobody can attach another person's file", async () => {
    await expect(as(T, `update public.profiles set avatar_file = '${FX}' where id = '${T}'`)).rejects.toThrow(/file not available/)
    await expect(save(T, ready({ front: FX }))).rejects.toThrow(/file not available/)
  })

  it('DENY: a file cannot be attached twice', async () => {
    await as(T, `update public.profiles set avatar_file = '${F1}' where id = '${T}'`)
    await expect(as(T, `update public.tailor_profiles set cover_file = '${F1}' where profile_id = '${T}'`))
      .rejects.toThrow(/file not available/)
  })

  it('attaching makes a file public; replacing marks the old one for deletion', async () => {
    await as(T, `update public.profiles set avatar_file = '${F1}' where id = '${T}'`)
    expect((await as('anon', 'select key from public.files')).rows).toEqual([{ key: key(1) }])
    await as(T, `update public.profiles set avatar_file = '${F2}' where id = '${T}'`)
    const { rows } = await db.query<{ id: string }>('select id from public.files where delete_after is not null')
    expect(rows.map((r) => r.id)).toEqual([F1])
  })
})

describe('profile colour and photos', () => {
  it('DENY: users cannot change their colour', async () => {
    await expect(as(C, `update public.profiles set tone = '#8a5a33' where id = '${C}'`)).rejects.toThrow(/permission denied/)
  })

  it('every account has one of the eight colours', async () => {
    const { rows } = await db.query<{ tone: string }>('select tone from public.profiles')
    for (const r of rows) expect(['#8a5a33', '#6e4b36', '#7a4a3a', '#8a6a48', '#7a4b2a', '#5a3e33', '#4b3329', '#866b4f']).toContain(r.tone)
  })

  it('DENY: a client cannot set a tailor cover', async () => {
    const res = await as(C, `update public.tailor_profiles set cover_file = null where profile_id = '${T}'`)
    expect(res.affectedRows).toBe(0)
  })
})

describe('garment types and suggestions', () => {
  it('DENY: users cannot add or change garment types', async () => {
    await expect(as(T, `insert into public.garment_types (id, name_en, name_fr) values ('bags', 'Bags', 'Sacs')`))
      .rejects.toThrow(/permission denied/)
    await expect(as(T, `update public.garment_types set active = false`)).rejects.toThrow(/permission denied/)
  })

  it('anyone reads the 14 types', async () => {
    expect((await as('anon', 'select id from public.garment_types')).rows).toHaveLength(14)
  })

  it('DENY: suggestions are write-only, for tailors, and limited to 10 a day', async () => {
    await expect(as(C, `insert into public.type_suggestions (text) values ('Toghu')`)).rejects.toThrow()
    await expect(as('anon', `insert into public.type_suggestions (text) values ('Toghu')`)).rejects.toThrow(/permission denied/)
    await as(T, `insert into public.type_suggestions (text) values ('Toghu')`)
    await expect(as(T, 'select * from public.type_suggestions')).rejects.toThrow(/permission denied/)
    for (let i = 0; i < 9; i++) await as(T, `insert into public.type_suggestions (text) values ('t${i}')`)
    await expect(as(T, `insert into public.type_suggestions (text) values ('one more')`)).rejects.toThrow(/too many/)
  })
})

describe('pieces and sizes', () => {
  it('DENY: visitors and clients cannot add pieces', async () => {
    await expect(save(C, ready())).rejects.toThrow()
    await expect(
      as('anon', `insert into public.pieces (shelf, garment_type, name) values ('make', 'kaba', 'x')`),
    ).rejects.toThrow(/permission denied/)
  })

  it("DENY: a tailor cannot change another tailor's piece or sizes", async () => {
    const { rows } = await save(T, ready())
    const id = rows[0].id
    expect((await as(T2, `update public.pieces set name = 'mine' where id = $1`, [id])).affectedRows).toBe(0)
    expect((await as(T2, `update public.piece_sizes set sold = true where piece_id = $1`, [id])).affectedRows).toBe(0)
    expect((await as(T2, `delete from public.piece_sizes where piece_id = $1`, [id])).affectedRows).toBe(0)
    await expect(as(T2, `insert into public.piece_sizes (piece_id, size) values ($1, 'XL')`, [id])).rejects.toThrow()
    await expect(save(T2, ready({ id }))).rejects.toThrow(/piece not found/)
  })

  it('DENY: a tailor cannot hard-delete pieces or move them to another tailor', async () => {
    const id = (await save(T, ready())).rows[0].id
    await expect(as(T, `delete from public.pieces where id = $1`, [id])).rejects.toThrow(/permission denied/)
    await expect(as(T, `update public.pieces set tailor_id = '${T2}' where id = $1`, [id])).rejects.toThrow(/permission denied/)
  })

  it('DENY: the database enforces the shelf rules', async () => {
    await expect(save(T, ready({ price: null, currency: null }))).rejects.toThrow(/pieces_price_ready/)
    await expect(save(T, ready({ sizes: [] }))).rejects.toThrow(/at least one size/)
    await expect(save(T, ready({ sizes: ['XXL'] }))).rejects.toThrow()
    await expect(save(T, ready({ type: null }))).rejects.toThrow(/pieces_garment_type/)
    await expect(save(T, ready({ type: 'bags' }))).rejects.toThrow(/foreign key/)
    await expect(save(T, { shelf: 'make', type: 'kaba', price: 100, currency: 'XAF' })).rejects.toThrow(/pieces_price_make/)
    await expect(save(T, { shelf: 'make', type: 'kaba', sizes: ['M'] })).rejects.toThrow()
    await expect(save(T, { shelf: 'material', name: 'Wax' })).rejects.toThrow(/pieces_material_photo/)
    await expect(save(T, { shelf: 'material', name: 'Wax', type: 'kaba', front: F1 })).rejects.toThrow(/pieces_garment_type/)
    await expect(save(T, { shelf: 'material', name: 'Wax', front: F1, price: 3000, currency: 'XAF' }))
      .rejects.toThrow(/pieces_price_unit/)
    await expect(save(T, { shelf: 'material', name: 'Wax', front: F1, back: F2 })).rejects.toThrow(/pieces_material_back/)
    await expect(save(T, ready({ name: '   ' }))).rejects.toThrow()
  })

  it('DENY: the last size of a ready piece cannot be deleted', async () => {
    const id = (await save(T, ready())).rows[0].id
    await expect(as(T, `delete from public.piece_sizes where piece_id = $1`, [id])).rejects.toThrow(/at least one size/)
  })

  it('a tailor adds a piece on each shelf, edits it and marks a size sold', async () => {
    const r = (await save(T, ready({ sizes: ['S', 'M'], front: F1, back: F2 }))).rows[0].id
    await save(T, { shelf: 'make', type: 'agbada', name: 'Agbada' })
    await save(T, { shelf: 'material', name: 'Wax hollandais', front: F3, price: 3000, currency: 'XAF', unit: 'yard' })
    expect((await as('anon', 'select shelf from public.pieces order by shelf')).rows.map((x) => x.shelf))
      .toEqual(['make', 'material', 'ready'])

    await save(T, ready({ id: r, name: 'Kaba brodé', sizes: ['M', 'L'], sold: ['M'], front: F1, back: F2 }))
    const sizes = await as('anon', 'select size, sold from public.piece_sizes where piece_id = $1 order by size', [r])
    expect(sizes.rows).toEqual([{ size: 'L', sold: false }, { size: 'M', sold: true }])
    expect((await as('anon', 'select name from public.pieces where id = $1', [r])).rows[0].name).toBe('Kaba brodé')
  })

  it('removed pieces disappear from the public and free their photos', async () => {
    const id = (await save(T, ready({ front: F1 }))).rows[0].id
    await as(T, `update public.pieces set status = 'removed' where id = $1`, [id])
    expect((await as('anon', 'select id from public.pieces')).rows).toHaveLength(0)
    expect((await as('anon', 'select piece_id from public.piece_sizes')).rows).toHaveLength(0)
    const { rows } = await db.query<{ id: string }>('select id from public.files where delete_after is not null')
    expect(rows.map((x) => x.id)).toEqual([F1])
    await expect(as(T, `update public.pieces set status = 'active' where id = $1`, [id])).rejects.toThrow(/piece removed/)
  })
})

describe('public tailors and phone numbers', () => {
  it('DENY: visitors and clients still cannot read profiles or tailor_profiles directly', async () => {
    await expect(as('anon', 'select * from public.profiles')).rejects.toThrow(/permission denied/)
    await expect(as('anon', 'select * from public.tailor_profiles')).rejects.toThrow(/permission denied/)
    expect((await as(C, 'select * from public.tailor_profiles')).rows).toHaveLength(0)
  })

  it('DENY: the public view has no phone number', async () => {
    const { rows, fields } = await as('anon', 'select * from public.public_tailors')
    expect(rows).toHaveLength(2)
    expect(fields.map((f) => f.name)).not.toContain('phone')
    expect(JSON.stringify(rows)).not.toContain('+2376')
  })

  it("DENY: the public never sees the tailor's personal name or area (owner, 2026-12-10)", async () => {
    await as(T, `update public.tailor_profiles set area = 'Bastos' where profile_id = '${T}'`)
    const { rows } = await as<{ name: string; workshop_name: string; area: string | null }>('anon', `select * from public.public_tailors where id = '${T}'`)
    expect(rows[0].name).toBe(rows[0].workshop_name)
    expect(rows[0].area).toBeNull()
    expect(JSON.stringify(rows)).not.toContain('Bastos')
    const personal = (await db.query<{ name: string }>(`select name from public.profiles where id = '${T}'`)).rows[0].name
    expect(JSON.stringify(rows)).not.toContain(personal)
  })

  it('DENY: the view cannot be changed', async () => {
    await expect(as(T, `update public.public_tailors set bio = 'x'`)).rejects.toThrow(/permission denied|cannot update view/)
  })

  it("a tailor's number only when the tailor chose to show it (AD-44, replaces M2 Q2); never a client's", async () => {
    expect((await as(C, `select public.tailor_phone('${T}') as p`)).rows[0].p).toBeNull()
    await as(T, `update public.tailor_profiles set show_phone = true where profile_id = '${T}'`)
    expect((await as(C, `select public.tailor_phone('${T}') as p`)).rows[0].p).toBe('+237690000002')
    expect((await as(T, `select public.tailor_phone('${C}') as p`)).rows[0].p).toBeNull()
  })

  it('photo keys appear once attached', async () => {
    await as(T, `update public.tailor_profiles set cover_file = '${F2}' where profile_id = '${T}'`)
    const { rows } = await as('anon', `select cover_key from public.public_tailors where id = '${T}'`)
    expect(rows[0].cover_key).toBe(key(2))
  })
})

describe('search', () => {
  beforeEach(async () => {
    await save(T, ready({ name: 'Kaba et slit' }))
    await save(T, { shelf: 'make', type: 'suit', name: 'KABA moderne' })
    await save(T2, { shelf: 'make', type: 'traditional', name: 'Kente cloth' })
  })
  const search = (q: string, countries: string[] = []) =>
    as<{ kind: string; id: string }>('anon', 'select * from public.search_catalogue($1, $2)', [q, countries])

  it('ignores capitals and accents', async () => {
    expect((await search('kaba')).rows.filter((r) => r.kind === 'piece')).toHaveLength(2)
    expect((await search('eclat')).rows.map((r) => r.id)).toEqual([T])
    expect((await search('YAOUNDE')).rows.map((r) => r.id)).toEqual([T])
  })

  it("DENY: a tailor's personal name or area finds nothing (owner, 2026-12-10)", async () => {
    await db.exec(`update public.tailor_profiles set area = 'Bastos' where profile_id = '${T}'`)
    const personal = (await db.query<{ name: string }>(`select name from public.profiles where id = '${T}'`)).rows[0].name
    expect((await search(personal)).rows.filter((r) => r.kind === 'tailor')).toHaveLength(0)
    expect((await search('bastos')).rows).toHaveLength(0)
  })

  it('needs two letters and treats % and _ as text', async () => {
    expect((await search('e')).rows).toHaveLength(0)
    expect((await search('%%')).rows).toHaveLength(0)
    expect((await search('__')).rows).toHaveLength(0)
  })

  it('matches garment types in English and French, and countries by code', async () => {
    expect((await search('costume')).rows.map((r) => r.kind)).toEqual(['piece'])
    expect((await search('ghana', ['GH'])).rows.map((r) => r.id)).toEqual([T2])
  })

  it('DENY: removed pieces are not found', async () => {
    await db.exec(`update public.pieces set status = 'removed' where name = 'Kaba et slit'`)
    expect((await search('slit')).rows).toHaveLength(0)
  })
})

describe('clean-up', () => {
  it('lists replaced, abandoned and orphaned files, then forgets them', async () => {
    await db.exec(`insert into public.files (key, owner_id, mime, size, created_at)
                   values ('${key(7)}', '${T}', 'image/jpeg', 1, now() - interval '2 days')`)
    await as(T, `update public.profiles set avatar_file = '${F1}' where id = '${T}'`)
    await as(T, `update public.profiles set avatar_file = null where id = '${T}'`)
    await db.exec(`delete from public.profiles where id = '${T2}'`)
    const { rows } = await db.query<{ key: string; id: string }>('select * from public.files_to_delete(100)')
    expect(rows.map((r) => r.key).sort()).toEqual([key(1), key(7), key(9)].sort())
    await db.query('select public.forget_files($1)', [rows.map((r) => r.id)])
    expect((await db.query('select id from public.files')).rows).toHaveLength(2)
  })
})
