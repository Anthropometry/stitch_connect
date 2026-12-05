import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { api, ApiError, errorText, publicConfig } from './api'
import { checkFullPhone, checkPhone } from './stitchData'

const t = (k: keyof typeof en) => en[k]

describe('phone numbers (Cameroon first, FB-T10)', () => {
  it('accepts a 9-digit Cameroonian mobile number, with or without 0 / +237', () => {
    expect(checkPhone('CM', '690000001')).toMatchObject({ ok: true, phone: '237690000001' })
    expect(checkPhone('CM', '+237 690 00 00 01').phone).toBe('237690000001')
    expect(checkPhone('CM', '00237690000001').phone).toBe('237690000001')
  })

  it('refuses wrong lengths and missing numbers', () => {
    expect(checkPhone('CM', '6900').ok).toBe(false)
    expect(checkPhone('CM', '').ok).toBe(false)
    expect(checkPhone('XX', '690000001').ok).toBe(false)
  })

  it('handles +1 Caribbean codes and countries without a fixed length', () => {
    expect(checkPhone('JM', '8761234567').ok).toBe(true)
    expect(checkFullPhone('18761234567')).toBe(true)
    expect(checkFullPhone('237690000001')).toBe(true)
    expect(checkFullPhone('23769')).toBe(false)
  })
})

describe('server errors become plain sentences', () => {
  it('maps codes to translated text, with the lock time', () => {
    expect(errorText(new ApiError('signin'), t)).toBe(en['err.signin'])
    expect(errorText(new ApiError('locked', { minutes: 30 }), t)).toBe('Too many attempts. Try again in 30 minutes.')
    expect(errorText(new ApiError('something_new'), t)).toBe(en['err.generic'])
    expect(errorText(new Error('Already translated'), t)).toBe('Already translated')
    expect(errorText('???', t)).toBe(en['err.generic'])
  })
})

describe('api()', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends JSON with the bearer token and returns the body', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await api('x', { a: 1 }, 'tok')).toEqual({ ok: true })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/x')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok')
  })

  it('turns error replies and network failures into ApiError codes', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: 'rate' }), { status: 429 }))
    await expect(api('x')).rejects.toMatchObject({ code: 'rate' })
    vi.stubGlobal('fetch', async () => new Response('not json', { status: 500 }))
    await expect(api('x')).rejects.toMatchObject({ code: 'server_error' })
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('offline')
    })
    await expect(api('x')).rejects.toMatchObject({ code: 'network' })
  })

  it('caches the public config, and retries after a failure', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('offline')
    })
    await expect(publicConfig()).rejects.toBeInstanceOf(ApiError)
    const cfg = { turnstileSiteKey: 's', whatsappNumber: '1', termsVersion: '0.1' }
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(cfg), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await publicConfig()).toEqual(cfg)
    expect(await publicConfig()).toEqual(cfg)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
