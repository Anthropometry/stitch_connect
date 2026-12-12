/** readJsonBody: the real body size is capped, not only the declared one (security review 2026-12-11, finding 5). */
import { describe, expect, it } from 'vitest'
import { MAX_BODY_BYTES, readJsonBody } from './http'

const req = (body: BodyInit, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
  new Request('https://x.example/api/t', { method: 'POST', body, headers })

/** A body sent in pieces, with no declared size. */
const streamed = (bytes: number) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      const chunk = new TextEncoder().encode('x'.repeat(1024))
      for (let n = 0; n < bytes; n += chunk.length) c.enqueue(chunk)
      c.close()
    },
  })

describe('readJsonBody', () => {
  it('reads a JSON object', async () => {
    expect(await readJsonBody(req('{"a":1}'))).toEqual({ a: 1 })
  })

  it('DENY: other content types, arrays, broken JSON', async () => {
    expect(((await readJsonBody(req('{}', { 'content-type': 'text/plain' }))) as Response).status).toBe(415)
    expect(((await readJsonBody(req('[1]'))) as Response).status).toBe(400)
    expect(((await readJsonBody(req('{'))) as Response).status).toBe(400)
  })

  it('DENY: a body over the limit sent without a declared size', async () => {
    const r = new Request('https://x.example/api/t', {
      method: 'POST',
      body: streamed(MAX_BODY_BYTES + 4096),
      headers: { 'content-type': 'application/json' },
      duplex: 'half',
    } as RequestInit)
    expect(r.headers.get('content-length')).toBeNull()
    expect(((await readJsonBody(r)) as Response).status).toBe(413)
  })
})
