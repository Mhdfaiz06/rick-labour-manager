import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../../lib/supabase'
import { useProfile } from '../../hooks/useAuth'
import { unreadCount } from './api'

interface Ctx {
  unread: number
  /** Bumps whenever notifications change (the Notifications page reloads on it). */
  version: number
  refresh: () => void
}

const NotificationsContext = createContext<Ctx | null>(null)

/** The bell's unread count, kept live: Supabase Realtime, plus a refresh on focus and every minute as a fallback. */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const profile = useProfile()
  const [unread, setUnread] = useState(0)
  const [version, setVersion] = useState(0)

  const refresh = useCallback(() => {
    unreadCount().then(
      (n) => {
        setUnread(n)
        setVersion((v) => v + 1)
      },
      () => {},
    )
  }, [])

  useEffect(() => {
    refresh()
    const channel = supabase
      .channel(`notifications-${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `recipient=eq.${profile.id}` },
        () => refresh(),
      )
      .subscribe()
    const onVis = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', onVis)
    const timer = window.setInterval(() => document.visibilityState === 'visible' && refresh(), 60_000)
    // A push tapped while the app is open: the service worker tells us to refresh.
    const onMessage = (e: MessageEvent) => e.data?.type === 'rick-notification' && refresh()
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => {
      void supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('focus', onVis)
      window.clearInterval(timer)
      navigator.serviceWorker?.removeEventListener('message', onMessage)
    }
  }, [profile.id, refresh])

  return <NotificationsContext.Provider value={{ unread, version, refresh }}>{children}</NotificationsContext.Provider>
}

/** null outside the signed-in app shell (e.g. the PIN-change screen). */
// eslint-disable-next-line react-refresh/only-export-components -- hook belongs with its provider
export function useNotifications(): Ctx | null {
  return useContext(NotificationsContext)
}
