/**
 * M3b database rules: push subscriptions are out of the app's reach, the lock-screen switch, and
 * push_target (who to notify about a message, with what). Deny cases first (T-SEC-01).
 */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, runAs, seed } from './helpers'

const C = '00000000-0000-4000-8000-0000000000c1' // client (English)
const T = '00000000-0000-4000-8000-0000000000a1' // tailor (French)
const EP = 'https://fcm.googleapis.com/fcm/send/abc'
const P256 = 'B' + 'a'.repeat(86)
const AUTH = 'a'.repeat(22)

let db: PGlite
const as = <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => runAs<R>(db, who, sql, params)
const send = async (who: string, conv: string, kind = 'text', body = 'Bonjour, je voudrais une robe') =>
  (await as<{ id: string }>(who, `select public.send_message($1, $2, $3, null, null, null, null) as id`, [conv, kind, body])).rows[0].id
const target = async (m: string) => (await db.query(`select * from public.push_target('${m}')`)).rows

beforeEach(async () => {
  db = await createDb()
  await seed(
    db,
    `insert into auth.users (id) values ('${C}'), ('${T}');
     insert into public.profiles (id, phone, name, is_client, gender_set, country, city, chat_language, ui_language, last_role) values
       ('${C}', '+237690000001', 'Client One', true, 'female', 'CM', 'Douala', 'en', 'en', 'client');
     insert into public.profiles (id, phone, name, is_tailor, country, city, chat_language, ui_language, last_role) values
       ('${T}', '+237690000002', 'Amina', true, 'CM', 'Yaoundé', 'fr', 'fr', 'tailor');
     insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, city) values
       ('${T}', 'Atelier Éclat', array['Bridal'], 'CM', 'Yaoundé');`,
  )
})

const start = async () => (await as<{ id: string }>(C, `select public.start_conversation('${T}') as id`)).rows[0].id

describe('DENY: the app cannot reach subscriptions or the Worker lookup', () => {
  it('signed-in people and visitors cannot read, add or remove subscriptions', async () => {
    await seed(db, `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('${C}', '${EP}', '${P256}', '${AUTH}')`)
    for (const who of [C, 'anon']) {
      await expect(as(who, 'select * from public.push_subscriptions')).rejects.toThrow(/permission denied/)
      await expect(
        as(who, `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('${C}', 'https://x', '${P256}', '${AUTH}')`),
      ).rejects.toThrow(/permission denied/)
      await expect(as(who, 'delete from public.push_subscriptions')).rejects.toThrow(/permission denied/)
    }
  })

  it('push_target is for the server key only', async () => {
    const conv = await start()
    const m = await send(C, conv)
    await expect(as(C, `select * from public.push_target('${m}')`)).rejects.toThrow(/permission denied/)
    await expect(as('anon', `select * from public.push_target('${m}')`)).rejects.toThrow(/permission denied/)
  })

  it('a person can only change their own lock-screen switch, and nothing else that way', async () => {
    await as(C, `update public.profiles set notify_preview = false where id = '${T}'`)
    expect((await db.query(`select notify_preview from public.profiles where id = '${T}'`)).rows).toEqual([{ notify_preview: true }])
    await as(C, `update public.profiles set notify_preview = false where id = '${C}'`)
    expect((await db.query(`select notify_preview from public.profiles where id = '${C}'`)).rows).toEqual([{ notify_preview: false }])
  })

  it('a subscription must be an https address with keys of the right size', async () => {
    const bad = [
      `('${C}', 'http://fcm.googleapis.com/x', '${P256}', '${AUTH}')`,
      `('${C}', '${EP}', 'short', '${AUTH}')`,
      `('${C}', '${EP}', '${P256}', 'x')`,
    ]
    for (const v of bad)
      await expect(seed(db, `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ${v}`)).rejects.toThrow(/check/)
  })
})

describe('push_target', () => {
  it('a client message goes to the tailor, in the tailor\'s language, named by the client', async () => {
    const conv = await start()
    const m = await send(C, conv, 'text', 'Hello, a dress please')
    expect(await target(m)).toEqual([
      {
        recipient: T,
        conversation_id: conv,
        recipient_role: 'tailor',
        sender_name: 'Client One',
        kind: 'text',
        body: 'Hello, a dress please',
        ui_language: 'fr',
        preview: true,
      },
    ])
  })

  it('a tailor reply goes to the client, named by the workshop, with the client\'s lock-screen choice', async () => {
    const conv = await start()
    await send(C, conv)
    await seed(db, `update public.profiles set notify_preview = false where id = '${C}'`)
    const m = await send(T, conv, 'text', 'Oui')
    expect(await target(m)).toMatchObject([{ recipient: C, recipient_role: 'client', sender_name: 'Atelier Éclat', ui_language: 'en', preview: false }])
  })

  it('nobody is notified for system notes, deleted messages or a person who is gone', async () => {
    const conv = await start()
    await as(C, `select public.recommend_tailor('${T}')`)
    const note = (await db.query<{ id: string }>(`select id from public.messages where kind = 'system'`)).rows[0].id
    expect(await target(note)).toHaveLength(0)

    const m = await send(C, conv)
    await as(C, `select public.delete_message('${m}')`)
    expect(await target(m)).toHaveLength(0)

    const m2 = await send(C, conv)
    await seed(db, `delete from auth.users where id = '${T}'`)
    expect(await target(m2)).toHaveLength(0)
  })

  it('subscriptions go with the account', async () => {
    await seed(db, `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('${C}', '${EP}', '${P256}', '${AUTH}')`)
    await seed(db, `delete from auth.users where id = '${C}'`)
    expect((await db.query('select 1 from public.push_subscriptions')).rows).toHaveLength(0)
  })
})
