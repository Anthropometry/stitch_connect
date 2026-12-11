import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ServerSession } from './api'
import { disablePush, refreshPush } from './push'
import { clearAllDrafts } from './cameraDraft'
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
  /** The person's colour (one of the prototype's eight browns), set by the server (M2). */
  tone: string
  avatar_file: string | null
  /** Storage key of the profile photo, for mediaUrl(). */
  avatar_key: string | null
  /** Show the first words of a message on the lock screen (M3b, owner M3 Q5). */
  notify_preview: boolean
}

export interface TailorProfile {
  workshop_name: string
  bio: string
  specialties: string[]
  country: string
  region: string
  city: string
  area: string
  cover_file: string | null
  cover_key: string | null
  created_at: string
  /** Show my number on my workshop (AD-44); off by default. */
  show_phone: boolean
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
      supabase.from('profiles').select('*, avatar:files!avatar_file(key)').eq('id', data.session.user.id).maybeSingle(),
      supabase.from('tailor_profiles').select('*, cover:files!cover_file(key)').eq('profile_id', data.session.user.id).maybeSingle(),
    ])
    if (!p.data) {
      // Signed in but the account is gone (e.g. deleted elsewhere).
      await supabase.auth.signOut({ scope: 'local' })
      setStatus('out')
      return
    }
    const { avatar, ...profileRow } = p.data as Omit<Profile, 'avatar_key'> & { avatar: { key: string } | null }
    setProfile({ ...profileRow, avatar_key: avatar?.key ?? null })
    if (tp.data) {
      const { cover, ...tailorRow } = tp.data as Omit<TailorProfile, 'cover_key'> & { cover: { key: string } | null }
      setTailor({ ...tailorRow, cover_key: cover?.key ?? null })
    } else setTailor(null)
    setStatus('in')
  }, [])

  useEffect(() => {
    // Load the session after the first render; mark the person as active once per app start (P3).
    void Promise.resolve()
      .then(reload)
      .then(async () => {
        const session = (await supabase.auth.getSession()).data.session
        if (!session) return
        await supabase.rpc('touch_last_seen')
        // M3b: a device with notifications on now belongs to whoever is signed in.
        await refreshPush(session.access_token).catch(() => {})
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
        void refreshPush(s.access_token).catch(() => {})
      },
      signOut: async () => {
        // M3b: this device stops getting the person's notifications before they leave.
        const token = (await supabase.auth.getSession()).data.session?.access_token ?? ''
        await disablePush(token).catch(() => {})
        await supabase.auth.signOut({ scope: 'local' })
        clearAllDrafts()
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

/** The role the person is using now (AD-40): the last one used, else the one they hold. */
export const activeRole = (p: Profile): 'client' | 'tailor' =>
  p.last_role ?? (p.is_tailor && !p.is_client ? 'tailor' : 'client')

/** Where each role lands after sign-in (M2 spec §1.1): tailors on Workshop, clients on Tailors. */
export const homePath = (p: Profile) => (activeRole(p) === 'tailor' ? '/workshop' : '/tailors')
