/**
 * estimate-v0 in the engine slot (AD-21): the prototype method wrapped to return `anthro-output/1`,
 * every value `rough` / `geometry` (AD-28). It receives all three views (AD-31).
 */
import { analyse } from './estimate'
import { type AnthroOutput, type CaptureInput, type MeasurementEngine, SCHEMA } from './contract'

export const ESTIMATE_V0_VERSION = '1.0.0'

export const estimateV0: MeasurementEngine = {
  id: 'estimate-v0',
  version: ESTIMATE_V0_VERSION,
  needs: { views: ['front', 'side', 'back'], height: true, weight: 'optional', sex: true },
  run(input: CaptureInput): AnthroOutput {
    const est = analyse(input.shots, input.heightCm, input.set)
    const measurements: AnthroOutput['measurements'] = {}
    for (const [code, value_cm] of Object.entries(est.values))
      measurements[code] = {
        value_cm,
        quality: 'rough',
        source: 'geometry',
        definition_match: 'presumed',
        expected_error_cm: null,
        error_basis: null,
        flags: [],
      }
    return {
      schema: SCHEMA,
      catalogue: 'stitch-connect/m4a',
      model_version: `estimate-v0/${ESTIMATE_V0_VERSION}`,
      person: {
        sex: input.set === 'men' ? 'male' : 'female',
        height_cm: input.heightCm,
        height_kind: input.heightKind,
        weight_kg: input.weightKg,
        weight_kind: input.weightKg === null ? null : input.weightKind,
      },
      retake: { flag: est.problems.length > 0, reasons: est.problems.map((p) => `${p.view}:${p.problem}`) },
      warnings: [],
      measurements,
    }
  },
}
