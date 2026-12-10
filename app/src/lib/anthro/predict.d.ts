// Types for the copied predict.js (ours, not the model project's): only what the app uses.
export class PredictError extends Error {}
export interface AnthroPerson {
  sex: 'female' | 'male'
  heightCm: number
  heightKind: 'measured' | 'stated'
  weightKg: number | null
  weightKind?: 'scale' | 'stated' | null
  ageRange?: string | null
}
export const FIXED_WARNINGS: string[]
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Config = any
export function makePerson(config: Config, p: AnthroPerson): { person: Record<string, unknown>; warnings: string[] }
export function modelInputs(
  config: Config, front: Uint8Array, side: Uint8Array, person: Record<string, unknown>,
): { x: Float32Array; xDims: number[]; g: Float32Array; reasons: string[] }
