// @vitest-environment jsdom
/**
 * M12 separate admin sign-in (spec §5). Supabase is mocked: Google, the code exchange, the profile
 * read and is_admin(). The server is a fake fetch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Route, Router, Switch } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { I18nProvider } from '../../i18n/I18nProvider'
import { SessionProvider, useSession } from '../../lib/session'
import { resetPublicConfig } from '../../lib/api'
import { afterSignIn } from '../../lib/identity'
import { AuthCallback } from '../auth/Finish'
import { AdminSignIn } from './AdminSignIn'
import { AdminPage } from './Admin'

const state = { signedIn: false, profile: true, admin: false, oauth: [] as unknown[] }
vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: state.signedIn ? { session: { access_token: 'tok', user: { id: 'u1', email: 'admin@example.com', email_confirmed_at: '2026-12-10T10:00:00Z' } } } : { session: null },
      }),
      signInWithOAuth: async (args: unknown) => {
        state.oauth.push(args)
        return { error: null }
      },
      exchangeCodeForSession: async () => {
        state.signedIn = true
        return { error: null }
      },
      signOut: async () => {
        state.signedIn = false
        return { error: null }
      },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            table === 'profiles' && state.signedIn && state.profile
              ? { data: { id: 'u1', phone: null, email: 'admin@example.com', name: 'Admin', is_client: true, is_tailor: false, last_role: 'client', ui_language: 'en' } }
              : { data: null },
        }),
      }),
    }),
    rpc: async (name: string) => ({ data: name === 'is_admin' ? state.signedIn && state.admin : null, error: null }),
  },
}))

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  resetPublicConfig()
  Object.assign(state, { signedIn: false, profile: true, admin: false, oauth: [] })
  vi.stubGlobal('fetch', async (input: string) => {
    const path = String(input).replace(/^\/api\//, '').split('?')[0]
    const reply = path === 'config' ? { turnstileSiteKey: '', whatsappNumber: '', termsVersion: '0.1', phoneCheck: 'off' } : { ok: true }
    return new Response(JSON.stringify(reply), { status: 200, headers: { 'content-type': 'application/json' } })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function Status() {
  return <p data-testid="status">{useSession().status}</p>
}
function AdminRoute() {
  return useSession().status === 'in' ? <AdminPage /> : <AdminSignIn />
}

const renderAt = (path: string) => {
  const loc = memoryLocation({ path, record: true })
  render(
    <I18nProvider>
      <SessionProvider>
        <div className="sf">
          <Status />
          <Router hook={loc.hook}>
            <Switch>
              <Route path="/auth/callback" component={AuthCallback} />
              <Route path="/admin">
                <AdminRoute />
              </Route>
              <Route path="/finish">finish screen</Route>
              <Route path="/home">home screen</Route>
              <Route path="/">welcome screen</Route>
            </Switch>
          </Router>
        </div>
      </SessionProvider>
    </I18nProvider>,
  )
  return loc
}

describe('M12: separate admin sign-in', () => {
  it('signed out, /admin is the admin sign-in: Google only, no client or tailor choice', async () => {
    renderAt('/admin')
    expect(await screen.findByRole('heading', { name: 'Admin sign-in' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.queryByText(/client/i)).toBeNull()
    expect(screen.queryByText(/tailor/i)).toBeNull()
  })

  it('Continue with Google asks for the account chooser and keeps /admin as the page to return to', async () => {
    renderAt('/admin')
    fireEvent.click(await screen.findByRole('button', { name: /Continue with Google/ }))
    await waitFor(() => expect(state.oauth).toHaveLength(1))
    expect(state.oauth[0]).toMatchObject({ provider: 'google', options: { queryParams: { prompt: 'select_account' } } })
    expect(afterSignIn()).toBe('/admin')
  })

  it('after Google, an admin lands on /admin', async () => {
    state.admin = true
    window.sessionStorage.setItem('sc-after-signin', '/admin')
    const loc = renderAt('/auth/callback?code=abc')
    await waitFor(() => expect(loc.history.at(-1)).toBe('/admin'))
    expect(screen.getByTestId('status').textContent).toBe('in')
    expect(afterSignIn()).toBeNull()
  })

  it('after Google, a non-admin is told so and signed out', async () => {
    window.sessionStorage.setItem('sc-after-signin', '/admin')
    const loc = renderAt('/auth/callback?code=abc')
    expect(await screen.findByText('This account has no admin access.')).toBeTruthy()
    expect(loc.history.at(-1)).toBe('/admin?denied=1')
    expect(state.signedIn).toBe(false)
    expect(screen.getByRole('button', { name: /Use another account/ })).toBeTruthy()
  })

  it('an account with no profile never reaches "Finish your account" from here', async () => {
    state.profile = false
    window.sessionStorage.setItem('sc-after-signin', '/admin')
    const loc = renderAt('/auth/callback?code=abc')
    expect(await screen.findByText('This account has no admin access.')).toBeTruthy()
    expect(loc.history).not.toContain('/finish')
    expect(screen.getByTestId('status').textContent).toBe('out')
  })

  it('signed in as a non-admin, /admin says so instead of jumping to Profile', async () => {
    state.signedIn = true
    const loc = renderAt('/admin')
    expect(await screen.findByText('This account has no admin access.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Go to Home' }))
    expect(loc.history.at(-1)).toBe('/home')
  })

  it('any other return page is ignored: the app goes to Home', async () => {
    window.sessionStorage.setItem('sc-after-signin', 'https://evil.example/admin')
    const loc = renderAt('/auth/callback?code=abc')
    await waitFor(() => expect(loc.history.at(-1)).toBe('/home'))
    expect(state.signedIn).toBe(true)
  })
})
