// Reference data shared by several screens.
import { supabase } from '../../lib/supabase'
import { cached } from '../../lib/cache'
import type { Profile, Road } from '../../lib/database.types'
import type { WagePlan } from '../../lib/plans'
import { S } from '../../lib/strings'

export async function listRoads(): Promise<Road[]> {
  return cached('roads', async () => {
    const { data, error } = await supabase.from('roads').select('*').order('code')
    if (error) throw error
    return data
  })
}

/** Roads this user may work on (admin / ALL → every road). */
export function accessibleRoads(profile: Profile, roads: Road[]): Road[] {
  if (profile.role === 'admin' || profile.road_access === 'ALL') return roads
  return roads.filter((r) => r.code === profile.road_access)
}

/** Wage plans: the DGM gets all, everyone else only active ones (checked in the database). */
export async function listWagePlans(): Promise<WagePlan[]> {
  return cached('plans', async () => {
    const { data, error } = await supabase.rpc('list_wage_plans')
    if (error) throw error
    return (data ?? []) as unknown as WagePlan[]
  })
}

export function roadName(roads: Road[], code: string): string {
  return roads.find((r) => r.code === code)?.name ?? code
}

/** "All roads" or "KK Road only". */
export function roadAccessLabel(access: string, roads: Road[]): string {
  return access === 'ALL' ? S.roadAccessAll : S.roadAccessOnly(roadName(roads, access))
}
