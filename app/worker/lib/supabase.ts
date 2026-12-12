/**
 * Real implementations of Store and AuthService on Supabase (server key, Worker only), plus the
 * Turnstile check and the WhatsApp reply. The server key never leaves the Worker (SEC-43).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { AuthService, Challenge, Deps, ProfileRow, Store } from './deps'

export interface SecretsEnv {
  SUPABASE_URL: string
  SUPABASE_PUBLISHABLE_KEY: string
  SUPABASE_SECRET_KEY?: string
  PIN_PEPPER?: string
  META_APP_SECRET?: string
  META_VERIFY_TOKEN?: string
  META_ACCESS_TOKEN?: string
  META_PHONE_NUMBER_ID?: string
  WHATSAPP_BUSINESS_NUMBER?: string
  TURNSTILE_SITE_KEY?: string
  TURNSTILE_SECRET_KEY?: string
  /** "whatsapp" or "off" (AD-41). Anything else counts as "whatsapp". */
  PHONE_CHECK?: string
  /** M6: opens /api/samples/* while sample accounts are made; delete the secret afterwards. */
  SAMPLE_TOKEN?: string
}

const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }

/** Throws on a Supabase error, without echoing details that may contain personal data. */
function ok<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`supabase: ${what} failed`)
  return res.data
}

export function supabaseStore(db: SupabaseClient): Store {
  return {
    async createChallenge(c) {
      const row = ok(
        await db
          .from('verification_challenges')
          .insert({ phone: c.phone, purpose: c.purpose, code_hash: c.codeHash, ip_hash: c.ipHash, expires_at: c.expiresAt, requested_by: c.requestedBy ?? null })
          .select('id')
          .single(),
        'createChallenge',
      ) as { id: string }
      return row.id
    },
    async recentChallenges(by, sinceIso) {
      let q = db.from('verification_challenges').select('created_at').gt('created_at', sinceIso)
      if (by.phone) q = q.eq('phone', by.phone)
      if (by.ipHash) q = q.eq('ip_hash', by.ipHash)
      return ok(await q.order('created_at', { ascending: false }).limit(50), 'recentChallenges') as { created_at: string }[]
    },
    async getChallenge(id) {
      return (ok(await db.from('verification_challenges').select('*').eq('id', id).maybeSingle(), 'getChallenge') as Challenge) ?? null
    },
    async findOpenChallenge(phone, codeHash, nowIso) {
      const rows = ok(
        await db
          .from('verification_challenges')
          .select('*')
          .eq('phone', phone)
          .eq('code_hash', codeHash)
          .is('confirmed_at', null)
          .gt('expires_at', nowIso)
          .order('created_at', { ascending: false })
          .limit(1),
        'findOpenChallenge',
      ) as Challenge[]
      return rows[0] ?? null
    },
    async confirmChallenge(id, nowIso) {
      ok(await db.from('verification_challenges').update({ confirmed_at: nowIso }).eq('id', id), 'confirmChallenge')
    },
    async useChallenge(id, purpose, confirmedAfterIso, nowIso) {
      const rows = ok(
        await db
          .from('verification_challenges')
          .update({ used_at: nowIso })
          .eq('id', id)
          .eq('purpose', purpose)
          .is('used_at', null)
          .gt('confirmed_at', confirmedAfterIso)
          .select('phone'),
        'useChallenge',
      ) as { phone: string }[]
      return rows[0]?.phone ?? null
    },
    async deleteOldChallenges(beforeIso) {
      ok(await db.from('verification_challenges').delete().lt('expires_at', beforeIso), 'deleteOldChallenges')
    },
    async guardGet(key) {
      return (ok(await db.from('login_guard').select('failures, locked_until').eq('key', key).maybeSingle(), 'guardGet') as {
        failures: number
        locked_until: string | null
      }) ?? null
    },
    async schemaVersion() {
      return (ok(await db.rpc('schema_version'), 'schemaVersion') as string | null) ?? null
    },
    async guardFail(key, lockAfter, baseMinutes, nowIso) {
      ok(await db.rpc('login_guard_fail', { p_key: key, p_lock_after: lockAfter, p_base_minutes: baseMinutes, p_now: nowIso }), 'guardFail')
    },
    async guardClear(key) {
      ok(await db.from('login_guard').delete().eq('key', key), 'guardClear')
    },
    async profileByPhone(phone) {
      return (ok(await db.from('profiles').select('id, phone, is_client, is_tailor, suspended_at, suspended_reason, is_sample').eq('phone', phone).maybeSingle(), 'profileByPhone') as ProfileRow) ?? null
    },
    async profileById(id) {
      return (ok(await db.from('profiles').select('id, phone, is_client, is_tailor, suspended_at, suspended_reason, is_sample').eq('id', id).maybeSingle(), 'profileById') as ProfileRow) ?? null
    },
    async createAccountRows(a) {
      ok(
        await db.rpc('create_account', {
          p_id: a.id,
          p_phone: a.phone,
          p_role: a.role,
          p_name: a.name,
          p_country: a.place.country,
          p_region: a.place.region,
          p_city: a.place.city,
          p_area: a.place.area,
          p_gender: a.genderSet,
          p_chat: a.chatLanguage,
          p_ui: a.uiLanguage,
          p_workshop: a.workshop,
          p_specialties: a.specialties,
          p_terms_version: a.termsVersion,
          p_phone_verified: a.phoneVerified,
        }),
        'createAccountRows',
      )
    },
    async createIdentityAccount(a) {
      ok(
        await db.rpc('create_identity_account', {
          p_id: a.id,
          p_email: a.email,
          p_contact_phone: a.contactPhone,
          p_role: a.role,
          p_name: a.name,
          p_country: a.place.country,
          p_region: a.place.region,
          p_city: a.place.city,
          p_area: a.place.area,
          p_gender: a.genderSet,
          p_chat: a.chatLanguage,
          p_ui: a.uiLanguage,
          p_workshop: a.workshop,
          p_specialties: a.specialties,
          p_terms_version: a.termsVersion,
        }),
        'createIdentityAccount',
      )
    },
    async updateProfile(id, patch) {
      ok(await db.from('profiles').update(patch).eq('id', id), 'updateProfile')
    },
    async audit(actor, action, detail = {}) {
      ok(await db.from('audit_log').insert({ actor, action, detail }), 'audit')
    },
    async markSample(id) {
      ok(await db.rpc('mark_sample', { p_id: id }), 'markSample')
    },
    async submitAppeal(id, text) {
      return ok(await db.rpc('submit_appeal', { p_person: id, p_text: text }), 'submitAppeal') as 'sent' | 'open' | 'not_suspended'
    },
    async appealStatus(id) {
      return (ok(await db.rpc('appeal_status', { p_person: id }), 'appealStatus') as string | null) ?? ''
    },
    async purgeAudit() {
      return (ok(await db.rpc('purge_audit_log'), 'purgeAudit') as number | null) ?? 0
    },
    async exportData(id) {
      return ok(await db.rpc('export_user_data', { uid: id }), 'exportData') as Record<string, unknown>
    },
    async auditedSince(actor, action, sinceIso) {
      const r = ok(
        await db.from('audit_log').select('id').eq('actor', actor).eq('action', action).gte('at', sinceIso).limit(1),
        'auditedSince',
      ) as unknown[] | null
      return (r ?? []).length > 0
    },
    async sampleIds() {
      return ((ok(await db.rpc('sample_ids'), 'sampleIds') as string[] | null) ?? []).map(String)
    },
    async revokeInactive(days) {
      return ok(await db.rpc('revoke_inactive_sessions', { days }), 'revokeInactive') as number
    },
  }
}

export function supabaseAuth(admin: SupabaseClient, url: string, publishableKey: string): AuthService {
  // A fresh, storage-free client per sign-in, so sessions never mix between requests.
  const publicClient = () => createClient(url, publishableKey, opts)
  return {
    async signIn(email, password) {
      const { data, error } = await publicClient().auth.signInWithPassword({ email, password })
      if (error || !data.session || !data.user) return null
      const s = data.session
      return {
        userId: data.user.id,
        session: { access_token: s.access_token, refresh_token: s.refresh_token, expires_in: s.expires_in, expires_at: s.expires_at },
      }
    },
    async createUser(email, password) {
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
      if (error) {
        if (error.status === 422 || /already/i.test(error.message)) return 'exists'
        throw new Error('supabase: createUser failed')
      }
      return data.user.id
    },
    async updateUser(userId, patch) {
      const { error } = await admin.auth.admin.updateUserById(userId, { ...patch, ...(patch.email ? { email_confirm: true } : {}) })
      if (error) throw new Error('supabase: updateUser failed')
    },
    async deleteUser(userId) {
      const { error } = await admin.auth.admin.deleteUser(userId)
      if (error) throw new Error('supabase: deleteUser failed')
    },
    async userIdFromToken(accessToken) {
      const { data, error } = await admin.auth.getUser(accessToken)
      return error || !data.user ? null : data.user.id
    },
    async identityFromToken(accessToken) {
      // getUser checks the token with Supabase Auth first; only then is its payload read for `amr`.
      const { data, error } = await admin.auth.getUser(accessToken)
      if (error || !data.user) return null
      return {
        userId: data.user.id,
        email: (data.user.email ?? '').toLowerCase(),
        emailConfirmed: !!data.user.email_confirmed_at,
        signedInAt: lastSignIn(accessToken),
      }
    },
    async signOutOthers(accessToken) {
      const { error } = await admin.auth.admin.signOut(accessToken, 'others')
      if (error) throw new Error('supabase: signOut failed')
    },
    async sendEmailCode(email) {
      const { error } = await publicClient().auth.signInWithOtp({ email, options: { shouldCreateUser: true } })
      if (!error) return 'sent'
      if (error.status === 429 || /rate limit|seconds/i.test(error.message)) return 'rate'
      throw new Error('supabase: sendEmailCode failed')
    },
    async signOutAll(accessToken) {
      const { error } = await admin.auth.admin.signOut(accessToken, 'global')
      if (error) throw new Error('supabase: signOut failed')
    },
  }
}

/** Cloudflare's published test secrets (always pass, report a dummy hostname): only for local runs. */
const TEST_SECRET = /^[123]x0{20,}/

/**
 * Cloudflare Turnstile server check (fails closed). Besides success, the token must have been made on our
 * own address (`hostname`) for this form (`action`), so a token from another site or another form is
 * refused (security review 2026-12-11, finding 6).
 */
export async function verifyTurnstile(
  secret: string | undefined,
  token: unknown,
  ip: string,
  expect: { action: string; hostname: string },
): Promise<boolean> {
  if (!secret || typeof token !== 'string' || !token || token.length > 2048) return false
  try {
    const form = new FormData()
    form.append('secret', secret)
    form.append('response', token)
    if (ip) form.append('remoteip', ip)
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(8000),
    })
    const data = (await res.json()) as { success?: boolean; hostname?: string; action?: string }
    if (data.success !== true) return false
    if (TEST_SECRET.test(secret)) return true
    return data.hostname === expect.hostname && data.action === expect.action
  } catch {
    return false
  }
}

/** Free-form WhatsApp reply through the Meta Cloud API. Never throws. */
export async function sendWhatsApp(env: SecretsEnv, to: string, text: string): Promise<void> {
  if (!env.META_ACCESS_TOKEN || !env.META_PHONE_NUMBER_ID) return
  try {
    await fetch(`https://graph.facebook.com/v23.0/${encodeURIComponent(env.META_PHONE_NUMBER_ID)}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.META_ACCESS_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: to.replace(/\D/g, ''), type: 'text', text: { body: text } }),
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    // Reply is a courtesy; the check itself already succeeded.
  }
}

/** Builds the real dependencies, or null when the server secrets are not set yet. */
export function makeDeps(env: SecretsEnv): Deps | null {
  if (!env.SUPABASE_SECRET_KEY || !env.PIN_PEPPER) return null
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, opts)
  return {
    store: supabaseStore(admin),
    auth: supabaseAuth(admin, env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY),
    human: (token, ip, expect) => verifyTurnstile(env.TURNSTILE_SECRET_KEY, token, ip, expect),
    whatsapp: (to, text) => sendWhatsApp(env, to, text),
    now: () => new Date(),
    config: {
      pepper: env.PIN_PEPPER,
      metaAppSecret: env.META_APP_SECRET ?? '',
      metaVerifyToken: env.META_VERIFY_TOKEN ?? '',
      whatsappNumber: (env.WHATSAPP_BUSINESS_NUMBER ?? '').replace(/\D/g, ''),
      turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? '',
      phoneCheck: env.PHONE_CHECK === 'off' ? 'off' : 'whatsapp',
      sampleToken: env.SAMPLE_TOKEN ?? '',
    },
  }
}

/** When the person last proved who they are: the newest `amr` timestamp in a verified access token. */
function lastSignIn(accessToken: string): number {
  try {
    const part = accessToken.split('.')[1] ?? ''
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { amr?: { timestamp?: number }[] }
    return Math.max(0, ...(payload.amr ?? []).map((a) => (typeof a.timestamp === 'number' ? a.timestamp : 0)))
  } catch {
    return 0
  }
}
