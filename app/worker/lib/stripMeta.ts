/**
 * Removes hidden data from an uploaded picture before it is stored (security review 2026-12-11,
 * finding 4): location and camera details (EXIF), XMP, IPTC and text notes. The app already sends
 * re-drawn pictures without any; this also covers a file sent to the API directly. The picture itself
 * is not decoded or changed: only metadata blocks are dropped, so there is no new dependency.
 * Returns null when the file's structure is broken (it is then refused).
 */
import type { ImageMime } from './media'

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
const ascii = (b: Uint8Array, from: number, n: number) => String.fromCharCode(...b.subarray(from, from + n))

/** JPEG: keeps the picture, JFIF (APP0), the colour profile (APP2 ICC) and Adobe colour data (APP14). */
export function stripJpeg(b: Uint8Array): Uint8Array | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null
  const parts: Uint8Array[] = [b.subarray(0, 2)]
  let i = 2
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]
    if (marker === 0xff) {
      i++
      continue
    }
    // Start of the picture data (or end of file): the rest is kept as it is.
    if (marker === 0xda || marker === 0xd9) {
      parts.push(b.subarray(i))
      return concat(parts)
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(b.subarray(i, i + 2))
      i += 2
      continue
    }
    if (i + 4 > b.length) return null
    const len = (b[i + 2] << 8) | b[i + 3]
    if (len < 2 || i + 2 + len > b.length) return null
    const isApp = marker >= 0xe0 && marker <= 0xef
    const keep =
      !isApp && marker !== 0xfe
        ? true
        : marker === 0xe0 || marker === 0xee || (marker === 0xe2 && ascii(b, i + 4, 12) === 'ICC_PROFILE\0')
    if (keep) parts.push(b.subarray(i, i + 2 + len))
    i += 2 + len
  }
  return null
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'])

/** PNG: drops EXIF, text notes and the time stamp; every other chunk is copied whole. */
export function stripPng(b: Uint8Array): Uint8Array | null {
  if (b.length < 8 || !PNG_SIGNATURE.every((v, k) => b[k] === v)) return null
  const parts: Uint8Array[] = [b.subarray(0, 8)]
  let i = 8
  while (i + 12 <= b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0
    const type = ascii(b, i + 4, 4)
    const end = i + 12 + len
    if (end > b.length) return null
    if (!PNG_DROP.has(type)) parts.push(b.subarray(i, end))
    i = end
    if (type === 'IEND') return concat(parts)
  }
  return null
}

/** WebP: drops the EXIF and XMP chunks and clears their flags in the VP8X header. */
export function stripWebp(b: Uint8Array): Uint8Array | null {
  if (b.length < 12 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return null
  const parts: Uint8Array[] = []
  let i = 12
  while (i + 8 <= b.length) {
    const type = ascii(b, i, 4)
    const size = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0
    const end = i + 8 + size + (size & 1)
    if (i + 8 + size > b.length) return null
    const chunk = b.slice(i, Math.min(end, b.length))
    if (type === 'VP8X' && chunk.length > 8) chunk[8] &= ~(0x08 | 0x04)
    if (type !== 'EXIF' && type !== 'XMP ') parts.push(chunk)
    i = end
  }
  if (i < b.length) return null
  const body = concat(parts)
  const out = new Uint8Array(12 + body.length)
  out.set(b.subarray(0, 12))
  out.set(body, 12)
  const riff = out.length - 8
  out[4] = riff & 0xff
  out[5] = (riff >> 8) & 0xff
  out[6] = (riff >> 16) & 0xff
  out[7] = (riff >>> 24) & 0xff
  return out
}

export function stripImageMeta(b: Uint8Array, mime: ImageMime): Uint8Array | null {
  return mime === 'image/jpeg' ? stripJpeg(b) : mime === 'image/png' ? stripPng(b) : stripWebp(b)
}
