// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { App } from './App'
import { SPLASH_MS } from './features/welcome/Splash'
import { SLIDE_MS, SLIDES } from './features/welcome/slides'

// Signed-out visitor: the session loads instantly with no account (M1 SessionProvider).
vi.mock('./lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    rpc: async () => ({ data: null, error: null }),
  },
}))

/** Moves the clock while letting the session finish loading (promises). */
const tick = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

const renderAt = (path: string) => {
  const { hook } = memoryLocation({ path })
  return render(
    <Router hook={hook}>
      <App />
    </Router>,
  )
}

/** Opens the app and lets the 1.7 s splash finish. */
const openApp = async (path = '/') => {
  renderAt(path)
  await tick(SPLASH_MS)
}

const visiblePhoto = () => document.querySelector<HTMLImageElement>('.welcome-photo .slide.on')

beforeEach(() => {
  vi.useFakeTimers()
  window.localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('splash (prototype parity)', () => {
  it('shows the logo first, then the welcome screen after 1.7 s', async () => {
    renderAt('/')
    expect(document.querySelector('.splash img')?.getAttribute('src')).toBe('/brand/stitch-logo.png')
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    await tick(SPLASH_MS)
    expect(document.querySelector('.splash')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Tailors and clients,together.')
  })
})

describe('welcome screen (prototype parity)', () => {
  it('has the prototype title and both buttons', async () => {
    await openApp()
    expect(screen.getByRole('heading', { level: 1 }).querySelector('i')?.textContent).toBe('together.')
    expect(screen.getByRole('link', { name: 'Create an account' }).className).toBe('btn primary')
    expect(screen.getByRole('link', { name: 'Sign in' }).className).toBe('btn ghost')
  })

  it('shows all five carousel photos in the prototype order, the first one on screen', async () => {
    await openApp()
    const imgs = [...document.querySelectorAll<HTMLImageElement>('.welcome-photo .slide')]
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual(SLIDES.map((s) => s.src))
    expect(visiblePhoto()?.getAttribute('src')).toBe('/carousel/carousel-1.jpg')
    expect(visiblePhoto()?.getAttribute('alt')).toContain('pinning a linen dress')
    expect(document.querySelector('.slide-tag')?.textContent).toBe('For tailors')
    expect(document.querySelector('.slide-line')?.textContent).toBe('Show the work your hands are proud of')
    // Hidden photos are hidden from screen readers too.
    expect(imgs.filter((i) => i.getAttribute('aria-hidden') === 'true')).toHaveLength(4)
  })

  it('moves to the next photo every 4.5 s and wraps around', async () => {
    await openApp()
    act(() => vi.advanceTimersByTime(SLIDE_MS))
    expect(visiblePhoto()?.getAttribute('src')).toBe('/carousel/carousel-2.jpg')
    expect(document.querySelector('.slide-line')?.textContent).toBe('Measured with care, fitted in person')
    // Each photo schedules the next one after it appears, so step one photo at a time.
    for (const n of [3, 4, 5]) {
      act(() => vi.advanceTimersByTime(SLIDE_MS))
      expect(visiblePhoto()?.getAttribute('src')).toBe(`/carousel/carousel-${n}.jpg`)
    }
    act(() => vi.advanceTimersByTime(SLIDE_MS))
    expect(visiblePhoto()?.getAttribute('src')).toBe('/carousel/carousel-1.jpg')
  })

  it('a dot jumps straight to its photo', async () => {
    await openApp()
    fireEvent.click(screen.getByRole('button', { name: 'Show photo 4' }))
    expect(visiblePhoto()?.getAttribute('src')).toBe('/carousel/carousel-4.jpg')
    expect(document.querySelector('.slide-dots button.on')).toBe(screen.getByRole('button', { name: 'Show photo 4' }))
  })

  it('pauses while the app is hidden and resumes when shown', async () => {
    await openApp()
    const setVisibility = (state: string) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
      act(() => document.dispatchEvent(new Event('visibilitychange')))
    }
    setVisibility('hidden')
    for (let i = 0; i < 3; i++) act(() => vi.advanceTimersByTime(SLIDE_MS))
    expect(visiblePhoto()?.getAttribute('src')).toBe('/carousel/carousel-1.jpg')
    setVisibility('visible')
    act(() => vi.advanceTimersByTime(SLIDE_MS))
    expect(visiblePhoto()?.getAttribute('src')).toBe('/carousel/carousel-2.jpg')
  })
})

describe('English / French (AD-07)', () => {
  it('switches to French, translating captions, and remembers it', async () => {
    await openApp()
    fireEvent.click(screen.getByRole('button', { name: 'Français' }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Tailleurs et clients,ensemble.')
    expect(document.querySelector('.slide-tag')?.textContent).toBe('Pour les tailleurs')
    expect(screen.getByRole('link', { name: 'Créer un compte' })).toBeTruthy()
    expect(document.documentElement.lang).toBe('fr')

    cleanup()
    await openApp()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Tailleurs et clients,ensemble.')
  })
})

describe('other addresses', () => {
  it('unknown addresses show the not-found screen', async () => {
    await openApp('/no-such-page')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Page not found')
    expect(screen.getByRole('link', { name: 'Back to home' }).getAttribute('href')).toBe('/')
  })
})
