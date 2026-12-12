// @vitest-environment jsdom
/**
 * M9 "Finish your account": after Google or an email code, the person gives their details and a
 * phone number (saved as an unverified contact number). The server is a fake fetch; Supabase is mocked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Route, Router, Switch } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { I18nProvider } from '../../i18n/I18nProvider'
import { SessionProvider, useSession } from '../../lib/session'
import { resetPublicConfig } from '../../lib/api'
import { FinishAccount } from './Finish'

const state = { made: false, signedOut: false }
vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: state.signedOut
          ? { session: null }
          : { session: { access_token: 'tok', user: { id: 'u9', email: 'Ama@Example.com', email_confirmed_at: '2026-12-10T10:00:00Z' } } },
      }),
      signOut: async () => {
        state.signedOut = true
        return { error: null }
      },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            table === 'profiles' && state.made
              ? { data: { id: 'u9', phone: null, email: 'ama@example.com', contact_phone: '+237690000001', name: 'Ama', is_client: true, is_tailor: false, last_role: 'client', ui_language: 'en' } }
              : { data: null },
        }),
      }),
    }),
    rpc: async () => ({ data: null, error: null }),
  },
}))

let calls: { path: string; body: unknown; auth: string }[]
beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  resetPublicConfig()
  state.made = false
  state.signedOut = false
  calls = []
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const path = String(input).replace(/^\/api\//, '').split('?')[0]
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ path, body, auth: String((init?.headers as Record<string, string> | undefined)?.authorization ?? '') })
    if (path === 'account/finish') state.made = true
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

const renderFinish = () => {
  const loc = memoryLocation({ path: '/finish', record: true })
  render(
    <I18nProvider>
      <SessionProvider>
        <div className="sf">
          <Status />
          <Router hook={loc.hook}>
            <Switch>
              <Route path="/finish">
                <FinishAccount />
              </Route>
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
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

describe('M9: Finish your account', () => {
  it('signed in with a proven email but no account: the session waits on this step', async () => {
    renderFinish()
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('finish'))
    expect(screen.getByText('Signed in as ama@example.com')).toBeTruthy()
  })

  it('needs a phone number, then creates the account with it as a contact number', async () => {
    const loc = renderFinish()
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('finish'))
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Ama' } })
    fireEvent.change(screen.getByLabelText('Region'), { target: { value: 'Littoral' } })
    fireEvent.change(screen.getByLabelText('City or town'), { target: { value: 'Douala' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Woman' }))
    fireEvent.click(screen.getByRole('checkbox'))
    click('Create my account')
    expect(await screen.findByText('Enter your WhatsApp number.')).toBeTruthy()
    expect(calls.some((c) => c.path === 'account/finish')).toBe(false)

    fireEvent.change(screen.getByPlaceholderText('Phone number'), { target: { value: '690000001' } })
    click('Create my account')
    await waitFor(() => expect(loc.history.at(-1)).toBe('/home'))
    const sent = calls.find((c) => c.path === 'account/finish')!
    expect(sent.auth).toBe('Bearer tok')
    expect(sent.body).toMatchObject({ phone: '237690000001', role: 'client', name: 'Ama', genderSet: 'female', termsVersion: '0.1' })
    expect(sent.body).not.toHaveProperty('pin')
  })

  it('"Not now" signs out without making an account', async () => {
    const loc = renderFinish()
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('finish'))
    click('Not now, sign out')
    await waitFor(() => expect(loc.history.at(-1)).toBe('/'))
    expect(calls.some((c) => c.path === 'account/finish')).toBe(false)
  })
})
