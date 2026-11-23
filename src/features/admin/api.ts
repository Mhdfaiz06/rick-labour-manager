import { supabase } from '../../lib/supabase'
import { functionError, UserMessage } from '../../lib/errors'
import type { PlanComponent } from '../../lib/plans'
import type { AuditEntry, Json, Profile, Role, RoadAccessValue, WageRate } from '../../lib/database.types'

export interface ManagedUser extends Profile {
  last_sign_in_at: string | null
}

/** Call the admin-users Edge Function; errors become the function's plain-English message. */
async function adminUsers<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (error) throw new UserMessage(await functionError(error))
  return data as T
}

export const listUsers = () => adminUsers<{ users: ManagedUser[] }>({ action: 'list' }).then((r) => r.users)

export const createUser = (u: {
  full_name: string
  phone: string
  role: Role
  road_access: RoadAccessValue
}) => adminUsers<{ tempPin: string; user: Profile }>({ action: 'create', ...u })

export const resetPin = (userId: string) =>
  adminUsers<{ tempPin: string }>({ action: 'reset_pin', user_id: userId })

export const setActive = (userId: string, active: boolean) =>
  adminUsers<{ user: Profile }>({ action: 'set_active', user_id: userId, active })

export const updateUser = (
  userId: string,
  patch: { full_name?: string; role?: Role; road_access?: RoadAccessValue },
) => adminUsers<{ user: Profile }>({ action: 'update', user_id: userId, ...patch })

// ------------------------------------------------------------------ wage rates
export async function listRates(): Promise<WageRate[]> {
  const { data, error } = await supabase
    .from('wage_rates')
    .select('*')
    .order('effective_from', { ascending: false })
  if (error) throw error
  return data
}

// ------------------------------------------------------------------ wage plans
export interface PlanInput {
  name: string
  description: string
  active: boolean
  is_default: boolean
  components: PlanComponent[]
}

export async function createPlan(p: PlanInput): Promise<number> {
  const { data, error } = await supabase.rpc('create_wage_plan', { p: p as unknown as Json })
  if (error) throw error
  return data
}

/** Edit a plan. Only entries sent after this keep the new rates; sent entries keep their copy. */
export async function updatePlan(id: number, p: Partial<PlanInput>): Promise<void> {
  const { error } = await supabase.rpc('update_wage_plan', { p_id: id, p: p as unknown as Json })
  if (error) throw error
}

/** Delete a plan no entry uses (the database refuses otherwise). */
export async function deletePlan(id: number): Promise<void> {
  const { error } = await supabase.rpc('delete_wage_plan', { p_id: id })
  if (error) throw error
}

// ------------------------------------------------------------------ roads
export interface RoadInput {
  code: string
  name: string
  length_km: number | null
}

export async function addRoad(r: RoadInput): Promise<void> {
  const { error } = await supabase.rpc('add_road', {
    p_code: r.code,
    p_name: r.name,
    p_length_km: r.length_km ?? undefined,
  })
  if (error) throw error
}

export async function updateRoad(r: RoadInput): Promise<void> {
  const { error } = await supabase.rpc('update_road', {
    p_code: r.code,
    p_name: r.name,
    p_length_km: r.length_km ?? undefined,
  })
  if (error) throw error
}

export async function deleteRoad(code: string): Promise<void> {
  const { error } = await supabase.rpc('delete_road', { p_code: code })
  if (error) throw error
}

// ------------------------------------------------------------------ activity
export const ACTIVITY_PAGE = 50

export async function listActivity(
  action: string,
  page: number,
): Promise<{ rows: AuditEntry[]; total: number }> {
  let q = supabase.from('audit_log').select('*', { count: 'exact' })
  if (action.endsWith('.')) q = q.like('action', `${action}*`)
  else if (action) q = q.eq('action', action)
  const from = page * ACTIVITY_PAGE
  const { data, error, count } = await q
    .order('at', { ascending: false })
    .range(from, from + ACTIVITY_PAGE - 1)
  if (error) throw error
  return { rows: data, total: count ?? data.length }
}

/** id → name for everyone (admin can read all profiles). */
export async function profileNames(): Promise<Record<string, string>> {
  const { data, error } = await supabase.from('profiles').select('id, full_name')
  if (error) throw error
  return Object.fromEntries(data.map((p) => [p.id, p.full_name]))
}
