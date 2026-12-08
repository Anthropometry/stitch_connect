/**
 * The `anthro-output/1` contract (architecture §9.4a, AD-28) and the engine slot (AD-21).
 * The machine-readable schema from the model project is not in this repo yet; these checks follow the
 * documented fields and are replaced by the vendored schema when it arrives (T-BM-01).
 */
import type { SetKind } from '../../lib/measureCatalogue'
import type { Shot, ViewId } from './estimate'

export const SCHEMA = 'anthro-output/1'

export interface AnthroValue {
  value_cm: number | null
  quality: string
  source: string
  definition_match: string
  expected_error_cm: number | null
  error_basis: string | null
  flags: string[]
}

export interface AnthroOutput {
  schema: typeof SCHEMA
  catalogue: string
  model_version: string
  person: {
    sex: 'female' | 'male'
    height_cm: number
    height_kind: 'measured' | 'stated'
    weight_kg: number | null
    weight_kind: 'scale' | 'stated' | null
  }
  retake: { flag: boolean; reasons: string[] }
  warnings: string[]
  measurements: Record<string, AnthroValue>
}

export interface CaptureInput {
  set: SetKind
  heightCm: number
  heightKind: 'measured' | 'stated'
  weightKg: number | null
  weightKind: 'scale' | 'stated' | null
  shots: Shot[]
}

export interface MeasurementEngine {
  id: 'estimate-v0' | 'bodym-r4'
  version: string
  needs: { views: ViewId[]; height: true; weight: 'optional' | 'required'; sex: true }
  run(input: CaptureInput): AnthroOutput
}

/** Input limits checked before measuring (T-BM-05, SEC-103). */
export const LIMITS = { height: { min: 100, max: 230 }, weight: { min: 20, max: 250 } } as const
export type InputProblem = 'height' | 'weight'
export function checkInput(heightCm: number, weightKg: number | null): InputProblem | null {
  if (!Number.isFinite(heightCm) || heightCm < LIMITS.height.min || heightCm > LIMITS.height.max) return 'height'
  if (weightKg !== null && (!Number.isFinite(weightKg) || weightKg < LIMITS.weight.min || weightKg > LIMITS.weight.max)) return 'weight'
  return null
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isStr = (x: unknown): x is string => typeof x === 'string'

/** Checks an engine's output. Anything that is not `anthro-output/1` is refused with a clear error. */
export function readOutput(x: unknown): { ok: true; out: AnthroOutput } | { ok: false; error: 'schema' | 'shape' } {
  if (!isObj(x) || x.schema !== SCHEMA) return { ok: false, error: 'schema' }
  const r = x.retake
  if (!isStr(x.model_version) || !isObj(x.person) || !isObj(x.measurements) || !Array.isArray(x.warnings) || !x.warnings.every(isStr))
    return { ok: false, error: 'shape' }
  if (!isObj(r) || typeof r.flag !== 'boolean' || !Array.isArray(r.reasons) || !r.reasons.every(isStr)) return { ok: false, error: 'shape' }
  for (const v of Object.values(x.measurements)) {
    if (!isObj(v) || !(v.value_cm === null || typeof v.value_cm === 'number') || !isStr(v.quality) || !isStr(v.source)) return { ok: false, error: 'shape' }
    if (!(v.expected_error_cm === null || v.expected_error_cm === undefined || typeof v.expected_error_cm === 'number')) return { ok: false, error: 'shape' }
  }
  return { ok: true, out: x as unknown as AnthroOutput }
}

/** The four screen states (contract rule 1). Refused: no value at all. */
export type ResultState = 'success' | 'retake' | 'partial' | 'refused'
export function stateOf(out: AnthroOutput): ResultState {
  const vals = Object.values(out.measurements)
  if (vals.length === 0 || vals.every((v) => v.value_cm === null)) return 'refused'
  if (out.retake.flag) return 'retake'
  if (vals.some((v) => v.value_cm === null)) return 'partial'
  return 'success'
}

/** The values the set saves: measured ones only (`not_available` rows stay out). */
export function valuesOf(out: AnthroOutput): Record<string, number> {
  const v: Record<string, number> = {}
  for (const [code, m] of Object.entries(out.measurements)) if (m.value_cm !== null) v[code] = m.value_cm
  return v
}

/** True when every value shares one quality, so the screen can say it once (spec §1.6). */
export function oneQuality(out: AnthroOutput): string | null {
  const q = new Set(Object.values(out.measurements).map((m) => m.quality))
  return q.size === 1 ? [...q][0] : null
}
