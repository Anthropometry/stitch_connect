/** M5 camera data against a fake Supabase client and a fake fetch: the call sent and the error mapping. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FaceHidden } from '../features/camera/faceHide'
import { ApiError } from './api'

const rpcCalls: { fn: string; args: Record<string, unknown> }[] = []
let next: { data: unknown; error: unknown } = { data: 'set-1', error: null }
vi.mock('./supabase', () => ({
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args })
      return Promise.resolve(next)
    },
  },
}))

const { logAttempt, saveCameraSet, uploadResearchPhoto } = await import('./camera')

const base = {
  client: null,
  label: 'Camera',
  height: 170,
  weight: null,
  values: { waist_girth: 70 },
  engine: 'estimate-v0' as const,
  engineVersion: '1.0.0',
  result: { schema: 'anthro-output/1' },
  capture: { height_kind: 'measured' },
  keepPhotos: null,
}

afterEach(() => {
  rpcCalls.length = 0
  next = { data: 'set-1', error: null }
  vi.unstubAllGlobals()
})

describe('saveCameraSet', () => {
  it('sends the set for the client, an in-app client or a walk-in', async () => {
    expect(await saveCameraSet(base)).toBe('set-1')
    expect(rpcCalls[0]).toEqual({
      fn: 'save_camera_measurement',
      args: {
        p_client: null,
        p_walk_in: null,
        p_label: 'Camera',
        p_height: 170,
        p_weight: null,
        p_values: { waist_girth: 70 },
        p_engine: 'estimate-v0',
        p_engine_version: '1.0.0',
        p_result: { schema: 'anthro-output/1' },
        p_capture: { height_kind: 'measured' },
        p_keep_photos: null,
      },
    })
    await saveCameraSet({ ...base, client: { kind: 'app', id: 'c' }, keepPhotos: '0.1' })
    expect(rpcCalls[1].args).toMatchObject({ p_client: 'c', p_walk_in: null, p_keep_photos: '0.1' })
    await saveCameraSet({ ...base, client: { kind: 'walk', id: 'w' } })
    expect(rpcCalls[2].args).toMatchObject({ p_client: null, p_walk_in: 'w' })
  })

  it('maps the database refusals', async () => {
    for (const [message, code] of [
      ['adults only', 'adults_only'],
      ['too many sets', 'too_many_sets'],
      ['measurement out of range', 'out_of_range'],
      ['no values', 'no_values'],
      ['bad result', 'server_error'],
      ['', 'server_error'],
    ]) {
      next = { data: null, error: { message } }
      await expect(saveCameraSet(base)).rejects.toEqual(new ApiError(code))
    }
  })
})

describe('uploadResearchPhoto', () => {
  const photo = { blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }), faces: 1 } as FaceHidden

  it('sends the face-hidden JPEG with the set, view and face count, signed in', async () => {
    const fetch = vi.fn(async () => new Response('{"ok":true}', { status: 201 }))
    vi.stubGlobal('fetch', fetch)
    await uploadResearchPhoto('set 1', 'side', photo, 'tok')
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/research-photos?m=set%201&view=side&faces=1')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ authorization: 'Bearer tok', 'content-type': 'image/jpeg' })
    expect(init.body).toBe(photo.blob)
  })

  it('reports refusals and network failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"forbidden"}', { status: 403 })))
    await expect(uploadResearchPhoto('s', 'front', photo, 't')).rejects.toEqual(new ApiError('forbidden'))
    vi.stubGlobal('fetch', vi.fn(async () => new Response('oops', { status: 500 })))
    await expect(uploadResearchPhoto('s', 'front', photo, 't')).rejects.toEqual(new ApiError('server_error'))
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline')
      }),
    )
    await expect(uploadResearchPhoto('s', 'front', photo, 't')).rejects.toEqual(new ApiError('network'))
  })
})

describe('logAttempt (M10 measuring monitor)', () => {
  afterEach(() => vi.unstubAllGlobals())
  const flush = () => new Promise((r) => setTimeout(r, 0))
  it('sends the outcome and a short reason code, nothing else', async () => {
    const fetch = vi.fn(async () => new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    logAttempt('refused', 'pick.feet', Promise.resolve('tok'))
    await flush()
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/measure-event')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok')
    expect(JSON.parse(init.body as string)).toEqual({ outcome: 'refused', reason: 'pick.feet', engine: 'bodym-r4' })
  })
  it('replaces an unexpected reason with "other", and sends nothing when signed out', async () => {
    const fetch = vi.fn(async () => new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    logAttempt('refused', 'front photo: two people', Promise.resolve('tok'))
    logAttempt('measured', null, Promise.resolve(''))
    await flush()
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).reason).toBe('other')
  })
  it('never throws when the network fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('down'))))
    expect(() => logAttempt('failed', 'memory', Promise.resolve('tok'))).not.toThrow()
    await flush()
  })
})
