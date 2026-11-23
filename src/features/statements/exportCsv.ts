import { toCsv, downloadCsv } from '../../lib/csv'
import { formatDateTime, todayIST } from '../../lib/dates'
import { DAY_KEYS } from '../../lib/wages'
import { S } from '../../lib/strings'
import type { Road, Statement } from '../../lib/database.types'
import { roadName } from '../common/api'
import { countsForPayroll } from '../../lib/payroll'
import { isDaily } from '../../lib/entryTitle'
import { asBreakdown, asSnapshot, workSummary, type PlanSnapshot } from '../../lib/plans'

/** "Daily" / "Weekly" and the entry's date (daily) or week range (weekly) for CSV. */
const typeOf = (s: Statement) => (isDaily(s) ? 'Daily' : 'Weekly')
const dateOf = (s: Statement) => (isDaily(s) ? s.week_ending : `${s.period_start} to ${s.period_end}`)

/** "BW 850; GC 150" for a CSV cell. */
const planCodes = (p: PlanSnapshot) => p.components.map((c) => `${c.code} ${c.rate}`).join('; ')
import { linesFor, listAllStatements, type StatementFilters } from './api'

/** One row per statement. Returns how many rows were written. */
export async function exportStatements(f: StatementFilters, roads: Road[]): Promise<number> {
  const rows = await listAllStatements(f)
  const noById = new Map(rows.map((s) => [s.id, s.entry_no]))
  const csv = toCsv(
    [
      'Entry no', 'Type', 'Date', 'Week start', 'Week ending', 'Road', 'Section', 'Supervisor', 'Status', 'Labourers', 'Attendance days',
      'Basic wages (Rs)', 'Other work (Rs)', 'Extra work (Rs)', 'Deductions (Rs)', 'Net payable (Rs)', 'Wage plan',
      'Plan rates (Rs/day)', 'Submitted at', 'Reviewed by', 'Reviewed at', 'Note / reason', 'Counts for payroll',
      'Resent from entry no',
    ],
    rows.map((s) => {
      const plan = asSnapshot(s.plan_snapshot)
      return [
        s.entry_no, typeOf(s), dateOf(s), s.period_start, s.week_ending, roadName(roads, s.road_code), s.section, s.supervisor_name, S.status[s.status],
        s.labourer_count, s.total_days, s.total_basic, s.total_allowance, s.total_extra, s.total_deduction, s.total_net,
        plan?.name ?? '', plan ? planCodes(plan) : '', formatDateTime(s.created_at), s.reviewer_name ?? '',
        s.reviewed_at ? formatDateTime(s.reviewed_at) : '', s.review_note ?? '', countsForPayroll(s.status) ? 'Yes' : 'No',
        s.resubmission_of ? (noById.get(s.resubmission_of) ?? '') : '',
      ]
    }),
  )
  downloadCsv(`statements-${todayIST()}.csv`, csv)
  return rows.length
}

/** Not live: rejected, labour-rejected (pays nothing until its revision is approved) and superseded. */
const LEFT_OUT = new Set(['rejected', 'labour_rejected', 'superseded'])

/**
 * One row per labourer per statement (for payroll). Entries that are not paid (rejected,
 * labour-rejected, superseded) are left out – their revision is the one to pay – unless that
 * status is chosen as the filter. So an original and its revision are never both listed.
 * Returns how many rows were written.
 */
export async function exportLabourerLines(f: StatementFilters, roads: Road[]): Promise<number> {
  const statements = (await listAllStatements(f)).filter((s) => f.status === s.status || !LEFT_OUT.has(s.status))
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
      'Line type', 'Entry no', 'Type', 'Date', 'Week start', 'Week ending', 'Road', 'Section', 'Supervisor', 'Status', 'Labourer', 'Mon', 'Tue',
      'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Days', 'Work days', 'Basic (Rs)', 'Other work (Rs)', 'Extra work (Rs)', 'Gross (Rs)',
      'Deduction (Rs)', 'Net (Rs)', 'Wage plan', 'Own plan', 'Plan rates (Rs/day)', 'Labourer rejected', 'Reject reason',
      'Extra work item', 'Extra description', 'Extra quantity', 'Extra amount (Rs)',
    ],
    lines.flatMap((l) => {
      const s = byId.get(l.statement_id)!
      const plan = asSnapshot(l.plan_snapshot)
      const who = [s.entry_no, typeOf(s), dateOf(s), s.period_start, s.week_ending, roadName(roads, s.road_code), s.section, s.supervisor_name, S.status[s.status], l.labourer_name]
      const wages = [
        'Wages', ...who, ...DAY_KEYS.map((k) => (l[k] ? 1 : 0)), l.days, workSummary(l.breakdown), l.basic,
        l.allowance, l.extra, l.gross, l.deduction, l.net, plan?.name ?? '', l.plan_overridden ? 'Yes' : 'No',
        plan ? planCodes(plan) : '', l.rejected ? 'Yes' : 'No', l.reject_reason ?? '', '', '', '', '',
      ]
      // Each extra item on its own, clearly labelled line. Its amount is already inside the Wages line's
      // "Extra work" and "Net", so the money columns are left empty here (no double counting).
      const extras = asBreakdown(l.breakdown)
        .filter((b) => b.kind === 'extra')
        .map((b) => [
          'EXTRA work', ...who, '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
          b.name, b.description ?? '', b.qty ?? '', b.amount,
        ])
      return [wages, ...extras]
    }),
  )
  downloadCsv(`labourer-wages-${todayIST()}.csv`, csv)
  return lines.length
}
