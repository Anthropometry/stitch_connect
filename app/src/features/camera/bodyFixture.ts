/**
 * Test fixtures (M5 tests only): a synthetic person standing in the BodyM pose, drawn as the 33 pose
 * points and a body-outline mask, built from sizes in cm. Options break it the ways real photos fail.
 */
import type { Pt, Shot, ViewId } from './estimate'

const W = 360
const H = 640
const HEIGHT = 170
const TOP = 0.09 // top of the head, 0..1 of the picture
const CM_PX = HEIGHT / ((0.909 - TOP) * H) // about 0.32 cm per pixel

export interface BodyOptions {
  /** Arms held against the body (front/back). */
  armsIn?: boolean
  /** Scale of the whole outline (1 = the person; 2 = an impossible width). */
  widthScale?: number
  /** No outline at all. */
  noMask?: boolean
  /** Feet together, legs touching (front/back). */
  legsTogether?: boolean
  /** Cut out the waist row of the outline (loose clothes against the wall). */
  brokenWaist?: boolean
}

const xN = (cm: number) => 0.5 + cm / (CM_PX * W)
const yN = (cm: number) => TOP + cm / (CM_PX * H)

/** Torso half-width (front) by height from the top of the head, in cm. */
const TORSO: [number, number][] = [
  [24, 20],
  [30, 19],
  [40, 16],
  [50, 14.5],
  [64, 13.5],
  [78, 16],
  [93, 18],
  [97, 18],
]
/** Torso half-depth (side). */
const DEPTH: [number, number][] = [
  [24, 10],
  [40, 12],
  [50, 11],
  [64, 10],
  [78, 11],
  [93, 12],
  [97, 12],
]
const lerp = (table: [number, number][], y: number) => {
  for (let i = 1; i < table.length; i++) {
    const [y0, v0] = table[i - 1]
    const [y1, v1] = table[i]
    if (y >= y0 && y <= y1) return v0 + ((y - y0) / (y1 - y0)) * (v1 - v0)
  }
  return 0
}

function points(view: ViewId, o: BodyOptions): Pt[] {
  const P: Pt[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: yN(60), v: 0 }))
  const set = (i: number, xcm: number, ycm: number) => (P[i] = { x: xN(xcm), y: yN(ycm), v: 0.99 })
  // Facing the camera, the person's left (odd points) is on the picture's right; from the back, on the left.
  const s = view === 'back' ? -1 : 1
  // Face points 1–10 (eyes, ears, mouth) around the nose.
  const face = (dx: number, side: boolean) => {
    const e = side ? [0, 0, 0, 0] : [3, 3.5, 7, 2]
    set(1, dx + e[0] * 0.6, 10)
    set(2, dx + e[0], 10)
    set(3, dx + e[1], 10)
    set(4, dx - e[0] * 0.6, 10)
    set(5, dx - e[0], 10)
    set(6, dx - e[1], 10)
    set(7, dx + (side ? -4 : e[2]), 11)
    set(8, dx - (side ? 4 : e[2]), 11)
    set(9, dx + e[3], 15)
    set(10, dx - e[3], 15)
  }
  if (view === 'side') {
    set(0, 6, 12)
    face(4, true)
    for (const [l, r, y] of [
      [11, 12, 25],
      [23, 24, 88],
      [25, 26, 127],
      [27, 28, 162],
    ]) {
      set(l, 0.6, y)
      set(r, -0.6, y)
    }
    set(13, 1, 52)
    set(14, -1, 52)
    set(15, 1, 78)
    set(16, -1, 78)
    set(29, -2, 166)
    set(30, -2, 166)
    set(31, 8, 169)
    set(32, 8, 169)
    return P
  }
  const arm = o.armsIn ? 0.8 : 1
  set(0, 0, 12)
  face(0, false)
  set(11, s * 19, 25)
  set(12, -s * 19, 25)
  set(13, s * 24 * arm, 52)
  set(14, -s * 24 * arm, 52)
  set(15, s * 27 * arm, 78)
  set(16, -s * 27 * arm, 78)
  set(23, s * 9, 88)
  set(24, -s * 9, 88)
  const leg = o.legsTogether ? 0.45 : 1
  set(25, s * 10 * leg, 127)
  set(26, -s * 10 * leg, 127)
  set(27, s * 11 * leg, 162)
  set(28, -s * 11 * leg, 162)
  set(29, s * 11 * leg, 166)
  set(30, -s * 11 * leg, 166)
  set(31, s * 12 * leg, 169)
  set(32, -s * 12 * leg, 169)
  return P
}

function mask(view: ViewId, o: BodyOptions): Float32Array {
  const data = new Float32Array(W * H)
  const k = o.widthScale ?? 1
  const fill = (ycm: number, x0: number, x1: number) => {
    const y = Math.round(yN(ycm) * H)
    if (y < 0 || y >= H) return
    const a = Math.max(0, Math.round(xN(x0 * k) * W))
    const b = Math.min(W - 1, Math.round(xN(x1 * k) * W))
    for (let x = a; x <= b; x++) data[y * W + x] = 1
  }
  const legGap = o.legsTogether ? 0 : 1
  for (let py = 0; py < H; py++) {
    const ycm = (py / H - TOP) * CM_PX * H
    if (ycm < 0 || ycm > 170) continue
    if (o.brokenWaist && ycm > 60 && ycm < 70) continue
    // Head and neck.
    if (ycm <= 22) {
      const r = 8 * Math.sqrt(Math.max(0, 1 - ((ycm - 11) / 11) ** 2))
      if (r > 0) fill(ycm, (view === 'side' ? 3 : 0) - r, (view === 'side' ? 3 : 0) + r)
    }
    if (ycm > 19 && ycm < 26) fill(ycm, -6, 6)
    if (view === 'side') {
      if (ycm >= 24 && ycm <= 97) {
        const d = lerp(DEPTH, ycm)
        fill(ycm, -d, d)
      }
      if (ycm > 97) {
        const t = (ycm - 97) / 72
        const d = 9 - 4 * t
        fill(ycm, -d, d)
      }
      continue
    }
    if (ycm >= 24 && ycm <= 97) {
      const hw = lerp(TORSO, ycm)
      fill(ycm, -hw, hw)
    }
    // Arms: apart from the torso below the armpit unless held in.
    if (ycm >= 26 && ycm <= 80) {
      const c = o.armsIn ? 15 + ((ycm - 26) / 54) * 1 : 20 + ((ycm - 26) / 52) * 7
      const hw = ycm < 50 ? 4 : 3 - ((ycm - 50) / 30) * 1
      fill(ycm, c - hw, c + hw)
      fill(ycm, -c - hw, -c + hw)
    }
    // Legs, standing apart (feet a little apart).
    if (ycm > 97) {
      const t = (ycm - 97) / 72
      const centre = o.legsTogether ? 4.5 : 10
      const hw = ycm < 127 ? 8 - ((ycm - 97) / 30) * 3 : 5 - t * 1.5
      const inner = Math.max(centre - hw, legGap ? 0.5 : 0)
      fill(ycm, inner, centre + hw)
      fill(ycm, -centre - hw, -inner)
    }
  }
  return data
}

export function shot(view: ViewId, o: BodyOptions = {}): Shot {
  return { view, pts: points(view, o), mask: o.noMask ? null : { w: W, h: H, data: mask(view, o) }, w: W, h: H }
}

export const FIXTURE_HEIGHT = HEIGHT
