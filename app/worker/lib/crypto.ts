/** Web Crypto helpers for the Worker. Nothing here logs or returns secrets. */

const enc = new TextEncoder()
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

export async function sha256Hex(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(text)))
}

export async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)))
}

/** Constant-time comparison of two strings (same length check first). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Uniform random 6-digit code (rejection sampling, no modulo bias). */
export function sixDigitCode(): string {
  const buf = new Uint32Array(1)
  const limit = Math.floor(0xffffffff / 1_000_000) * 1_000_000
  for (;;) {
    crypto.getRandomValues(buf)
    if (buf[0] < limit) return String(buf[0] % 1_000_000).padStart(6, '0')
  }
}

/** Supabase password derived from phone + PIN with the server-only pepper (AD-15, SEC-12). */
export const derivePassword = (pepper: string, phone: string, pin: string) => hmacHex(pepper, `pin:${phone}:${pin}`)

/** Hash of a WhatsApp code, tied to the phone it was issued for. */
export const codeHash = (pepper: string, phone: string, code: string) => hmacHex(pepper, `code:${phone}:${code}`)

/** Lockout key for a phone or IP: never stored in clear. */
export const guardKey = (pepper: string, kind: 'phone' | 'ip', value: string) => hmacHex(pepper, `guard:${kind}:${value}`)
