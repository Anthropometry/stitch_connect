// @vitest-environment jsdom
/** M8 §11: measuring from uploaded photos, the live camera on hold (owner, 2026-12-11). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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

const { CameraPage, measureShare, measureStage, Results } = await import('./Camera')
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

describe('a refused photo opens a pop-up (owner, 2026-12-16)', () => {
  it('shows the reason, what a good photo looks like, and the two ways on', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 200 }))
    await toUpload()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['not a picture'], 'note.txt', { type: 'text/plain' })] } })
    const pop = await screen.findByRole('alertdialog', { name: en['pick.popTitle'] })
    expect(pop.textContent).toContain(en['err.notImage'])
    expect(pop.textContent).toContain(en['pick.popGood'])
    expect(pop.textContent).toContain(en['up.how.front'])
    expect(within(pop).getByRole('button', { name: en['cam.byHand'] })).toBeTruthy()
    fireEvent.click(within(pop).getByRole('button', { name: /Choose another photo/ }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    vi.unstubAllGlobals()
  })
})

describe('results: discard without saving (owner, 2026-12-16)', () => {
  const out = {
    schema: 'anthro-output/1' as const,
    catalogue: 'stitch-v1',
    model_version: 'bodym-r4',
    person: { sex: 'male' as const, height_cm: 170, height_kind: 'stated' as const, weight_kg: null, weight_kind: null },
    retake: { flag: false, reasons: [] },
    warnings: [],
    measurements: {
      neck_girth: { value_cm: 38, quality: 'estimated', source: 'bodym', definition_match: 'exact', expected_error_cm: 1, error_basis: null, flags: [] },
    },
  }
  const intro = { heightCm: 170, heightKind: 'stated' as const, weightKg: null, weightKind: null, voice: false, keep: false, motion: false, source: 'gallery' as const }
  const renderResults = (onDiscard: () => void, onSaved = vi.fn()) =>
    render(
      <I18nProvider>
        <Router hook={memoryLocation({ path: '/measurements/camera' }).hook}>
          <Results labels={{}} set="men" intro={intro} out={out} shots={{}} onRetake={vi.fn()} onSaved={onSaved} onDiscard={onDiscard} />
        </Router>
      </I18nProvider>,
    )

  it('Discard asks first; Keep them closes the question and nothing happens', () => {
    const onDiscard = vi.fn()
    renderResults(onDiscard)
    fireEvent.click(screen.getByRole('button', { name: en['cam.discard'] }))
    expect(screen.getByRole('alertdialog', { name: en['cam.discardTitle'] })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en['cam.discardKeep'] }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onDiscard).not.toHaveBeenCalled()
  })

  it('a camera set starts with a dated name (owner, 2026-12-16)', () => {
    renderResults(vi.fn())
    expect((screen.getByLabelText(en['cam.saveAs']) as HTMLInputElement).value).toMatch(/^Photos, \d{1,2} [A-Z][a-z]{2} \d{4}$/)
  })

  it('confirming leaves without saving', () => {
    const onDiscard = vi.fn()
    const onSaved = vi.fn()
    renderResults(onDiscard, onSaved)
    fireEvent.click(screen.getByRole('button', { name: en['cam.discard'] }))
    const pop = screen.getByRole('alertdialog')
    fireEvent.click(pop.querySelector('.btn.primary') as HTMLButtonElement)
    expect(onDiscard).toHaveBeenCalledOnce()
    expect(onSaved).not.toHaveBeenCalled()
  })
})
