import { toCsv, downloadCsv } from '../../lib/csv'
import { formatDateTime, todayIST } from '../../lib/dates'
import { DAY_KEYS } from '../../lib/wages'
import { S } from '../../lib/strings'
import type { Road } from '../../lib/database.types'
import { roadName } from '../common/api'
import { asSnapshot, workSummary, type PlanSnapshot } from '../../lib/plans'

/** "BW 850; GC 150" for a CSV cell. */
const planCodes = (p: PlanSnapshot) => p.components.map((c) => `${c.code} ${c.rate}`).join('; ')
import { linesFor, listAllStatements, type StatementFilters } from './api'

/** One row per statement. Returns how many rows were written. */
export async function exportStatements(f: StatementFilters, roads: Road[]): Promise<number> {
  const rows = await listAllStatements(f)
  const csv = toCsv(
    [
      'Entry no', 'Week ending', 'Road', 'Section', 'Supervisor', 'Status', 'Labourers', 'Attendance days',
      'Basic wages (Rs)', 'Other work (Rs)', 'Deductions (Rs)', 'Net payable (Rs)', 'Wage plan',
      'Plan rates (Rs/day)', 'Submitted at', 'Reviewed by', 'Reviewed at', 'Note / reason',
    ],
    rows.map((s) => {
      const plan = asSnapshot(s.plan_snapshot)
      return [
        s.entry_no, s.week_ending, roadName(roads, s.road_code), s.section, s.supervisor_name, S.status[s.status],
        s.labourer_count, s.total_days, s.total_basic, s.total_allowance, s.total_deduction, s.total_net,
        plan?.name ?? '', plan ? planCodes(plan) : '', formatDateTime(s.created_at), s.reviewer_name ?? '',
        s.reviewed_at ? formatDateTime(s.reviewed_at) : '', s.review_note ?? '',
      ]
    }),
  )
  downloadCsv(`statements-${todayIST()}.csv`, csv)
  return rows.length
}

/**
 * One row per labourer per statement (for payroll). Rejected statements are left out
 * (their corrected version is the one to pay) unless the Rejected filter is chosen.
 * Returns how many rows were written.
 */
export async function exportLabourerLines(f: StatementFilters, roads: Road[]): Promise<number> {
  const statements = (await listAllStatements(f)).filter((s) => f.status === 'rejected' || s.status !== 'rejected')
  const byId = new Map(statements.map((s) => [s.id, s]))
  const lines = await linesFor(statements.map((s) => s.id))
  lines.sort((a, b) => {
    const sa = byId.get(a.statement_id)!
    const sb = byId.get(b.statement_id)!
    return sa.week_ending === sb.week_ending
      ? sa.road_code.localeCompare(sb.road_code) || a.statement_id.localeCompare(b.statement_id) || a.position - b.position
      : sa.week_ending < sb.week_ending ? 1 : -1
  })
  const csv = toCsv(
    [
      'Entry no', 'Week ending', 'Road', 'Section', 'Supervisor', 'Status', 'Labourer', 'Mon', 'Tue', 'Wed', 'Thu',
      'Fri', 'Sat', 'Days', 'Work days', 'Basic (Rs)', 'Other work (Rs)', 'Gross (Rs)', 'Deduction (Rs)', 'Net (Rs)',
      'Wage plan', 'Own plan', 'Plan rates (Rs/day)',
    ],
    lines.map((l) => {
      const s = byId.get(l.statement_id)!
      const plan = asSnapshot(l.plan_snapshot)
      return [
        s.entry_no, s.week_ending, roadName(roads, s.road_code), s.section, s.supervisor_name, S.status[s.status],
        l.labourer_name, ...DAY_KEYS.map((k) => (l[k] ? 1 : 0)), l.days, workSummary(l.breakdown), l.basic,
        l.allowance, l.gross, l.deduction, l.net, plan?.name ?? '', l.plan_overridden ? 'Yes' : 'No',
        plan ? planCodes(plan) : '',
      ]
    }),
  )
  downloadCsv(`labourer-wages-${todayIST()}.csv`, csv)
  return lines.length
}
