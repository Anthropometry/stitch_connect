/**
 * Security headers (SECURITY_SPEC SEC-20). The Worker adds them to every /api response.
 * Static files are served by Cloudflare's asset handler, which reads the same values from
 * public/_headers; a test keeps the two in step.
 */
const SUPABASE_HOST = 'ntrcppaqtisomiwteycd.supabase.co'

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' lets the on-phone ML runtimes (MediaPipe, ONNX Runtime Web) run WebAssembly.
  // Turnstile (bot check, M1) loads its script and frame from challenges.cloudflare.com.
  "script-src 'self' 'wasm-unsafe-eval' https://challenges.cloudflare.com",
  'frame-src https://challenges.cloudflare.com',
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  // Voice notes play from memory after a signed-in download (M3).
  "media-src 'self' blob:",
  "font-src 'self'",
  // blob: the camera's WebAssembly is checked in memory, then handed to MediaPipe as a blob address (M5).
  `connect-src 'self' blob: https://${SUPABASE_HOST} wss://${SUPABASE_HOST}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
}

/** Returns a copy of the response with the security headers set. */
export function withSecurityHeaders(response: Response): Response {
  const out = new Response(response.body, response)
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) out.headers.set(name, value)
  return out
}
