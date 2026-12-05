import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ServerSession } from './api'
import { supabase } from './supabase'

/** The signed-in person: their profile row and, for tailors, their workshop row (RLS: own rows only). */
export interface Profile {
  id: string
  phone: string
  name: string
  is_client: boolean
  is_tailor: boolean
  ui_language: 'en' | 'fr'
  unit: 'cm' | 'in'
  country: string | null
  region: string
  city: string
  area: string
  gender_set: 'female' | 'male' | null
  chat_language: 'en' | 'fr'
  last_role: 'client' | 'tailor' | null
  /** False while the WhatsApp check is on hold (AD-41). */
  phone_verified: boolean
}

export interface TailorProfile {
  workshop_name: string
  bio: string
  specialties: string[]
  country: string
  region: string
  city: string
  area: string
}

interface SessionState {
  status: 'loading' | 'out' | 'in'
  profile: Profile | null
  tailor: TailorProfile | null
  /** A one-time message to show after sign-in (e.g. the role is missing). */
  notice: string
  setNotice: (text: string) => void
  accessToken: () => Promise<string>
  /** Installs a session returned by the Worker (sign-up, sign-in, PIN or number change). */
  adopt: (s: ServerSession) => Promise<void>
  reload: () => Promise<void>
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionState | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionState['status']>('loading')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [tailor, setTailor] = useState<TailorProfile | null>(null)
  const [notice, setNotice] = useState('')

  const reload = useCallback(async () => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) {
      setProfile(null)
      setTailor(null)
      setStatus('out')
      return
    }
    const [p, tp] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', data.session.user.id).maybeSingle(),
      supabase.from('tailor_profiles').select('*').eq('profile_id', data.session.user.id).maybeSingle(),
    ])
    if (!p.data) {
      // Signed in but the account is gone (e.g. deleted elsewhere).
      await supabase.auth.signOut({ scope: 'local' })
      setStatus('out')
      return
    }
    setProfile(p.data as Profile)
    setTailor((tp.data as TailorProfile) ?? null)
    setStatus('in')
  }, [])

  useEffect(() => {
    // Load the session after the first render; mark the person as active once per app start (P3).
    void Promise.resolve()
      .then(reload)
      .then(async () => {
        if ((await supabase.auth.getSession()).data.session) await supabase.rpc('touch_last_seen')
      })
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setProfile(null)
        setTailor(null)
        setStatus('out')
      }
    })
    return () => data.subscription.unsubscribe()
  }, [reload])

  const value = useMemo<SessionState>(
    () => ({
      status,
      profile,
      tailor,
      notice,
      setNotice,
      reload,
      accessToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? '',
      adopt: async (s) => {
        await supabase.auth.setSession({ access_token: s.access_token, refresh_token: s.refresh_token })
        await reload()
      },
      signOut: async () => {
        await supabase.auth.signOut({ scope: 'local' })
        setStatus('out')
      },
    }),
    [status, profile, tailor, notice, reload],
  )
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside SessionProvider')
  return ctx
}
