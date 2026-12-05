import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import worker, { type Env } from './index'
import { SECURITY_HEADERS } from './lib/headers'
import { MAX_BODY_BYTES } from './lib/http'

const ORIGIN = 'https://stitch-connect.example.workers.dev'

const env: Env = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  ASSETS: { fetch: async () => new Response('<html>app</html>', { status: 200 }) } as unknown as Fetcher,
}

const call = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(ORIGIN + path, init) as never, env, { waitUntil: () => {} } as unknown as ExecutionContext)

const expectSecurityHeaders = (res: Response) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(res.headers.get(name), name).toBe(value)
}

describe('GET /api/health', () => {
  it('answers ok with security headers and no caching', async () => {
    const res = await call('/api/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(res.headers.get('cache-control')).toBe('no-store')
    expectSecurityHeaders(res)
  })

  it('refuses other methods with 405 and an Allow header', async () => {
    const res = await call('/api/health', { method: 'DELETE' })
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('GET')
    expectSecurityHeaders(res)
  })
})

describe('API guards', () => {
  it('unknown /api route → 404 JSON with headers', async () => {
    const res = await call('/api/nope')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
    expectSecurityHeaders(res)
  })

  it('oversized body → 413 (SEC-62)', async () => {
    const res = await call('/api/health', {
      method: 'POST',
      headers: { 'content-length': String(MAX_BODY_BYTES + 1), origin: ORIGIN },
      body: 'x',
    })
    expect(res.status).toBe(413)
  })

  it('state-changing request from another site → 403 (SEC-23)', async () => {
    const res = await call('/api/health', { method: 'POST', headers: { origin: 'https://evil.example' } })
    expect(res.status).toBe(403)
  })

  it('same-origin POST passes the origin check (then 405 here)', async () => {
    const res = await call('/api/health', { method: 'POST', headers: { origin: ORIGIN } })
    expect(res.status).toBe(405)
  })
})

describe('static app', () => {
  it('non-/api paths are handed to the asset server', async () => {
    const res = await call('/')
    expect(await res.text()).toBe('<html>app</html>')
  })

  it('public/_headers carries exactly the same security headers (SEC-20)', () => {
    const file = readFileSync(join(import.meta.dirname, '..', 'public', '_headers'), 'utf8')
    const lines = file.split(/\r?\n/).filter((l) => l.startsWith('  '))
    const parsed = Object.fromEntries(
      lines.map((l) => {
        const i = l.indexOf(':')
        return [l.slice(0, i).trim(), l.slice(i + 1).trim()]
      }),
    )
    expect(parsed).toEqual(SECURITY_HEADERS)
    expect(file.startsWith('/*')).toBe(true)
  })
})
