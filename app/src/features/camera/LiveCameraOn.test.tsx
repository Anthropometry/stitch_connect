// @vitest-environment jsdom
/** U1: the live camera is hidden, not deleted: turning the setting back on brings it back (M8 §11). */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { I18nProvider } from '../../i18n/I18nProvider'

const profile = { id: 'me-1', unit: 'cm', gender_set: 'male', ui_language: 'en' }
vi.mock('./mode', () => ({ LIVE_CAMERA: true }))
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
afterEach(cleanup)

describe('live camera switched back on', () => {
  it('offers the camera, the voice guide and the gallery again', () => {
    render(
      <I18nProvider>
        <Router hook={memoryLocation({ path: '/measurements/camera' }).hook}>
          <CameraPage />
        </Router>
      </I18nProvider>,
    )
    expect(screen.getByRole('button', { name: /Start camera/ })).toBeTruthy()
    expect(screen.getByText('Voice guide')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Use photos from my gallery/ })).toBeTruthy()
  })
})
