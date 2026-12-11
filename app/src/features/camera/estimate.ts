/**
 * estimate-v0 (M5 spec §1.4–1.5, AD-21, AD-28): the prototype's camera method (StitchFlow.tsx
 * `judge`, `rowRun`, `headTop`, `ellipse`, `analyse`), moved here as pure functions so it can be
 * tested on fixtures. Owner change (M5 Q2): a value that cannot be worked out is never replaced by a
 * typical one; the photo it comes from is rejected with the reason so it can be retaken.
 */
import { CODES, type SetKind } from '../../lib/measureCatalogue'

export type ViewId = 'front' | 'side' | 'back'
export type Pt = { x: number; y: number; v: number }
export type Mask = { w: number; h: number; data: Float32Array }
export interface Shot {
  view: ViewId
  /** The 33 MediaPipe pose points, 0..1 of the picture. */
  pts: Pt[]
  mask: Mask | null
  w: number
  h: number
}

/** Live problems, spoken before the shutter (prototype SAY keys, plus "one person"). */
export type LiveIssue = 'enter' | 'feet' | 'head' | 'closer' | 'center' | 'face' | 'back' | 'side' | 'arms' | 'one'
/** Problems found in a taken photo (§1.4 table). */
export type PhotoProblem = 'outline' | 'dark' | 'arms' | 'feet' | 'impossible'

/** The views in capture order, as in the prototype. */
export const VIEWS: readonly ViewId[] = ['front', 'back', 'side']

/** Prototype names → catalogue codes (spec §2.3). `bust` is the chest for men. */
export const CODE_OF: Record<string, (set: SetKind) => string> = {
  neck: () => 'neck_girth',
  shoulderWidth: () => 'shoulder_width',
  shoulderLength: () => 'shoulder_length',
  bust: (s) => (s === 'men' ? 'chest_girth' : 'bust_girth'),
  underBust: () => 'underbust_girth',
  bustSpan: () => 'bust_point_distance',
  shoulderToBust: () => 'shoulder_to_bust_point',
  frontLength: () => 'front_length',
  backLength: () => 'back_length',
  waist: () => 'waist_girth',
  highHip: () => 'high_hip_girth',
  hip: () => 'hip_girth',
  waistToHip: () => 'waist_to_hip',
  armLength: () => 'arm_length',
  upperArm: () => 'upper_arm_girth',
  wrist: () => 'wrist_girth',
  inseam: () => 'inseam',
  outseam: () => 'outseam',
  thigh: () => 'thigh_girth',
  knee: () => 'knee_girth',
  calf: () => 'calf_girth',
  waistToKnee: () => 'waist_to_knee',
  shoulderToKnee: () => 'shoulder_to_knee',
}

/** The prototype's typical size as a share of height (FIELDS.ratio), used only to spot impossible values. */
export const RATIO: Record<string, number> = {
  neck: 0.215,
  shoulderWidth: 0.255,
  shoulderLength: 0.085,
  bust: 0.545,
  underBust: 0.47,
  bustSpan: 0.11,
  shoulderToBust: 0.155,
  frontLength: 0.265,
  backLength: 0.245,
  waist: 0.455,
  highHip: 0.51,
  hip: 0.565,
  waistToHip: 0.12,
  armLength: 0.355,
  upperArm: 0.175,
  wrist: 0.095,
  inseam: 0.45,
  outseam: 0.6,
  thigh: 0.32,
  knee: 0.215,
  calf: 0.21,
  waistToKnee: 0.345,
  shoulderToKnee: 0.53,
}

/** The prototype's names that belong to a set (the catalogue decides). */
export function namesFor(set: SetKind): string[] {
  return Object.keys(CODE_OF).filter((n) => CODES.find((c) => c.code === CODE_OF[n](set))?.[set])
}

/** Which photo each value is measured on, so a bad value rejects the right photo. Girths: see `analyse`. */
const FRONT_LENGTHS = ['shoulderLength', 'armLength', 'inseam', 'outseam', 'waistToHip', 'waistToKnee', 'shoulderToKnee', 'frontLength', 'bustSpan', 'shoulderToBust']
const ARM_NAMES = ['upperArm', 'wrist']
const LEG_NAMES = ['knee', 'calf', 'thigh']
const GIRTHS = ['bust', 'underBust', 'waist', 'highHip', 'hip', 'thigh', 'neck', 'knee', 'calf', 'upperArm', 'wrist']
/** Girths whose depth comes from the side photo (the prototype measures these there). */
const SIDE_DEPTHS = ['bust', 'underBust', 'waist', 'highHip', 'hip', 'thigh', 'knee', 'calf']
/** The cross-section shape the prototype assumes where the side photo cannot see a depth (arms, neck). */
const DEPTH_RATIO: Record<string, number> = { neck: 0.95, upperArm: 0.95, wrist: 0.65 }

// ---------- live check (prototype `judge`, plus one person) ----------

/**
 * Is the pose right for this view? `still` is for a photo picked from the gallery (owner, 2026-12-11):
 * nobody can move any more, so only what would make the photo unusable is checked. Body M does the
 * outline checks itself (head or feet touching the edge, body too small), with its own reasons.
 */
export function judge(view: ViewId, P: Pt[] | null, people = 1, still = false): LiveIssue | null {
  if (people > 1) return 'one'
  if (!P || P.length < 33) return 'enter'
  // 0.3, not 0.5: long dresses, dark floors and dim light lower the ankle score while the feet are in view.
  const feetVisible = Math.max(P[27].v, P[28].v) > 0.3
  const footY = Math.max(P[27].y, P[28].y, P[29].y, P[30].y)
  if (!feetVisible || footY > 0.985) return 'feet'
  // The top of the head, from the nose (the head is about 7.5% of nose-to-feet above it, as in `geo`).
  // Only a head really at the edge counts; the old 8% margin refused heads fully in the picture.
  const headY = P[0].y - (footY - P[0].y) * 0.075
  if (headY < 0.01) return 'head'
  const bodyH = footY - P[0].y
  if (bodyH < (still ? 0.35 : 0.5)) return 'closer'
  const cx = (P[11].x + P[12].x + P[23].x + P[24].x) / 4
  if (still ? cx < 0.15 || cx > 0.85 : cx < 0.3 || cx > 0.7) return 'center'
  const span = Math.abs(P[11].x - P[12].x) / bodyH
  if (view === 'side') return span < 0.1 ? null : 'side'
  if (span < 0.14) return view === 'front' ? 'face' : 'back'
  // Which way the person faces cannot be told from the shoulders in a gallery photo: mirror photos and
  // many front-camera photos swap left and right. In the live camera the image is never mirrored.
  if (!still) {
    // In the raw (un-mirrored) camera image, a person facing the camera has their left shoulder on the right.
    const facing = P[11].x > P[12].x
    if (view === 'front' && !facing) return 'face'
    if (view === 'back' && facing) return 'back'
    const gap = Math.min(Math.abs(P[15].x - P[23].x), Math.abs(P[16].x - P[24].x)) / bodyH
    if (gap < 0.05) return 'arms'
  }
  return null
}

// ---------- outline helpers (prototype) ----------

export function rowRun(mask: Mask | null, yN: number, xN: number): number | null {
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

export function headTop(mask: Mask, xN: number): number | null {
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

/** Ramanujan's ellipse perimeter from a width and a depth. */
export function ellipse(width: number, depth: number): number {
  const a = width / 2
  const b = depth / 2
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
}

/** Average brightness 0..255 of RGBA pixels (every 16th pixel is enough). */
export function meanLuma(rgba: Uint8ClampedArray): number {
  let sum = 0
  let n = 0
  for (let i = 0; i + 2 < rgba.length; i += 64) {
    sum += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]
    n++
  }
  return n ? sum / n : 0
}
export const DARK_LUMA = 45

// ---------- geometry (prototype `analyse`, split by photo) ----------

function geo(s: Shot, heightCm: number) {
  const P = s.pts
  const footN = Math.max(P[29].y, P[30].y, P[31].y, P[32].y, P[27].y, P[28].y)
  const top = (s.mask && headTop(s.mask, P[0].x)) ?? P[0].y - (footN - P[0].y) * 0.075
  const cmPerPx = heightCm / ((footN - top) * s.h)
  const sY = (P[11].y + P[12].y) / 2
  const hY = (P[23].y + P[24].y) / 2
  const kY = (P[25].y + P[26].y) / 2
  const aY = (P[27].y + P[28].y) / 2
  const T = hY - sY
  const dist = (a: number, b: number) => Math.hypot((P[a].x - P[b].x) * s.w, (P[a].y - P[b].y) * s.h)
  const midS = (P[11].x + P[12].x) / 2
  const midH = (P[23].x + P[24].x) / 2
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

type Num = Record<string, number | null>
export interface FrontPart {
  widths: Num
  lengths: Num
  shoulderCm: number
}

export function frontPart(front: Shot, heightCm: number): FrontPart {
  const g = geo(front, heightCm)
  const k = g.cmPerPx
  const y = rows(g)
  const shoulderPx = g.dist(11, 12)
  const cap = (v: number | null, max: number) => (v === null ? null : Math.min(v, max))
  const run = (yy: number, xx: number) => rowRun(front.mask, yy, xx)
  const legX = (hip: number, knee: number, t: number) => g.P[hip].x + t * (g.P[knee].x - g.P[hip].x)
  const torsoX = (g.midS + g.midH) / 2
  const widths: Num = {}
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
  widths.upperArm = both((g.P[11].y + g.P[13].y) / 2, (g.P[11].x + g.P[13].x) / 2, (g.P[12].x + g.P[14].x) / 2, armMax)
  widths.wrist = both((g.P[15].y + g.P[16].y) / 2, g.P[15].x, g.P[16].x, armMax * 0.7)
  for (const key of Object.keys(widths)) if (widths[key] !== null) widths[key] = (widths[key] as number) * k

  const shoulderCm = shoulderPx * 1.2 * k
  const out: Num = {}
  out.shoulderLength = widths.neck ? (shoulderCm - widths.neck * 0.9) / 2 : null
  out.armLength = ((g.dist(11, 13) + g.dist(13, 15) + g.dist(12, 14) + g.dist(14, 16)) / 2) * 1.06 * k
  out.inseam = g.down(y.crotch, g.aY)
  out.outseam = g.down(y.waist, g.footN)
  out.waistToHip = g.down(y.waist, y.hip)
  out.waistToKnee = g.down(y.waist, g.kY)
  out.shoulderToKnee = g.down(g.sY - 0.03 * g.T, g.kY)
  out.frontLength = g.down(y.neckBase, y.waist) * 1.05
  out.bustSpan = null
  out.shoulderToBust = null
  if (widths.bust) {
    // Bust points sit about 40% of the way across the front of the bust.
    const span = widths.bust * 0.42
    out.bustSpan = span
    const shoulderMid = (shoulderCm / 2 + (widths.neck || 0) / 2) / 2
    out.shoulderToBust = Math.hypot(g.down(g.sY - 0.03 * g.T, y.bust), Math.max(0, shoulderMid - span / 2))
  }
  return { widths, lengths: out, shoulderCm }
}

export function backPart(back: Shot, heightCm: number): { backLength: number; shoulderCm: number } {
  const g = geo(back, heightCm)
  const y = rows(g)
  return { backLength: g.down(g.sY - 0.1 * g.T, y.waist), shoulderCm: g.dist(11, 12) * 1.2 * g.cmPerPx }
}

export function sidePart(side: Shot, heightCm: number): Num {
  const g = geo(side, heightCm)
  const k = g.cmPerPx
  const y = rows(g)
  const mid = (a: number, b: number) => (g.P[a].x + g.P[b].x) / 2
  const run = (yy: number, xx: number) => {
    const v = rowRun(side.mask, yy, xx)
    return v === null ? null : v * k
  }
  const torso = (mid(11, 12) + mid(23, 24)) / 2
  const depths: Num = {}
  depths.bust = run(y.bust, mid(11, 12))
  depths.underBust = run(y.underBust, mid(11, 12))
  depths.waist = run(y.waist, torso)
  depths.highHip = run(y.highHip, mid(23, 24))
  depths.hip = run(y.hip, mid(23, 24))
  const thigh = run(y.thigh, mid(23, 24))
  depths.thigh = thigh !== null && depths.hip ? Math.min(thigh, depths.hip * 0.75) : thigh
  depths.knee = run(g.kY, mid(25, 26))
  depths.calf = run(y.calf, (mid(25, 26) + mid(27, 28)) / 2)
  return depths
}

// ---------- checks and the whole set ----------

const plausible = (name: string, v: number | null, heightCm: number, set: SetKind) => {
  if (v === null || !Number.isFinite(v)) return false
  const typical = heightCm * RATIO[name]
  if (!(v > typical * 0.55 && v < typical * 1.7)) return false
  const c = CODES.find((x) => x.code === CODE_OF[name](set))
  return !c || (v >= c.min && v <= c.max)
}

/** Checks one photo right after the shutter (spec §1.4). `luma` is the photo's brightness. */
export function checkShot(shot: Shot, heightCm: number, set: SetKind, luma = 128): PhotoProblem | null {
  if (luma < DARK_LUMA) return 'dark'
  if (!shot.mask || shot.pts.length < 33) return 'outline'
  const names = namesFor(set)
  if (shot.view === 'front') {
    const f = frontPart(shot, heightCm)
    const torso = ['bust', 'waist', 'hip', 'neck', ...(names.includes('underBust') ? ['underBust'] : []), ...(names.includes('highHip') ? ['highHip'] : [])]
    if (torso.some((n) => f.widths[n] === null)) return 'outline'
    if (ARM_NAMES.some((n) => f.widths[n] === null)) return 'arms'
    if (LEG_NAMES.some((n) => f.widths[n] === null)) return 'feet'
    const lengths = FRONT_LENGTHS.filter((n) => names.includes(n))
    if (lengths.some((n) => !plausible(n, f.lengths[n], heightCm, set))) return 'impossible'
    if (!plausible('shoulderWidth', f.shoulderCm, heightCm, set)) return 'impossible'
    return null
  }
  if (shot.view === 'back') {
    const b = backPart(shot, heightCm)
    if (!plausible('backLength', b.backLength, heightCm, set) || !plausible('shoulderWidth', b.shoulderCm, heightCm, set)) return 'impossible'
    return null
  }
  const d = sidePart(shot, heightCm)
  const needed = SIDE_DEPTHS.filter((n) => names.includes(n))
  if (needed.some((n) => d[n] === null)) return 'outline'
  return null
}

export interface Estimate {
  /** Catalogue code → cm, rounded to 0.5 as in the prototype. */
  values: Record<string, number>
  /** Photos to take again, with the reason. Empty when every value could be worked out. */
  problems: { view: ViewId; problem: PhotoProblem }[]
}

/** The whole set from the three photos. A value that cannot be worked out rejects the photo it comes from. */
export function analyse(shots: Shot[], heightCm: number, set: SetKind): Estimate {
  const front = shots.find((s) => s.view === 'front')
  const back = shots.find((s) => s.view === 'back')
  const side = shots.find((s) => s.view === 'side')
  const problems: Estimate['problems'] = []
  const reject = (view: ViewId, problem: PhotoProblem) => {
    if (!problems.some((p) => p.view === view)) problems.push({ view, problem })
  }
  for (const v of VIEWS) if (!shots.some((s) => s.view === v)) reject(v, 'outline')
  if (!front || !back || !side) return { values: {}, problems }

  const f = frontPart(front, heightCm)
  const b = backPart(back, heightCm)
  const depths = sidePart(side, heightCm)
  const out: Num = { ...f.lengths, backLength: b.backLength, shoulderWidth: (f.shoulderCm + b.shoulderCm) / 2 }
  for (const name of GIRTHS) {
    const w = f.widths[name]
    if (!w) {
      out[name] = null
      continue
    }
    const d = SIDE_DEPTHS.includes(name) ? depths[name] : w * DEPTH_RATIO[name]
    // A side depth far wider than the front width is not a body (the prototype's 1.6 limit).
    out[name] = d && d < w * 1.6 ? ellipse(w, d) : null
  }

  const values: Record<string, number> = {}
  for (const name of namesFor(set)) {
    const v = out[name]
    if (plausible(name, v, heightCm, set)) {
      values[CODE_OF[name](set)] = Math.round((v as number) * 2) / 2
      continue
    }
    if (name === 'backLength') reject('back', 'impossible')
    else if (name === 'shoulderWidth') reject(plausible('shoulderWidth', f.shoulderCm, heightCm, set) ? 'back' : 'front', 'impossible')
    else if (GIRTHS.includes(name)) {
      if (f.widths[name] === null) reject('front', ARM_NAMES.includes(name) ? 'arms' : LEG_NAMES.includes(name) ? 'feet' : 'outline')
      else if (SIDE_DEPTHS.includes(name)) reject('side', depths[name] === null ? 'outline' : 'impossible')
      else reject('front', 'impossible')
    } else reject('front', 'impossible')
  }
  return { values: problems.length ? {} : values, problems }
}
