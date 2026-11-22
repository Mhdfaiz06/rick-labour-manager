// Reference data shared by several screens.
import { supabase } from '../../lib/supabase'
import { cached } from '../../lib/cache'
import type { Profile, Road, WageRate } from '../../lib/database.types'
import type { Rates } from '../../lib/wages'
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

export async function listWageRates(): Promise<WageRate[]> {
  return cached('rates', async () => {
    const { data, error } = await supabase.from('wage_rates').select('*').order('effective_from', { ascending: false })
    if (error) throw error
    return data
  })
}

/** Rate in force on a date (same rule as the DB function rate_for). */
export function rateFor(rates: WageRate[], date: string): Rates | null {
  const r = rates
    .filter((x) => x.effective_from <= date)
    .sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1))[0]
  return r ? { basic_rate: r.basic_rate, grass_rate: r.grass_rate } : null
}

export function roadName(roads: Road[], code: string): string {
  return roads.find((r) => r.code === code)?.name ?? code
}

/** "All roads" or "KK Road only". */
export function roadAccessLabel(access: string, roads: Road[]): string {
  return access === 'ALL' ? S.roadAccessAll : S.roadAccessOnly(roadName(roads, access))
}
