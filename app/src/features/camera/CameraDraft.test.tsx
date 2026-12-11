// @vitest-environment jsdom
/** The camera's first screen keeps its answers in this tab and gets them back (owner, 2026-12-11). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { I18nProvider } from '../../i18n/I18nProvider'
import { draftOwner, readDraft, saveDraft } from '../../lib/cameraDraft'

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

const { CameraPage } = await import('./Camera')
const self = draftOwner('me-1')

beforeEach(() => window.sessionStorage.clear())
afterEach(cleanup)

const renderCamera = () =>
  render(
    <I18nProvider>
      <Router hook={memoryLocation({ path: '/measurements/camera' }).hook}>
        <CameraPage />
      </Router>
    </I18nProvider>,
  )
const field = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement

describe('camera first screen keeps its answers', () => {
  it('what is typed is kept at once, before Start', () => {
    renderCamera()
    fireEvent.change(field(/^Your height/), { target: { value: '178' } })
    fireEvent.change(field(/^Weight/), { target: { value: '76' } })
    fireEvent.click(screen.getByRole('checkbox'))
    expect(readDraft(self)).toMatchObject({ heightCm: 178, weightKg: 76, keep: true })
  })

  it('coming back (or reloading) shows the earlier answers', () => {
    saveDraft(self, { heightCm: 178, heightKind: 'stated', weightKg: 76, weightKind: 'stated', voice: true, keep: true })
    renderCamera()
    expect(field(/^Your height/).value).toBe('178')
    expect(field(/^Weight/).value).toBe('76')
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(true)
  })
})
