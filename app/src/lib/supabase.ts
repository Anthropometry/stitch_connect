import { createClient } from '@supabase/supabase-js'

/**
 * Browser Supabase client. Both values are public by design (SEC-21); every table is protected by
 * row-level security, so this key can only reach what the signed-in person is allowed to see.
 */
export const SUPABASE_URL = 'https://ntrcppaqtisomiwteycd.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_zjR2ftF1QZU8rJ5PmbaAsA_8OyKMQfG'

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  // M9: PKCE for Google sign-in; the code is exchanged on /auth/callback (detectSessionInUrl stays off).
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'sc-session', flowType: 'pkce' },
})
