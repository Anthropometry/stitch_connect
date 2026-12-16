import { useEffect, useState, type ReactNode } from 'react'
import { Redirect, Route, Switch, useLocation, useSearch } from 'wouter'
import { I18nProvider } from './i18n/I18nProvider'
import { homePath, SessionProvider, useSession } from './lib/session'
import { MessagesSplit, WithTabs } from './features/app/AppFrame'
import { useScreen } from './lib/useScreen'
import { Tailors } from './features/tailors/Tailors'
import { Inbox, ThreadPage } from './features/chat/Chat'
import { OwnWorkshop, TailorWorkshopPage } from './features/workshop/WorkshopPages'
import { Auth } from './features/auth/Auth'
import { AuthCallback, FinishAccount } from './features/auth/Finish'
import { ProfilePage, useProfileLanguage } from './features/profile/ProfilePage'
import { Splash, SPLASH_MS } from './features/welcome/Splash'
import { Welcome } from './features/welcome/Welcome'
import { NotFound } from './features/not-found/NotFound'
import { MeasurementsPage, SetFormPage } from './features/measurements/Measurements'
import { ClientCameraPage, ClientFilePage, ClientSetPage, ClientsPage, MeasureChoicePage, WalkInPage } from './features/clients/Clients'
import { CameraPage } from './features/camera/Camera'
import { ToastHost } from './ui/chrome'
import { AdminPage } from './features/moderation/Admin'
import { AdminSignIn } from './features/moderation/AdminSignIn'
import { BlockedPeopleRoute } from './features/moderation/Moderation'

/**
 * App root. Like the prototype, everything sits inside the `.sf` container (max 480 px, ivory),
 * and the splash shows for 1.7 s while the session loads (AD-39). Real URLs per screen (AD-06).
 */
function SignedOutOnly({ children }: { children: ReactNode }) {
  const s = useSession()
  return s.status === 'in' && s.profile ? <Redirect to={homePath(s.profile)} replace /> : <>{children}</>
}
function SignedInOnly({ children }: { children: ReactNode }) {
  return useSession().status === 'in' ? <WithTabs>{children}</WithTabs> : <Redirect to="/" replace />
}
/** M12: signed out, /admin is the admin's own sign-in (no client or tailor choice). */
function AdminRoute() {
  return useSession().status === 'in' ? (
    <WithTabs>
      <AdminPage />
    </WithTabs>
  ) : (
    <AdminSignIn />
  )
}
/** The inbox: one screen on phones and tablets, list and chat side by side on computers (M7). */
function InboxRoute({ kind }: { kind: 'client' | 'tailor' }) {
  const wide = useScreen() === 'desktop'
  return <SignedInOnly>{wide ? <MessagesSplit /> : <Inbox key={kind} />}</SignedInOnly>
}
/** A chat: full screen on phones and tablets; beside the list, with the menu, on computers (M7). */
function ChatRoute({ id }: { id: string }) {
  const wide = useScreen() === 'desktop'
  return wide ? (
    <SignedInOnly>
      <MessagesSplit id={id} />
    </SignedInOnly>
  ) : (
    <SignedInBare>
      <ThreadPage key={id} id={id} />
    </SignedInBare>
  )
}
/** Signed in, full screen without the tab bar (a chat thread). */
function SignedInBare({ children }: { children: ReactNode }) {
  return useSession().status === 'in' ? <>{children}</> : <Redirect to="/" replace />
}
/** Open to everyone (P1); signed-in people keep their tab bar. */
function Anyone({ children }: { children: ReactNode }) {
  return useSession().status === 'in' ? <WithTabs>{children}</WithTabs> : <>{children}</>
}
/** The prototype's shared-link form /?t=<id> still works (spec §1.4). */
function Start() {
  const linked = new URLSearchParams(useSearch()).get('t')
  if (linked && /^[0-9a-f-]{36}$/i.test(linked)) return <Redirect to={`/t/${linked}`} replace />
  return (
    <SignedOutOnly>
      <Welcome />
    </SignedOutOnly>
  )
}
/** /clients/:kind/:id only for real kinds and ids. */
const clientKind = (k: string, id: string) => ((k === 'app' || k === 'walk') && /^[0-9a-f-]{36}$/i.test(id) ? k : null)

function Home() {
  const s = useSession()
  return <Redirect to={s.status === 'in' && s.profile ? homePath(s.profile) : '/'} replace />
}

function Screens() {
  const session = useSession()
  const [path] = useLocation()
  const [splash, setSplash] = useState(true)
  useProfileLanguage()
  useEffect(() => {
    const timer = setTimeout(() => setSplash(false), SPLASH_MS)
    return () => clearTimeout(timer)
  }, [])

  if (splash || session.status === 'loading') return <Splash />
  // M9: signed in with Google or an email code but no account yet: only "Finish your account".
  if (session.status === 'finish' && path !== '/finish' && path !== '/auth/callback') return <Redirect to="/finish" replace />
  return (
    <Switch>
      <Route path="/" component={Start} />
      <Route path="/auth/callback" component={AuthCallback} />
      <Route path="/finish">{session.status === 'finish' ? <FinishAccount /> : <Redirect to="/home" replace />}</Route>
      <Route path="/home" component={Home} />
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
      <Route path="/profile/blocked">
        <SignedInOnly>
          <BlockedPeopleRoute />
        </SignedInOnly>
      </Route>
      <Route path="/admin">
        <AdminRoute />
      </Route>
      <Route path="/profile">
        <SignedInOnly>
          <ProfilePage />
        </SignedInOnly>
      </Route>
      <Route path="/tailors">
        <Anyone>
          <Tailors />
        </Anyone>
      </Route>
      <Route path="/t/:id">{(p) => <TailorWorkshopPage key={p.id} id={p.id} />}</Route>
      <Route path="/workshop">
        <SignedInOnly>
          <OwnWorkshop />
        </SignedInOnly>
      </Route>
      <Route path="/messages">
        <InboxRoute kind="client" />
      </Route>
      <Route path="/chat/:id">{(p) => <ChatRoute id={p.id} />}</Route>
      <Route path="/measurements">
        <SignedInOnly>
          <MeasurementsPage />
        </SignedInOnly>
      </Route>
      <Route path="/measurements/camera">
        <SignedInBare>
          <CameraPage />
        </SignedInBare>
      </Route>
      <Route path="/measurements/new">
        <SignedInBare>
          <SetFormPage />
        </SignedInBare>
      </Route>
      <Route path="/measurements/:id/edit">
        {(p) => (
          <SignedInBare>
            <SetFormPage key={p.id} id={p.id} />
          </SignedInBare>
        )}
      </Route>
      <Route path="/requests">
        <InboxRoute kind="tailor" />
      </Route>
      <Route path="/clients">
        <SignedInOnly>
          <ClientsPage />
        </SignedInOnly>
      </Route>
      <Route path="/clients/new">
        <SignedInBare>
          <WalkInPage />
        </SignedInBare>
      </Route>
      <Route path="/clients/:kind/:id/measure">
        {(p) => {
          const k = clientKind(p.kind, p.id)
          return k ? (
            <SignedInBare>
              <MeasureChoicePage key={p.id} kind={k} id={p.id} />
            </SignedInBare>
          ) : (
            <NotFound />
          )
        }}
      </Route>
      <Route path="/clients/:kind/:id/camera">
        {(p) => {
          const k = clientKind(p.kind, p.id)
          return k ? (
            <SignedInBare>
              <ClientCameraPage key={p.id} kind={k} id={p.id} />
            </SignedInBare>
          ) : (
            <NotFound />
          )
        }}
      </Route>
      <Route path="/clients/:kind/:id/sets/new">
        {(p) => {
          const k = clientKind(p.kind, p.id)
          return k ? (
            <SignedInBare>
              <ClientSetPage key={p.id} kind={k} id={p.id} />
            </SignedInBare>
          ) : (
            <NotFound />
          )
        }}
      </Route>
      <Route path="/clients/:kind/:id/sets/:setId/edit">
        {(p) => {
          const k = clientKind(p.kind, p.id)
          return k ? (
            <SignedInBare>
              <ClientSetPage key={p.setId} kind={k} id={p.id} setId={p.setId} />
            </SignedInBare>
          ) : (
            <NotFound />
          )
        }}
      </Route>
      <Route path="/clients/:kind/:id">
        {(p) => {
          const k = clientKind(p.kind, p.id)
          return k ? (
            <SignedInOnly>
              <ClientFilePage key={p.kind + p.id} kind={k} id={p.id} />
            </SignedInOnly>
          ) : (
            <NotFound />
          )
        }}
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
