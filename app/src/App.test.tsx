// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { App } from './App'

const renderAt = (path: string) => {
  const { hook } = memoryLocation({ path })
  return render(
    <Router hook={hook}>
      <App />
    </Router>,
  )
}

beforeEach(() => window.localStorage.clear())
afterEach(cleanup)

describe('App shell (M0)', () => {
  it('shows the home screen in English by default', () => {
    renderAt('/')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Tailors and clients,')
    expect(document.documentElement.lang).toBe('en')
  })

  it('switches to French and remembers it', () => {
    renderAt('/')
    fireEvent.click(screen.getByRole('button', { name: 'Français' }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Tailleurs et clients,')
    expect(document.documentElement.lang).toBe('fr')
    expect(screen.getByRole('button', { name: 'Français' }).getAttribute('aria-pressed')).toBe('true')

    cleanup()
    renderAt('/')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Tailleurs et clients,')
  })

  it('shows the not-found screen for unknown addresses', () => {
    renderAt('/no-such-page')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Page not found')
    expect(screen.getByRole('link', { name: 'Back to home' }).getAttribute('href')).toBe('/')
  })
})
