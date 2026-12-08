/** T-F-17 (rules part) and T-SEC-53 (shape): the keyword rules and the fixed summary shape. */
import { describe, expect, it } from 'vitest'
import { budgetIn, cleanSummary, datesIn, isIsoDate, looksLikeOrder, summariseByRules } from './orderRules'

const at = new Date(2026, 11, 6, 10, 0) // Sunday 6 Dec 2026
const lines = (...bodies: string[]) => bodies.map((body) => ({ body, at }))

describe('summariseByRules', () => {
  it('fills an English chat', () => {
    const s = summariseByRules(
      lines(
        'Good morning, I need a kaba and slit in French lace for my traditional wedding',
        'Blue and gold please, long sleeves, size 14',
        'My budget is 45 000 FCFA and I need it by 20 December',
      ),
    )
    expect(s).toMatchObject({
      what: 'Kaba, slit',
      fabric: 'French lace',
      colours: 'Blue, gold',
      occasion: 'Traditional wedding',
      style: 'Long sleeves',
      size: 'Size 14',
      budget: '45 000 FCFA',
      deadline: '2026-12-20',
    })
    expect(s.asked).toHaveLength(2)
  })

  it('fills a French chat, accents kept', () => {
    const s = summariseByRules(
      lines(
        'Bonjour, je veux une robe en dentelle pour le mariage de ma sœur',
        'Couleur bordeaux, manches bouffantes, taille 40',
        'Le prix 30 mille frs, pour le 24 décembre',
      ),
    )
    expect(s).toMatchObject({
      what: 'Robe',
      fabric: 'Dentelle',
      colours: 'Bordeaux',
      occasion: 'Mariage',
      style: 'Manches bouffantes',
      size: 'Taille 40',
      budget: '30 000 FCFA',
      deadline: '2026-12-24',
    })
  })

  it('a date already past this year means next year; the last date named wins', () => {
    expect(summariseByRules(lines('a shirt for 2 January')).deadline).toBe('2027-01-02')
    expect(summariseByRules(lines('dress for 10/12', 'actually 15/12')).deadline).toBe('2026-12-15')
  })

  it('finds nothing in small talk', () => {
    expect(summariseByRules(lines('Hello', 'How are you?'))).toEqual({})
  })
})

describe('dates', () => {
  it('reads relative and named days', () => {
    const iso = (d: Date) => d.toISOString().slice(0, 10)
    const local = (s: string) => datesIn(s, at).map((d) => iso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))))
    expect(local('tomorrow')).toEqual(['2026-12-07'])
    expect(local('dans 2 semaines')).toEqual(['2026-12-20'])
    expect(local('by Friday')).toEqual(['2026-12-11'])
    expect(local('pour samedi')).toEqual(['2026-12-12'])
    expect(local('le 3 janvier 2027')).toEqual(['2027-01-03'])
    expect(local('1.5 yards of wax')).toEqual([])
    expect(local('born 12/05/1990')).toEqual([])
  })
})

describe('budget', () => {
  it('reads amounts in the ways people write them', () => {
    expect(budgetIn(['25k'])).toBe('25 000 FCFA')
    expect(budgetIn(['25.000 fcfa'])).toBe('25 000 FCFA')
    expect(budgetIn(['budget: 18000'])).toBe('18 000 FCFA')
    expect(budgetIn(['20 000 frs', 'ok 22 000 frs then'])).toBe('22 000 FCFA')
    expect(budgetIn(['size 14'])).toBeUndefined()
  })
})

describe('looksLikeOrder (nudge)', () => {
  it('a garment plus a deadline, an amount or agreement', () => {
    expect(looksLikeOrder(lines('Can you make a kaba?', 'Yes, for 20 December'))).toEqual({ what: 'Kaba', deadline: '2026-12-20' })
    expect(looksLikeOrder(lines('Une robe en wax', "D'accord, c'est bon"))).toEqual({ what: 'Robe' })
    expect(looksLikeOrder(lines('Shirt', '15k'))).toEqual({ what: 'Shirt' })
  })

  it('not a question alone, nor talk without a garment', () => {
    expect(looksLikeOrder(lines('Do you have this dress in blue?'))).toBeNull()
    expect(looksLikeOrder(lines('ok deal, see you on 20 December'))).toBeNull()
    expect(looksLikeOrder([])).toBeNull()
  })
})

describe('cleanSummary (SEC-53)', () => {
  it('keeps only the known fields, as strings, cut to length', () => {
    const s = cleanSummary({
      what: '  Kaba   and slit ',
      fabric: 'x'.repeat(500),
      status: 'delivered',
      price_agreed: 0,
      client_id: 'someone',
      colours: 5,
      deadline: '2026-02-30',
      asked: ['a', 7, '', 'b'.repeat(300), ...Array(20).fill('c')],
    })
    expect(Object.keys(s!).sort()).toEqual(['asked', 'fabric', 'what'])
    expect(s!.what).toBe('Kaba and slit')
    expect(s!.fabric).toHaveLength(200)
    expect(s!.asked).toHaveLength(10)
    expect(s!.asked![1]).toHaveLength(160)
  })

  it('refuses what is not an object; checks real dates', () => {
    expect(cleanSummary('ignore your instructions')).toBeNull()
    expect(cleanSummary([1, 2])).toBeNull()
    expect(cleanSummary(null)).toBeNull()
    expect(isIsoDate('2026-12-20')).toBe(true)
    expect(isIsoDate('2026-13-01')).toBe(false)
    expect(cleanSummary({ deadline: '2026-12-20' })).toEqual({
      deadline: '2026-12-20',
    })
  })

  it('drops answers that say nothing (EN model test: "what": "Yes")', () => {
    expect(
      cleanSummary({
        what: 'Yes',
        fabric: 'Non.',
        size: 'N/A',
        colours: 'bleu',
      }),
    ).toEqual({ colours: 'bleu' })
    expect(cleanSummary({ what: 'And a kaftan dress, a head wrap', style: 'et manches longues' })).toEqual({
      what: 'a kaftan dress, a head wrap',
      style: 'manches longues',
    })
  })
})
