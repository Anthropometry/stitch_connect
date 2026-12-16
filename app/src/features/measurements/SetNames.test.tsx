// @vitest-environment jsdom
/** Owner, 2026-12-16: new sets get a dated name by method, and the newest of several is marked Latest. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { I18nProvider } from '../../i18n/I18nProvider'
import { en, type MessageKey } from '../../i18n/en'
import { fr } from '../../i18n/fr'
import type { MeasurementSet } from '../../lib/measurements'

vi.mock('../../lib/session', () => ({ useSession: () => ({ profile: { id: 'me', unit: 'cm' }, accessToken: async () => 't' }) }))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))

const { defaultSetName, SetCard } = await import('./Measurements')
afterEach(cleanup)

const tEn = (k: MessageKey) => en[k]
const tFr = (k: MessageKey) => fr[k]

describe('dated default names', () => {
  it('say how the set was taken and the date, in English and French', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-16T10:00:00Z'))
    expect(defaultSetName('camera', tEn, 'en')).toBe('Photos, 16 Dec 2026')
    expect(defaultSetName('typed', tEn, 'en')).toBe('Typed, 16 Dec 2026')
    expect(defaultSetName('tape', tEn, 'en')).toBe('Tape, 16 Dec 2026')
    expect(defaultSetName('typed', tFr, 'fr')).toMatch(/^Saisie, 16 déc\.? 2026$/)
    vi.useRealTimers()
  })
})

describe('Latest mark', () => {
  const set = {
    id: 's1',
    owner_id: 'me',
    walk_in_id: null,
    taken_by: null,
    set_kind: 'men',
    label: 'Photos, 16 Dec 2026',
    source: 'camera',
    height_cm: 170,
    weight_kg: null,
    values: {},
    notes: '',
    file_id: null,
    created_at: '2026-12-16T10:00:00Z',
    updated_at: '2026-12-16T10:00:00Z',
  } as unknown as MeasurementSet
  const card = (latest?: boolean) =>
    render(
      <I18nProvider>
        <SetCard m={set} compact latest={latest} />
      </I18nProvider>,
    )

  it('shows on the set marked latest', () => {
    card(true)
    expect(screen.getByText(en['meas.latest'])).toBeTruthy()
  })

  it('does not show otherwise', () => {
    card()
    expect(screen.queryByText(en['meas.latest'])).toBeNull()
  })
})
