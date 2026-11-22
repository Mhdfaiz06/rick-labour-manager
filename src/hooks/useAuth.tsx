import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, isConfigured } from '../lib/supabase'
import type { Profile } from '../lib/database.types'
import { fetchOwnProfile, signOut as apiSignOut } from '../features/auth/api'
import { friendlyError } from '../lib/errors'
import { readJson, writeJson } from '../lib/storage'

type ProfileState =
  | { kind: 'none' } // signed out
  | { kind: 'loading' }
  | { kind: 'ok'; profile: Profile }
  | { kind: 'missing' } // auth user without a profile row
  | { kind: 'error'; message: string }

interface AuthState {
  ready: boolean // first session check finished
  session: Session | null
  profileState: ProfileState
  profile: Profile | null
  /** DGM rights in the app (the DGM, and the developer). */
  isAdmin: boolean
  isDeveloper: boolean
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)
const PROFILE_CACHE = 'rick.profile'

function cachedProfileFor(uid: string): Profile | null {
  const cached = readJson<Profile>(PROFILE_CACHE)
  return cached && cached.id === uid ? cached : null
}

async function resolveProfile(uid: string): Promise<ProfileState> {
  try {
    const p = await fetchOwnProfile(uid)
    if (p) writeJson(PROFILE_CACHE, p)
    return p ? { kind: 'ok', profile: p } : { kind: 'missing' }
  } catch (e) {
    // Offline on app start: fall back to the last known profile for this user.
    const cached = cachedProfileFor(uid)
    return cached ? { kind: 'ok', profile: cached } : { kind: 'error', message: friendlyError(e) }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!isConfigured)
  const [session, setSession] = useState<Session | null>(null)
  // Last profile result, tagged with the user it belongs to.
  const [loaded, setLoaded] = useState<{ uid: string; state: ProfileState } | null>(null)

  const userId = session?.user.id ?? null

  const loadProfile = useCallback(async (uid: string) => {
    setLoaded({ uid, state: await resolveProfile(uid) })
  }, [])

  useEffect(() => {
    if (!isConfigured) return
    let cancelled = false
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return
      setSession(data.session)
      setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s)
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    resolveProfile(userId).then((state) => {
      if (!cancelled) setLoaded({ uid: userId, state })
    })
    return () => {
      cancelled = true
    }
  }, [userId])

  const profileState = useMemo<ProfileState>(() => {
    if (!userId) return { kind: 'none' }
    if (loaded?.uid === userId) return loaded.state
    const cached = cachedProfileFor(userId)
    return cached ? { kind: 'ok', profile: cached } : { kind: 'loading' }
  }, [userId, loaded])

  const refreshProfile = useCallback(async () => {
    if (userId) await loadProfile(userId)
  }, [userId, loadProfile])

  const signOut = useCallback(async () => {
    await apiSignOut()
    writeJson(PROFILE_CACHE, null)
    setLoaded(null)
    setSession(null)
  }, [])

  const profile = profileState.kind === 'ok' ? profileState.profile : null
  const value = useMemo<AuthState>(
    () => ({
      ready,
      session,
      profileState,
      profile,
      isAdmin: !!profile && profile.active && (profile.role === 'admin' || profile.role === 'developer'),
      isDeveloper: !!profile && profile.active && profile.role === 'developer',
      refreshProfile,
      signOut,
    }),
    [ready, session, profileState, profile, refreshProfile, signOut],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

/** For screens that only render when signed in with a profile (inside RequireAuth). */
// eslint-disable-next-line react-refresh/only-export-components
export function useProfile(): Profile {
  const { profile } = useAuth()
  if (!profile) throw new Error('useProfile used outside a signed-in route')
  return profile
}
