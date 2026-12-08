/**
 * Order summary rules (spec §1.8, AD-18): English and French keyword rules that fill what they can
 * from chat messages. Used by the Worker when the AI model fails or is over its allowance, and by the
 * app for the order nudge (owner, round 2). Also the fixed shape every summary must match (SEC-53).
 * Pure functions: no network, no logging.
 */

export interface Summary {
  what?: string
  occasion?: string
  fabric?: string
  colours?: string
  style?: string
  size?: string
  budget?: string
  /** YYYY-MM-DD */
  deadline?: string
  /** "What they asked for" */
  asked?: string[]
}

export interface ChatLine {
  body: string
  /** When it was sent (relative dates such as "tomorrow" count from here). */
  at: Date
}

export const TEXT_FIELDS = ['what', 'occasion', 'fabric', 'colours', 'style', 'size', 'budget'] as const
export const FIELD_MAX = 200
export const ASKED_MAX = 10
export const ASKED_ITEM_MAX = 160

// ---------- the fixed shape (SEC-53) ----------

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/
export function isIsoDate(s: string): boolean {
  const m = ISO.exec(s)
  if (!m) return false
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
}

/**
 * Whatever a model returned, reduced to the summary shape: only the known fields, only strings, each
 * cut to its length; a deadline only as a real date. Null when it is not an object at all.
 */
/** Model answers that say nothing (seen in the EN test: "what": "Yes"). */
const EMPTY_ANSWER = /^(yes|no|oui|non|none|aucun|aucune|n\/a|unknown|inconnu|not specified|non précisé|-)\.?$/i

export function cleanSummary(raw: unknown): Summary | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const out: Summary = {}
  for (const k of TEXT_FIELDS) {
    const v = r[k]
    if (typeof v !== 'string') continue
    // A leading "and" / "et" seen in the EN model test ("And a kaftan dress, a head wrap").
    const clean = v.trim().replace(/\s+/g, ' ').replace(/^(and|et)\s+/i, '')
    if (clean && !EMPTY_ANSWER.test(clean)) out[k] = clean.slice(0, FIELD_MAX)
  }
  if (typeof r.deadline === 'string' && isIsoDate(r.deadline.trim())) out.deadline = r.deadline.trim()
  if (Array.isArray(r.asked)) {
    const asked = r.asked
      .filter((x): x is string => typeof x === 'string' && x.trim() !== '')
      .map((x) => x.trim().replace(/\s+/g, ' ').slice(0, ASKED_ITEM_MAX))
      .slice(0, ASKED_MAX)
    if (asked.length) out.asked = asked
  }
  return out
}

// ---------- keyword rules ----------

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Longer phrases first so "kaba ngondo" wins over "kaba". Matched on accent-free lower case. */
const GARMENTS = [
  'kaba ngondo',
  'kaba',
  'slit and kaba',
  'slit',
  'sarong',
  'wrapper',
  'pagne',
  'wedding dress',
  'robe de mariee',
  'dress',
  'gown',
  'robe',
  'skirt',
  'jupe',
  'blouse',
  'top',
  'shirt',
  'chemise',
  'trousers',
  'pants',
  'pantalon',
  'suit',
  'costume',
  'jacket',
  'veste',
  'boubou',
  'agbada',
  'kaftan',
  'caftan',
  'abaya',
  'tunic',
  'tunique',
  'jumpsuit',
  'combinaison',
  'kimono',
  'ensemble',
  'complet',
  'uniform',
  'uniforme',
  'gandoura',
]
const FABRICS = [
  'french lace',
  'lace',
  'dentelle',
  'wax',
  'ankara',
  'kente',
  'bazin',
  'getzner',
  'brocade',
  'brocart',
  'silk',
  'soie',
  'satin',
  'cotton',
  'coton',
  'linen',
  'lin',
  'velvet',
  'velours',
  'chiffon',
  'mousseline',
  'organza',
  'tulle',
  'crepe',
  'denim',
  'toghu',
  'ndop',
  'kitenge',
  'damask',
  'damasse',
  'jacquard',
]
const COLOURS = [
  'navy blue',
  'sky blue',
  'bleu ciel',
  'bleu marine',
  'red',
  'rouge',
  'blue',
  'bleu',
  'bleue',
  'green',
  'vert',
  'verte',
  'yellow',
  'jaune',
  'gold',
  'dore',
  'doree',
  'silver',
  'argent',
  'argente',
  'white',
  'blanc',
  'blanche',
  'black',
  'noir',
  'noire',
  'pink',
  'rose',
  'purple',
  'violet',
  'violette',
  'orange',
  'brown',
  'marron',
  'grey',
  'gray',
  'gris',
  'grise',
  'beige',
  'cream',
  'creme',
  'burgundy',
  'bordeaux',
  'turquoise',
  'maroon',
  'navy',
  'ivory',
  'ivoire',
  'champagne',
  'lilac',
  'lilas',
  'mauve',
]
const OCCASIONS = [
  'traditional wedding',
  'mariage traditionnel',
  'wedding',
  'mariage',
  'dowry',
  'dot',
  'engagement',
  'fiancailles',
  'birthday',
  'anniversaire',
  'funeral',
  'funerailles',
  'obseques',
  'deuil',
  'church',
  'eglise',
  'messe',
  'graduation',
  'party',
  'fete',
  'soiree',
  'baptism',
  'bapteme',
  'christmas',
  'noel',
  'new year',
  'nouvel an',
  'easter',
  'paques',
  "women's day",
  '8 mars',
  '20 mai',
  'office',
  'bureau',
  'interview',
  'entretien',
]
const STYLES = [
  'long sleeves',
  'manches longues',
  'short sleeves',
  'manches courtes',
  'sleeveless',
  'sans manches',
  'puff sleeves',
  'manches bouffantes',
  'off shoulder',
  'off-shoulder',
  'epaules denudees',
  'mermaid',
  'sirene',
  'a-line',
  'evasee',
  'fitted',
  'ajustee',
  'ajuste',
  'cintree',
  'cintre',
  'slim fit',
  'loose',
  'ample',
  'floor length',
  'floor-length',
  "jusqu'au sol",
  'knee length',
  'knee-length',
  'au genou',
  'v-neck',
  'v neck',
  'col en v',
  'round neck',
  'col rond',
  'high neck',
  'col montant',
  'peplum',
  'flared',
  'backless',
  'dos nu',
  'with a train',
  'avec traine',
  'pleated',
  'plisse',
  'plissee',
]
const AGREEMENT = [
  'ok deal',
  'deal',
  'agreed',
  'we agree',
  "let's do it",
  'lets do it',
  'go ahead',
  'confirmed',
  'i confirm',
  "it's a deal",
  "d'accord",
  'daccord',
  "c'est bon",
  'cest bon',
  'ca marche',
  'je confirme',
  'confirme',
  'valide',
  'marche conclu',
  'on y va',
  'on fait comme ca',
  'je prends',
  "i'll take it",
  'ill take it',
]

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const listPattern = (words: string[]) =>
  new RegExp(
    `(?<![\\p{L}\\d])(${[...words]
      .sort((a, b) => b.length - a.length)
      .map(escape)
      .join('|')})(?![\\p{L}\\d])`,
    'gu',
  )
const P_GARMENT = listPattern(GARMENTS)
const P_FABRIC = listPattern(FABRICS)
const P_COLOUR = listPattern(COLOURS)
const P_OCCASION = listPattern(OCCASIONS)
const P_STYLE = listPattern(STYLES)
const P_AGREE = listPattern(AGREEMENT)

/** Distinct matches in order of first appearance, as typed (accents kept). */
function found(texts: string[], pattern: RegExp): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const t of texts) {
    const f = fold(t)
    for (const m of f.matchAll(pattern)) {
      const key = m[1]
      if (seen.has(key)) continue
      seen.add(key)
      out.push(sliceOriginal(t, m.index ?? 0, key.length))
    }
  }
  return out
}

/** The original characters behind a match in the folded text (accents count as one letter). */
function sliceOriginal(text: string, start: number, length: number): string {
  let folded = 0
  let from = -1
  let to = text.length
  for (let i = 0; i < text.length; i++) {
    const n = fold(text[i]).length
    if (folded === start && from < 0) from = i
    folded += n
    if (from >= 0 && folded >= start + length) {
      to = i + 1
      break
    }
  }
  return text.slice(from < 0 ? 0 : from, to).toLowerCase()
}

const joined = (xs: string[]) => (xs.length ? cap(xs.join(', ')).slice(0, FIELD_MAX) : undefined)

// ---------- dates ----------

const MONTHS: Record<string, number> = {
  january: 1,
  jan: 1,
  janvier: 1,
  janv: 1,
  february: 2,
  feb: 2,
  fevrier: 2,
  fev: 2,
  march: 3,
  mar: 3,
  mars: 3,
  april: 4,
  apr: 4,
  avril: 4,
  avr: 4,
  may: 5,
  mai: 5,
  june: 6,
  jun: 6,
  juin: 6,
  july: 7,
  jul: 7,
  juillet: 7,
  juil: 7,
  august: 8,
  aug: 8,
  aout: 8,
  september: 9,
  sep: 9,
  sept: 9,
  septembre: 9,
  october: 10,
  oct: 10,
  octobre: 10,
  november: 11,
  nov: 11,
  novembre: 11,
  december: 12,
  dec: 12,
  decembre: 12,
}
const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  dimanche: 0,
  monday: 1,
  lundi: 1,
  tuesday: 2,
  mardi: 2,
  wednesday: 3,
  mercredi: 3,
  thursday: 4,
  jeudi: 4,
  friday: 5,
  vendredi: 5,
  saturday: 6,
  samedi: 6,
}
const MONTH_WORDS = Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .join('|')
const DAY_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th|er)?\\s+(?:of\\s+)?(${MONTH_WORDS})\\.?(?:\\s+(\\d{4}))?\\b`, 'g')
const MONTH_DAY = new RegExp(`\\b(${MONTH_WORDS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, 'g')
const NUMERIC = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b|\b(\d{1,2})[.-](\d{1,2})[.-](\d{4})\b/g
const IN_DAYS = /\b(?:in|dans)\s+(\d{1,3})\s+(days?|jours?|weeks?|semaines?)\b/g
const WEEKDAY = new RegExp(`\\b(?:by|on|for|before|next|avant|pour|d'ici|ce|le)\\s+(${Object.keys(WEEKDAYS).join('|')})\\b`, 'g')

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const day0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** A day and month without a year: the next time it comes, counted from the message. */
function nextDate(day: number, month: number, year: number | undefined, at: Date): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const base = day0(at)
  let y = year === undefined ? base.getFullYear() : year < 100 ? 2000 + year : year
  let d = new Date(y, month - 1, day)
  if (d.getMonth() !== month - 1) return null
  if (d < base) {
    // A named year in the past is not a deadline.
    if (year !== undefined) return null
    y += 1
    d = new Date(y, month - 1, day)
  }
  return d
}

/** Every date a message names, in order of appearance. Day-first for numbers (Cameroon). */
export function datesIn(text: string, at: Date): Date[] {
  const f = fold(text)
  const hits: { i: number; d: Date }[] = []
  const add = (i: number, d: Date | null) => d && hits.push({ i, d })
  for (const m of f.matchAll(DAY_MONTH)) add(m.index!, nextDate(+m[1], MONTHS[m[2]], m[3] ? +m[3] : undefined, at))
  for (const m of f.matchAll(MONTH_DAY)) add(m.index!, nextDate(+m[2], MONTHS[m[1]], m[3] ? +m[3] : undefined, at))
  for (const m of f.matchAll(NUMERIC)) {
    const [d, mo, y] = m[1] ? [m[1], m[2], m[3]] : [m[4], m[5], m[6]]
    add(m.index!, nextDate(+d, +mo, y ? +y : undefined, at))
  }
  for (const m of f.matchAll(IN_DAYS)) {
    const n = +m[1] * (/^(w|s)/.test(m[2]) ? 7 : 1)
    const d = day0(at)
    d.setDate(d.getDate() + n)
    add(m.index!, d)
  }
  for (const m of f.matchAll(/\b(?:tomorrow|demain)\b/g)) {
    const d = day0(at)
    d.setDate(d.getDate() + 1)
    add(m.index!, d)
  }
  for (const m of f.matchAll(/\b(?:next week|la semaine prochaine)\b/g)) {
    const d = day0(at)
    d.setDate(d.getDate() + 7)
    add(m.index!, d)
  }
  for (const m of f.matchAll(WEEKDAY)) {
    const d = day0(at)
    const diff = (WEEKDAYS[m[1]] - d.getDay() + 7) % 7 || 7
    d.setDate(d.getDate() + diff)
    add(m.index!, d)
  }
  return hits.sort((a, b) => a.i - b.i).map((h) => h.d)
}

// ---------- money and size ----------

const MONEY = /(\d{1,3}(?:[ .,\u00a0\u202f]\d{3})+|\d+)\s*(k|mille)?\s*(f\s?cfa|fcfa|cfa|xaf|frs?|francs?)(?![\p{L}])/giu
const THOUSANDS = /\b(\d{1,4})\s*(k|mille)\b/gi
const BUDGET_NUM = /\b(?:budget|prix|price|cost|cout)\b[^\d]{0,15}(\d{1,3}(?:[ .,\u00a0\u202f]\d{3})+|\d{3,})/gi
const SIZE = /\b(size|taille)\s*:?\s*(\d{1,2}|xxs|xs|s|m|l|xl|xxl|xxxl|2xl|3xl)\b/gi

const amount = (digits: string, thousands?: string) => {
  const n = Number(digits.replace(/[ .,\u00a0\u202f]/g, '')) * (thousands ? 1000 : 1)
  return Number.isFinite(n) && n > 0 && n < 1e9 ? n : null
}
const money = (n: number) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`

/** The last amount of money named, as "25 000 FCFA". */
export function budgetIn(texts: string[]): string | undefined {
  let last: { n: number; at: number; msg: number } | undefined
  texts.forEach((t, msg) => {
    const consider = (n: number | null, at: number) => {
      if (n !== null && (!last || msg > last.msg || (msg === last.msg && at >= last.at))) last = { n, at, msg }
    }
    for (const m of t.matchAll(MONEY)) consider(amount(m[1], m[2]), m.index!)
    for (const m of t.matchAll(THOUSANDS)) consider(amount(m[1], m[2]), m.index!)
    for (const m of t.matchAll(BUDGET_NUM)) consider(amount(m[1]), m.index!)
  })
  return last ? money(last.n) : undefined
}

function sizeIn(texts: string[]): string | undefined {
  let out: string | undefined
  for (const t of texts) for (const m of t.matchAll(SIZE)) out = `${cap(m[1].toLowerCase())} ${m[2].toUpperCase()}`
  return out
}

// ---------- the summary and the nudge ----------

/** What the keyword rules can fill from the client's messages (oldest first). */
export function summariseByRules(lines: ChatLine[]): Summary {
  const texts = lines.map((l) => l.body)
  const out: Summary = {}
  const what = joined(found(texts, P_GARMENT))
  if (what) out.what = what
  const fabric = joined(found(texts, P_FABRIC))
  if (fabric) out.fabric = fabric
  const colours = joined(found(texts, P_COLOUR))
  if (colours) out.colours = colours
  const occasion = joined(found(texts, P_OCCASION))
  if (occasion) out.occasion = occasion
  const style = joined(found(texts, P_STYLE))
  if (style) out.style = style
  const size = sizeIn(texts)
  if (size) out.size = size
  const budget = budgetIn(texts)
  if (budget) out.budget = budget
  let deadline: Date | undefined
  for (const l of lines) {
    const ds = datesIn(l.body, l.at)
    if (ds.length) deadline = ds[ds.length - 1]
  }
  if (deadline) out.deadline = iso(deadline)
  const asked = lines
    .filter((l) => [P_GARMENT, P_FABRIC, P_STYLE, P_COLOUR].some((p) => new RegExp(p.source, 'u').test(fold(l.body))))
    .map((l) => l.body.trim().replace(/\s+/g, ' ').slice(0, ASKED_ITEM_MAX))
    .slice(-5)
  if (asked.length) out.asked = asked
  return cleanSummary(out) ?? {}
}

/**
 * The order nudge (owner, round 2): do these messages (both sides, oldest first) look like an agreed
 * order? A garment plus a deadline, an amount, or words of agreement. Returns what to show, or null.
 */
export function looksLikeOrder(lines: ChatLine[]): { what: string; deadline?: string } | null {
  if (!lines.length) return null
  const texts = lines.map((l) => l.body)
  const what = joined(found(texts, P_GARMENT))
  if (!what) return null
  const s = summariseByRules(lines)
  const agreed = texts.some((t) => new RegExp(P_AGREE.source, 'u').test(fold(t)))
  if (!s.deadline && !s.budget && !agreed) return null
  return { what, ...(s.deadline ? { deadline: s.deadline } : {}) }
}
