/** verifyTurnstile: success alone is not enough; the token must be for our address and this form (security review, finding 6). */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { verifyTurnstile } from './supabase'

const SECRET = '0x4AAAAAAAreal-secret-for-tests'
const expectFor = { action: 'login', hostname: 'stitch.example.dev' }
const answer = (body: Record<string, unknown>) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body)))

afterEach(() => vi.restoreAllMocks())

describe('verifyTurnstile', () => {
  it('accepts a token made on our address for this form', async () => {
    answer({ success: true, hostname: 'stitch.example.dev', action: 'login' })
    expect(await verifyTurnstile(SECRET, 'tok', '1.2.3.4', expectFor)).toBe(true)
  })

  it('DENY: a token from another site', async () => {
    answer({ success: true, hostname: 'evil.example', action: 'login' })
    expect(await verifyTurnstile(SECRET, 'tok', '', expectFor)).toBe(false)
  })

  it('DENY: a token made for another form', async () => {
    answer({ success: true, hostname: 'stitch.example.dev', action: 'signup' })
    expect(await verifyTurnstile(SECRET, 'tok', '', expectFor)).toBe(false)
  })

  it('DENY: failure, no secret, no token, network error', async () => {
    answer({ success: false, hostname: 'stitch.example.dev', action: 'login' })
    expect(await verifyTurnstile(SECRET, 'tok', '', expectFor)).toBe(false)
    expect(await verifyTurnstile(undefined, 'tok', '', expectFor)).toBe(false)
    expect(await verifyTurnstile(SECRET, '', '', expectFor)).toBe(false)
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'))
    expect(await verifyTurnstile(SECRET, 'tok', '', expectFor)).toBe(false)
  })

  it("Cloudflare's test secret (local runs only) skips the address and form check", async () => {
    answer({ success: true, hostname: 'example.com', action: '' })
    expect(await verifyTurnstile('1x0000000000000000000000000000000AA', 'tok', '', expectFor)).toBe(true)
  })
})
