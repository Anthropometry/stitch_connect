import type { MessageKey } from '../i18n/en'

/** Calls to the Worker's /api routes. Errors carry the server's code, turned into text by the screen. */

export class ApiError extends Error {
  constructor(
    public code: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(code)
  }
}

export interface ServerSession {
  access_token: string
  refresh_token: string
  expires_in: number
}

export async function api<T>(path: string, body?: unknown, accessToken?: string): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    })
  } catch {
    throw new ApiError('network')
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null
  if (!res.ok || !data || data.error) {
    const { error, ...extra } = (data ?? {}) as { error?: string }
    throw new ApiError(error || 'server_error', extra)
  }
  return data
}

const CODES: Record<string, MessageKey> = {
  human: 'err.human',
  human_load: 'err.humanLoad',
  // M9: Google and email sign-in.
  code: 'err.code',
  code_rate: 'err.codeRate',
  email: 'err.email',
  identity: 'err.identity',
  google: 'err.google',
  reauth: 'err.reauth',
  no_pin: 'err.noPin',
  phone_signup_closed: 'err.phoneSignupClosed',
  suspended_identity: 'err.suspendedIdentity',
  rate: 'err.rate',
  phone: 'err.phoneEnter',
  not_configured: 'err.notConfigured',
  verify_first: 'err.verifyFirst',
  exists: 'err.exists',
  no_account: 'err.noAccount',
  signin: 'err.signin',
  locked: 'err.locked',
  current_pin: 'err.currentPin',
  number_taken: 'err.numberTaken',
  same_number: 'err.sameNumber',
  pin: 'err.pinLength',
  name: 'err.name',
  workshop: 'err.workshop',
  specialties: 'err.specialties',
  gender: 'err.gender',
  place: 'err.city',
  network: 'err.network',
  paused: 'err.paused',
  not_an_image: 'err.notImage',
  too_large: 'err.tooLarge',
  quota: 'err.quota',
  rate_limited: 'err.uploadRate',
  chat_limit: 'err.chatLimit',
  counterpart_deleted: 'err.counterpartDeleted',
  too_late: 'err.tooLate',
  bad_file: 'err.badFile',
  file_gone: 'err.fileGone',
  too_many_sets: 'err.tooManySets',
  out_of_range: 'err.outOfRange',
  no_values: 'meas.needOne',
  bad_amount: 'err.badAmount',
  bad_deadline: 'err.badDeadline',
  too_many_references: 'err.tooManyReferences',
  too_many_fittings: 'err.tooManyFittings',
  order_started: 'err.orderStarted',
  adults_only: 'err.adultsOnly',
  blocked: 'err.blocked',
  once_a_day: 'err.onceADay',
  appeal_open: 'suspended.appealWaiting',
  appeal_text: 'suspended.appealShort',
  not_suspended: 'suspended.notSuspended',
  suspended: 'err.suspended',
  admins_only: 'err.generic',
}

/** The translated message for any error thrown by api() (or anything else). */
export function errorText(e: unknown, t: (k: MessageKey) => string): string {
  // A plain Error carries an already-translated message from the screen itself.
  if (!(e instanceof ApiError) && e instanceof Error && e.message) return e.message
  const code = e instanceof ApiError ? e.code : 'server_error'
  const text = t(CODES[code] ?? 'err.generic')
  return code === 'locked' ? text.replace('{m}', String((e as ApiError).extra.minutes ?? 15)) : text
}

export interface PublicConfig {
  turnstileSiteKey: string
  whatsappNumber: string
  termsVersion: string
  phoneCheck: 'whatsapp' | 'off'
  /** Public push key (M3b); empty until push is set up. */
  vapidPublicKey?: string
  /** M8: Body M may run (F41, AD-29); off sends the camera to entry by hand. */
  bodymAllowed?: boolean
}

let configPromise: Promise<PublicConfig> | null = null
/** Forgets the cached settings (tests, or after the server settings change). */
export const resetPublicConfig = () => {
  configPromise = null
}
export function publicConfig(): Promise<PublicConfig> {
  configPromise ??= api<PublicConfig>('config').catch((e) => {
    configPromise = null
    throw e
  })
  return configPromise
}
