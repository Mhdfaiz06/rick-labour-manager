// Developer dashboard data access. Everything goes through the `developer` Edge Function,
// which checks the caller is the developer before using the service key.
import { supabase } from '../../lib/supabase'
import { functionError, UserMessage } from '../../lib/errors'
import type { AuditEntry, Json, Profile } from '../../lib/database.types'

async function dev<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('developer', { body })
  if (error) throw new UserMessage(await functionError(error))
  return data as T
}

// ------------------------------------------------------------------ overview
export interface Stats {
  tables: { table: string; total: number; today: number | null; week: number | null; month: number | null }[]
  roles: Record<string, number>
  active_users: number
  inactive_users: number
  last_activity: string | null
  /** Time of the last daily keep-alive ping (Cloudflare Worker rick-keepalive); null = never. */
  last_keepalive: string | null
  db_size: string
}
export const getStats = () => dev<Stats>({ action: 'stats' })

// ------------------------------------------------------------------ data browser
export interface Column {
  name: string
  type: string // e.g. "integer", "text", "timestamp with time zone"
  udt: string // e.g. "int4", "text", "timestamptz", "stmt_status"
  nullable: boolean
  has_default: boolean
  readonly: boolean
  enum: string[] | null
  fk: { table: string; column: string } | null
}
export interface TableInfo {
  name: string
  pk: string
  readonly: string | null
  columns: Column[]
}
export type Row = Record<string, Json>
export interface Dependent {
  table: string
  column: string
  count: number
  effect: string
}
export interface Option {
  value: string
  label: string
}

export const getSchema = () => dev<TableInfo[]>({ action: 'schema' })
export const getRows = (table: string, search: string, offset: number, limit = 25) =>
  dev<{ rows: Row[]; total: number }>({ action: 'rows', table, search, offset, limit })
export const getFkOptions = (table: string) => dev<Option[]>({ action: 'fk_options', table })
export const getDependents = (table: string, pk: string) =>
  dev<Dependent[]>({ action: 'dependents', table, pk })
export const insertRow = (table: string, values: Record<string, unknown>) =>
  dev<Row>({ action: 'insert', table, values })
export const updateRow = (table: string, pk: string, values: Record<string, unknown>) =>
  dev<Row>({ action: 'update', table, pk, values })
export const deleteRow = (table: string, pk: string) => dev<{ ok: true }>({ action: 'delete', table, pk })

// ------------------------------------------------------------------ users
export interface DevUser extends Profile {
  last_sign_in_at: string | null
  protected: boolean
}
export const listDevUsers = () => dev<{ users: DevUser[] }>({ action: 'users' }).then((r) => r.users)
export const createDevUser = (u: { full_name: string; phone: string; role: string; road_access: string }) =>
  dev<{ tempPin: string; user: Profile }>({ action: 'user_create', ...u })
export const updateDevUser = (
  userId: string,
  patch: { full_name?: string; phone?: string; role?: string; road_access?: string },
) => dev<{ user: Profile }>({ action: 'user_update', user_id: userId, ...patch })
export const setDevUserActive = (userId: string, active: boolean) =>
  dev<{ user: Profile }>({ action: 'user_set_active', user_id: userId, active })
export const resetDevUserPin = (userId: string) =>
  dev<{ tempPin: string }>({ action: 'user_reset_pin', user_id: userId })
export const userDependents = (userId: string) =>
  dev<Dependent[]>({ action: 'user_dependents', user_id: userId })
export const deleteDevUser = (userId: string) => dev<{ ok: true }>({ action: 'user_delete', user_id: userId })

// ------------------------------------------------------------------ own account
export const changeOwnName = (currentPin: string, fullName: string) =>
  dev<{ ok: true }>({ action: 'me_change_name', current_pin: currentPin, full_name: fullName })
export const changeOwnPin = (currentPin: string, newPin: string, newPinAgain: string) =>
  dev<{ ok: true }>({
    action: 'me_change_pin',
    current_pin: currentPin,
    new_pin: newPin,
    new_pin_again: newPinAgain,
  })

// ------------------------------------------------------------------ activity (audit_log is readable by DGM rights)
export interface ActivityFilter {
  actor?: string
  entity?: string
  action?: string
  from?: string // YYYY-MM-DD (IST)
  to?: string
}
export const ACTIVITY_PAGE = 50

export async function listAuditEntries(
  f: ActivityFilter,
  page: number,
): Promise<{ rows: AuditEntry[]; total: number }> {
  let q = supabase.from('audit_log').select('*', { count: 'exact' })
  if (f.actor) q = q.eq('actor', f.actor)
  if (f.entity) q = q.eq('entity', f.entity)
  if (f.action) q = f.action.endsWith('.') ? q.like('action', `${f.action}*`) : q.eq('action', f.action)
  if (f.from) q = q.gte('at', `${f.from}T00:00:00+05:30`)
  if (f.to) q = q.lte('at', `${f.to}T23:59:59.999+05:30`)
  const from = page * ACTIVITY_PAGE
  const { data, error, count } = await q
    .order('at', { ascending: false })
    .range(from, from + ACTIVITY_PAGE - 1)
  if (error) throw error
  return { rows: data, total: count ?? data.length }
}

export async function profileOptions(): Promise<Option[]> {
  const { data, error } = await supabase.from('profiles').select('id, full_name, role').order('full_name')
  if (error) throw error
  return data.map((p) => ({ value: p.id, label: `${p.full_name} (${p.role})` }))
}

// ------------------------------------------------------------------ entries (any status)
export interface EntryFilter {
  status?: string
  type?: string
  submitted_by?: string
  from?: string // week ending, YYYY-MM-DD
  to?: string
  search?: string
}
export interface EntryRow {
  id: string
  entry_no: number
  entry_type: string
  source?: string
  road_code: string
  week_ending: string
  section: string
  supervisor_name: string
  submitted_by: string
  status: string
  labourer_count: number
  total_net: number
  created_at: string
  resubmission_of: string | null
  resubmission_of_no: number | null
}
export interface EntryImpact {
  entries: number
  selected: number
  linked: number
  by_status: Record<string, number>
  lines: number
  revisions: { id: string; entry_no: number; status: string }[]
  filtered?: boolean
}
export const ENTRY_PAGE = 50
export const isFiltered = (f: EntryFilter) => Object.values(f).some((v) => !!v?.trim())

export const listEntries = (filter: EntryFilter, offset: number) =>
  dev<{ total: number; by_status: Record<string, number>; rows: EntryRow[] }>({
    action: 'entries',
    filter,
    offset,
    limit: ENTRY_PAGE,
  })
export const entryDetail = (id: string) =>
  dev<{ entry: Row & { lines: Row[] }; impact: EntryImpact }>({ action: 'entry_detail', id })
export const entriesImpact = (filter: EntryFilter) => dev<EntryImpact>({ action: 'entries_impact', filter })
export const deleteEntry = (id: string) => dev<{ deleted: number }>({ action: 'entry_delete', id })
export const deleteEntries = (filter: EntryFilter, expected: number, includeApproved: boolean) =>
  dev<{ deleted: number }>({ action: 'entries_delete', filter, expected, include_approved: includeApproved })


// ------------------------------------------------------------------ attendance (god mode)
export interface AttFilter {
  road?: string
  from?: string
  to?: string
  status?: 'billed' | 'unbilled'
  search?: string
}

export interface DevAttRow {
  id: number
  road_code: string
  work_date: string
  version: number
  marked_by_name: string
  marked_at: string
  edited_by_name: string | null
  edited_at: string | null
  present: number
  labourers: number
  bill: { id: string; entry_no: number; status: string } | null
  released: { entry_no: number; status: string; reason: string; at: string }[]
}

export interface DevAttDetail extends DevAttRow {
  sheet: import('../attendance/api').Sheet
  road_labourers: { id: string; full_name: string; active: boolean }[]
  plan: import('../attendance/api').PlanInfo | null
  bills: { id: string; entry_no: number; status: string; period_start: string; period_end: string }[]
}

export const ATT_PAGE = 50

export const listAttendance = (filter: AttFilter, limit = ATT_PAGE) =>
  dev<{ total: number; billed: number; rows: DevAttRow[] }>({ action: 'attendance', filter, limit })
export const attendanceDetail = (id: number) =>
  dev<DevAttDetail>({ action: 'attendance_detail', id })
export const saveAttendanceDev = (id: number, version: number, rows: import('../attendance/api').AttRow[]) =>
  dev<DevAttRow>({
    action: 'attendance_save',
    id,
    version,
    rows: rows.map((r) => ({ labourer_id: r.labourer_id, present: r.present, work: r.present ? r.work : {}, extras: r.present ? r.extras : [] })),
  })
export const deleteAttendance = (id: number) => dev<{ deleted: number }>({ action: 'attendance_delete', id })
export const deleteAttendanceFiltered = (filter: AttFilter, expected: number) =>
  dev<{ deleted: number }>({ action: 'attendance_delete_filtered', filter, expected })
export const releaseDays = (statementId: string, dates: string[], reason: string) =>
  dev<{ released: number }>({ action: 'attendance_release', statement_id: statementId, dates, reason })

// ------------------------------------------------------------------ problem reports (v2.4.2)
export interface ReportFilter {
  status?: string
  category?: string
  user_id?: string
  version?: string
  from?: string
  to?: string
  search?: string
}
export interface DevReportRow {
  id: string
  report_no: number
  user_id: string
  user_name: string
  user_role: string
  category: string
  /** First 200 letters. */
  description: string
  app_version: string
  page: string
  status: import('../help/reportInfo').ReportStatus
  has_screenshot: boolean
  dev_read_at: string | null
  created_at: string
  updated_at: string
  replies: number
}
export interface DevReportList {
  rows: DevReportRow[]
  total: number
  unread: number
  users: { id: string; name: string }[]
  versions: string[]
}
export interface DevReportDetail {
  report: Omit<DevReportRow, 'has_screenshot' | 'replies'> & {
    device: string
    entry_id: string | null
    entry_no: number | null
    screenshot_path: string | null
    user_phone: string | null
    user_active: boolean | null
  }
  messages: { id: number; body: string; created_at: string; author: string | null; author_name: string | null }[]
  screenshot_url: string | null
}
export const REPORT_PAGE = 50
export const listReports = (filter: ReportFilter, limit = REPORT_PAGE) => dev<DevReportList>({ action: 'reports', filter, limit })
export const reportDetail = (id: string) => dev<DevReportDetail>({ action: 'report_detail', id })
export const setReportStatus = (id: string, status: string) => dev<{ status: string }>({ action: 'report_status', id, status })
export const replyToReport = (id: string, body: string) => dev<{ message_id: number }>({ action: 'report_reply', id, body })
export const deleteReport = (id: string) => dev<{ deleted: number }>({ action: 'report_delete', id })
