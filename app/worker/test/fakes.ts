/** In-memory stand-ins for Store and AuthService, for route tests. No network, no real data. */
import type { AuthService, Challenge, Deps, ProfileRow, Session, Store } from '../lib/deps'

export class MemoryStore implements Store {
  challenges: (Challenge & { ip_hash: string })[] = []
  guard = new Map<string, { failures: number; locked_until: string | null }>()
  profiles: (ProfileRow & { last_role?: string; last_seen_at?: string; extra?: unknown })[] = []
  audits: { actor: string | null; action: string; at: string }[] = []
  failNextAccount = false
  revoked = 0
  constructor(private clock: () => Date) {}

  async createChallenge(c: { phone: string; purpose: Challenge['purpose']; codeHash: string; ipHash: string; expiresAt: string; requestedBy?: string | null }) {
    const id = crypto.randomUUID()
    this.challenges.push({
      id,
      phone: c.phone,
      purpose: c.purpose,
      code_hash: c.codeHash,
      ip_hash: c.ipHash,
      created_at: this.clock().toISOString(),
      expires_at: c.expiresAt,
      confirmed_at: null,
      used_at: null,
      requested_by: c.requestedBy ?? null,
    })
    return id
  }
  async recentChallenges(by: { phone?: string; ipHash?: string }, sinceIso: string) {
    return this.challenges
      .filter((c) => c.created_at > sinceIso && (!by.phone || c.phone === by.phone) && (!by.ipHash || c.ip_hash === by.ipHash))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      .map((c) => ({ created_at: c.created_at }))
  }
  async getChallenge(id: string) {
    return this.challenges.find((c) => c.id === id) ?? null
  }
  async findOpenChallenge(phone: string, codeHash: string, nowIso: string) {
    return (
      [...this.challenges]
        .reverse()
        .find((c) => c.phone === phone && c.code_hash === codeHash && !c.confirmed_at && c.expires_at > nowIso) ?? null
    )
  }
  async confirmChallenge(id: string, nowIso: string) {
    const c = this.challenges.find((x) => x.id === id)
    if (c) c.confirmed_at = nowIso
  }
  async useChallenge(id: string, purpose: Challenge['purpose'], confirmedAfterIso: string, nowIso: string) {
    const c = this.challenges.find((x) => x.id === id)
    if (!c || c.purpose !== purpose || c.used_at || !c.confirmed_at || c.confirmed_at <= confirmedAfterIso) return null
    c.used_at = nowIso
    return c.phone
  }
  async deleteOldChallenges(beforeIso: string) {
    this.challenges = this.challenges.filter((c) => c.expires_at >= beforeIso)
  }
  schema: string | null = null
  async schemaVersion() {
    return this.schema
  }
  async guardGet(key: string) {
    return this.guard.get(key) ?? null
  }
  /** Same rule as public.login_guard_fail. */
  async guardFail(key: string, lockAfter: number, baseMinutes: number, nowIso: string) {
    const failures = (this.guard.get(key)?.failures ?? 0) + 1
    const was = this.guard.get(key)?.locked_until ?? null
    const minutes = failures >= lockAfter ? Math.min(1440, baseMinutes * 2 ** Math.min(failures - lockAfter, 20)) : 0
    this.guard.set(key, { failures, locked_until: minutes ? new Date(new Date(nowIso).getTime() + minutes * 60_000).toISOString() : was })
  }
  async guardClear(key: string) {
    this.guard.delete(key)
  }
  async profileByPhone(phone: string) {
    return this.profiles.find((p) => p.phone === phone) ?? null
  }
  async profileById(id: string) {
    return this.profiles.find((p) => p.id === id) ?? null
  }
  async markSample(id: string) {
    const p = this.profiles.find((x) => x.id === id)
    if (p) p.is_sample = true
  }
  async sampleIds() {
    return this.profiles.filter((p) => p.is_sample).map((p) => p.id)
  }
  async createAccountRows(a: Parameters<Store['createAccountRows']>[0]) {
    if (this.failNextAccount) {
      this.failNextAccount = false
      throw new Error('db down')
    }
    this.profiles.push({ id: a.id, phone: a.phone, is_client: a.role === 'client', is_tailor: a.role === 'tailor', extra: a })
  }
  async createIdentityAccount(a: Parameters<Store['createIdentityAccount']>[0]) {
    this.profiles.push({ id: a.id, phone: null, is_client: a.role === 'client', is_tailor: a.role === 'tailor', extra: a })
  }
  async updateProfile(id: string, patch: Record<string, unknown>) {
    const p = this.profiles.find((x) => x.id === id)
    if (p) Object.assign(p, patch)
  }
  async audit(actor: string | null, action: string) {
    this.audits.push({ actor, action, at: this.clock().toISOString() })
  }
  async auditedSince(actor: string, action: string, sinceIso: string) {
    return this.audits.some((a) => a.actor === actor && a.action === action && a.at >= sinceIso)
  }
  appeals: { person: string; text: string; status: string }[] = []
  async submitAppeal(id: string, text: string) {
    const p = this.profiles.find((x) => x.id === id)
    if (!p?.suspended_at) return 'not_suspended' as const
    if (this.appeals.some((a) => a.person === id && a.status === 'open')) return 'open' as const
    this.appeals.push({ person: id, text, status: 'open' })
    return 'sent' as const
  }
  async appealStatus(id: string) {
    return this.appeals.filter((a) => a.person === id).at(-1)?.status ?? ''
  }
  async purgeAudit() {
    return 0
  }
  async exportData(id: string) {
    const p = this.profiles.find((x) => x.id === id)
    return { profile: p ? { phone: p.phone } : null }
  }
  async revokeInactive() {
    return this.revoked
  }
}

export class FakeAuth implements AuthService {
  users = new Map<string, { id: string; email: string; password: string }>()
  tokens = new Map<string, string>() // access token → user id
  signedOutOthers: string[] = []
  private n = 0

  async signIn(email: string, password: string) {
    const u = [...this.users.values()].find((x) => x.email === email)
    if (!u || u.password !== password) return null
    const token = `tok-${++this.n}`
    this.tokens.set(token, u.id)
    const session: Session = { access_token: token, refresh_token: `ref-${this.n}`, expires_in: 3600 }
    return { session, userId: u.id }
  }
  async createUser(email: string, password: string) {
    if ([...this.users.values()].some((u) => u.email === email)) return 'exists' as const
    const id = crypto.randomUUID()
    this.users.set(id, { id, email, password })
    return id
  }
  async updateUser(userId: string, patch: { email?: string; password?: string }) {
    const u = this.users.get(userId)
    if (u) Object.assign(u, patch)
  }
  async deleteUser(userId: string) {
    this.users.delete(userId)
  }
  async userIdFromToken(token: string) {
    const id = this.tokens.get(token)
    return id && this.users.has(id) ? id : null
  }
  /** M9: Google/email users made by the tests: user id → email, proven or not, last sign-in (seconds). */
  identities = new Map<string, { email: string; emailConfirmed: boolean; signedInAt: number }>()
  /** Adds a Google or email user with a session, as Supabase Auth would after Google or a code. */
  addIdentity(email: string, o: { emailConfirmed?: boolean; signedInAt?: number } = {}) {
    const id = crypto.randomUUID()
    this.users.set(id, { id, email, password: '' })
    this.identities.set(id, { email, emailConfirmed: o.emailConfirmed ?? true, signedInAt: o.signedInAt ?? 0 })
    const token = `tok-${++this.n}`
    this.tokens.set(token, id)
    return { id, token }
  }
  async identityFromToken(token: string) {
    const id = this.tokens.get(token)
    const u = id ? this.users.get(id) : undefined
    if (!id || !u) return null
    const i = this.identities.get(id)
    return { userId: id, email: u.email, emailConfirmed: i?.emailConfirmed ?? true, signedInAt: i?.signedInAt ?? 0 }
  }
  async signOutOthers(token: string) {
    const keep = this.tokens.get(token)
    for (const [t, id] of this.tokens) if (id === keep && t !== token) this.tokens.delete(t)
    this.signedOutOthers.push(token)
  }
  emailCodes: string[] = []
  emailRate = false
  async sendEmailCode(email: string) {
    if (this.emailRate) return 'rate' as const
    this.emailCodes.push(email)
    return 'sent' as const
  }
  async signOutAll(token: string) {
    const id = this.tokens.get(token)
    for (const [t, u] of this.tokens) if (u === id) this.tokens.delete(t)
  }
}

export function fakeDeps(overrides: Partial<Deps> = {}) {
  let now = new Date('2026-12-05T10:00:00Z')
  const clock = () => now
  const store = new MemoryStore(clock)
  const auth = new FakeAuth()
  const sent: { to: string; text: string }[] = []
  const deps: Deps = {
    store,
    auth,
    human: async (token) => token === 'human-ok',
    whatsapp: async (to, text) => {
      sent.push({ to, text })
    },
    now: clock,
    config: {
      pepper: 'test-pepper',
      metaAppSecret: 'meta-secret',
      metaVerifyToken: 'verify-me',
      whatsappNumber: '15550001234',
      turnstileSiteKey: 'site-key',
      phoneCheck: 'whatsapp',
      sampleToken: '',
    },
    ...overrides,
  }
  return {
    deps,
    store,
    auth,
    sent,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms)
    },
  }
}
