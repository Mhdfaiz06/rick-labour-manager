import { useEffect, useRef, useState } from 'react'
import { hourIST, msToNextBoundary, todayIST } from '../lib/dates'

/**
 * The current IST date and hour, kept fresh: re-renders at the next IST midnight / greeting
 * boundary and whenever the app comes back to the screen (reopened from the background).
 */
export function useClock(): { today: string; hour: number } {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer = window.setTimeout(function tick() {
      setNow(new Date())
      timer = window.setTimeout(tick, msToNextBoundary() + 500)
    }, msToNextBoundary() + 500)
    const wake = () => document.visibilityState === 'visible' && setNow(new Date())
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('focus', wake)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('focus', wake)
    }
  }, [])
  return { today: todayIST(now), hour: hourIST(now) }
}

/** Calls `fn` when the app comes back to the screen (to reload data that may be stale). */
export function useOnResume(fn: () => void) {
  const ref = useRef(fn)
  useEffect(() => {
    ref.current = fn
  })
  useEffect(() => {
    let hiddenAt = 0
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else if (Date.now() - hiddenAt > 5000) ref.current()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
}
