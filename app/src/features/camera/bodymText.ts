/**
 * Body M's English sentences to our own EN/FR text (AD-48, M8 spec §2.3, §2.4): each known refusal,
 * retake reason and warning maps to an i18n key with its numbers; an unknown sentence is shown as written.
 * The patterns follow the copied model code (src/lib/anthro/predict.js, photo.js @ 705cc25); a test runs
 * every sentence in the model project's golden documents through them.
 */
import type { MessageKey } from '../../i18n/en'

export interface Mapped {
  key: MessageKey
  vars: Record<string, string>
  /** A measurement the sentence is about: its catalogue code when known, otherwise the model's label. */
  name?: { code: string | null; label: string }
}

type Rule = [RegExp, MessageKey, string[]?]

const NUM = '(-?\\d+(?:\\.\\d+)?)'

// "front photo: …" and "side photo: …" (photo.js; index.js photo size)
const PHOTO: Rule[] = [
  [/^no person found in the photo/, 'bm.r.noPerson'],
  [/^more than one person in the photo/, 'bm.r.twoPeople'],
  [/^the head touches the top of the photo/, 'bm.r.headCut'],
  [/^the feet touch the bottom of the photo/, 'bm.r.feetCut'],
  [new RegExp(`^the body is only ${NUM} pixels tall in the photo`), 'bm.r.tooSmall'],
  [/^the phone was tilted/, 'bm.r.tilted'],
  [/^in the side photo the arms are away from the body/, 'bm.r.sideArms'],
  [/^the body is too wide for its height/, 'bm.r.tooWide'],
  [/^photo too small/, 'bm.r.photoSmall'],
  [/^photo too large/, 'bm.r.photoLarge'],
]

// Refusals from predict.js that are not about one photo.
const REFUSED: Rule[] = [
  [/^(front|side) silhouette: almost no body visible/, 'bm.r.noBody', ['view']],
  [/^(front|side) silhouette: body fills/, 'bm.r.tooClose', ['view']],
  [/^this model has no typical-weight fit/, 'bm.r.needWeight'],
  [/^height .* is outside|^weight .* is outside/, 'bm.r.limits'],
  [/adults only/, 'bm.r.adults'],
]

const RETAKE: Rule[] = [
  [/^the outline could not be measured/, 'bm.k.outline'],
  [/^the outline gave measurements far outside anything seen in training/, 'bm.k.farOutside'],
  [/^the arms touch the body at the (.+) in the front photo/, 'bm.k.armsTouch', ['where']],
  [/^chest, waist or hip level could not be found/, 'bm.k.levels'],
  [new RegExp(`^outline geometry and photo model disagree on (\\w+) by ${NUM} cm \\(limit ${NUM} cm\\)`), 'bm.k.disagree', ['level', 'gap', 'limit']],
  [/^some measurements came out impossible and were withheld/, 'bm.k.impossible'],
  [new RegExp(`^the photos do not match the given height \\(more than ${NUM} cm apart\\)`), 'bm.k.heightGap', ['cm']],
]

const WARNING: Rule[] = [
  [/^everyday clothing has not been tested/, 'bm.w.clothing'],
  [/^not yet validated on Ghanaian bodies/, 'bm.w.notValidated'],
  [/^BMI 35 or more/, 'bm.w.bmi'],
  [/^inseam and hip use formulas fitted on the Black participants/, 'bm.w.ansur'],
  [/^height is outside the training range/, 'bm.w.heightRange'],
  [/^weight is outside the training range/, 'bm.w.weightRange'],
  [new RegExp(`^weight not given: a typical weight for this height and sex was used \\(${NUM} kg\\)`), 'bm.w.weightAssumed', ['kg']],
  [/^no evaluation report found/, 'bm.w.noReport'],
  [new RegExp(`^the photo model's height \\(${NUM} cm\\) is ${NUM} cm from the tape height`), 'bm.w.heightTape', ['model', 'gap']],
  [new RegExp(`^the photo model's height \\(${NUM} cm\\) was more than ${NUM} cm from the stated height; reported as ${NUM} cm`), 'bm.w.heightStated', ['model', 'gap', 'shown']],
  [/^side photo: direction could not be read from the feet/, 'bm.w.sideDirection'],
]

// "<label> …" warnings about one measurement (predict.js sanityChecks).
const NAMED: Rule[] = [
  [new RegExp(`^(.+) withheld: .+ gave ${NUM} cm, outside the adult range ${NUM}-${NUM} cm$`), 'bm.w.withheld', ['name', 'value', 'lo', 'hi']],
  [new RegExp(`^(.+): ${NUM} cm is just outside the usual adult range ${NUM}-${NUM} cm`), 'bm.w.edge', ['name', 'value', 'lo', 'hi']],
  [/^(.+): under-bust came out larger than bust\./, 'bm.w.orderUnderbust', ['name']],
  [/^(.+): high hip came out outside the waist-to-hip range\./, 'bm.w.orderHighHip', ['name']],
  [/^(.+) not available: (.+)$/, 'bm.w.notAvailable', ['name', 'why']],
]

function match(rules: Rule[], s: string): Mapped | null {
  for (const [re, key, names = []] of rules) {
    const m = re.exec(s)
    if (m) return { key, vars: Object.fromEntries(names.map((n, i) => [n, m[i + 1]])) }
  }
  return null
}

/** `labels`: the model catalogue's lower-case label → code (sent with the result). */
function named(s: string, labels: Record<string, string>): Mapped | null {
  const m = match(NAMED, s)
  if (!m) return null
  const label = m.vars.name
  return { ...m, name: { code: labels[label] ?? null, label } }
}

export type View = 'front' | 'side'
/** A refusal: which photo it is about (if one) and its text. */
export function refusalText(s: string): { view: View | null; text: Mapped | null } {
  const p = /^(front|side) photo: (.*)$/.exec(s)
  if (p) return { view: p[1] as View, text: match(PHOTO, p[2]) }
  const r = match(REFUSED, s)
  return { view: (r?.vars.view as View | undefined) ?? null, text: r }
}

export const retakeText = (s: string): Mapped | null => match(RETAKE, s)

export const warningText = (s: string, labels: Record<string, string> = {}): Mapped | null => match(WARNING, s) ?? named(s, labels)

/** Flags with their own short label; any other flag is shown as written. */
export const FLAG_KEYS: Readonly<Record<string, MessageKey>> = {
  weight_assumed: 'bm.f.weight_assumed',
  held_within_2cm_of_stated: 'bm.f.held',
  fitted_on_ansur_black_participants: 'bm.f.ansur',
  outside_formula_range: 'bm.f.formulaRange',
  order_check_failed: 'bm.f.order',
  outline_below_chest: 'bm.f.outline',
  outline_between_waist_and_hip: 'bm.f.outline',
  outline_knee_one_leg: 'bm.f.outline',
  outline: 'bm.f.outline',
}
