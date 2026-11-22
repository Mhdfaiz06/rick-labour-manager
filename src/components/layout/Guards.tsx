import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { ShieldOff, UserX } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { isConfigured } from '../../lib/supabase'
import { S } from '../../lib/strings'
import { Button } from '../ui/Button'
import { ErrorCard } from '../ui/ErrorCard'
import { Logo } from './Logo'

export function Splash() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-label={S.common.loading}>
      <Logo className="size-16 animate-pulse" />
    </div>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">{children}</div>
    </main>
  )
}

export function BlockedScreen({ title, message }: { title: string; message: string }) {
  const { signOut } = useAuth()
  const Icon = title === S.auth.deactivatedTitle ? ShieldOff : UserX
  return (
    <Centered>
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface p-6 text-center shadow-[var(--shadow)]">
        <Icon className="size-12 text-danger" aria-hidden="true" />
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-muted">{message}</p>
        <Button variant="secondary" block onClick={() => void signOut()}>
          {S.nav.signOut}
        </Button>
      </div>
    </Centered>
  )
}

export function NotConfigured() {
  return (
    <Centered>
      <ErrorCard message={S.auth.notConfigured} />
    </Centered>
  )
}

/** Signed in + has an active profile. Forces the PIN change first when required. */
export function RequireAuth() {
  const { ready, session, profileState, refreshProfile } = useAuth()
  const location = useLocation()

  if (!isConfigured) return <NotConfigured />
  if (!ready) return <Splash />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />

  switch (profileState.kind) {
    case 'none':
    case 'loading':
      return <Splash />
    case 'missing':
      return <BlockedScreen title={S.auth.noProfileTitle} message={S.auth.noProfile} />
    case 'error':
      return (
        <Centered>
          <ErrorCard message={profileState.message} onRetry={() => void refreshProfile()} />
        </Centered>
      )
  }

  const p = profileState.profile
  if (!p.active) return <BlockedScreen title={S.auth.deactivatedTitle} message={S.auth.deactivated} />
  if (p.must_change_pin && location.pathname !== '/change-pin') return <Navigate to="/change-pin" replace />
  return <Outlet />
}

export function RequireAdmin() {
  const { isAdmin } = useAuth()
  return isAdmin ? <Outlet /> : <Navigate to="/" replace />
}

export function RequireDeveloper() {
  const { isDeveloper } = useAuth()
  return isDeveloper ? <Outlet /> : <Navigate to="/" replace />
}

/** The developer's PIN isn't a Supabase password, so the normal Change PIN screen isn't for them. */
export function NotForDeveloper() {
  const { isDeveloper } = useAuth()
  return isDeveloper ? <Navigate to="/developer/account" replace /> : <Outlet />
}
