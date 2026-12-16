// @vitest-environment jsdom
/**
 * M1 screens (T-F-01, T-F-02, T-F-05, T-F-24): role step, About you with the terms box + Exit,
 * WhatsApp check, PIN, sign-in with the generic error. The server is a fake fetch; Supabase is mocked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Route, Router, Switch } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { I18nProvider } from '../../i18n/I18nProvider'
import { SessionProvider } from '../../lib/session'
import { resetPublicConfig } from '../../lib/api'
import { Auth } from './Auth'

const otpCalls: unknown[] = []
const sessionState = { session: null as null | { access_token: string; user: { id: string } } }
vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: sessionState.session } }),
      setSession: async (s: { access_token: string }) => {
        sessionState.session = { access_token: s.access_token, user: { id: 'u1' } }
        return { data: {}, error: null }
      },
      signOut: async () => ({ error: null }),
      signInWithOtp: async (a: unknown) => {
        otpCalls.push(a)
        return { error: null }
      },
      verifyOtp: async (a: { token: string }) => {
        otpCalls.push(a)
        return { error: a.token === '123456' ? null : { message: 'Token has expired or is invalid', status: 403 } }
      },
      signInWithOAuth: async (a: unknown) => {
        otpCalls.push(a)
        return { error: null }
      },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            table === 'profiles'
              ? { data: { id: 'u1', phone: '+237690000001', name: 'Awa', is_client: true, is_tailor: false, last_role: 'client', ui_language: 'en' } }
              : { data: null },
        }),
      }),
    }),
    rpc: async () => ({ data: null, error: null }),
  },
}))

type Reply = { status: number; body: unknown }
let replies: Record<string, Reply | ((body: unknown) => Reply)>
let calls: { path: string; body: unknown }[]

beforeEach(() => {
  window.localStorage.clear()
  resetPublicConfig()
  sessionState.session = null
  otpCalls.length = 0
  calls = []
  replies = {
    config: { status: 200, body: { turnstileSiteKey: '', whatsappNumber: '15550001234', termsVersion: '0.1' } },
  }
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const path = String(input).replace(/^\/api\//, '').split('?')[0]
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ path, body })
    const r = replies[path]
    const reply = typeof r === 'function' ? r(body) : (r ?? { status: 404, body: { error: 'not_found' } })
    return new Response(JSON.stringify(reply.body), { status: reply.status })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const renderAuth = (mode: 'signup' | 'signin') => {
  const loc = memoryLocation({ path: mode === 'signup' ? '/join' : '/sign-in', record: true })
  render(
    <I18nProvider>
      <SessionProvider>
        <div className="sf">
          <Router hook={loc.hook}>
            <Switch>
              <Route path="/join">
                <Auth mode="signup" />
              </Route>
              <Route path="/sign-in">
                <Auth mode="signin" />
              </Route>
              <Route path="/profile">profile screen</Route>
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
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('sign-in (prototype steps, D6)', () => {
  it('asks the role first, then phone + PIN with Cameroon (+237) by default', () => {
    renderAuth('signin')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sign in as')
    expect(screen.getByRole('button', { name: /I need a tailor/ }).getAttribute('aria-pressed')).toBe('true')
    click(/I am a tailor/)
    click('Continue')
    click(/phone number and PIN/)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome back')
    expect(screen.getByText('Tailor')).toBeTruthy()
    expect(document.querySelector('.dial b')?.textContent).toBe('+237')
  })

  it('shows one generic message whatever went wrong', async () => {
    replies.login = { status: 401, body: { error: 'signin' } }
    renderAuth('signin')
    // Like a real person: settings finish loading while the role step is on screen.
    await waitFor(() => expect(calls.some((c) => c.path === 'config')).toBe(true))
    await new Promise((r) => setTimeout(r, 30))
    click('Continue')
    click(/phone number and PIN/)
    fireEvent.change(screen.getByPlaceholderText('Phone number'), { target: { value: '690000001' } })
    fireEvent.change(screen.getByPlaceholderText('••••••'), { target: { value: '1234' } })
    click('Sign in')
    expect(await screen.findByText('Check your phone number and PIN and try again.')).toBeTruthy()
    expect(calls.find((c) => c.path === 'login')?.body).toMatchObject({ phone: '237690000001', pin: '1234', role: 'client' })
  })

  it('a lockout says how long to wait', async () => {
    replies.login = { status: 429, body: { error: 'locked', minutes: 15 } }
    renderAuth('signin')
    click('Continue')
    click(/phone number and PIN/)
    fireEvent.change(screen.getByPlaceholderText('Phone number'), { target: { value: '690000001' } })
    fireEvent.change(screen.getByPlaceholderText('••••••'), { target: { value: '1234' } })
    click('Sign in')
    expect(await screen.findByText('Too many attempts. Try again in 15 minutes.')).toBeTruthy()
  })

  it('a successful sign-in opens the home screen', async () => {
    replies.login = { status: 200, body: { session: { access_token: 'a', refresh_token: 'r', expires_in: 3600 }, roleMissing: false } }
    const loc = renderAuth('signin')
    click('Continue')
    click(/phone number and PIN/)
    fireEvent.change(screen.getByPlaceholderText('Phone number'), { target: { value: '690000001' } })
    fireEvent.change(screen.getByPlaceholderText('••••••'), { target: { value: '1234' } })
    click('Sign in')
    await waitFor(() => expect(loc.history.at(-1)).toBe('/home'))
  })

  it('a suspended account sees the reason and can appeal (M6)', async () => {
    replies.login = { status: 403, body: { error: 'suspended', reason: 'Photos of shoes, not clothing', appeal: '' } }
    replies.appeal = { status: 200, body: { ok: true } }
    renderAuth('signin')
    click('Continue')
    click(/phone number and PIN/)
    fireEvent.change(screen.getByPlaceholderText('Phone number'), { target: { value: '690000001' } })
    fireEvent.change(screen.getByPlaceholderText('••••••'), { target: { value: '1234' } })
    click('Sign in')
    expect(await screen.findByText('Your account is suspended')).toBeTruthy()
    expect(screen.getByText('Photos of shoes, not clothing')).toBeTruthy()
    fireEvent.change(document.querySelector('textarea')!, { target: { value: 'They were sandals I made from wax print' } })
    click('Send appeal')
    expect(await screen.findByText(/Your appeal has been sent/)).toBeTruthy()
    expect(calls.find((c) => c.path === 'appeal')?.body).toMatchObject({ phone: '237690000001', pin: '1234', text: 'They were sandals I made from wax print' })
  })
})

describe('sign-up: About you, terms and Exit (D3, AD-34)', () => {
  const toDetails = (role: RegExp = /I need a tailor/) => {
    renderAuth('signup')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('How will you use Stitch Connect?')
    click(role)
    click('Continue')
    click(/phone number and PIN/)
  }

  it('Continue stays disabled until the terms box is ticked; it starts unticked', () => {
    toDetails()
    const box = screen.getByRole('checkbox') as HTMLInputElement
    expect(box.checked).toBe(false)
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(box)
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('Exit leaves sign-up without saving anything', async () => {
    const loc = renderAuth('signup')
    click('Continue')
    click(/phone number and PIN/)
    click('Exit')
    await waitFor(() => expect(loc.history.at(-1)).toBe('/'))
    expect(calls.filter((c) => c.path !== 'config')).toEqual([])
  })

  it('the documents open in the app', () => {
    toDetails()
    click('Privacy Policy')
    expect(screen.getByText(/Stitch Connect: Privacy Policy/)).toBeTruthy()
  })

  it('checks the details in the prototype order, with Cameroon preselected', () => {
    toDetails()
    expect((screen.getByLabelText('Country') as HTMLSelectElement).value).toBe('CM')
    fireEvent.click(screen.getByRole('checkbox'))
    click('Continue')
    expect(screen.getByText('Tell us your name.')).toBeTruthy()
    type('Your name', 'Awa Client')
    click('Continue')
    expect(screen.getByText('Choose your region.')).toBeTruthy()
  })

  it('tailors pick specialties from a list without bags and accessories (D5)', () => {
    toDetails(/I am a tailor/)
    click('Choose up to five')
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    expect(options).toContain('Bridal')
    expect(options.join()).not.toMatch(/Bags/)
  })

  it('chat language offers English and French only (D7)', () => {
    toDetails()
    const select = screen.getByLabelText('Language you chat in') as HTMLSelectElement
    expect([...select.options].map((o) => o.value)).toEqual(['en', 'fr'])
  })

  it('choosing French to chat also turns the app text into French', () => {
    toDetails()
    fireEvent.change(screen.getByLabelText('Language you chat in'), { target: { value: 'fr' } })
    expect(screen.getByLabelText('Langue de vos discussions')).toBeTruthy()
  })
})

describe('bot check (Turnstile) appears on the step that needs it', () => {
  // Regression: the check was created only when the role step first showed, so on
  // "Welcome back" there was no check and sign-in was refused (found on the owner's iPhone).
  let rendered: HTMLElement[]
  beforeEach(() => {
    rendered = []
    replies.config = { status: 200, body: { turnstileSiteKey: 'site', whatsappNumber: '', termsVersion: '0.1', phoneCheck: 'off' } }
    window.turnstile = {
      render: (el: HTMLElement, opts: Record<string, unknown>) => {
        rendered.push(el)
        ;(opts.callback as (t: string) => void)('token-from-turnstile')
        return 'w1'
      },
      reset: () => {},
      remove: () => {},
    }
  })
  afterEach(() => {
    delete window.turnstile
  })

  it('sign-in: the check is created on "Welcome back" and its token is sent', async () => {
    replies.login = { status: 401, body: { error: 'signin' } }
    renderAuth('signin')
    // Like a real person: settings finish loading while the role step is on screen.
    await waitFor(() => expect(calls.some((c) => c.path === 'config')).toBe(true))
    await new Promise((r) => setTimeout(r, 30))
    click('Continue')
    click(/phone number and PIN/)
    await waitFor(() => expect(rendered).toHaveLength(1))
    expect(rendered[0].isConnected).toBe(true)
    fireEvent.change(screen.getByPlaceholderText('Phone number'), { target: { value: '690000001' } })
    fireEvent.change(screen.getByPlaceholderText('••••••'), { target: { value: '1234' } })
    click('Sign in')
    await screen.findByText('Check your phone number and PIN and try again.')
    expect(calls.find((c) => c.path === 'login')?.body).toMatchObject({ turnstileToken: 'token-from-turnstile' })
  })

  it('M9: the email step has the check, and its token goes to the Worker with the code request', async () => {
    replies['email/start'] = { status: 200, body: { ok: true } }
    renderAuth('signup')
    await waitFor(() => expect(calls.some((c) => c.path === 'config')).toBe(true))
    await new Promise((r) => setTimeout(r, 30))
    click('Continue')
    click(/Continue with email/)
    await waitFor(() => expect(rendered).toHaveLength(1))
    type('Email address', 'Ama@Example.com ')
    click('Send me a code')
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeTruthy()
    expect(calls.find((c) => c.path === 'email/start')?.body).toEqual({ email: 'ama@example.com', turnstileToken: 'token-from-turnstile' })
    // The browser no longer asks Supabase directly (its CAPTCHA setting stays off).
    expect(otpCalls).toEqual([])
  })
})

describe('bot check (Turnstile) still running when the person taps', () => {
  // Regression (owner, 2026-12-10): a tap before the invisible check finished sent no token and was
  // refused with "complete the security check", with no box on screen.
  let finish: (t: string) => void = () => {}
  beforeEach(() => {
    replies.config = { status: 200, body: { turnstileSiteKey: 'site', whatsappNumber: '', termsVersion: '0.1', phoneCheck: 'off' } }
    window.turnstile = {
      render: (_el: HTMLElement, opts: Record<string, unknown>) => {
        finish = opts.callback as (t: string) => void
        return 'w1'
      },
      reset: () => {},
      remove: () => {},
    }
  })
  afterEach(() => {
    delete window.turnstile
  })

  it('while the check runs, the button says Checking… and cannot be tapped; then it signs in with the token', async () => {
    replies.login = { status: 401, body: { error: 'signin' } }
    renderAuth('signin')
    await waitFor(() => expect(calls.some((c) => c.path === 'config')).toBe(true))
    click('Continue')
    click(/phone number and PIN/)
    fireEvent.change(screen.getByPlaceholderText('Phone number'), { target: { value: '690000001' } })
    fireEvent.change(screen.getByPlaceholderText('••••••'), { target: { value: '1234' } })
    const waiting = (await screen.findByRole('button', { name: /Checking…/ })) as HTMLButtonElement
    expect(waiting.disabled).toBe(true)
    expect(screen.getByRole('status').textContent).toContain('Security check in progress')
    fireEvent.click(waiting)
    await new Promise((r) => setTimeout(r, 30))
    expect(calls.some((c) => c.path === 'login')).toBe(false)
    finish('late-token')
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }))
    await screen.findByText('Check your phone number and PIN and try again.')
    expect(calls.find((c) => c.path === 'login')?.body).toMatchObject({ turnstileToken: 'late-token' })
  })
})

describe('bot check (Turnstile) cannot load', () => {
  beforeEach(() => {
    replies.config = { status: 200, body: { turnstileSiteKey: 'site', whatsappNumber: '', termsVersion: '0.1', phoneCheck: 'off' } }
    delete window.turnstile
    // The script tag fails to load (no network or a blocker).
    vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
      setTimeout(() => (node as HTMLScriptElement).onerror?.(new Event('error')), 0)
      return node
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says so instead of "complete the security check"', async () => {
    renderAuth('signin')
    await waitFor(() => expect(calls.some((c) => c.path === 'config')).toBe(true))
    click('Continue')
    click(/phone number and PIN/)
    fireEvent.change(screen.getByPlaceholderText('Phone number'), { target: { value: '690000001' } })
    fireEvent.change(screen.getByPlaceholderText('••••••'), { target: { value: '1234' } })
    await new Promise((r) => setTimeout(r, 30))
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(/security check could not load/)).toBeTruthy()
    expect(calls.some((c) => c.path === 'login')).toBe(false)
  })
})

describe('WhatsApp check on hold (AD-41)', () => {
  beforeEach(() => {
    replies.config = { status: 200, body: { turnstileSiteKey: '', whatsappNumber: '', termsVersion: '0.1', phoneCheck: 'off' } }
  })

  it('M9 (D2): new people are not offered phone + PIN; people signing in still are', async () => {
    renderAuth('signup')
    await waitFor(() => expect(calls.some((c) => c.path === 'config')).toBe(true))
    await new Promise((r) => setTimeout(r, 0))
    click('Continue')
    expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Continue with email/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /phone number and PIN/ })).toBeNull()
    click('Sign in')
    expect(screen.getByRole('button', { name: /phone number and PIN/ })).toBeTruthy()
  })

  it('Google always shows its account chooser, so another person can sign in on this device', async () => {
    renderAuth('signup')
    await waitFor(() => expect(calls.some((c) => c.path === 'config')).toBe(true))
    await new Promise((r) => setTimeout(r, 0))
    click('Continue')
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/ }))
    await waitFor(() =>
      expect(otpCalls).toContainEqual(expect.objectContaining({ provider: 'google', options: expect.objectContaining({ queryParams: { prompt: 'select_account' } }) })),
    )
  })

  it('Forgot PIN says it is coming soon instead of opening the reset', async () => {
    renderAuth('signin')
    click('Continue')
    click(/phone number and PIN/)
    await waitFor(() => expect(calls.some((c) => c.path === 'config')).toBe(true))
    await new Promise((r) => setTimeout(r, 0))
    click('Forgot PIN?')
    expect(screen.getByText(/Resetting a PIN will be available soon/)).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome back')
  })
})

describe('sign-up: WhatsApp check, then PIN (D2)', () => {
  it('shows the code, opens WhatsApp with the message ready, and moves on when confirmed', async () => {
    let status = 'pending'
    replies['verify/start'] = { status: 200, body: { id: '11111111-1111-4111-8111-111111111111', code: '482913', number: '15550001234', expiresIn: 600 } }
    replies['verify/status'] = () => ({ status: 200, body: { status } })
    replies.signup = { status: 200, body: { session: { access_token: 'a', refresh_token: 'r', expires_in: 3600 } } }
    const loc = renderAuth('signup')
    click('Continue')
    click(/phone number and PIN/)
    type('Your name', 'Awa Client')
    fireEvent.change(screen.getByLabelText('Region'), { target: { value: 'Littoral' } })
    type('City or town', 'Douala')
    fireEvent.click(screen.getByRole('radio', { name: 'Woman' }))
    fireEvent.click(screen.getByRole('checkbox'))
    click('Continue')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your WhatsApp number')
    fireEvent.change(screen.getByPlaceholderText('Phone number'), { target: { value: '690000001' } })
    click('Continue')

    expect(await screen.findByRole('heading', { name: 'Verify on WhatsApp' })).toBeTruthy()
    expect([...document.querySelectorAll('.otp-box')].map((b) => b.textContent).join('')).toBe('482913')
    const open = screen.getByRole('link', { name: 'Open WhatsApp' }).getAttribute('href')
    expect(open).toBe('https://wa.me/15550001234?text=STITCH%20482913')

    status = 'confirmed'
    expect(await screen.findByRole('heading', { name: 'Set your PIN' }, { timeout: 4000 })).toBeTruthy()
    fireEvent.change(screen.getAllByPlaceholderText('••••••')[0], { target: { value: '1234' } })
    fireEvent.change(screen.getAllByPlaceholderText('••••••')[1], { target: { value: '1234' } })
    click('Create account')
    await waitFor(() => expect(loc.history.at(-1)).toBe('/home'))
    expect(calls.find((c) => c.path === 'signup')?.body).toMatchObject({
      challengeId: '11111111-1111-4111-8111-111111111111',
      role: 'client',
      name: 'Awa Client',
      place: { country: 'CM', region: 'Littoral', city: 'Douala', area: '' },
      genderSet: 'female',
      termsVersion: '0.1',
    })
  })
})

describe('M9: sign in with an email code', () => {
  it('a wrong code says so; the right one signs in', async () => {
    replies['email/start'] = { status: 200, body: { ok: true } }
    renderAuth('signin')
    click('Continue')
    click(/Continue with email/)
    type('Email address', 'ama@example.com')
    click('Send me a code')
    await screen.findByRole('heading', { name: 'Check your email' })
    type('Code', '999999')
    click('Sign in')
    expect(await screen.findByText(/That code is wrong or has expired/)).toBeTruthy()
    type('Code', '123456')
    click('Sign in')
    await waitFor(() => expect(otpCalls.at(-1)).toEqual({ email: 'ama@example.com', token: '123456', type: 'email' }))
  })

  it('refuses an address that is not an email before sending anything', async () => {
    renderAuth('signin')
    click('Continue')
    click(/Continue with email/)
    type('Email address', 'not-an-email')
    click('Send me a code')
    expect(await screen.findByText('Enter a valid email address.')).toBeTruthy()
    expect(otpCalls).toHaveLength(0)
  })
})
