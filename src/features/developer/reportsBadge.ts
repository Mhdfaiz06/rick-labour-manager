// The developer's unread-reports count (badge on More → Developer, the side menu and the Reports tab).
import { useSyncExternalStore } from 'react'
import { supabase } from '../../lib/supabase'

let count = 0
const listeners = new Set<() => void>()

/** Re-counts unread reports (the developer can read every report; for anyone else the count is 0 anyway). */
export async function refreshUnreadReports(): Promise<void> {
  const { count: n, error } = await supabase.from('reports').select('id', { count: 'exact', head: true }).is('dev_read_at', null)
  if (error) return
  if ((n ?? 0) !== count) {
    count = n ?? 0
    listeners.forEach((l) => l())
  }
}

export function useUnreadReports(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => count,
    () => count,
  )
}
