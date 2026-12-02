import { Route, Switch } from 'wouter'
import { I18nProvider } from './i18n/I18nProvider'
import { Home } from './features/home/Home'
import { NotFound } from './features/not-found/NotFound'

/** Real URLs for every screen (AD-06), so the back button and shared links work. */
export function App() {
  return (
    <I18nProvider>
      <Switch>
        <Route path="/" component={Home} />
        <Route component={NotFound} />
      </Switch>
    </I18nProvider>
  )
}
