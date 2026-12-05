import { useEffect, useState } from 'react'
import { Route, Switch } from 'wouter'
import { I18nProvider } from './i18n/I18nProvider'
import { ComingSoon } from './features/welcome/ComingSoon'
import { Splash, SPLASH_MS } from './features/welcome/Splash'
import { Welcome } from './features/welcome/Welcome'
import { NotFound } from './features/not-found/NotFound'

/**
 * App root. Like the prototype, everything sits inside the `.sf` container (max 480 px, ivory),
 * and the splash shows for 1.7 s when the app opens (AD-39). Real URLs per screen (AD-06).
 */
export function App() {
  const [splash, setSplash] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setSplash(false), SPLASH_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <I18nProvider>
      <div className="sf">
        {splash ? (
          <Splash />
        ) : (
          <Switch>
            <Route path="/" component={Welcome} />
            <Route path="/join" component={ComingSoon} />
            <Route path="/sign-in" component={ComingSoon} />
            <Route component={NotFound} />
          </Switch>
        )}
      </div>
    </I18nProvider>
  )
}
