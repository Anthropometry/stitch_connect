/**
 * Continent of each country (ISO 3166-1 alpha-2), for the ranking city → country → continent →
 * elsewhere (FB-C1, M2 spec §1.6). The Americas are split into North (with Central America and the
 * Caribbean) and South. A test checks that every country in stitchData has one.
 */
export type Continent = 'AF' | 'EU' | 'AS' | 'NA' | 'SA' | 'OC' | 'AN'

const LISTS: Record<Continent, string> = {
  AF: 'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW',
  EU: 'AX AL AD AT BY BE BA BG HR CY CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SJ SE CH UA GB VA',
  AS: 'AF AM AZ BH BD BT BN KH CN GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE IO CC CX',
  NA: 'AI AG AW BS BB BZ BM BQ VG CA KY CR CU CW DM DO SV GL GD GP GT HT HN JM MQ MX MS NI PA PR BL KN LC MF PM VC SX TT TC US VI UM',
  SA: 'AR BO BR CL CO EC FK GF GY PY PE SR UY VE GS',
  OC: 'AS AU CK FJ PF GU KI MH FM NR NC NZ NU NF MP PW PG PN WS SB TK TO TV VU WF',
  AN: 'AQ BV HM TF',
}

const BY_COUNTRY = new Map<string, Continent>(
  (Object.entries(LISTS) as [Continent, string][]).flatMap(([c, codes]) => codes.split(' ').map((code) => [code, c] as const)),
)

export const continentOf = (country: string | null | undefined): Continent | undefined =>
  country ? BY_COUNTRY.get(country) : undefined
