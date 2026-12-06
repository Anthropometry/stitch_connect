/**
 * The app's single measurement catalogue (F18, AD-28): the `anthro-output/1` codes from the model
 * document "Body measurement model: what goes in and what comes out" (25 Nov 2026), in the
 * document's order. Women get 24 values and men 18, height included. Height is stored in its own
 * column; the other codes go in a set's `values`.
 *
 * The allowed range (cm) only refuses typing mistakes; it is wide enough for children measured by a
 * tailor (M4 Q10). The database holds the same list (`measurement_codes`) and a test keeps the two
 * equal. Changing the catalogue is a change to this file and that table only.
 */
export type SetKind = 'women' | 'men'
export type Group = 'neck' | 'torso' | 'waist' | 'arms' | 'legs'

export interface CodeInfo {
  code: string
  group: Group
  women: boolean
  men: boolean
  min: number
  max: number
}

export const HEIGHT = { min: 50, max: 250 } as const

export const CODES: readonly CodeInfo[] = [
  { code: 'neck_girth', group: 'neck', women: true, men: true, min: 20, max: 70 },
  { code: 'shoulder_width', group: 'neck', women: true, men: true, min: 20, max: 70 },
  { code: 'shoulder_length', group: 'neck', women: true, men: true, min: 5, max: 30 },
  { code: 'bust_girth', group: 'torso', women: true, men: false, min: 40, max: 200 },
  { code: 'chest_girth', group: 'torso', women: false, men: true, min: 40, max: 200 },
  { code: 'underbust_girth', group: 'torso', women: true, men: false, min: 40, max: 180 },
  { code: 'bust_point_distance', group: 'torso', women: true, men: false, min: 5, max: 40 },
  { code: 'shoulder_to_bust_point', group: 'torso', women: true, men: false, min: 10, max: 50 },
  { code: 'front_length', group: 'torso', women: true, men: true, min: 15, max: 80 },
  { code: 'back_length', group: 'torso', women: true, men: true, min: 15, max: 80 },
  { code: 'waist_girth', group: 'waist', women: true, men: true, min: 35, max: 200 },
  { code: 'high_hip_girth', group: 'waist', women: true, men: false, min: 40, max: 200 },
  { code: 'hip_girth', group: 'waist', women: true, men: true, min: 40, max: 220 },
  { code: 'waist_to_hip', group: 'waist', women: true, men: true, min: 5, max: 50 },
  { code: 'arm_length', group: 'arms', women: true, men: true, min: 20, max: 100 },
  { code: 'upper_arm_girth', group: 'arms', women: true, men: true, min: 10, max: 70 },
  { code: 'wrist_girth', group: 'arms', women: true, men: true, min: 8, max: 30 },
  { code: 'inseam', group: 'legs', women: true, men: true, min: 20, max: 110 },
  { code: 'outseam', group: 'legs', women: true, men: true, min: 30, max: 140 },
  { code: 'thigh_girth', group: 'legs', women: true, men: true, min: 20, max: 110 },
  { code: 'knee_girth', group: 'legs', women: true, men: true, min: 15, max: 70 },
  { code: 'calf_girth', group: 'legs', women: true, men: true, min: 15, max: 70 },
  { code: 'waist_to_knee', group: 'legs', women: true, men: false, min: 20, max: 90 },
  { code: 'shoulder_to_knee', group: 'legs', women: true, men: false, min: 40, max: 130 },
]

export const GROUPS: readonly Group[] = ['neck', 'torso', 'waist', 'arms', 'legs']

/** The codes of one set, in the document's order (without height). */
export const codesFor = (set: SetKind) => CODES.filter((c) => c[set])

export const codeInfo = (code: string) => CODES.find((c) => c.code === code)

/** The values a chat card and a closed list card show first. */
export const MAIN_CODES: Record<SetKind, string[]> = {
  women: ['bust_girth', 'waist_girth', 'hip_girth'],
  men: ['chest_girth', 'waist_girth', 'hip_girth'],
}

export type Values = Record<string, number>

// ---------- units (D9, P7) ----------

export const CM_PER_INCH = 2.54

/** cm → the person's unit, rounded to one decimal; "76" or "76.5" (French "76,5"). */
export function showValue(cm: number, unit: 'cm' | 'in', lang: 'en' | 'fr' = 'en'): string {
  const v = unit === 'in' ? cm / CM_PER_INCH : cm
  const s = String(Math.round(v * 10) / 10)
  return lang === 'fr' ? s.replace('.', ',') : s
}

/**
 * What the person typed, in their unit, as cm rounded to one decimal; null when empty or not a
 * number. Accepts a comma as the decimal mark (French keyboards).
 */
export function parseValue(text: string, unit: 'cm' | 'in'): number | null {
  const t = text.trim().replace(',', '.')
  if (!t || !/^\d+(\.\d+)?$/.test(t)) return null
  const n = Number(t)
  if (!Number.isFinite(n)) return null
  return Math.round((unit === 'in' ? n * CM_PER_INCH : n) * 10) / 10
}

export const inRange = (code: string, cm: number) => {
  const c = code === 'height' ? HEIGHT : codeInfo(code)
  return !!c && cm >= c.min && cm <= c.max
}

/** The codes whose value changed between what a tailor last opened and now (owner, M4 Q6). */
export function changedCodes(seen: { values: Values; height: number | null } | null, now: { values: Values; height: number | null }): string[] {
  if (!seen) return []
  const out: string[] = []
  if ((seen.height ?? null) !== (now.height ?? null)) out.push('height')
  for (const c of CODES) if ((seen.values[c.code] ?? null) !== (now.values[c.code] ?? null)) out.push(c.code)
  return out
}
