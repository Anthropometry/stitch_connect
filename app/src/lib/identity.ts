import { api, ApiError } from './api'
import { supabase } from './supabase'

/**
 * M9: sign in with Google or with a 6-digit code sent by email (AD-53). Supabase Auth proves the
 * email; the account itself is made afterwards by the Worker ("Finish your account").
 * Errors come back as ApiError codes, so screens show them like every other error.
 */

/** Where Google sends the person back (must be in Supabase's list of allowed redirects). */
export const CALLBACK_PATH = '/auth/callback'

/** The role chosen before leaving for Google or the email code, used by "Finish your account". */
const ROLE_KEY = 'sc-role'
export const rememberRole = (role: 'client' | 'tailor') => sessionStorage.setItem(ROLE_KEY, role)
export const rememberedRole = (): 'client' | 'tailor' => (sessionStorage.getItem(ROLE_KEY) === 'tailor' ? 'tailor' : 'client')

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) && v.trim().length <= 254

/** Supabase Auth errors → our codes (the hook's "suspended" included). Never shows Supabase's own text. */
export function authError(e: { message?: string; status?: number; code?: string } | null): ApiError {
  const text = (e?.message ?? '').toLowerCase()
  if (/suspended/.test(text)) return new ApiError('suspended_identity')
  if (e?.status === 429 || /rate limit|too many|security purposes/.test(text)) return new ApiError('code_rate')
  if (/captcha/.test(text)) return new ApiError('human')
  if (/expired|invalid|otp/.test(text)) return new ApiError('code')
  if (/fetch|network/.test(text)) return new ApiError('network')
  return new ApiError('server_error')
}

const AFTER_KEY = 'sc-after-signin'
/** M12: the admin sign-in asks to come back to /admin after Google. Kept for this tab only. */
export function setAfterSignIn(path: '/admin') {
  try {
    sessionStorage.setItem(AFTER_KEY, path)
  } catch {
    /* storage blocked: the person lands on Home instead */
  }
}
/** The page to return to after Google: only the fixed value '/admin' is accepted, anything else is ignored. */
export function afterSignIn(): '/admin' | null {
  try {
    return sessionStorage.getItem(AFTER_KEY) === '/admin' ? '/admin' : null
  } catch {
    return null
  }
}
export function clearAfterSignIn() {
  try {
    sessionStorage.removeItem(AFTER_KEY)
  } catch {
    /* nothing kept */
  }
}

/** Leaves for Google; Google brings the person back to /auth/callback. */
export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    // select_account: Google shows its account chooser every time, so after signing out someone else can
    // sign in on the same device instead of being put straight back into the last Google account.
    options: { redirectTo: location.origin + CALLBACK_PATH, scopes: 'openid email profile', queryParams: { prompt: 'select_account' } },
  })
  if (error) throw new ApiError('google')
}

/** Sends a 6-digit code to this email, through the Worker, which checks the Turnstile token first. */
export async function sendEmailCode(email: string, turnstileToken: string) {
  if (!isEmail(email)) throw new ApiError('email')
  await api<{ ok: true }>('email/start', { email: email.trim().toLowerCase(), turnstileToken })
}

/** Checks the code; on success the person is signed in on this device. */
export async function verifyEmailCode(email: string, code: string) {
  if (!/^\d{6}$/.test(code.trim())) throw new ApiError('code')
  const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' })
  if (error) throw authError(error)
}

/** /auth/callback: turns Google's one-time code into a session (PKCE). */
export async function finishGoogle(search: string) {
  const q = new URLSearchParams(search)
  if (q.get('error') || q.get('error_description')) throw authError({ message: q.get('error_description') ?? q.get('error') ?? '' })
  const code = q.get('code')
  if (!code) throw new ApiError('google')
  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) throw authError(error)
}
