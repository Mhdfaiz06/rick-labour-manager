import { useCallback, useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { WifiOff } from 'lucide-react'
import { BottomNav } from './BottomNav'
import { SideNav } from './SideNav'
import { MoreSheet } from './MoreSheet'
import { SignOutDialog } from './SignOutDialog'
import { useAuth, useProfile } from '../../hooks/useAuth'
import { Tour } from '../../features/tour/Tour'
import { findTarget, tourSteps, type TourStep } from '../../features/tour/steps'
import { markTourDone, onTourRequested, tourDone } from '../../features/tour/tourState'
import { useOnline } from '../../hooks/useOnline'
import { supabase } from '../../lib/supabase'
import { S } from '../../lib/strings'
import { onStatementsChanged } from '../../lib/events'
import { NotificationsProvider } from '../../features/notifications/NotificationsProvider'
import { UpdateBanner } from '../../features/pwa/UpdateBanner'
import { WhatsNew } from '../../features/pwa/WhatsNew'
import { useTrackLastPage } from '../../features/help/lastPage'
import { refreshUnreadReports } from '../../features/developer/reportsBadge'

async function pendingCount(): Promise<number> {
  const { count } = await supabase
    .from('statements')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending')
  return count ?? 0
}

/** Signed-in layout: side nav (desktop) or bottom nav (phone) around the routed screen. */
export function AppShell() {
  const { isAdmin, isDeveloper } = useAuth()
  const profile = useProfile()
  const navigate = useNavigate()
  const online = useOnline()
  const location = useLocation()
  const [more, setMore] = useState(false)
  const [signOut, setSignOut] = useState(false)
  const [pending, setPending] = useState(0)
  const [changed, setChanged] = useState(0)
  const [tour, setTour] = useState<TourStep[] | null>(null)
  useTrackLastPage()

  // Guided tour: only steps whose element is on screen (phone and computer layouts differ).
  const startTour = useCallback(() => {
    const phone = window.matchMedia('(max-width: 767px)').matches
    setTour(tourSteps(isAdmin, phone).filter((s) => !s.target || findTarget(s.target)))
  }, [isAdmin])
  const closeTour = useCallback(() => {
    markTourDone(profile.id)
    setTour(null)
  }, [profile.id])

  // First time on Home (per user, per device) the tour starts by itself.
  useEffect(() => {
    if (tour || location.pathname !== '/' || tourDone(profile.id)) return
    const t = setTimeout(startTour, 800)
    return () => clearTimeout(t)
  }, [tour, location.pathname, profile.id, startTour])

  // More → Tutorial: go Home, then start.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const off = onTourRequested(() => {
      navigate('/')
      clearTimeout(t)
      t = setTimeout(startTour, 500)
    })
    return () => {
      off()
      clearTimeout(t)
    }
  }, [navigate, startTour])

  useEffect(() => onStatementsChanged(() => setChanged((n) => n + 1)), [])

  // Developer: unread problem reports (badge on More → Developer), refreshed on every screen change.
  useEffect(() => {
    if (isDeveloper && online) void refreshUnreadReports()
  }, [isDeveloper, online, location.pathname])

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
    <NotificationsProvider>
      <div className="flex min-h-screen-dvh max-w-full overflow-x-clip">
        <a
          href="#main"
          className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-fg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>
        <SideNav
          isAdmin={isAdmin}
          isDeveloper={isDeveloper}
          pendingCount={isAdmin ? pending : 0}
          onSignOut={() => setSignOut(true)}
        />
        <div className="min-w-0 flex-1">
          {!online && (
            <div
              role="status"
              className="no-print sticky top-0 z-40 flex items-center justify-center gap-2 bg-warning px-4 py-1.5 text-sm font-semibold text-primary-fg dark:text-bg"
            >
              <WifiOff className="size-4" aria-hidden="true" />
              {S.pwa.offline}
            </div>
          )}
          <UpdateBanner />
          <Outlet />
        </div>
        <BottomNav pendingCount={isAdmin ? pending : 0} onMore={() => setMore(true)} moreActive={more} />
        <MoreSheet
          open={more}
          onClose={() => setMore(false)}
          isAdmin={isAdmin}
          isDeveloper={isDeveloper}
          onSignOut={() => setSignOut(true)}
        />
        <SignOutDialog open={signOut} onClose={() => setSignOut(false)} />
        {tour && tour.length > 0 && <Tour steps={tour} onClose={closeTour} />}
        {!tour && <WhatsNew />}
      </div>
    </NotificationsProvider>
  )
}
