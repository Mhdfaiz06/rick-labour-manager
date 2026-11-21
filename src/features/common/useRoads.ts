import { useProfile } from '../../hooks/useAuth'
import { useAsync } from '../../hooks/useAsync'
import { accessibleRoads, listRoads } from './api'
import type { Road } from '../../lib/database.types'

/** All roads + the ones this user can work on. */
export function useRoads(): { all: Road[]; mine: Road[]; loading: boolean; error?: string; reload: () => void } {
  const profile = useProfile()
  const q = useAsync(listRoads, [])
  const all = q.data ?? []
  return {
    all,
    mine: accessibleRoads(profile, all),
    loading: q.status === 'loading' && !q.data,
    error: q.status === 'error' ? q.error : undefined,
    reload: q.reload,
  }
}
