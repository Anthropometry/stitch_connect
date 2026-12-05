import { useEffect, useState, type ReactNode } from 'react'
import { Redirect, Route, Switch } from 'wouter'
import { I18nProvider } from './i18n/I18nProvider'
import { SessionProvider, useSession } from './lib/session'
import { Auth } from './features/auth/Auth'
import { ProfilePage, useProfileLanguage } from './features/profile/ProfilePage'
import { Splash, SPLASH_MS } from './features/welcome/Splash'
import { Welcome } from './features/welcome/Welcome'
import { NotFound } from './features/not-found/NotFound'
import { ToastHost } from './ui/chrome'

/**
 * App root. Like the prototype, everything sits inside the `.sf` container (max 480 px, ivory),
 * and the splash shows for 1.7 s while the session loads (AD-39). Real URLs per screen (AD-06).
 */
function SignedOutOnly({ children }: { children: ReactNode }) {
  return useSession().status === 'in' ? <Redirect to="/profile" replace /> : <>{children}</>
}
function SignedInOnly({ children }: { children: ReactNode }) {
  return useSession().status === 'in' ? <>{children}</> : <Redirect to="/" replace />
}

function Screens() {
  const session = useSession()
  const [splash, setSplash] = useState(true)
  useProfileLanguage()
  useEffect(() => {
    const timer = setTimeout(() => setSplash(false), SPLASH_MS)
    return () => clearTimeout(timer)
  }, [])

  if (splash || session.status === 'loading') return <Splash />
  return (
    <Switch>
      <Route path="/">
        <SignedOutOnly>
          <Welcome />
        </SignedOutOnly>
      </Route>
      <Route path="/join">
        <SignedOutOnly>
          <Auth mode="signup" />
        </SignedOutOnly>
      </Route>
      <Route path="/sign-in">
        <SignedOutOnly>
          <Auth mode="signin" />
        </SignedOutOnly>
      </Route>
      <Route path="/profile">
        <SignedInOnly>
          <ProfilePage />
        </SignedInOnly>
      </Route>
      <Route component={NotFound} />
    </Switch>
  )
}

export function App() {
  return (
    <I18nProvider>
      <SessionProvider>
        <div className="sf">
          <Screens />
          <ToastHost />
        </div>
      </SessionProvider>
    </I18nProvider>
  )
}
