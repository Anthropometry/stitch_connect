// @vitest-environment jsdom
/**
 * Camera answers kept while the person tries the camera, gives up or measures by hand (owner, 2026-12-11):
 * the store itself, and the by-hand form starting with the camera screen's height.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { I18nProvider } from '../i18n/I18nProvider'
import { clearAllDrafts, clearDraft, draftOwner, readDraft, saveDraft, type CameraDraft } from './cameraDraft'

const profile = { id: 'me-1', unit: 'cm', gender_set: 'male', ui_language: 'en' }
vi.mock('./session', () => ({ useSession: () => ({ profile, accessToken: async () => 't' }) }))
vi.mock('./supabase', () => ({ supabase: {} }))

const { SetFormPage } = await import('../features/measurements/Measurements')

const answers: CameraDraft = { heightCm: 178, heightKind: 'stated', weightKg: 76, weightKind: 'stated', voice: false, keep: true }

beforeEach(() => window.sessionStorage.clear())
afterEach(cleanup)

describe('camera answers (cameraDraft)', () => {
  it('keeps every answer for the same person, apart for each person measured', () => {
    const self = draftOwner('me-1')
    const client = draftOwner('me-1', { kind: 'walk', id: 'w9' })
    saveDraft(self, answers)
    expect(readDraft(self)).toEqual(answers)
    expect(readDraft(client)).toBeNull()
    expect(readDraft(draftOwner('someone-else'))).toBeNull()
  })

  it('is cleared after a save, and every draft is cleared at sign-out', () => {
    const self = draftOwner('me-1')
    const client = draftOwner('me-1', { kind: 'app', id: 'c1' })
    saveDraft(self, answers)
    saveDraft(client, answers)
    window.sessionStorage.setItem('other-key', 'stays')
    clearDraft(self)
    expect(readDraft(self)).toBeNull()
    expect(readDraft(client)).toEqual(answers)
    clearAllDrafts()
    expect(readDraft(client)).toBeNull()
    expect(window.sessionStorage.getItem('other-key')).toBe('stays')
  })

  it('reads damaged or odd stored data safely', () => {
    const self = draftOwner('me-1')
    window.sessionStorage.setItem('sc-cam-draft:' + self, '{not json')
    expect(readDraft(self)).toBeNull()
    window.sessionStorage.setItem('sc-cam-draft:' + self, JSON.stringify({ heightCm: 'x', weightKg: Infinity, voice: 'no' }))
    expect(readDraft(self)).toEqual({ heightCm: null, heightKind: 'measured', weightKg: null, weightKind: 'scale', voice: true, keep: false })
  })
})

describe('by-hand form after the camera', () => {
  const renderForm = () =>
    render(
      <I18nProvider>
        <Router hook={memoryLocation({ path: '/measurements/new' }).hook}>
          <SetFormPage />
        </Router>
      </I18nProvider>,
    )

  it('starts with the height given on the camera screen', () => {
    saveDraft(draftOwner('me-1'), answers)
    renderForm()
    expect((screen.getByLabelText(/^Height/) as HTMLInputElement).value).toBe('178')
  })

  it('starts empty when the camera screen was not used', () => {
    renderForm()
    expect((screen.getByLabelText(/^Height/) as HTMLInputElement).value).toBe('')
  })
})
