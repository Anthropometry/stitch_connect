/**
 * Face hiding on the phone (spec §1.7, AD-36, SEC-100, SEC-107), anthro-collect F6 Amendment C method:
 * 1. a head zone from the person's own pose points (not a fixed guide position, F6's failure case of a
 *    small or low-placed person), always covered;
 * 2. every face the detector finds anywhere (bystanders too), its box enlarged about 40%, covered;
 * covered with one flat colour (the average of the covered pixels), then a fresh JPEG (no location or
 * camera data). No head zone → nothing is uploaded.
 * The upload code only accepts a FaceHidden, which only this file makes.
 */
import type { Pt } from './estimate'

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

declare const hidden: unique symbol
/** A JPEG that went through `hideFaces`. */
export type FaceHidden = { readonly blob: Blob; readonly faces: number; readonly [hidden]: true }

export const MAX_JPEG_BYTES = 4 * 1024 * 1024
const ENLARGE = 0.4

/**
 * The head zone in pixels, from the nose, eyes and ears (points 0–10) and the body's height in the
 * picture. Null when the head cannot be placed, so the photo is not kept.
 */
export function headZone(P: Pt[] | null, w: number, h: number): Box | null {
  if (!P || P.length < 33) return null
  const head = P.slice(0, 11).filter((p) => p.v > 0.3)
  if (head.length < 3) return null
  const footY = Math.max(P[27].y, P[28].y, P[29].y, P[30].y, P[31].y, P[32].y)
  const top = Math.min(...head.map((p) => p.y))
  const bodyPx = Math.max(0, footY - top) * h
  if (bodyPx < 40) return null
  // A head is about one seventh of a person's height; the zone is generous on every side.
  const xs = head.map((p) => p.x * w)
  const ys = head.map((p) => p.y * h)
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2
  const half = Math.max(0.11 * bodyPx, ((Math.max(...xs) - Math.min(...xs)) / 2) * 1.6)
  return clip({ x: cx - half, y: cy - 0.16 * bodyPx, w: half * 2, h: 0.27 * bodyPx }, w, h)
}

const clip = (b: Box, w: number, h: number): Box | null => {
  const x = Math.max(0, Math.floor(b.x))
  const y = Math.max(0, Math.floor(b.y))
  const r = Math.min(w, Math.ceil(b.x + b.w))
  const bt = Math.min(h, Math.ceil(b.y + b.h))
  return r > x && bt > y ? { x, y, w: r - x, h: bt - y } : null
}

/** Detector boxes enlarged about 40% around their centre. */
export function enlarge(b: Box, w: number, h: number): Box | null {
  return clip({ x: b.x - (b.w * ENLARGE) / 2, y: b.y - (b.h * ENLARGE) / 2, w: b.w * (1 + ENLARGE), h: b.h * (1 + ENLARGE) }, w, h)
}

/** Everything to cover: the head zone (required) and every detected face. Null → do not keep the photo. */
export function coverBoxes(P: Pt[] | null, faces: Box[], w: number, h: number): Box[] | null {
  const head = headZone(P, w, h)
  if (!head) return null
  return [head, ...faces.map((f) => enlarge(f, w, h)).filter((b): b is Box => b !== null)]
}

/** Covers each box with its own average colour (RGBA pixels, in place). */
export function cover(rgba: Uint8ClampedArray, w: number, boxes: Box[]): void {
  for (const b of boxes) {
    let r = 0
    let g = 0
    let bl = 0
    let n = 0
    for (let y = b.y; y < b.y + b.h; y++)
      for (let x = b.x; x < b.x + b.w; x++) {
        const i = (y * w + x) * 4
        r += rgba[i]
        g += rgba[i + 1]
        bl += rgba[i + 2]
        n++
      }
    if (!n) continue
    const [ar, ag, ab] = [r / n, g / n, bl / n]
    for (let y = b.y; y < b.y + b.h; y++)
      for (let x = b.x; x < b.x + b.w; x++) {
        const i = (y * w + x) * 4
        rgba[i] = ar
        rgba[i + 1] = ag
        rgba[i + 2] = ab
        rgba[i + 3] = 255
      }
  }
}

/**
 * Hides the head on a preview drawn on screen (owner, 2026-12-12: the photos shown while choosing must
 * not show the face either). Uses the head zone from the pose points; when it cannot be placed, the top
 * quarter is covered instead, so a face is never shown. Changes the canvas in place.
 */
export function hidePreviewHead(c: HTMLCanvasElement, P: Pt[] | null): void {
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx || !c.width || !c.height) return
  const boxes = coverBoxes(P, [], c.width, c.height) ?? [{ x: 0, y: 0, w: c.width, h: Math.ceil(c.height / 4) }]
  const img = ctx.getImageData(0, 0, c.width, c.height)
  cover(img.data, c.width, boxes)
  ctx.putImageData(img, 0, 0)
}

/**
 * The photo with faces hidden, as a fresh JPEG, or null when the head cannot be placed or the JPEG is
 * too big. The canvas is copied, never changed, and the copy is cleared afterwards (SEC-101).
 */
export async function hideFaces(photo: HTMLCanvasElement, P: Pt[] | null, faces: Box[]): Promise<FaceHidden | null> {
  const { width: w, height: h } = photo
  const boxes = coverBoxes(P, faces, w, h)
  if (!boxes) return null
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(photo, 0, 0)
  const img = ctx.getImageData(0, 0, w, h)
  cover(img.data, w, boxes)
  ctx.putImageData(img, 0, 0)
  let blob: Blob | null = null
  for (const q of [0.85, 0.7, 0.5]) {
    blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', q))
    if (blob && blob.size <= MAX_JPEG_BYTES) break
  }
  c.width = 0
  c.height = 0
  if (!blob || blob.size > MAX_JPEG_BYTES) return null
  return { blob, faces: faces.length } as FaceHidden
}
