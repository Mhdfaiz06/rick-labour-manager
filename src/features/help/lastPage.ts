// The screen the user was on before opening Help: attached to a problem report ("Page").
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const KEY = 'rick.lastPage'
let last = ''

export function lastPage(): string {
  if (last) return last
  try {
    return sessionStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

/** In the app layout: remembers every screen except Help itself. */
export function useTrackLastPage() {
  const { pathname } = useLocation()
  useEffect(() => {
    if (pathname.startsWith('/help')) return
    last = pathname
    try {
      sessionStorage.setItem(KEY, pathname)
    } catch {
      // private mode: kept in memory only
    }
  }, [pathname])
}
