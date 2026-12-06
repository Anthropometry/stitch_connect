import type { Language } from '../i18n/language'

/**
 * Place and specialty labels in the interface language (owner request 2026-12-06: the app should
 * speak the user's language throughout).
 *
 * Region names in the interface language. The stored value stays the name from the country list
 * (for Cameroon, the French official name), so saved profiles keep working; only the label
 * changes. Cameroon is officially bilingual, so its regions have official English names (owner
 * request, 2026-12-06). Other countries keep their own official names.
 */
const ENGLISH: Record<string, Record<string, string>> = {
  CM: {
    Adamaoua: 'Adamawa',
    Centre: 'Centre',
    Est: 'East',
    'Extrême-Nord': 'Far North',
    Littoral: 'Littoral',
    Nord: 'North',
    'Nord-Ouest': 'North-West',
    Ouest: 'West',
    Sud: 'South',
    'Sud-Ouest': 'South-West',
  },
}

export function regionName(country: string | null | undefined, region: string, lang: Language): string {
  if (lang !== 'en' || !country) return region
  return ENGLISH[country]?.[region] ?? region
}

/**
 * Specialty names in the interface language. Stored values stay the English names from
 * SPECIALTIES, so filters and saved workshops keep working; only the label changes.
 */
const SPECIALTY_FR: Record<string, string> = {
  "Women's wear": 'Mode femme',
  "Men's wear": 'Mode homme',
  Bridal: 'Mariage',
  'Kids wear': 'Mode enfant',
  'Cultural and traditional wear': 'Tenues traditionnelles',
  Kente: 'Kente',
  'Kaba and slit': 'Kaba et slit',
  'Agbada and kaftans': 'Agbada et caftans',
  'Suits and tailoring': 'Costumes et tailleurs',
  Shirts: 'Chemises',
  'Evening and party wear': 'Tenues de soirée',
  'Nightwear and loungewear': 'Vêtements de nuit et d’intérieur',
  Uniforms: 'Uniformes',
  'Church wear': 'Tenues d’église',
  'Plus size': 'Grandes tailles',
  'Alterations and repairs': 'Retouches et réparations',
  'Embroidery and beading': 'Broderie et perlage',
}

export function specialtyName(s: string, lang: Language): string {
  return lang === 'fr' ? (SPECIALTY_FR[s] ?? s) : s
}

/**
 * Search (owner request 2026-12-06): the database matches the stored names, so a search for a
 * translated label ("North-West", "Mariage") also searches the stored one ("Nord-Ouest", "Bridal").
 * `fold` is passed in (lower case, no accents) so this file stays free of other app imports.
 */
const TRANSLATED: [label: string, stored: string][] = [
  ...Object.values(ENGLISH).flatMap((m) => Object.entries(m).map(([stored, label]) => [label, stored] as [string, string])),
  ...Object.entries(SPECIALTY_FR).map(([stored, label]) => [label, stored] as [string, string]),
].filter(([label, stored]) => label !== stored)

/** Stored names whose translated label contains the search text, at most `max` of them. */
export function storedNamesFor(needle: string, fold: (s: string) => string, max = 3): string[] {
  if (needle.length < 3) return []
  const out: string[] = []
  for (const [label, stored] of TRANSLATED) {
    if (fold(label).includes(needle) && !fold(stored).includes(needle) && !out.includes(stored)) out.push(stored)
    if (out.length === max) break
  }
  return out
}
