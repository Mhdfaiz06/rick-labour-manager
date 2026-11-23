// Which wage plan applies to the entry and to each labourer in a draft.
import type { WagePlan } from '../../lib/plans'
import type { Draft, DraftLine } from './draft'

/** The entry's plan: the chosen one, or the default when none is chosen. null = not available. */
export function entryPlan(d: Pick<Draft, 'planId'>, plans: WagePlan[]): WagePlan | null {
  if (d.planId === null) return plans.find((p) => p.is_default && p.active) ?? null
  return plans.find((p) => p.id === d.planId && p.active) ?? null
}

/** A labourer's plan: their own (override) or the entry's. null = not available. */
export function linePlan(l: Pick<DraftLine, 'planId'>, entry: WagePlan | null, plans: WagePlan[]): WagePlan | null {
  if (l.planId === null || l.planId === entry?.id) return entry
  return plans.find((p) => p.id === l.planId && p.active) ?? null
}

export function isOverridden(l: Pick<DraftLine, 'planId'>, entry: WagePlan | null): boolean {
  return l.planId !== null && l.planId !== entry?.id
}
