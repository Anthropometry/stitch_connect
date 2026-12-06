/**
 * M3b push on this device, against a fake browser: which state is offered, the phone's prompt only
 * through enablePush, the device saved and removed on the server, and the once-per-device card.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./api', async (orig) => {
  const real = await orig<typeof import('./api')>()
  return { ...real, publicConfig: vi.fn(async () => ({ vapidPublicKey: 'BAAB' })) }
})

const p = await import('./push')
const api = await import('./api')

let permission: NotificationPermission
let sub: { endpoint: string; toJSON: () => object; unsubscribe: ReturnType<typeof vi.fn> } | null
let reg: { pushManager: { getSubscription: () => Promise<unknown>; subscribe: (...a: unknown[]) => Promise<unknown> } } | null
let store: Map<string, string>
const fetchMock = vi.fn()

function browser(o: { ua?: string; standalone?: boolean; push?: boolean } = {}) {
  const nav = {
    userAgent: o.ua ?? 'Mozilla/5.0 (Linux; Android 14) Chrome/130',
    platform: 'Linux',
    maxTouchPoints: 5,
    standalone: o.standalone,
    ...(o.push === false ? {} : { serviceWorker: { getRegistration: async () => reg ?? undefined } }),
  }
  const win: Record<string, unknown> = { navigator: nav, matchMedia: () => ({ matches: !!o.standalone }) }
  if (o.push !== false) {
    win.PushManager = function PushManager() {}
    win.Notification = { get permission() { return permission }, requestPermission: vi.fn(async () => permission) }
  }
  vi.stubGlobal('window', win)
  vi.stubGlobal('navigator', nav)
  if (o.push !== false) vi.stubGlobal('Notification', win.Notification)
}

beforeEach(() => {
  permission = 'default'
  sub = null
  store = new Map()
  reg = {
    pushManager: {
      getSubscription: async () => sub,
      subscribe: vi.fn(async () => {
        sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/x' }), unsubscribe: vi.fn(async () => true) }
        return sub
      }),
    },
  }
  fetchMock.mockReset()
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) })
  browser()
})
afterEach(() => vi.unstubAllGlobals())

describe('pushState', () => {
  it('off until allowed and subscribed, then on', async () => {
    expect(await p.pushState()).toBe('off')
    permission = 'granted'
    await reg!.pushManager.subscribe()
    expect(await p.pushState()).toBe('on')
  })

  it('blocked after the person said no', async () => {
    permission = 'denied'
    expect(await p.pushState()).toBe('blocked')
  })

  it('an iPhone in Safari must add the app to the Home Screen first; other browsers without push are unsupported', async () => {
    browser({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', push: false })
    expect(await p.pushState()).toBe('ios-install')
    browser({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', push: false, standalone: true })
    expect(await p.pushState()).toBe('unsupported')
    browser({ push: false })
    expect(await p.pushState()).toBe('unsupported')
  })

  it('unsupported without a service worker registration', async () => {
    reg = null
    expect(await p.pushState()).toBe('unsupported')
  })
})

describe('turning on and off', () => {
  it('enablePush asks the phone, subscribes with the public key and saves the device', async () => {
    permission = 'granted'
    expect(await p.enablePush('tok')).toBe('on')
    expect(reg!.pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: p.keyBytes('BAAB') })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/push/subscribe')
    expect(init.headers.authorization).toBe('Bearer tok')
    expect(JSON.parse(init.body)).toEqual({ endpoint: 'https://fcm.googleapis.com/fcm/send/x' })
  })

  it('enablePush reports a refusal and does not subscribe', async () => {
    permission = 'denied'
    expect(await p.enablePush('tok')).toBe('blocked')
    permission = 'default'
    expect(await p.enablePush('tok')).toBe('off')
    expect(reg!.pushManager.subscribe).not.toHaveBeenCalled()
  })

  it('enablePush needs the public key and a registration', async () => {
    vi.mocked(api.publicConfig).mockResolvedValueOnce({ vapidPublicKey: '' } as never)
    await expect(p.enablePush('tok')).rejects.toMatchObject({ code: 'not_configured' })
    reg = null
    expect(await p.enablePush('tok')).toBe('unsupported')
  })

  it('disablePush removes the device on the server and in the browser', async () => {
    permission = 'granted'
    await p.enablePush('tok')
    const s = sub!
    fetchMock.mockClear()
    expect(await p.disablePush('tok')).toBe('off')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/push/unsubscribe')
    expect(s.unsubscribe).toHaveBeenCalled()
    expect(await p.disablePush('')).toBe('off')
    browser({ push: false })
    expect(await p.disablePush('tok')).toBe('unsupported')
  })

  it('refreshPush ties an allowed device to whoever is signed in, and does nothing otherwise', async () => {
    await p.refreshPush('tok')
    expect(fetchMock).not.toHaveBeenCalled()
    permission = 'granted'
    await p.refreshPush('tok')
    expect(fetchMock).not.toHaveBeenCalled()
    await reg!.pushManager.subscribe()
    await p.refreshPush('tok2')
    expect(fetchMock.mock.calls[0][1].headers.authorization).toBe('Bearer tok2')
  })
})

describe('helpers', () => {
  it('keyBytes decodes base64url', () => {
    expect([...p.keyBytes('AQID_-8')]).toEqual([1, 2, 3, 255, 239])
  })

  it('isIos and isInstalled', () => {
    expect(p.isIos({ userAgent: 'iPhone', platform: '', maxTouchPoints: 5 } as Navigator)).toBe(true)
    expect(p.isIos({ userAgent: 'Macintosh', platform: 'MacIntel', maxTouchPoints: 5 } as Navigator)).toBe(true)
    expect(p.isIos({ userAgent: 'Android', platform: 'Linux', maxTouchPoints: 5 } as Navigator)).toBe(false)
    expect(p.isInstalled({ matchMedia: () => ({ matches: true }), navigator: {} } as unknown as Window)).toBe(true)
    expect(p.isInstalled({ matchMedia: () => ({ matches: false }), navigator: { standalone: true } } as unknown as Window)).toBe(true)
  })

  it('the offer card is shown once per device', () => {
    expect(p.pushAsked()).toBe(false)
    p.markPushAsked()
    expect(p.pushAsked()).toBe(true)
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('private')
      },
      setItem: () => {
        throw new Error('private')
      },
    })
    expect(p.pushAsked()).toBe(true)
    expect(() => p.markPushAsked()).not.toThrow()
  })
})
