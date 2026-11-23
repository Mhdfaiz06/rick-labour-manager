// Live wage PREVIEW. Mirrors the database function line_compute() exactly;
// the database recomputes everything on submit and is the source of truth.
//
// Pay = basic rate × days present + Σ (work rate × work days) − deduction.
// Each work type's days can't be more than the days present.
import type { PlanSnapshot } from './plans'

export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
export type DayKey = (typeof DAY_KEYS)[number]
export type Days = Record<DayKey, boolean>
/** Days per work code, e.g. { GC: 2, WD: 1 }. */
export type Work = Record<string, number>

export const MAX_LABOURERS = 10

export interface LineInput {
  days: Days
  work: Work
  deduction: number
}

export interface BreakdownItem {
  kind: 'basic' | 'work'
  code: string
  name: string
  qty: number
  rate: number
  amount: number
}

export interface LineResult {
  days: number
  basic: number
  /** Everything above the basic wage (all work types). */
  allowance: number
  gross: number
  net: number
  breakdown: BreakdownItem[]
}

export interface Totals {
  labourers: number
  days: number
  basic: number
  allowance: number
  deduction: number
  net: number
}

export function emptyDays(): Days {
  return { mon: false, tue: false, wed: false, thu: false, fri: false, sat: false }
}

export function allDays(): Days {
  return { mon: true, tue: true, wed: true, thu: true, fri: true, sat: true }
}

export function countDays(d: Days): number {
  return DAY_KEYS.reduce((n, k) => n + (d[k] ? 1 : 0), 0)
}

/** Only the work types that are in the plan, and only non-zero days (what is sent). */
export function cleanWork(work: Work, plan: PlanSnapshot): Work {
  const out: Work = {}
  for (const c of plan.components) {
    if (c.kind === 'work' && (work[c.code] ?? 0) !== 0) out[c.code] = work[c.code]
  }
  return out
}

export function computeLine(line: LineInput, plan: PlanSnapshot): LineResult {
  const days = countDays(line.days)
  const breakdown: BreakdownItem[] = []
  let basic = 0
  let allowance = 0
  for (const c of plan.components) {
    if (c.kind === 'basic') {
      basic = days * c.rate
      breakdown.push({ kind: 'basic', code: c.code, name: c.name, qty: days, rate: c.rate, amount: basic })
    } else {
      const qty = line.work[c.code] ?? 0
      if (qty > 0) {
        allowance += qty * c.rate
        breakdown.push({ kind: 'work', code: c.code, name: c.name, qty, rate: c.rate, amount: qty * c.rate })
      }
    }
  }
  const gross = basic + allowance
  return { days, basic, allowance, gross, net: gross - line.deduction, breakdown }
}

export function computeTotals(lines: { line: LineInput; plan: PlanSnapshot }[]): Totals {
  const t: Totals = { labourers: lines.length, days: 0, basic: 0, allowance: 0, deduction: 0, net: 0 }
  for (const { line, plan } of lines) {
    const r = computeLine(line, plan)
    t.days += r.days
    t.basic += r.basic
    t.allowance += r.allowance
    t.deduction += line.deduction
    t.net += r.net
  }
  return t
}

/** Plain-English problems with one line, matching the database rules. */
export function lineProblems(name: string, line: LineInput, plan: PlanSnapshot): string[] {
  const r = computeLine(line, plan)
  const out: string[] = []
  if (r.days === 0) out.push(`${name}: tick at least one day, or remove them.`)
  for (const c of plan.components) {
    if (c.kind !== 'work') continue
    const qty = line.work[c.code] ?? 0
    if (!Number.isInteger(qty) || qty < 0) {
      out.push(`${name}: ${c.name.toLowerCase()} days must be 0 or more.`)
    } else if (qty > r.days) {
      out.push(`${name}: ${c.name.toLowerCase()} days (${qty}) can't be more than attendance days (${r.days}).`)
    }
  }
  if (!Number.isInteger(line.deduction) || line.deduction < 0) {
    out.push(`${name}: deduction must be a whole number of rupees.`)
  } else if (line.deduction > r.gross) {
    out.push(`${name}: deduction (₹${line.deduction}) can't be more than their earnings (₹${r.gross}).`)
  }
  return out
}
