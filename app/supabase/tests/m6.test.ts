/**
 * M6 database rules: admins (T-SEC-07, T-F-25), reports, blocks, suspension, hidden and flagged
 * listings (T-F-13), data download, sample accounts. Deny cases first.
 */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, runAs, seed } from './helpers'

const C = '00000000-0000-4000-8000-0000000000c1' // client
const C2 = '00000000-0000-4000-8000-0000000000c2' // another client
const T = '00000000-0000-4000-8000-0000000000a1' // tailor
const A = '00000000-0000-4000-8000-0000000000d1' // admin (a client account)
const P1 = '00000000-0000-4000-8000-0000000000b1' // T's piece

let db: PGlite
const as = <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => runAs<R>(db, who, sql, params)
const one = async <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) =>
  (await as<R>(who, sql, params)).rows[0]
const owner = async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<R>(sql, params)).rows
const start = async (who = C) => (await one<{ id: string }>(who, `select public.start_conversation($1) as id`, [T])).id
const send = async (who: string, conv: string, body = 'Bonjour') =>
  (await one<{ id: string }>(who, `select public.send_message($1, 'text', $2, null, null, null, null) as id`, [conv, body])).id

beforeEach(async () => {
  db = await createDb()
  await seed(
    db,
    `insert into auth.users (id) values ('${C}'), ('${C2}'), ('${T}'), ('${A}');
     insert into public.profiles (id, phone, name, is_client, gender_set, country, city, last_role) values
       ('${C}', '+237690000001', 'Client One', true, 'female', 'CM', 'Douala', 'client'),
       ('${C2}', '+237690000004', 'Client Two', true, 'male', 'CM', 'Douala', 'client'),
       ('${A}', '+237690000009', 'Admin', true, 'female', 'CM', 'Douala', 'client');
     insert into public.profiles (id, phone, name, is_tailor, country, city, last_role) values
       ('${T}', '+237690000002', 'Amina', true, 'CM', 'Yaoundé', 'tailor');
     insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, city, show_phone) values
       ('${T}', 'Atelier Éclat', array['Bridal'], 'CM', 'Yaoundé', true);
     insert into public.pieces (id, tailor_id, shelf, garment_type, name) values ('${P1}', '${T}', 'make', 'kaba', 'Kaba');
     insert into public.admins (profile_id) values ('${A}');`,
  )
})

describe('DENY: admin functions refuse everyone else (T-SEC-07)', () => {
  const calls: [string, unknown[]][] = [
    [`select * from public.admin_reports('open')`, []],
    [`select public.admin_counts()`, []],
    [`select * from public.admin_digest()`, []],
    [`select * from public.admin_flagged_pieces()`, []],
    [`select * from public.admin_suspended()`, []],
    [`select * from public.admin_type_requests()`, []],
    [`select public.admin_set_piece_hidden($1, true)`, [P1]],
    [`select public.admin_keep_piece($1)`, [P1]],
    [`select public.admin_suspend($1, 'x')`, [C2]],
    [`select public.admin_unsuspend($1)`, [C2]],
    [`select public.admin_resolve_report(gen_random_uuid(), 'dismissed')`, []],
    [`select * from public.admin_report_messages(gen_random_uuid())`, []],
    [`select public.admin_add_type(null, 'capes', 'Cape', 'Cape')`, []],
    [`select public.admin_reject_appeal($1)`, [C2]],
  ]
  it.each(calls)('%s → refused for a client, a tailor and a visitor', async (sql, params) => {
    for (const who of [C, T]) await expect(as(who, sql, params)).rejects.toThrow(/admins only/)
    await expect(as('anon', sql, params)).rejects.toThrow()
  })

  it('app users cannot read or write admins, reports or blocks directly', async () => {
    for (const table of ['admins', 'reports', 'blocks', 'appeals']) {
      await expect(as(C, `select * from public.${table}`)).rejects.toThrow(/permission denied/)
    }
    await expect(as(C, `insert into public.admins (profile_id) values ($1)`, [C])).rejects.toThrow(/permission denied/)
    await expect(as(C, `update public.profiles set is_sample = true where id = $1`, [C])).rejects.toThrow(/permission denied/)
    await expect(as(C, `update public.profiles set suspended_at = null where id = $1`, [C])).rejects.toThrow(/permission denied/)
    await expect(as(C, `select public.mark_sample($1)`, [C])).rejects.toThrow(/permission denied/)
    // Appeals and the log clean-up are for the Worker only.
    await expect(as(C, `select public.submit_appeal($1, 'please')`, [C])).rejects.toThrow(/permission denied/)
    await expect(as(C, `select public.appeal_status($1)`, [C])).rejects.toThrow(/permission denied/)
    await expect(as(C, `select public.purge_audit_log()`)).rejects.toThrow(/permission denied/)
  })

  it('a tailor cannot hide or un-hide pieces themself', async () => {
    await expect(as(T, `update public.pieces set status = 'hidden' where id = $1`, [P1])).rejects.toThrow(/admins only/)
    await one(A, `select public.admin_set_piece_hidden($1, true)`, [P1])
    await expect(as(T, `update public.pieces set status = 'active' where id = $1`, [P1])).rejects.toThrow(/hidden by the admin/)
  })
})

describe('reports', () => {
  it('a listing and a workshop can be reported once while open; the admin sees them', async () => {
    await one(C, `select public.report('piece', $1, null, 'not_clothing', 'A shoe')`, [P1])
    await one(C, `select public.report('piece', $1, null, 'not_clothing', 'Again')`, [P1]) // ignored
    await one(C2, `select public.report('workshop', $1, null, 'fraud', '')`, [T])
    const rows = (await as<{ kind: string; same_target: number; workshop: string }>(A, `select * from public.admin_reports('open')`)).rows
    expect(rows.map((r) => r.kind).sort()).toEqual(['piece', 'workshop'])
    expect(rows.every((r) => r.workshop === 'Atelier Éclat')).toBe(true)
  })

  it('refuses bad reasons, own items and people without a conversation', async () => {
    await expect(as(C, `select public.report('piece', $1, null, 'ugly', '')`, [P1])).rejects.toThrow()
    await expect(as(T, `select public.report('piece', $1, null, 'other', '')`, [P1])).rejects.toThrow(/nothing to report/)
    await expect(as(C, `select public.report('person', $1, null, 'harassment', '')`, [T])).rejects.toThrow(/nothing to report/)
  })

  it('a person report attaches only their message; the admin reads it and ten before, logged', async () => {
    const conv = await start()
    for (let i = 0; i < 12; i++) await send(C, conv, `c${i}`)
    const bad = await send(T, conv, 'rude words')
    await expect(as(T, `select public.report('person', $1, $2, 'harassment', '')`, [C, bad])).rejects.toThrow(/message not found/)
    await one(C, `select public.report('person', $1, $2, 'harassment', 'see message')`, [T, bad])
    const rep = (await one<{ id: string; has_message: boolean }>(A, `select * from public.admin_reports('open')`))!
    expect(rep.has_message).toBe(true)
    const msgs = (await as<{ body: string; from_reported: boolean }>(A, `select * from public.admin_report_messages($1)`, [rep.id])).rows
    expect(msgs).toHaveLength(11)
    expect(msgs.at(-1)).toMatchObject({ body: 'rude words', from_reported: true })
    expect((await owner(`select action from public.audit_log where action = 'admin_read_report'`)).length).toBe(1)
  })

  it('resolve: dismiss moves it out of the open list', async () => {
    await one(C, `select public.report('piece', $1, null, 'offensive', '')`, [P1])
    const id = (await one<{ id: string }>(A, `select id from public.admin_reports('open')`))!.id
    await one(A, `select public.admin_resolve_report($1, 'dismissed')`, [id])
    expect((await as(A, `select * from public.admin_reports('open')`)).rows).toHaveLength(0)
    expect((await as(A, `select * from public.admin_reports('dismissed')`)).rows).toHaveLength(1)
  })
})

describe('blocks', () => {
  it('block stops messages both ways, new conversations and numbers; unblock restores them', async () => {
    const conv = await start()
    await send(C, conv)
    await one(C, `select public.set_block($1, true)`, [T])
    expect((await one<{ b: boolean }>(C, `select public.i_blocked($1) as b`, [T]))!.b).toBe(true)
    await expect(send(C, conv)).rejects.toThrow(/blocked/)
    await expect(send(T, conv)).rejects.toThrow(/blocked/)
    expect((await one<{ p: string | null }>(C, `select public.tailor_phone($1) as p`, [T]))!.p).toBeNull()
    expect((await as(C, `select * from public.my_blocks()`)).rows).toHaveLength(1)
    await one(C, `select public.set_block($1, false)`, [T])
    await send(T, conv)
  })

  it('a tailor who blocks a client disappears from that client only', async () => {
    await one(T, `select public.set_block($1, true)`, [C])
    expect((await as(C, `select id from public.public_tailors`)).rows).toHaveLength(0)
    expect((await as(C, `select id from public.pieces`)).rows).toHaveLength(0)
    expect((await as(C, `select * from public.search_catalogue('atelier')`)).rows).toHaveLength(0)
    await expect(as(C, `select public.start_conversation($1)`, [T])).rejects.toThrow(/blocked/)
    expect((await as(C2, `select id from public.public_tailors`)).rows).toHaveLength(1)
  })

  it('cannot block yourself or nobody', async () => {
    await expect(as(C, `select public.set_block($1, true)`, [C])).rejects.toThrow(/no such person/)
    await expect(as(C, `select public.set_block(gen_random_uuid(), true)`)).rejects.toThrow(/no such person/)
  })
})

describe('admin actions', () => {
  it('hide a listing: gone for the public, kept for its tailor, reports closed', async () => {
    await one(C, `select public.report('piece', $1, null, 'not_clothing', '')`, [P1])
    await one(A, `select public.admin_set_piece_hidden($1, true)`, [P1])
    expect((await as('anon', `select id from public.pieces`)).rows).toHaveLength(0)
    expect((await as(T, `select status from public.pieces`)).rows).toEqual([{ status: 'hidden' }])
    expect((await as(A, `select * from public.admin_reports('actioned')`)).rows).toHaveLength(1)
    await one(A, `select public.admin_set_piece_hidden($1, false)`, [P1])
    expect((await as('anon', `select id from public.pieces`)).rows).toHaveLength(1)
  })

  it('suspend: sessions ended, workshop hidden, listed; unsuspend restores', async () => {
    await seed(db, `insert into auth.sessions (user_id) values ('${T}'); insert into auth.refresh_tokens (user_id, token) values ('${T}', 'x');`)
    await one(A, `select public.admin_suspend($1, 'Repeated fraud reports')`, [T])
    expect(await owner(`select * from auth.sessions where user_id = '${T}'`)).toHaveLength(0)
    expect(await owner(`select * from auth.refresh_tokens where user_id = '${T}'`)).toHaveLength(0)
    expect((await as('anon', `select id from public.public_tailors`)).rows).toHaveLength(0)
    expect((await as('anon', `select id from public.pieces`)).rows).toHaveLength(0)
    expect((await as(A, `select * from public.admin_suspended()`)).rows).toHaveLength(1)
    await expect(as(A, `select public.admin_suspend($1, '')`, [A])).rejects.toThrow(/not yourself/)
    // M7 fix: no new chat with, and no recommendation of, a suspended tailor.
    await expect(as(C, `select public.start_conversation($1)`, [T])).rejects.toThrow(/no such tailor/)
    await one(C, `select public.recommend_tailor($1)`, [T])
    expect(await owner(`select id from public.conversations`)).toHaveLength(0)
    await one(A, `select public.admin_unsuspend($1)`, [T])
    expect((await as('anon', `select id from public.public_tailors`)).rows).toHaveLength(1)
    // M7 fix: unsuspending someone not suspended (or unknown) is an error, not a silent no-op.
    await expect(as(A, `select public.admin_unsuspend($1)`, [T])).rejects.toThrow(/person not found/)
    await expect(as(A, `select public.admin_unsuspend(gen_random_uuid())`)).rejects.toThrow(/person not found/)
    expect(await start()).toBeTruthy()
    const actions = (await owner<{ action: string }>(`select action from public.audit_log order by id`)).map((r) => r.action)
    expect(actions).toEqual(expect.arrayContaining(['admin_suspend', 'admin_unsuspend']))
  })

  it('suspension needs a reason; one appeal at a time; the admin keeps or lifts it', async () => {
    await expect(as(A, `select public.admin_suspend($1, ' ')`, [T])).rejects.toThrow(/reason needed/)
    expect((await owner<{ r: string }>(`select public.submit_appeal($1, 'I did nothing wrong') as r`, [T]))[0].r).toBe('not_suspended')
    await one(A, `select public.admin_suspend($1, 'Fake pieces')`, [T])
    expect((await owner<{ r: string }>(`select public.appeal_status($1) as r`, [T]))[0].r).toBe('')
    expect((await owner<{ r: string }>(`select public.submit_appeal($1, 'I did nothing wrong') as r`, [T]))[0].r).toBe('sent')
    expect((await owner<{ r: string }>(`select public.submit_appeal($1, 'again') as r`, [T]))[0].r).toBe('open')
    const row = (await as<{ appeal_text: string; appeal_status: string; reason: string }>(A, `select * from public.admin_suspended()`)).rows[0]
    expect(row).toMatchObject({ appeal_text: 'I did nothing wrong', appeal_status: 'open', reason: 'Fake pieces' })
    expect((await one<{ c: { open_appeals: number } }>(A, `select public.admin_counts() as c`))!.c.open_appeals).toBe(1)
    await one(A, `select public.admin_reject_appeal($1)`, [T])
    expect((await owner<{ r: string }>(`select public.appeal_status($1) as r`, [T]))[0].r).toBe('rejected')
    await expect(as(A, `select public.admin_reject_appeal($1)`, [T])).rejects.toThrow(/no open appeal/)
    expect((await owner<{ r: string }>(`select public.submit_appeal($1, 'second try') as r`, [T]))[0].r).toBe('sent')
    await one(A, `select public.admin_unsuspend($1)`, [T])
    expect(await owner(`select status from public.appeals where person_id = $1 order by created_at`, [T])).toEqual([{ status: 'rejected' }, { status: 'accepted' }])
  })

  it('the audit log keeps one year', async () => {
    await seed(db, `insert into public.audit_log (actor, action, detail, at) values (null, 'old', '{}', now() - interval '13 months'), (null, 'recent', '{}', now() - interval '11 months');`)
    expect((await owner<{ n: number }>(`select public.purge_audit_log() as n`))[0].n).toBe(1)
    expect((await owner<{ action: string }>(`select action from public.audit_log where action in ('old', 'recent')`)).map((r) => r.action)).toEqual(['recent'])
  })

  it('flagged piece: the tailor\'s phone flags it, the admin keeps it', async () => {
    await expect(as(C, `select public.flag_piece($1, 'shoe')`, [P1])).rejects.toThrow(/piece not found/)
    await one(T, `select public.flag_piece($1, 'shoe')`, [P1])
    expect((await as(A, `select * from public.admin_flagged_pieces()`)).rows).toHaveLength(1)
    await one(A, `select public.admin_keep_piece($1)`, [P1])
    expect((await as(A, `select * from public.admin_flagged_pieces()`)).rows).toHaveLength(0)
  })

  it('counts leave out sample accounts; type requests become types', async () => {
    await seed(db, `select public.mark_sample('${C2}');`)
    const c = (await one<{ c: Record<string, number> }>(A, `select public.admin_counts() as c`))!.c
    expect(c.clients).toBe(2)
    expect(c.samples).toBe(1)
    await one(T, `insert into public.type_suggestions (text) values ('Capes')`)
    const req = (await one<{ id: string }>(A, `select id from public.admin_type_requests()`))!.id
    await one(A, `select public.admin_add_type($1, 'capes', 'Cape', 'Cape')`, [req])
    expect((await as('anon', `select id from public.garment_types where id = 'capes'`)).rows).toHaveLength(1)
    expect((await as(A, `select * from public.admin_type_requests()`)).rows).toHaveLength(0)
  })

  it('sample tag shows on the public workshop', async () => {
    await seed(db, `select public.mark_sample('${T}');`)
    expect((await one<{ is_sample: boolean }>('anon', `select is_sample from public.public_tailors`))!.is_sample).toBe(true)
    expect(await owner(`select * from public.sample_ids()`)).toHaveLength(1)
  })
})

describe('download my data', () => {
  it('holds only the caller\'s own data', async () => {
    const conv = await start()
    await send(C, conv, 'my message')
    await send(T, conv, 'their message')
    const data = (await owner<{ d: Record<string, unknown> }>(`select public.export_user_data($1) as d`, [C]))[0].d
    expect((data.profile as { phone: string }).phone).toBe('+237690000001')
    expect(data.messages_sent).toEqual([expect.objectContaining({ text: 'my message', to: 'Amina' })])
    expect(JSON.stringify(data)).not.toContain('their message')
    expect(JSON.stringify(data)).not.toContain('+237690000002')
    // Only the Worker (after the PIN) may call it: not the app, signed in or not.
    await expect(as('anon', `select public.export_user_data($1)`, [C])).rejects.toThrow(/permission denied/)
    await expect(as(C, `select public.export_user_data($1)`, [C])).rejects.toThrow(/permission denied/)
  })
})
