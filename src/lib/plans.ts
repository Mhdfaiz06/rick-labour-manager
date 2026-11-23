// Wage plans: a basic wage (BW) plus work types (GC, …), each with a rate per day.
// Entries store a copy (snapshot) of the plan they used; wages are always worked out
// from that copy, so later edits to a plan never change entries already sent.
import { formatRupees, parseRupees } from './money'
import { S } from './strings'

export interface PlanComponent {
  kind: 'basic' | 'work'
  code: string
  name: string
  rate: number
}

/** The copy of a plan kept with an entry / labourer line (same shape as the DB's plan_snapshot()). */
export interface PlanSnapshot {
  id: number | null
  version: number
  name: string
  description: string | null
  components: PlanComponent[]
}

/** A plan as listed by list_wage_plans(). */
export interface WagePlan extends PlanSnapshot {
  id: number
  custom_name: string | null
  auto_name: string
  active: boolean
  is_default: boolean
  updated_at: string
  /** DGM only: some entry uses this plan (then it can't be deleted). */
  used: boolean | null
  /** DGM only: how many entries use it. */
  used_count?: number | null
}

export const MAX_COMPONENTS = 12

/** "BW:850; GC:150" – the name a plan gets when none is typed. */
export function autoName(components: PlanComponent[]): string {
  const sorted = [...components.filter((c) => c.kind === 'basic'), ...components.filter((c) => c.kind !== 'basic')]
  return sorted.map((c) => `${c.code}:${c.rate}`).join('; ')
}

export function basicOf(plan: Pick<PlanSnapshot, 'components'>): PlanComponent | undefined {
  return plan.components.find((c) => c.kind === 'basic')
}

export function workOf(plan: Pick<PlanSnapshot, 'components'>): PlanComponent[] {
  return plan.components.filter((c) => c.kind === 'work')
}

/** "Basic wage ₹850 · Grass cutting ₹150" (rates per day). */
export function planSpec(plan: Pick<PlanSnapshot, 'components'>): string {
  return plan.components.map((c) => `${c.name} ${formatRupees(c.rate)}`).join(' · ')
}

/** Suggested short code from a work name: first letters of each word, e.g. "Drain cleaning" → "DC". */
export function suggestCode(name: string, taken: string[] = []): string {
  const words = name
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  let base = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] ?? '').slice(0, 2)
  base = base.replace(/^[0-9]+/, '').slice(0, 6)
  if (!base) base = 'W'
  if (!taken.includes(base)) return base
  for (let i = 2; i < 100; i++) {
    const c = `${base.slice(0, 5)}${i}`
    if (!taken.includes(c)) return c
  }
  return base
}

export const CODE_RE = /^[A-Z][A-Z0-9]{0,5}$/

/** Read a stored plan copy (statements.plan_snapshot / statement_lines.plan_snapshot). */
export function asSnapshot(j: unknown): PlanSnapshot | null {
  const o = j as PlanSnapshot | null
  return o && typeof o === 'object' && Array.isArray(o.components) ? o : null
}

export interface StoredBreakdownItem {
  kind: 'basic' | 'work' | 'extra'
  code?: string
  name: string
  description?: string
  qty: number | null
  rate?: number
  amount: number
}

/** Read a stored wage breakdown (statement_lines.breakdown). */
export function asBreakdown(j: unknown): StoredBreakdownItem[] {
  return Array.isArray(j) ? (j as StoredBreakdownItem[]) : []
}

/** "GC 2 · WD 1" – work days of one labourer. */
export function workSummary(j: unknown): string {
  return asBreakdown(j)
    .filter((b) => b.kind === 'work')
    .map((b) => `${b.code} ${b.qty}`)
    .join(' · ')
}

/** True when any plan copied into an entry has been edited since (its version went up). */
export function planChangedSince(copies: (PlanSnapshot | null)[], current: WagePlan[]): boolean {
  return copies.some((c) => {
    if (!c || c.id === null) return false
    const now = current.find((p) => p.id === c.id)
    return !!now && now.version > c.version
  })
}

/** Plain-English problem with a plan's work types as typed in the form, or null. Mirrors the database checks. */
export function componentsProblem(rows: { kind: 'basic' | 'work'; name: string; code: string; rate: string }[]): string | null {
  if (rows.length > MAX_COMPONENTS) return S.plans.tooMany
  if (rows.filter((r) => r.kind === 'basic').length !== 1) return S.plans.basicRequired
  const seen = new Set<string>()
  for (const r of rows) {
    const name = r.name.trim()
    if (name.length < 1 || name.length > 40) return S.plans.needName
    if (!CODE_RE.test(r.code)) return S.plans.badCode(name)
    if (seen.has(r.code)) return S.plans.dupCode(r.code)
    seen.add(r.code)
    const rate = parseRupees(r.rate)
    if (r.kind === 'basic' && (!rate || rate <= 0)) return S.plans.basicRequired
    if (rate === null || rate > 100000 || r.rate.trim() === '') return S.plans.badRate(name)
  }
  return null
}

/** Label for a plan in a drop-down: name + rates, e.g. "Monsoon (BW 900 · GC 350)". */
export function planOptionLabel(p: PlanSnapshot): string {
  const rates = p.components.map((c) => `${c.code} ${c.rate}`).join(' · ')
  return p.name === autoName(p.components) ? p.name : `${p.name} (${rates})`
}
