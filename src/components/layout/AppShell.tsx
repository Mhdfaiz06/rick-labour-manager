import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { WifiOff } from 'lucide-react'
import { BottomNav } from './BottomNav'
import { SideNav } from './SideNav'
import { MoreSheet } from './MoreSheet'
import { SignOutDialog } from './SignOutDialog'
import { useAuth } from '../../hooks/useAuth'
import { useOnline } from '../../hooks/useOnline'
import { supabase } from '../../lib/supabase'
import { S } from '../../lib/strings'
import { onStatementsChanged } from '../../lib/events'

async function pendingCount(): Promise<number> {
  const { count } = await supabase
    .from('statements')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending')
  return count ?? 0
}

/** Signed-in layout: side nav (desktop) or bottom nav (phone) around the routed screen. */
export function AppShell() {
  const { isAdmin } = useAuth()
  const online = useOnline()
  const location = useLocation()
  const [more, setMore] = useState(false)
  const [signOut, setSignOut] = useState(false)
  const [pending, setPending] = useState(0)
  const [changed, setChanged] = useState(0)

  useEffect(() => onStatementsChanged(() => setChanged((n) => n + 1)), [])

  // Admin: pending badge on Statements, refreshed on every screen change.
  useEffect(() => {
    if (!isAdmin || !online) return
    let cancelled = false
    pendingCount().then(
      (n) => !cancelled && setPending(n),
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [isAdmin, online, location.pathname, changed])

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-fg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <SideNav isAdmin={isAdmin} pendingCount={isAdmin ? pending : 0} onSignOut={() => setSignOut(true)} />
      <div className="min-w-0 flex-1">
        {!online && (
          <div role="status" className="no-print sticky top-0 z-40 flex items-center justify-center gap-2 bg-warning px-4 py-1.5 text-sm font-semibold text-primary-fg dark:text-bg">
            <WifiOff className="size-4" aria-hidden="true" />
            {S.pwa.offline}
          </div>
        )}
        <Outlet />
      </div>
      <BottomNav pendingCount={isAdmin ? pending : 0} onMore={() => setMore(true)} moreActive={more} />
      <MoreSheet open={more} onClose={() => setMore(false)} isAdmin={isAdmin} onSignOut={() => setSignOut(true)} />
      <SignOutDialog open={signOut} onClose={() => setSignOut(false)} />
    </div>
  )
}
