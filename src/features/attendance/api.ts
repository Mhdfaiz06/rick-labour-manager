// Live attendance: reading and marking sheets, the week view and billing. All rules are on the server.
import { supabase } from '../../lib/supabase'
import type { Json } from '../../lib/database.types'

export interface Extra {
  name: string
  description: string
  amount: number
}

export interface AttRow {
  labourer_id: string
  labourer_name: string
  present: boolean
  work: Record<string, boolean>
  extras: Extra[]
}

export interface Sheet {
  id: number
  road_code: string
  work_date: string
  version: number
  marked_by_name: string
  marked_at: string
  edited_by_name: string | null
  edited_at: string | null
  rows: AttRow[]
}

export interface PlanComponent {
  kind: 'basic' | 'work'
  code: string
  name: string
  rate: number
}

export interface PlanInfo {
  id: number
  name: string
  components: PlanComponent[]
}

export interface BillRef {
  id: string
  entry_no: number
  status: string
}

/** One road-day, as get_attendance returns it. */
export interface DayInfo {
  date: string
  deadline: string
  future: boolean
  editable: boolean
  bill: BillRef | null
}

export interface AttendanceDay extends DayInfo {
  road_code: string
  road_name: string
  today: string
  sheet: Sheet | null
  labourers: { id: string; full_name: string }[]
  plan: PlanInfo | null
  /** Labourers already paid in a typed (manual) entry on this day: they can't be marked present. */
  in_entries?: { labourer_id: string; entry_no: number; entry_type: string; entry_id: string }[]
}

export interface WeekDay extends DayInfo {
  marked: boolean
  present: number
  labourers: number
  work: Record<string, number>
  extras_total: number
  amount: number
  marked_by_name: string | null
  edited_by_name: string | null
  edited_at: string | null
}

export interface AttendanceWeek {
  road_code: string
  road_name: string
  today: string
  week_start: string
  week_end: string
  current_week_end: string
  days: WeekDay[]
  marked_days: number
  unbilled_days: number
  earned: number
  unbilled_amount: number
  plan: PlanInfo | null
  bills: { id: string; entry_no: number; status: string; period_start: string; period_end: string; total_net: number }[]
  billing: { period_start: string | null; period_end: string | null; marked_days: number; can_bill: boolean; reason: string | null }
  older_unbilled: { week_end: string; days: number }[]
}

export interface AttendanceHome {
  today: string
  week_start: string
  week_end: string
  roads: { code: string; name: string; today_marked: boolean; marked_days: number; unbilled_days: number }[]
}

export interface PreviewLabourer {
  labourer_id: string
  full_name: string
  active: boolean
  dates: string[]
  work: Record<string, number>
  extras: (Extra & { date: string })[]
  line: {
    plan_id: number | null
    plan_overridden: boolean
    deduction: number
    added_day: string | null
    work: Record<string, number>
    rejected: boolean
    reject_reason: string | null
  } | null
}

export interface BillPreview {
  road_code: string
  road_name: string
  week_end: string
  week_start: string
  today: string
  period_start: string | null
  period_end: string | null
  default_plan_id: number | null
  earlier_bills: { entry_no: number; status: string; period_start: string; period_end: string }[]
  unmarked_days: string[]
  labourers: PreviewLabourer[]
  entry: { id: string; entry_no: number; status: string; version: number; plan_id: number | null; submitted_by: string } | null
  me: string
}

/** What the phone sends for one labourer when billing; the server builds the rest from the attendance. */
export interface BillLineInput {
  labourer_id: string
  plan_id?: number | null
  deduction?: number
  added_day?: string | null
  added_work?: Record<string, boolean>
  exclude?: boolean
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  // Generated types cover these functions; the JSON results are typed here.
  const { data, error } = await (supabase.rpc as unknown as (
    n: string,
    a: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: Error | null }>)(name, args)
  if (error) throw error
  return data as T
}

export const attendanceHome = () => rpc<AttendanceHome>('attendance_home', {})

export const getAttendance = (road: string, date?: string) =>
  rpc<AttendanceDay>('get_attendance', { p_road: road, ...(date ? { p_date: date } : {}) })

export const saveAttendance = (road: string, date: string, rows: AttRow[], version: number | null) =>
  rpc<Sheet>('save_attendance', {
    p_road: road,
    p_date: date,
    p_rows: rows.map((r) => ({
      labourer_id: r.labourer_id,
      present: r.present,
      work: r.present ? r.work : {},
      extras: r.present ? r.extras : [],
    })) as unknown as Json,
    ...(version ? { p_version: version } : {}),
  })

export const attendanceWeek = (road: string, weekEnd?: string) =>
  rpc<AttendanceWeek>('attendance_week', { p_road: road, ...(weekEnd ? { p_week_end: weekEnd } : {}) })

export const billPreview = (road: string, weekEnd: string, entry?: string) =>
  rpc<BillPreview>('attendance_bill_preview', { p_road: road, p_week_end: weekEnd, ...(entry ? { p_entry: entry } : {}) })

export interface BillInput {
  road_code?: string
  week_ending?: string
  plan_id: number | null
  lines: BillLineInput[]
  resubmission_of?: string
}

export const createBill = (p: BillInput) => rpc<string>('create_attendance_bill', { p: p as unknown as Json })

/** Change a pending bill (lines are rebuilt from the attendance by the server). */
export const updateBill = (id: string, version: number, p: BillInput) =>
  rpc<number>('update_statement', { p_id: id, p_version: version, p: p as unknown as Json })

// ------------------------------------------------------------------ history (More → Attendance)
export interface HistoryRow {
  road_code: string
  date: string
  labourer_id: string
  labourer_name: string
  present: boolean
  work: Record<string, boolean>
  extras_total: number
  bill_no: number | null
  bill_status: string | null
}

export const attendanceHistory = (road: string | null, from: string, to: string, labourer?: string | null) =>
  rpc<{ from: string; to: string; rows: HistoryRow[] }>('attendance_history', {
    p_road: road,
    p_from: from,
    p_to: to,
    ...(labourer ? { p_labourer: labourer } : {}),
  })
