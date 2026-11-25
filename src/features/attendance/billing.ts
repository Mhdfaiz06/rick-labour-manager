// Billing from attendance, on the phone: the same lines the server builds (att_build_lines), so the
// preview matches what the DGM will see. The server rebuilds and checks everything again.
import { workOf, type PlanSnapshot } from '../../lib/plans'
import { datesBetween } from '../../lib/dates'
import { dayKeyOf, emptyDays, type Extra, type LineInput } from '../../lib/wages'

/** One labourer's attendance in the billing period. */
export interface BillAttendance {
  dates: string[]
  /** Days per work type from the attendance, e.g. { GC: 2 }. */
  work: Record<string, number>
  extras: { name: string; description: string; amount: number; date?: string }[]
}

/** What the supervisor chooses for one labourer. */
export interface BillChoice {
  addedDay: string | null
  /** Work types done on the added day. */
  addedWork: Record<string, boolean>
  deduction: number
  /** Another plan for this labourer (null = the bill's plan). */
  planId: number | null
  /** Left out (only when resending a rejected bill). */
  exclude: boolean
}

export const emptyChoice = (): BillChoice => ({ addedDay: null, addedWork: {}, deduction: 0, planId: null, exclude: false })

/** Extra work, one item per name (as the server merges it). */
export function mergeExtras(extras: BillAttendance['extras']): Extra[] {
  const byName = new Map<string, Extra>()
  for (const e of extras) {
    const x = byName.get(e.name)
    if (x) x.amount += e.amount
    else byName.set(e.name, { name: e.name, description: e.description, qty: null, amount: e.amount })
  }
  return [...byName.values()]
}

/** The weekly-entry line for one labourer: attendance days + the added day, work types the plan pays. */
export function billLine(att: BillAttendance, choice: BillChoice, plan: PlanSnapshot): LineInput {
  const days = emptyDays()
  for (const d of [...att.dates, ...(choice.addedDay ? [choice.addedDay] : [])]) days[dayKeyOf(d)] = true
  const work: Record<string, number> = {}
  for (const c of workOf(plan)) {
    const n = (att.work[c.code] ?? 0) + (choice.addedDay && choice.addedWork[c.code] ? 1 : 0)
    if (n > 0) work[c.code] = n
  }
  return { days, work, extras: mergeExtras(att.extras), deduction: choice.deduction }
}

/** Work types from the attendance that the chosen plan doesn't pay (shown as "not paid in this plan"). */
export function unpaidWork(att: BillAttendance, plan: PlanSnapshot): string[] {
  const paid = new Set(workOf(plan).map((c) => c.code))
  return Object.keys(att.work).filter((k) => att.work[k] > 0 && !paid.has(k))
}

/** Can this day be added at billing? Inside the period, not in the future, not already present. */
export function canAdd(day: string, att: BillAttendance, period: { start: string; end: string }, today: string): boolean {
  return day >= period.start && day <= period.end && day <= today && !att.dates.includes(day)
}

export type DayState = 'present' | 'added' | 'addable' | 'off' | 'outside'

/** The week's days, each with what it is for this labourer on the billing screen. */
export function dayStates(
  week: { start: string; end: string },
  period: { start: string; end: string },
  att: BillAttendance,
  addedDay: string | null,
  today: string,
): { date: string; state: DayState }[] {
  return datesBetween(week.start, week.end).map((date) => ({
    date,
    state:
      date < period.start || date > period.end
        ? 'outside'
        : att.dates.includes(date)
          ? 'present'
          : date === addedDay
            ? 'added'
            : !addedDay && canAdd(date, att, period, today)
              ? 'addable'
              : 'off',
  }))
}
