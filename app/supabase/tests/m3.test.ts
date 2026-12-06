/**
 * M3a database rules: conversations, messages, private files, number sharing (AD-44), delete for
 * everyone, read state, archive, search, recommend note, deleted accounts (P24), translation helpers.
 * Deny cases first (T-SEC-01/02/03/06).
 */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, runAs, seed } from './helpers'

const C = '00000000-0000-4000-8000-0000000000c1' // client (English)
const C2 = '00000000-0000-4000-8000-0000000000c2' // another client (stranger)
const T = '00000000-0000-4000-8000-0000000000a1' // tailor (French)
const T2 = '00000000-0000-4000-8000-0000000000a2' // another tailor
const PF = '00000000-0000-4000-8000-0000000000f1' // C's private photo
const PD = '00000000-0000-4000-8000-0000000000f2' // C's private PDF
const PV = '00000000-0000-4000-8000-0000000000f3' // C's private voice note
const PX = '00000000-0000-4000-8000-0000000000f4' // C2's private photo
const PUB = '00000000-0000-4000-8000-0000000000f5' // C's public image
const P1 = '00000000-0000-4000-8000-0000000000b1' // T's piece
const P2 = '00000000-0000-4000-8000-0000000000b2' // T2's piece
const key = (n: number, ext: string) => `${String(n).padStart(32, 'a')}.${ext}`

let db: PGlite
const as = <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => runAs<R>(db, who, sql, params)
const one = async <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) =>
  (await as<R>(who, sql, params)).rows[0]

const start = async (who = C, tailor = T) => (await one<{ id: string }>(who, `select public.start_conversation($1) as id`, [tailor])).id
const SEND = `select public.send_message($1, $2, $3, $4, $5, $6, $7) as id`
const send = async (who: string, conv: string, a: { kind?: string; body?: string; file?: string; name?: string; dur?: number; piece?: string } = {}) =>
  (await one<{ id: string }>(who, SEND, [conv, a.kind ?? 'text', a.body ?? 'Bonjour', a.file ?? null, a.name ?? null, a.dur ?? null, a.piece ?? null])).id
const inbox = (who: string, role: 'client' | 'tailor') => as<Record<string, unknown>>(who, `select * from public.my_conversations($1)`, [role])

beforeEach(async () => {
  db = await createDb()
  await seed(
    db,
    `insert into auth.users (id) values ('${C}'), ('${C2}'), ('${T}'), ('${T2}');
     insert into public.profiles (id, phone, name, is_client, gender_set, country, city, chat_language, last_role) values
       ('${C}', '+237690000001', 'Client One', true, 'female', 'CM', 'Douala', 'en', 'client'),
       ('${C2}', '+237690000004', 'Stranger', true, 'male', 'CM', 'Douala', 'en', 'client');
     insert into public.profiles (id, phone, name, is_tailor, country, city, chat_language, last_role) values
       ('${T}', '+237690000002', 'Amina Tailleur', true, 'CM', 'Yaoundé', 'fr', 'tailor'),
       ('${T2}', '+237690000003', 'Other', true, 'GH', 'Accra', 'en', 'tailor');
     insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, city) values
       ('${T}', 'Atelier Éclat', array['Bridal'], 'CM', 'Yaoundé'),
       ('${T2}', 'Accra Stitches', array['Kente'], 'GH', 'Accra');
     insert into public.files (id, bucket, key, owner_id, mime, size) values
       ('${PF}', 'sc-private', '${key(1, 'jpg')}', '${C}', 'image/jpeg', 1000),
       ('${PD}', 'sc-private', '${key(2, 'pdf')}', '${C}', 'application/pdf', 1000),
       ('${PV}', 'sc-private', '${key(3, 'webm')}', '${C}', 'audio/webm', 1000),
       ('${PX}', 'sc-private', '${key(4, 'jpg')}', '${C2}', 'image/jpeg', 1000),
       ('${PUB}', 'sc-public', '${key(5, 'jpg')}', '${C}', 'image/jpeg', 1000);
     insert into public.pieces (id, tailor_id, shelf, garment_type, name) values
       ('${P1}', '${T}', 'make', 'kaba', 'Kaba et slit'),
       ('${P2}', '${T2}', 'make', 'kaba', 'Other kaba');`,
  )
})

describe('DENY: who can do what', () => {
  it('visitors can run none of the chat functions', async () => {
    for (const sql of [
      `select public.start_conversation('${T}')`,
      `select * from public.my_conversations('client')`,
      `select public.share_phone(gen_random_uuid(), true)`,
      `select public.recommend_tailor('${T}')`,
    ]) {
      await expect(as('anon', sql)).rejects.toThrow(/permission denied/)
    }
    await expect(as('anon', 'select * from public.messages')).rejects.toThrow(/permission denied/)
  })

  it('app users cannot run the Worker-only functions', async () => {
    await expect(as(C, `select * from public.message_file('${C}', gen_random_uuid())`)).rejects.toThrow(/permission denied/)
    await expect(as(C, `select * from public.message_for_reader('${C}', gen_random_uuid())`)).rejects.toThrow(/permission denied/)
    await expect(as(C, `select public.use_ai('${C}', 100)`)).rejects.toThrow(/permission denied/)
    await expect(as(C, `select public.my_side(gen_random_uuid())`)).rejects.toThrow(/permission denied/)
    await expect(as(C, 'select * from public.translations')).rejects.toThrow(/permission denied/)
    await expect(as(C, 'select * from public.phone_shares')).rejects.toThrow(/permission denied/)
  })

  it('nobody writes conversations or messages directly', async () => {
    const conv = await start()
    await expect(as(C, `insert into public.conversations (client_id, tailor_id) values ('${C}', '${T2}')`)).rejects.toThrow(/permission denied/)
    await expect(as(C, `update public.conversations set client_archived = true`)).rejects.toThrow(/permission denied/)
    await expect(
      as(C, `insert into public.messages (conversation_id, sender_id, kind, body, lang) values ('${conv}', '${C}', 'text', 'x', 'en')`),
    ).rejects.toThrow(/permission denied/)
    const m = await send(C, conv)
    await expect(as(C, `update public.messages set body = 'edited' where id = '${m}'`)).rejects.toThrow(/permission denied/)
    await expect(as(C, `delete from public.messages where id = '${m}'`)).rejects.toThrow(/permission denied/)
  })

  it('a tailor cannot start a conversation (audit S-10)', async () => {
    await expect(as(T, `select public.start_conversation('${T2}')`)).rejects.toThrow(/clients only/)
  })

  it('a client cannot open a conversation with a non-tailor or themself', async () => {
    await expect(as(C, `select public.start_conversation('${C2}')`)).rejects.toThrow(/no such tailor/)
  })

  it('a third person sees nothing and can do nothing in a conversation', async () => {
    const conv = await start()
    await send(C, conv, { body: 'private words' })
    expect((await as(C2, 'select * from public.conversations')).rows).toHaveLength(0)
    expect((await as(C2, 'select * from public.messages')).rows).toHaveLength(0)
    expect((await as(T2, 'select * from public.messages')).rows).toHaveLength(0)
    await expect(send(C2, conv)).rejects.toThrow(/not your conversation/)
    await expect(as(C2, `select public.share_phone('${conv}', true)`)).rejects.toThrow(/not your conversation/)
    expect((await one(C2, `select public.other_phone('${conv}') as p`)).p).toBeNull()
    expect((await inbox(C2, 'client')).rows).toHaveLength(0)
    expect((await as(C2, `select * from public.search_messages('client', 'private')`)).rows).toHaveLength(0)
    // Read and archive changes by a stranger do nothing.
    await as(C2, `select public.set_archived('${conv}', true)`)
    expect((await one(C, `select client_archived from public.conversations where id = '${conv}'`)).client_archived).toBe(false)
  })
})

describe('starting and sending', () => {
  it('one conversation per pair; the same id comes back', async () => {
    const a = await start()
    expect(await start()).toBe(a)
    expect((await as(C, 'select * from public.conversations')).rows).toHaveLength(1)
  })

  it('DENY: a 21st new conversation in a day is refused (AD-44)', async () => {
    const ids = Array.from({ length: 20 }, (_, i) => `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`)
    await seed(
      db,
      `insert into auth.users (id) select unnest(array[${ids.map((i) => `'${i}'::uuid`).join(',')}]);
       insert into public.profiles (id, phone, name, is_tailor, country, city)
         select id, '+23769100' || lpad(row_number() over ()::text, 4, '0'), 'T', true, 'CM', 'Douala' from auth.users
         where id = any (array[${ids.map((i) => `'${i}'::uuid`).join(',')}]);
       insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, city)
         select id, 'W', array['Bridal'], 'CM', 'Douala' from auth.users where id = any (array[${ids.map((i) => `'${i}'::uuid`).join(',')}]);`,
    )
    for (const id of ids) await start(C, id)
    await expect(start(C, T)).rejects.toThrow(/too many new conversations/)
  })

  it('a text message carries the sender language and updates the inbox of both', async () => {
    const conv = await start()
    await send(C, conv, { body: 'Hello, can you make this?' })
    const msg = await one(T, 'select * from public.messages')
    expect(msg).toMatchObject({ sender_id: C, kind: 'text', body: 'Hello, can you make this?', lang: 'en' })
    const [forT] = (await inbox(T, 'tailor')).rows
    expect(forT).toMatchObject({ other_id: C, other_name: 'Client One', unread: true, last_mine: false, last_body: 'Hello, can you make this?' })
    const [forC] = (await inbox(C, 'client')).rows
    expect(forC).toMatchObject({ other_id: T, other_workshop: 'Atelier Éclat', unread: false, last_mine: true, other_lang: 'fr' })
    // The wrong role shows nothing.
    expect((await inbox(C, 'tailor')).rows).toHaveLength(0)
  })

  it('DENY: empty or too-long text is refused', async () => {
    const conv = await start()
    await expect(send(C, conv, { body: '   ' })).rejects.toThrow(/bad text/)
    await expect(send(C, conv, { body: 'x'.repeat(4001) })).rejects.toThrow(/bad text/)
  })

  it('files: own private file of the right type, once', async () => {
    const conv = await start()
    await send(C, conv, { kind: 'photo', file: PF, name: 'dress.jpg' })
    await send(C, conv, { kind: 'pdf', file: PD, name: 'style.pdf' })
    await send(C, conv, { kind: 'voice', file: PV, dur: 12.34 })
    const rows = (await as(T, 'select kind, file_name, file_size, duration from public.messages order by created_at')).rows
    expect(rows.map((r) => r.kind)).toEqual(['photo', 'pdf', 'voice'])
    expect(Number(rows[2].duration)).toBe(12.3)
  })

  it("DENY (T-SEC-06): someone else's, public, reused or mistyped files", async () => {
    const conv = await start()
    await expect(send(C, conv, { kind: 'photo', file: PX })).rejects.toThrow(/file not available/)
    await expect(send(C, conv, { kind: 'photo', file: PUB })).rejects.toThrow(/file not available/)
    await expect(send(C, conv, { kind: 'pdf', file: PF })).rejects.toThrow(/wrong file type/)
    await expect(send(C, conv, { kind: 'voice', file: PV, dur: 0.5 })).rejects.toThrow(/bad voice length/)
    await expect(send(C, conv, { kind: 'voice', file: PV, dur: 301 })).rejects.toThrow(/bad voice length/)
    await send(C, conv, { kind: 'photo', file: PF })
    await expect(send(C, conv, { kind: 'photo', file: PF })).rejects.toThrow(/file not available/)
    await expect(send(C, conv, { kind: 'system', body: 'recommend' })).rejects.toThrow(/bad kind/)
  })

  it("DENY (T-SEC-06): a piece from another tailor, or a removed one", async () => {
    const conv = await start()
    await send(C, conv, { body: 'Hi, I would like this made.', piece: P1 })
    await expect(send(C, conv, { piece: P2 })).rejects.toThrow(/piece not available/)
    await seed(db, `update public.pieces set status = 'removed' where id = '${P1}'`)
    await expect(send(C, conv, { piece: P1 })).rejects.toThrow(/piece not available/)
  })

  it('DENY: private files are not visible to others through the files table', async () => {
    const conv = await start()
    await send(C, conv, { kind: 'photo', file: PF })
    expect((await as(T, `select id from public.files where id = '${PF}'`)).rows).toHaveLength(0)
    expect((await as('anon', `select id from public.files where id = '${PF}'`)).rows).toHaveLength(0)
    expect((await as(C, `select key from public.files where id = '${PF}'`)).rows).toHaveLength(1)
  })

  it('DENY: more than 60 messages a minute', async () => {
    const conv = await start()
    for (let i = 0; i < 60; i++) await send(C, conv, { body: `m${i}` })
    await expect(send(C, conv)).rejects.toThrow(/too many messages/)
  })
})

describe('read, archive, search', () => {
  it('opening marks read on every device; a new message unarchives', async () => {
    const conv = await start()
    await send(C, conv)
    await as(T, `select public.mark_read('${conv}')`)
    expect((await inbox(T, 'tailor')).rows[0].unread).toBe(false)
    await as(T, `select public.set_archived('${conv}', true)`)
    expect((await inbox(T, 'tailor')).rows[0].archived).toBe(true)
    // Archiving is per side.
    expect((await inbox(C, 'client')).rows[0].archived).toBe(false)
    await send(C, conv, { body: 'Are you there?' })
    expect((await inbox(T, 'tailor')).rows[0]).toMatchObject({ archived: false, unread: true })
  })

  it('search finds the conversation by words, ignoring accents', async () => {
    const conv = await start()
    await send(C, conv, { body: 'Une robe de mariée en dentelle' })
    expect((await as(C, `select * from public.search_messages('client', 'MARIEE')`)).rows).toHaveLength(1)
    expect((await as(T, `select * from public.search_messages('tailor', 'dentelle')`)).rows[0]).toMatchObject({ search_messages: conv })
    expect((await as(C, `select * from public.search_messages('client', 'x')`)).rows).toHaveLength(0)
  })
})

describe('delete for everyone (owner, M3 Q4)', () => {
  it('the sender deletes within 2 days; text, file and cached translation go', async () => {
    const conv = await start()
    const m = await send(C, conv, { body: 'Wrong person, sorry' })
    const f = await send(C, conv, { kind: 'photo', file: PF })
    const hash = (await one<{ h: string }>(C, `select encode(sha256(convert_to('en|fr|Wrong person, sorry', 'UTF8')), 'hex') as h`)).h
    await seed(db, `insert into public.translations (hash, result) values ('${hash}', 'Mauvaise personne')`)
    await as(C, `select public.delete_message('${m}')`)
    await as(C, `select public.delete_message('${f}')`)
    const rows = (await as(T, 'select body, deleted_at, file_name from public.messages order by created_at')).rows
    expect(rows.every((r) => r.body === '' && r.deleted_at !== null && r.file_name === '')).toBe(true)
    expect((await db.query(`select count(*)::int as n from public.translations`)).rows[0]).toEqual({ n: 0 })
    const file = await db.query<{ delete_after: string | null }>(`select delete_after from public.files where id = '${PF}'`)
    expect(file.rows[0].delete_after).not.toBeNull()
  })

  it('DENY: the other person, a second delete, or after 2 days', async () => {
    const conv = await start()
    const m = await send(C, conv)
    await expect(as(T, `select public.delete_message('${m}')`)).rejects.toThrow(/cannot delete/)
    await seed(db, `update public.messages set created_at = now() - interval '2 days 1 minute' where id = '${m}'`)
    await expect(as(C, `select public.delete_message('${m}')`)).rejects.toThrow(/too late/)
    const m2 = await send(C, conv)
    await as(C, `select public.delete_message('${m2}')`)
    await expect(as(C, `select public.delete_message('${m2}')`)).rejects.toThrow(/cannot delete/)
  })
})

describe('numbers shared by choice (AD-44, T-SEC-02)', () => {
  it('no number until shared; withdrawing hides it again', async () => {
    const conv = await start()
    await send(C, conv)
    expect((await one(T, `select public.other_phone('${conv}') as p`)).p).toBeNull()
    expect((await one(C, `select public.other_phone('${conv}') as p`)).p).toBeNull()
    await as(C, `select public.share_phone('${conv}', true)`)
    expect((await one(T, `select public.other_phone('${conv}') as p`)).p).toBe('+237690000001')
    expect((await inbox(T, 'tailor')).rows[0].other_shared).toBe(true)
    expect((await inbox(C, 'client')).rows[0].i_shared).toBe(true)
    await as(C, `select public.share_phone('${conv}', false)`)
    expect((await one(T, `select public.other_phone('${conv}') as p`)).p).toBeNull()
  })

  it("a tailor who shows their number on the workshop can be called; the client's stays hidden", async () => {
    const conv = await start()
    await as(T, `update public.tailor_profiles set show_phone = true where profile_id = '${T}'`)
    expect((await one(C, `select public.other_phone('${conv}') as p`)).p).toBe('+237690000002')
    expect((await inbox(C, 'client')).rows[0].other_has_phone).toBe(true)
    expect((await one(T, `select public.other_phone('${conv}') as p`)).p).toBeNull()
  })

  it('DENY: no conversation row or inbox field leaks a number', async () => {
    const conv = await start()
    await send(C, conv)
    const all = JSON.stringify([
      (await as(T, 'select * from public.conversations')).rows,
      (await as(T, 'select * from public.messages')).rows,
      (await inbox(T, 'tailor')).rows,
    ])
    expect(all).not.toContain('+2376')
  })
})

describe('recommend note (spec 1.5)', () => {
  it('once per 6 hours, in the recommender’s conversation', async () => {
    await as(C, `select public.recommend_tailor('${T}')`)
    await as(C, `select public.recommend_tailor('${T}')`)
    const rows = (await as(T, `select kind, body, sender_id from public.messages`)).rows
    expect(rows).toEqual([{ kind: 'system', body: 'recommend', sender_id: C }])
    await seed(db, `update public.messages set created_at = now() - interval '7 hours'`)
    await as(C, `select public.recommend_tailor('${T}')`)
    expect((await as(T, `select * from public.messages`)).rows).toHaveLength(2)
  })

  it('a tailor-only account or a self-recommend leaves no note', async () => {
    await as(T2, `select public.recommend_tailor('${T}')`)
    await as(T, `select public.recommend_tailor('${T}')`)
    expect((await db.query('select count(*)::int as n from public.messages')).rows[0]).toEqual({ n: 0 })
  })
})

describe('deleted accounts (P24, owner M3 Q6)', () => {
  it('the other person keeps the conversation and its files; sending is refused', async () => {
    const conv = await start()
    await send(C, conv, { body: 'My style' })
    await send(C, conv, { kind: 'photo', file: PF })
    await seed(db, `update public.files set attached = true where id = '${PUB}'`)
    await seed(db, `delete from auth.users where id = '${C}'`)
    const [row] = (await inbox(T, 'tailor')).rows
    expect(row).toMatchObject({ other_deleted: true, other_name: '' })
    const msgs = (await as(T, 'select sender_id, body from public.messages order by created_at')).rows
    expect(msgs).toEqual([{ sender_id: null, body: 'My style' }, { sender_id: null, body: '' }])
    await expect(send(T, conv, { body: 'Hello?' })).rejects.toThrow(/counterpart deleted/)
    // Their public image is cleaned up; the photo they sent in the chat stays.
    const doomed = (await db.query<{ id: string }>('select id from public.files_to_delete(100)')).rows.map((r) => r.id)
    expect(doomed).toContain(PUB)
    expect(doomed).not.toContain(PF)
  })

  it('when both people are gone, the second deletion works and the conversation and its files go', async () => {
    const conv = await start()
    await send(C, conv, { kind: 'photo', file: PF })
    await send(T, conv, { body: 'Merci' })
    await seed(db, `delete from auth.users where id = '${C}'`)
    await seed(db, `delete from auth.users where id = '${T}'`)
    const left = await db.query(`select 1 from public.conversations where id = '${conv}'`)
    expect(left.rows).toHaveLength(0)
    const msgs = await db.query(`select 1 from public.messages where conversation_id = '${conv}'`)
    expect(msgs.rows).toHaveLength(0)
    const doomed = (await db.query<{ id: string }>('select id from public.files_to_delete(100)')).rows.map((r) => r.id)
    expect(doomed).toContain(PF)
  })

  it('a private file still in a conversation is never cleaned up, even without an owner', async () => {
    const conv = await start()
    await send(C, conv, { kind: 'photo', file: PF })
    await seed(db, `delete from auth.users where id = '${C}'`)
    const doomed = (await db.query<{ id: string }>('select id from public.files_to_delete(100)')).rows.map((r) => r.id)
    expect(doomed).not.toContain(PF)
  })
})

describe('Worker helpers (server key)', () => {
  it('message_file only for participants, never for deleted messages', async () => {
    const conv = await start()
    const m = await send(C, conv, { kind: 'pdf', file: PD, name: 'style.pdf' })
    const forT = await db.query(`select * from public.message_file('${T}', '${m}')`)
    expect(forT.rows).toEqual([{ key: key(2, 'pdf'), mime: 'application/pdf', name: 'style.pdf' }])
    expect((await db.query(`select * from public.message_file('${C2}', '${m}')`)).rows).toHaveLength(0)
    await as(C, `select public.delete_message('${m}')`)
    expect((await db.query(`select * from public.message_file('${T}', '${m}')`)).rows).toHaveLength(0)
  })

  it('message_for_reader gives the text and both languages, to participants only', async () => {
    const conv = await start()
    const m = await send(T, conv, { body: 'Bonjour, oui je peux.' })
    expect((await db.query(`select * from public.message_for_reader('${C}', '${m}')`)).rows).toEqual([
      { body: 'Bonjour, oui je peux.', from_lang: 'fr', to_lang: 'en' },
    ])
    expect((await db.query(`select * from public.message_for_reader('${C2}', '${m}')`)).rows).toHaveLength(0)
  })

  it('use_ai counts per person per day', async () => {
    const use = async () => (await db.query<{ ok: boolean }>(`select public.use_ai('${C}', 2) as ok`)).rows[0].ok
    expect([await use(), await use(), await use()]).toEqual([true, true, false])
  })
})
