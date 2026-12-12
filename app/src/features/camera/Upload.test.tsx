// @vitest-environment jsdom
/** M8 §11: measuring from uploaded photos, the live camera on hold (owner, 2026-12-11). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { I18nProvider } from '../../i18n/I18nProvider'
import { en } from '../../i18n/en'
import { fr } from '../../i18n/fr'

const profile = { id: 'me-1', unit: 'cm', gender_set: 'male', ui_language: 'en' }
vi.mock('../../lib/session', () => ({ useSession: () => ({ profile, accessToken: async () => 't' }) }))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('./bodym', () => ({
  bodymOn: async () => true,
  bodymBytes: 1,
  canRunHere: () => true,
  MANIFEST_SHA256: 'x',
  READY_KEY: 'k',
  personFor: () => ({}),
  startBodym: () => ({ ready: new Promise(() => {}) }),
  stopBodym: () => {},
  BodymFailed: class extends Error {},
}))
vi.mock('./vision', () => ({ loadTools: () => new Promise(() => {}), totalBytes: 1 }))

const { CameraPage, measureShare, measureStage } = await import('./Camera')
const { LIVE_CAMERA } = await import('./mode')

beforeEach(() => {
  window.sessionStorage.clear()
  window.localStorage.clear()
})
afterEach(cleanup)

const renderCamera = () =>
  render(
    <I18nProvider>
      <Router hook={memoryLocation({ path: '/measurements/camera' }).hook}>
        <CameraPage />
      </Router>
    </I18nProvider>,
  )

/** Height typed, Body M already on the phone: "Choose photos" opens the first upload step. */
const toUpload = async () => {
  window.localStorage.setItem('k', 'x')
  renderCamera()
  fireEvent.change(screen.getByLabelText(/^Your height/), { target: { value: '178' } })
  const go = screen.getByRole('button', { name: /Choose photos/ })
  await vi.waitFor(() => expect((go as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(go)
  await screen.findByText('Photo 1 of 3')
}

describe('live camera on hold (U1)', () => {
  it('is off', () => expect(LIVE_CAMERA).toBe(false))

  it('the first screen offers photos only: no Start camera, no voice guide', () => {
    renderCamera()
    expect(screen.getByRole('heading', { name: 'Measure from three photos' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Start camera/ })).toBeNull()
    expect(screen.queryByText('Voice guide')).toBeNull()
    expect(screen.getByRole('button', { name: /Choose photos/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /measurements by hand/ })).toBeTruthy()
  })
})

describe('upload steps with an example of each pose (U2, U3)', () => {
  it('the front photo comes first, with its own example picture and text', async () => {
    await toUpload()
    expect(screen.getByRole('heading', { name: 'Front' })).toBeTruthy()
    expect(screen.getByText(en['up.how.front'])).toBeTruthy()
    expect(screen.getByRole('img', { name: en['up.example.front'] })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Choose the front photo/ })).toBeTruthy()
  })

  it('the step row lists front, side and back, in that order, the back photo included (U5)', async () => {
    await toUpload()
    const steps = screen.getByRole('list', { name: 'Photos to upload' })
    const names = [...steps.querySelectorAll('li')].map((li) => li.textContent)
    expect(names).toEqual(['Front', 'Side', 'Back'])
    expect(steps.querySelector('li[aria-current="step"]')?.textContent).toBe('Front')
    expect([...steps.querySelectorAll('svg')].map((s) => s.getAttribute('data-view'))).toEqual(['front', 'side', 'back'])
  })

  it('every upload text exists in English and French', () => {
    const keys = Object.keys(en).filter((k) => k.startsWith('up.'))
    expect(keys.length).toBeGreaterThan(20)
    for (const v of ['front', 'side', 'back']) {
      for (const k of [`up.how.${v}`, `up.example.${v}`, `up.choose.${v}`]) expect(keys).toContain(k)
    }
    for (const k of keys) expect(fr[k as keyof typeof fr], k).toBeTruthy()
  })
})

describe('measuring progress bar (U4)', () => {
  it('moves forward, stays short of the end until the sizes are ready', () => {
    let last = -1
    for (const [phase, ms] of [['prepare', 0], ['prepare', 2000], ['measure', 0], ['measure', 3000], ['measure', 60000], ['measure', 600000]] as const) {
      const s = measureShare(phase, ms)
      expect(s).toBeGreaterThanOrEqual(last)
      expect(s).toBeLessThanOrEqual(95)
      last = s
    }
    expect(measureShare('measure', 600000)).toBe(95)
  })

  it('shows the stages in order: preparing, front, side, sizes', () => {
    const seen: string[] = []
    for (let ms = 0; ms <= 30000; ms += 250) {
      const st = measureStage(measureShare(ms < 1000 ? 'prepare' : 'measure', ms < 1000 ? ms : ms - 1000))
      if (seen.at(-1) !== st) seen.push(st)
    }
    expect(seen).toEqual(['prepare', 'front', 'side', 'sizes'])
  })
})

describe('kept photos: the person agrees (security review, finding 2)', () => {
  it('measuring a client: the agreement is shown to read aloud, and the box records their answer', () => {
    render(
      <I18nProvider>
        <Router hook={memoryLocation({ path: '/clients/walk/w1/camera' }).hook}>
          <CameraPage client={{ kind: 'walk', id: 'w1', set: 'women', name: 'Awa' }} />
        </Router>
      </I18nProvider>,
    )
    expect(screen.getByText('Read this to Awa')).toBeTruthy()
    expect(screen.getByText(en['cam.keepStatement'])).toBeTruthy()
    const box = screen.getByLabelText('Awa heard this and said yes') as HTMLInputElement
    expect(box.checked).toBe(false)
    expect(screen.queryByText(en['cam.keep'], { exact: false })).toBeNull()
  })

  it('measuring yourself: your own box, with how to delete later', () => {
    renderCamera()
    expect(screen.getByText(en['cam.keepWithdraw'])).toBeTruthy()
    expect(screen.queryByText(/Read this to/)).toBeNull()
  })
})
