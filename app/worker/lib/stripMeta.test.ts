/** Hidden data (location, camera, notes) is removed from pictures before storage (security review, finding 4). */
import { describe, expect, it } from 'vitest'
import { JPEG, PNG, WEBP } from '../test/images'
import { stripImageMeta, stripJpeg, stripPng, stripWebp } from './stripMeta'

const enc = (s: string) => [...s].map((c) => c.charCodeAt(0))
const has = (b: Uint8Array, s: string) => new TextDecoder('latin1').decode(b).includes(s)
const seg = (marker: number, payload: number[]) => [0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff, ...payload]

describe('JPEG', () => {
  // JFIF, then EXIF with a GPS note, XMP, a comment and an ICC colour profile.
  const withMeta = new Uint8Array([
    ...JPEG.subarray(0, 20),
    ...seg(0xe1, [...enc('Exif\0\0'), ...enc('GPS 5.6037N 0.1870W')]),
    ...seg(0xe1, enc('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>home</x:xmpmeta>')),
    ...seg(0xfe, enc('taken at home')),
    ...seg(0xe2, [...enc('ICC_PROFILE\0'), 1, 1, 9, 9]),
    ...JPEG.subarray(20),
  ])

  it('drops EXIF, XMP and comments; keeps JFIF, the colour profile and the picture', () => {
    const out = stripJpeg(withMeta)!
    expect(has(withMeta, 'GPS')).toBe(true)
    for (const s of ['Exif', 'GPS', 'xmpmeta', 'taken at home']) expect(has(out, s), s).toBe(false)
    expect(has(out, 'JFIF')).toBe(true)
    expect(has(out, 'ICC_PROFILE')).toBe(true)
    expect([...out.subarray(-4)]).toEqual([0x12, 0x34, 0xff, 0xd9])
  })

  it('a clean file comes back unchanged', () => {
    expect([...stripJpeg(JPEG)!]).toEqual([...JPEG])
  })

  it('DENY: broken structure', () => {
    expect(stripJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x40, 1, 2]))).toBeNull()
    expect(stripJpeg(new Uint8Array([0xff, 0xd8, 0x00, 0x00]))).toBeNull()
    expect(stripJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0]))).toBeNull()
  })
})

describe('PNG', () => {
  const chunk = (type: string, data: number[]) => [0, 0, 0, data.length, ...enc(type), ...data, 0, 0, 0, 0]
  const withMeta = new Uint8Array([
    ...PNG.subarray(0, 33),
    ...chunk('tEXt', enc('Comment\0taken at home')),
    ...chunk('eXIf', enc('GPS')),
    ...chunk('tIME', [7, 234, 12, 12, 10, 0, 0]),
    ...PNG.subarray(33),
  ])

  it('drops text, EXIF and time chunks; keeps the picture chunks', () => {
    const out = stripPng(withMeta)!
    for (const s of ['tEXt', 'eXIf', 'tIME', 'taken at home', 'GPS']) expect(has(out, s), s).toBe(false)
    expect([...out]).toEqual([...PNG])
  })

  it('DENY: broken structure or no end', () => {
    expect(stripPng(PNG.subarray(0, 30))).toBeNull()
  })
})

describe('WebP', () => {
  const chunk = (type: string, data: number[]) => [...enc(type), data.length, 0, 0, 0, ...data, ...(data.length & 1 ? [0] : [])]
  const body = [
    ...chunk('VP8X', [0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    ...chunk('VP8 ', [1, 2, 3, 4]),
    ...chunk('EXIF', enc('GPS!')),
    ...chunk('XMP ', enc('<x:xmpmeta/>')),
  ]
  const withMeta = new Uint8Array([...enc('RIFF'), (body.length + 4) & 0xff, (body.length + 4) >> 8, 0, 0, ...enc('WEBP'), ...body])

  it('drops EXIF and XMP, clears their flags and fixes the size', () => {
    const out = stripWebp(withMeta)!
    for (const s of ['EXIF', 'XMP ', 'GPS', 'xmpmeta']) expect(has(out, s), s).toBe(false)
    expect(out[12 + 8] & 0x0c).toBe(0)
    expect(out[4] | (out[5] << 8)).toBe(out.length - 8)
    expect(has(out, 'VP8 ')).toBe(true)
  })

  it('a simple WebP comes back unchanged; DENY a broken one', () => {
    expect([...stripWebp(WEBP)!]).toEqual([...WEBP])
    expect(stripWebp(WEBP.subarray(0, 22))).toBeNull()
  })
})

it('stripImageMeta picks the right reader', () => {
  expect(stripImageMeta(JPEG, 'image/jpeg')).not.toBeNull()
  expect(stripImageMeta(PNG, 'image/png')).not.toBeNull()
  expect(stripImageMeta(WEBP, 'image/webp')).not.toBeNull()
})
