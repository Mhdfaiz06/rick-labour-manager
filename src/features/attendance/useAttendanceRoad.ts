import { useEffect, useState } from 'react'
import { useProfile } from '../../hooks/useAuth'
import { readStore, writeStore } from '../../lib/storage'
import { useRoads } from '../common/useRoads'

/**
 * The road the attendance screens show. One road: that road (no selector). Two or more: the last one
 * chosen on this phone (remembered per user), else the first. `?road=` in the address wins.
 */
export function useAttendanceRoad(fromUrl?: string | null) {
  const profile = useProfile()
  const roads = useRoads()
  const key = `rick.att.road.${profile.id}`
  const [chosen, setChosen] = useState<string | null>(() => fromUrl ?? readStore(key))
  const mine = roads.mine
  const road = mine.find((r) => r.code === chosen)?.code ?? mine[0]?.code ?? null

  useEffect(() => {
    if (road) writeStore(key, road)
  }, [key, road])

  return {
    road,
    roads: mine,
    showSelector: mine.length > 1,
    loading: roads.loading,
    error: roads.error,
    setRoad: setChosen,
  }
}
