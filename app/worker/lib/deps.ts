/**
 * Everything the M1 routes need from the outside world, behind small interfaces so the routes
 * can be tested with in-memory fakes (worker/test/fakes.ts). Real implementations: supabase.ts.
 */
import type { Place, Role } from './validate'

export type Purpose = 'signup' | 'reset' | 'change'

export interface Challenge {
  id: string
  phone: string
  purpose: Purpose
  code_hash: string
  created_at: string
  expires_at: string
  confirmed_at: string | null
  used_at: string | null
  /** For a number change: the account that asked for it (security review, finding 6). */
  requested_by?: string | null
}

export interface ProfileRow {
  id: string
  /** The sign-in number; null for Google and email accounts (M9). */
  phone: string | null
  is_client: boolean
  is_tailor: boolean
  /** M6: set by the admin; a suspended person cannot sign in. */
  suspended_at?: string | null
  suspended_reason?: string | null
  /** M6: sample account (owner, 2026-12-10). */
  is_sample?: boolean
}

export interface Store {
  /** The latest database migration applied, or null when it cannot be read. */
  schemaVersion(): Promise<string | null>
  createChallenge(c: { phone: string; purpose: Purpose; codeHash: string; ipHash: string; expiresAt: string; requestedBy?: string | null }): Promise<string>
  /** Challenges created since `sinceIso` for this phone or this IP hash. */
  recentChallenges(by: { phone?: string; ipHash?: string }, sinceIso: string): Promise<{ created_at: string }[]>
  getChallenge(id: string): Promise<Challenge | null>
  /** Open (unconfirmed, unexpired) challenge for this phone and code, newest first. */
  findOpenChallenge(phone: string, codeHash: string, nowIso: string): Promise<Challenge | null>
  confirmChallenge(id: string, nowIso: string): Promise<void>
  /** Marks a confirmed, unused, fresh challenge of this purpose as used. Returns its phone, or null. */
  useChallenge(id: string, purpose: Purpose, confirmedAfterIso: string, nowIso: string): Promise<string | null>
  deleteOldChallenges(beforeIso: string): Promise<void>

  guardGet(key: string): Promise<{ failures: number; locked_until: string | null } | null>
  /** Adds one failure; from `lockAfter` on, locks for `baseMinutes`, doubling each time, at most a day. */
  guardFail(key: string, lockAfter: number, baseMinutes: number, nowIso: string): Promise<void>
  guardClear(key: string): Promise<void>

  profileByPhone(phone: string): Promise<ProfileRow | null>
  profileById(id: string): Promise<ProfileRow | null>
  /** M6: marks a sample account, and lists them for removal. */
  markSample(id: string): Promise<void>
  sampleIds(): Promise<string[]>
  /** M6 Download my data: the person's own data as one object (database function export_user_data). */
  exportData(id: string): Promise<Record<string, unknown>>
  /** M6 appeal by a suspended person (database function submit_appeal). */
  submitAppeal(id: string, text: string): Promise<'sent' | 'open' | 'not_suspended'>
  /** The latest appeal's status since the suspension: '', 'open', 'accepted' or 'rejected'. */
  appealStatus(id: string): Promise<string>
  /** Removes audit entries older than one year (owner, 2026-12-10); returns how many. */
  purgeAudit(): Promise<number>
  /** Whether this person has an audit entry of this kind since the given time. */
  auditedSince(actor: string, action: string, sinceIso: string): Promise<boolean>
  createAccountRows(a: {
    id: string
    phone: string
    role: Role
    name: string
    place: Place
    genderSet: 'female' | 'male' | null
    chatLanguage: 'en' | 'fr'
    uiLanguage: 'en' | 'fr'
    workshop: string
    specialties: string[]
    termsVersion: string
    phoneVerified: boolean
  }): Promise<void>
  /** M9: a Google or email account (database function create_identity_account). */
  createIdentityAccount(a: {
    id: string
    email: string
    contactPhone: string
    role: Role
    name: string
    place: Place
    genderSet: 'female' | 'male' | null
    chatLanguage: 'en' | 'fr'
    uiLanguage: 'en' | 'fr'
    workshop: string
    specialties: string[]
    termsVersion: string
  }): Promise<void>
  updateProfile(id: string, patch: Partial<{ phone: string; last_role: Role; last_seen_at: string }>): Promise<void>
  audit(actor: string | null, action: string, detail?: Record<string, unknown>): Promise<void>
  revokeInactive(days: number): Promise<number>
}

export interface Session {
  access_token: string
  refresh_token: string
  expires_in: number
  expires_at?: number
}

export interface AuthService {
  signIn(email: string, password: string): Promise<{ session: Session; userId: string } | null>
  /** Creates a confirmed user; 'exists' when the login id is taken. */
  createUser(email: string, password: string): Promise<string | 'exists'>
  updateUser(userId: string, patch: { email?: string; password?: string }): Promise<void>
  deleteUser(userId: string): Promise<void>
  /** The user id behind a valid access token, or null. */
  userIdFromToken(accessToken: string): Promise<string | null>
  /**
   * M9: who is behind a valid access token: the email Supabase Auth holds, whether it is proven, and
   * when the person last signed in (seconds since 1970, from the token's `amr`), or null.
   */
  identityFromToken(accessToken: string): Promise<{ userId: string; email: string; emailConfirmed: boolean; signedInAt: number } | null>
  /** M9: asks Supabase Auth to email a 6-digit code (creates the sign-in record if new). 'rate' when Supabase refuses for now. */
  sendEmailCode(email: string): Promise<'sent' | 'rate'>
  /** Ends every other session of this user, keeping the one behind `accessToken`. */
  signOutOthers(accessToken: string): Promise<void>
  /** Ends every session of this user, including the one behind `accessToken`. */
  signOutAll(accessToken: string): Promise<void>
}

export interface Deps {
  store: Store
  auth: AuthService
  /** Cloudflare Turnstile check; false when missing, invalid or not configured. */
  /** Turnstile: the token must be for this form (`action`) on our own address (`hostname`). */
  human(token: unknown, ip: string, expect: { action: 'login' | 'signup' | 'verify'; hostname: string }): Promise<boolean>
  /** Sends a free-form WhatsApp reply (only inside the 24 h window). Never throws. */
  whatsapp(to: string, text: string): Promise<void>
  now(): Date
  config: {
    pepper: string
    metaAppSecret: string
    metaVerifyToken: string
    whatsappNumber: string
    turnstileSiteKey: string
    /** "whatsapp": numbers proven by the WhatsApp check. "off": open sign-up, numbers not verified (AD-41). */
    phoneCheck: "whatsapp" | "off"
    /** M6 secret SAMPLE_TOKEN: opens /api/samples/* while sample accounts are made; empty = closed. */
    sampleToken: string
  }
}
