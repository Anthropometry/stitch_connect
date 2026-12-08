/* eslint-disable */
// @ts-nocheck
/**
 * T-BM-10 reference: the prototype's estimator copied verbatim from src/components/StitchFlow.tsx
 * (FIELDS lines 480-533, rowRun/headTop/ellipse/analyse lines 3071-3289). Test use only; do not edit.
 */
type Values = Record<string, number>
type Shot = { view: 'front' | 'back' | 'side'; pts: { x: number; y: number; v: number }[]; mask: { w: number; h: number; data: Float32Array } | null; w: number; h: number }
const FIELDS: {
  key: string
  label: string
  ratio: number
  group: string
  womenOnly?: boolean
}[] = [
  { key: 'neck', label: 'Neck girth', ratio: 0.215, group: 'Neck and shoulders' },
  { key: 'shoulderWidth', label: 'Shoulder width', ratio: 0.255, group: 'Neck and shoulders' },
  { key: 'shoulderLength', label: 'Shoulder length', ratio: 0.085, group: 'Neck and shoulders' },
  { key: 'bust', label: 'Bust girth', ratio: 0.545, group: 'Bust and torso' },
  {
    key: 'underBust',
    label: 'Under-bust girth',
    ratio: 0.47,
    group: 'Bust and torso',
    womenOnly: true,
  },
  {
    key: 'bustSpan',
    label: 'Bust point to bust point',
    ratio: 0.11,
    group: 'Bust and torso',
    womenOnly: true,
  },
  {
    key: 'shoulderToBust',
    label: 'Shoulder to bust point',
    ratio: 0.155,
    group: 'Bust and torso',
    womenOnly: true,
  },
  { key: 'frontLength', label: 'Front length', ratio: 0.265, group: 'Bust and torso' },
  { key: 'backLength', label: 'Back length', ratio: 0.245, group: 'Bust and torso' },
  { key: 'waist', label: 'Waist girth', ratio: 0.455, group: 'Waist and hips' },
  { key: 'highHip', label: 'High hip girth', ratio: 0.51, group: 'Waist and hips' },
  { key: 'hip', label: 'Hip girth', ratio: 0.565, group: 'Waist and hips' },
  { key: 'waistToHip', label: 'Waist to hip', ratio: 0.12, group: 'Waist and hips' },
  { key: 'armLength', label: 'Arm length', ratio: 0.355, group: 'Arms' },
  { key: 'upperArm', label: 'Upper arm girth', ratio: 0.175, group: 'Arms' },
  { key: 'wrist', label: 'Wrist girth', ratio: 0.095, group: 'Arms' },
  { key: 'inseam', label: 'Inseam', ratio: 0.45, group: 'Legs' },
  { key: 'outseam', label: 'Outseam', ratio: 0.6, group: 'Legs' },
  { key: 'thigh', label: 'Thigh girth', ratio: 0.32, group: 'Legs' },
  { key: 'knee', label: 'Knee girth', ratio: 0.215, group: 'Legs' },
  { key: 'calf', label: 'Calf girth', ratio: 0.21, group: 'Legs' },
  { key: 'waistToKnee', label: 'Waist to knee', ratio: 0.345, group: 'Legs' },
  { key: 'shoulderToKnee', label: 'Shoulder to knee', ratio: 0.53, group: 'Legs' },
]
function rowRun(mask: Shot['mask'], yN: number, xN: number): number | null {
  if (!mask) return null
  const { w, h, data } = mask
  const y = Math.round(yN * h)
  if (y < 0 || y >= h) return null
  const on = (x: number) => x >= 0 && x < w && data[y * w + x] > 0.5
  let x = Math.round(xN * w)
  if (!on(x)) {
    let found = -1
    for (let d = 1; d < w * 0.08; d++) {
      if (on(x + d)) {
        found = x + d
        break
      }
      if (on(x - d)) {
        found = x - d
        break
      }
    }
    if (found < 0) return null
    x = found
  }
  let l = x
  let r = x
  while (on(l - 1)) l--
  while (on(r + 1)) r++
  return r - l + 1
}

function headTop(mask: NonNullable<Shot['mask']>, xN: number) {
  const { w, h, data } = mask
  const x0 = Math.max(0, Math.round((xN - 0.12) * w))
  const x1 = Math.min(w - 1, Math.round((xN + 0.12) * w))
  for (let y = 0; y < h; y++) {
    let count = 0
    for (let x = x0; x <= x1; x++) if (data[y * w + x] > 0.5) count++
    if (count >= 3) return y / h
  }
  return null
}

function ellipse(width: number, depth: number) {
  const a = width / 2
  const b = depth / 2
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
}

export function analyse(shots: Shot[], heightCm: number) {
  const est: Values = {}
  FIELDS.forEach((f) => (est[f.key] = Math.round(heightCm * f.ratio * 2) / 2))

  const geo = (s: Shot) => {
    const P = s.pts
    const footN = Math.max(P[29].y, P[30].y, P[31].y, P[32].y, P[27].y, P[28].y)
    const top = (s.mask && headTop(s.mask, P[0].x)) ?? P[0].y - (footN - P[0].y) * 0.075
    const cmPerPx = heightCm / ((footN - top) * s.h)
    const sY = (P[11].y + P[12].y) / 2
    const hY = (P[23].y + P[24].y) / 2
    const kY = (P[25].y + P[26].y) / 2
    const aY = (P[27].y + P[28].y) / 2
    const T = hY - sY
    const dist = (a: number, b: number) =>
      Math.hypot((P[a].x - P[b].x) * s.w, (P[a].y - P[b].y) * s.h)
    const midS = (P[11].x + P[12].x) / 2
    const midH = (P[23].x + P[24].x) / 2
    // Vertical distance in cm between two heights given as 0..1 of the picture.
    const down = (y0: number, y1: number) => Math.abs(y1 - y0) * s.h * cmPerPx
    return { P, cmPerPx, sY, hY, kY, aY, T, dist, midS, midH, footN, down }
  }
  // Body landmarks sit a little inside the real outline; these move them to where a tailor measures.
  const rows = (g: ReturnType<typeof geo>) => ({
    neck: g.sY - 0.2 * (g.sY - g.P[0].y),
    neckBase: g.sY - 0.08 * g.T,
    bust: g.sY + 0.22 * g.T,
    underBust: g.sY + 0.34 * g.T,
    waist: g.sY + 0.62 * g.T,
    highHip: g.sY + 0.84 * g.T,
    hip: g.hY + 0.08 * g.T,
    crotch: g.hY + 0.15 * (g.kY - g.hY),
    thigh: g.hY + 0.22 * (g.kY - g.hY),
    calf: g.kY + 0.33 * (g.aY - g.kY),
  })

  const front = shots.find((s) => s.view === 'front')
  const back = shots.find((s) => s.view === 'back')
  const side = shots.find((s) => s.view === 'side')
  const out: Values = {}
  const widths: Record<string, number | null> = {}
  const depths: Record<string, number | null> = {}
  let shoulderCm: number | null = null

  if (front) {
    const g = geo(front)
    const k = g.cmPerPx
    const y = rows(g)
    const shoulderPx = g.dist(11, 12)
    const cap = (v: number | null, max: number) => (v === null ? null : Math.min(v, max))
    const run = (yy: number, xx: number) => rowRun(front.mask, yy, xx)
    const legX = (hip: number, knee: number, t: number) =>
      g.P[hip].x + t * (g.P[knee].x - g.P[hip].x)
    const torsoX = (g.midS + g.midH) / 2
    widths.bust = cap(run(y.bust, g.midS), shoulderPx * 1.15)
    widths.underBust = cap(run(y.underBust, g.midS), shoulderPx * 1.1)
    widths.waist = cap(run(y.waist, torsoX), shoulderPx * 1.2)
    widths.highHip = cap(run(y.highHip, g.midH), shoulderPx * 1.3)
    widths.hip = cap(run(y.hip, g.midH), shoulderPx * 1.4)
    widths.neck = cap(run(y.neck, g.midS), shoulderPx * 0.6)
    let thigh = run(y.thigh, legX(23, 25, 0.25))
    if (thigh !== null && widths.hip && thigh > widths.hip * 0.7) thigh = thigh / 2
    widths.thigh = thigh
    // Knees and calves: average both legs where the legs stand apart.
    const both = (yy: number, xl: number, xr: number, max: number) => {
      const l = run(yy, xl)
      const r = run(yy, xr)
      const ok = [l, r].filter((v): v is number => v !== null && v < max)
      return ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null
    }
    const legMax = (widths.hip || shoulderPx * 1.3) * 0.45
    widths.knee = both(g.kY, g.P[25].x, g.P[26].x, legMax)
    widths.calf = both(y.calf, (g.P[25].x + g.P[27].x) / 2, (g.P[26].x + g.P[28].x) / 2, legMax)
    // Upper arm and wrist: the arms hang a little away from the body in the front photo.
    const armMax = shoulderPx * 0.3
    widths.upperArm = both(
      (g.P[11].y + g.P[13].y) / 2,
      (g.P[11].x + g.P[13].x) / 2,
      (g.P[12].x + g.P[14].x) / 2,
      armMax,
    )
    widths.wrist = both((g.P[15].y + g.P[16].y) / 2, g.P[15].x, g.P[16].x, armMax * 0.7)
    for (const key of Object.keys(widths))
      if (widths[key] !== null) widths[key] = (widths[key] as number) * k

    shoulderCm = shoulderPx * 1.2 * k
    if (widths.neck) out.shoulderLength = (shoulderCm - widths.neck * 0.9) / 2
    out.armLength =
      ((g.dist(11, 13) + g.dist(13, 15) + g.dist(12, 14) + g.dist(14, 16)) / 2) * 1.06 * k
    out.inseam = g.down(y.crotch, g.aY)
    out.outseam = g.down(y.waist, g.footN)
    out.waistToHip = g.down(y.waist, y.hip)
    out.waistToKnee = g.down(y.waist, g.kY)
    out.shoulderToKnee = g.down(g.sY - 0.03 * g.T, g.kY)
    out.frontLength = g.down(y.neckBase, y.waist) * 1.05
    if (widths.bust) {
      // Bust points sit about 40% of the way across the front of the bust.
      out.bustSpan = widths.bust * 0.42
      const halfSpan = out.bustSpan / 2
      const shoulderMid = (shoulderCm / 2 + (widths.neck || 0) / 2) / 2
      out.shoulderToBust = Math.hypot(
        g.down(g.sY - 0.03 * g.T, y.bust),
        Math.max(0, shoulderMid - halfSpan),
      )
    }
  }

  if (back) {
    const g = geo(back)
    const y = rows(g)
    const backShoulder = g.dist(11, 12) * 1.2 * g.cmPerPx
    shoulderCm = shoulderCm ? (shoulderCm + backShoulder) / 2 : backShoulder
    out.backLength = g.down(g.sY - 0.1 * g.T, y.waist)
  }
  if (shoulderCm) out.shoulderWidth = shoulderCm

  if (side) {
    const g = geo(side)
    const k = g.cmPerPx
    const y = rows(g)
    const mid = (a: number, b: number) => (g.P[a].x + g.P[b].x) / 2
    const run = (yy: number, xx: number) => {
      const v = rowRun(side.mask, yy, xx)
      return v === null ? null : v * k
    }
    const torso = (mid(11, 12) + mid(23, 24)) / 2
    depths.bust = run(y.bust, mid(11, 12))
    depths.underBust = run(y.underBust, mid(11, 12))
    depths.waist = run(y.waist, torso)
    depths.highHip = run(y.highHip, mid(23, 24))
    depths.hip = run(y.hip, mid(23, 24))
    const thigh = run(y.thigh, mid(23, 24))
    depths.thigh = thigh !== null && depths.hip ? Math.min(thigh, depths.hip * 0.75) : thigh
    depths.knee = run(g.kY, mid(25, 26))
    depths.calf = run(y.calf, (mid(25, 26) + mid(27, 28)) / 2)
  }

  // Girth = ellipse from the front width and the side depth (or a typical depth when the side photo misses it).
  const depthRatio: Record<string, number> = {
    bust: 0.72,
    underBust: 0.7,
    waist: 0.75,
    highHip: 0.78,
    hip: 0.8,
    thigh: 1,
    neck: 0.95,
    knee: 1,
    calf: 1,
    upperArm: 0.95,
    wrist: 0.65,
  }
  for (const key of Object.keys(depthRatio)) {
    const w = widths[key]
    if (!w) continue
    const d = depths[key] && depths[key]! < w * 1.6 ? depths[key]! : w * depthRatio[key]
    out[key] = ellipse(w, d)
  }

  const values: Values = {}
  const estimated: string[] = []
  for (const f of FIELDS) {
    const v = out[f.key]
    const guess = est[f.key]
    if (v && Number.isFinite(v) && v > guess * 0.55 && v < guess * 1.7)
      values[f.key] = Math.round(v * 2) / 2
    else {
      values[f.key] = guess
      estimated.push(f.key)
    }
  }
  return { values, estimated }
}
