// Reference data shared by several screens.
import { supabase } from '../../lib/supabase'
import { cached } from '../../lib/cache'
import type { Profile, Road } from '../../lib/database.types'
import type { WagePlan } from '../../lib/plans'
import type { Period } from '../../lib/dates'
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

/** Weeks the entry form offers (newest first, from the server, IST) and the week-ending setting. */
export interface EntryPeriods {
  today: string
  periods: Period[]
  /** Chosen week-ending day, 1 = Monday … 6 = Saturday (may take effect later). */
  week_end_day: number
  /** The rule in force today. */
  in_force_day: number
  pending: { effective_from: string; week_end_day: number } | null
}

export async function entryPeriods(count = 8): Promise<EntryPeriods> {
  return cached('periods', async () => {
    const { data, error } = await supabase.rpc('entry_periods', { p_count: count })
    if (error) throw error
    return data as unknown as EntryPeriods
  })
}

export async function setWeekEndDay(day: number): Promise<{ effective_from: string | null; transition_days?: number; transition_end?: string }> {
  const { data, error } = await supabase.rpc('set_week_end_day', { p_day: day })
  if (error) throw error
  return data as unknown as { effective_from: string | null; transition_days?: number; transition_end?: string }
}

export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
