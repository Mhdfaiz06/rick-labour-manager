import { supabase } from '../../lib/supabase'
import type { Statement } from '../../lib/database.types'

export interface RoadSummary {
  code: string
  name: string
  length_km: number | null
  approved_month: number
  pending_count: number
}

export interface DashboardSummary {
  week_ending: string
  week_total: number
  pending_count: number
  approved_month: number
  labourers_active: number
  roads: RoadSummary[]
}

export async function dashboardSummary(): Promise<DashboardSummary> {
  const { data, error } = await supabase.rpc('dashboard_summary')
  if (error) throw error
  return data as unknown as DashboardSummary
}

export async function recentStatements(limit = 5): Promise<Statement[]> {
  const { data, error } = await supabase
    .from('statements')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data
}

/** Admin: pending statements, oldest first. */
export async function pendingQueue(limit = 5): Promise<Statement[]> {
  const { data, error } = await supabase
    .from('statements')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: true })
    .limit(limit)
  if (error) throw error
  return data
}

/** Supervisor: my rejected / labour-rejected statements that haven't been fixed and resent yet. */
export async function myRejectedToFix(userId: string): Promise<Statement[]> {
  const { data, error } = await supabase
    .from('statements')
    .select('*')
    .eq('submitted_by', userId)
    .in('status', ['rejected', 'labour_rejected'])
    .order('reviewed_at', { ascending: false })
    .limit(20)
  if (error) throw error
  if (!data.length) return []
  const { data: resent, error: e2 } = await supabase
    .from('statements')
    .select('resubmission_of')
    .in('resubmission_of', data.map((s) => s.id))
  if (e2) throw e2
  const done = new Set(resent.map((r) => r.resubmission_of))
  return data.filter((s) => !done.has(s.id))
}
