/**
 * M9 database rules: identity accounts (Google or email code), the unverified contact number (R3),
 * one account per email (R7) and the suspension hook (R8). Deny cases first.
 */
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, runAs, seed } from './helpers'

const T = '00000000-0000-4000-8000-0000000000a1' // phone tailor
const E = '00000000-0000-4000-8000-0000000000e1' // identity client (email)
const E2 = '00000000-0000-4000-8000-0000000000e2' // second identity user, no profile yet
const VICTIM_PHONE = '+237690000009' // a real person's number, typed by E as a contact number

let db: PGlite
const as = <R = Record<string, unknown>>(who: string, sql: string, params: unknown[] = []) => runAs<R>(db, who, sql, params)
const createIdentity = (id: string, email: string, contact: string, role = 'client') =>
  seed(
    db,
    `select public.create_identity_account('${id}', '${email}', '${contact}', '${role}', 'Ama', 'GH', 'Greater Accra', 'Accra', '',
       ${role === 'client' ? "'female'" : 'null'}, 'en', 'en', ${role === 'tailor' ? "'Ama Sews'" : "''"},
       ${role === 'tailor' ? "array['Bridal']" : "'{}'::text[]"}, '0.1')`,
  )

beforeEach(async () => {
  db = await createDb()
  await seed(
    db,
    `insert into auth.users (id) values ('${T}'), ('${E}'), ('${E2}');
     insert into public.profiles (id, phone, name, is_tailor, country, city, last_role) values
       ('${T}', '+237690000002', 'Tailor', true, 'CM', 'Yaoundé', 'tailor');
     insert into public.tailor_profiles (profile_id, workshop_name, specialties, country, city) values
       ('${T}', 'Atelier T', array['Bridal'], 'CM', 'Yaoundé');`,
  )
  await createIdentity(E, 'ama@example.com', VICTIM_PHONE)
})

describe('create_identity_account', () => {
  it('DENY: app users and visitors cannot call it', async () => {
    for (const who of [E2, 'anon']) {
      await expect(
        as(who, `select public.create_identity_account($1, 'x@example.com', '+237690000010', 'client', 'X', 'CM', '', 'Douala', '',
                 'female', 'en', 'en', '', '{}', '0.1')`, [E2]),
      ).rejects.toThrow(/permission denied/)
    }
  })

  it('DENY (R7): a second account with the same email is refused', async () => {
    await expect(createIdentity(E2, 'ama@example.com', '+237690000011')).rejects.toThrow(/profiles_email_key|duplicate/)
  })

  it('DENY: an account cannot be both kinds, or neither', async () => {
    await expect(seed(db, `update public.profiles set phone = '+237690000012' where id = '${E}'`)).rejects.toThrow(/profiles_one_kind/)
    await expect(seed(db, `update public.profiles set email = 'x@example.com' where id = '${T}'`)).rejects.toThrow(/profiles_one_kind/)
  })

  it('DENY: an email must be lower case and look like an email', async () => {
    await expect(createIdentity(E2, 'Not An Email', '+237690000011')).rejects.toThrow(/check/)
  })

  it('makes the profile, the consent and an audit entry; the contact number is not verified', async () => {
    const p = (await db.query<{ phone: string | null; email: string; contact_phone: string; phone_verified: boolean; is_client: boolean }>(
      `select phone, email, contact_phone, phone_verified, is_client from public.profiles where id = '${E}'`,
    )).rows[0]
    expect(p).toEqual({ phone: null, email: 'ama@example.com', contact_phone: VICTIM_PHONE, phone_verified: false, is_client: true })
    expect((await db.query(`select 1 from public.consents where profile_id = '${E}'`)).rows).toHaveLength(1)
    expect((await db.query(`select 1 from public.audit_log where actor = '${E}' and action = 'signup'`)).rows).toHaveLength(1)
  })

  it('a tailor identity account gets a workshop', async () => {
    await createIdentity(E2, 'kofi@example.com', '+237690000011', 'tailor')
    expect((await db.query(`select workshop_name from public.tailor_profiles where profile_id = '${E2}'`)).rows).toEqual([{ workshop_name: 'Ama Sews' }])
  })

  it('two people may type the same contact number (it proves nothing)', async () => {
    await createIdentity(E2, 'kofi@example.com', VICTIM_PHONE)
    expect((await db.query(`select 1 from public.profiles where contact_phone = '${VICTIM_PHONE}'`)).rows).toHaveLength(2)
  })
})

describe('R3: an unverified contact number links nothing', () => {
  it("DENY: a walk-in saved under that number is not linked to the identity account, and no invite reaches it", async () => {
    await as(T, `select public.add_walk_in('Victim', $1, 'female', false, null, null, '0.1')`, [VICTIM_PHONE])
    const w = (await db.query<{ linked_profile_id: string | null }>(`select linked_profile_id from public.walk_in_clients`)).rows[0]
    expect(w.linked_profile_id).toBeNull()
    expect((await as(E, 'select * from public.my_invites()')).rows).toHaveLength(0)
  })

  it('DENY: the contact number is never shown to others as a phone', async () => {
    const conv = (await as<{ id: string }>(E, `select public.start_conversation('${T}') as id`)).rows[0].id
    await as(E, `select public.share_phone($1, true)`, [conv])
    expect((await as<{ p: string | null }>(T, `select public.other_phone($1) as p`, [conv])).rows[0].p).toBeNull()
  })

  it('DENY: the person cannot change their own email or contact number directly', async () => {
    await expect(as(E, `update public.profiles set email = 'other@example.com' where id = '${E}'`)).rejects.toThrow(/permission denied/)
    await expect(as(E, `update public.profiles set contact_phone = '+237690000013' where id = '${E}'`)).rejects.toThrow(/permission denied/)
  })
})

describe('R8: suspension hook', () => {
  const hook = (id: string) =>
    db.query<{ r: { error?: { http_code: number; message: string } } }>(`select public.custom_access_token_hook($1::jsonb) as r`, [
      JSON.stringify({ user_id: id, claims: { sub: id } }),
    ])

  it('DENY: app users and visitors cannot call the hook', async () => {
    await expect(as(E, `select public.custom_access_token_hook('{}'::jsonb)`)).rejects.toThrow(/permission denied/)
    await expect(as('anon', `select public.custom_access_token_hook('{}'::jsonb)`)).rejects.toThrow(/permission denied/)
  })

  it('DENY: a suspended identity account gets no token', async () => {
    await seed(db, `update public.profiles set suspended_at = now(), suspended_reason = 'spam' where id = '${E}'`)
    expect((await hook(E)).rows[0].r.error).toEqual({ http_code: 403, message: 'suspended' })
  })

  it('lets active accounts, accounts still finishing sign-up and phone accounts through unchanged', async () => {
    for (const id of [E, E2, T]) expect((await hook(id)).rows[0].r).toEqual({ user_id: id, claims: { sub: id } })
    // A suspended phone account is refused by the Worker (with the reason and the appeal), not here.
    await seed(db, `update public.profiles set suspended_at = now(), suspended_reason = 'spam' where id = '${T}'`)
    expect((await hook(T)).rows[0].r.error).toBeUndefined()
  })
})

describe('download my data', () => {
  it('includes the email and the contact number', async () => {
    const d = (await db.query<{ d: { profile: Record<string, unknown> } }>(`select public.export_user_data('${E}') as d`)).rows[0].d
    expect(d.profile.email).toBe('ama@example.com')
    expect(d.profile.contact_phone).toBe(VICTIM_PHONE)
  })
})
