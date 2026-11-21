import { supabase } from '../../lib/supabase'
import { cached } from '../../lib/cache'
import type { Labourer } from '../../lib/database.types'

export interface LabourerWithLastSeen extends Labourer {
  last_week: string | null
}

/** All labourers on a road (active and inactive) with the last week they worked. */
export async function listLabourers(road: string): Promise<LabourerWithLastSeen[]> {
  return cached(`labourers.${road}`, async () => {
    const { data, error } = await supabase.from('labourers').select('*').eq('road_code', road).order('full_name')
    if (error) throw error
    const ids = data.map((l) => l.id)
    const seen = new Map<string, string | null>()
    if (ids.length) {
      const { data: ls, error: e2 } = await supabase
        .from('labourer_last_seen')
        .select('labourer_id, last_week')
        .in('labourer_id', ids)
      if (e2) throw e2
      for (const r of ls) if (r.labourer_id) seen.set(r.labourer_id, r.last_week)
    }
    return data.map((l) => ({ ...l, last_week: seen.get(l.id) ?? null }))
  })
}

export async function addLabourer(road: string, fullName: string, phone: string | null): Promise<Labourer> {
  const { data, error } = await supabase
    .from('labourers')
    .insert({ road_code: road, full_name: fullName.trim().replace(/\s+/g, ' '), phone })
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function updateLabourer(
  id: string,
  patch: { full_name?: string; phone?: string | null; active?: boolean },
): Promise<Labourer> {
  const clean = { ...patch }
  if (clean.full_name !== undefined) clean.full_name = clean.full_name.trim().replace(/\s+/g, ' ')
  const { data, error } = await supabase.from('labourers').update(clean).eq('id', id).select('*').single()
  if (error) throw error
  return data
}
