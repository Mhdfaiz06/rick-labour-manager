// Client-side checks for a draft, in plain English. The database enforces the same
// rules again on submit; these exist so the supervisor sees problems before sending.
import { addDays, isValidDate, type Period } from '../../lib/dates'
import { lineProblems, MAX_LABOURERS } from '../../lib/wages'
import type { WagePlan } from '../../lib/plans'
import { S } from '../../lib/strings'
import type { Draft } from './draft'
import { entryPlan, linePlan } from './planChoice'

/** `periods`: the weeks the server offers (null while loading – the server checks again on send). */
export function weekSiteProblems(
  d: Draft,
  latestWeek: string,
  plans: WagePlan[] | null = null,
  periods: Period[] | null = null,
  today?: string,
): string[] {
  const out: string[] = []
  if (!d.road) out.push(S.entry.needRoad)
  if (d.type === 'daily') {
    // Today (IST) or the 4 days before; a pending entry being edited may keep its own date.
    const ok = !!d.week && isValidDate(d.week) && (!today || (d.week <= today && d.week >= addDays(today, -4)))
    if (!ok && !(d.editOf && isValidDate(d.week))) out.push(S.entry.needDate)
  } else if (!d.week || !isValidDate(d.week)) out.push(S.entry.needWeek)
  else if (d.week > latestWeek) out.push("You can't enter a week that hasn't started yet.")
  else if (periods && !d.resubmissionOf && !d.editOf && !periods.some((p) => p.end === d.week)) out.push(S.entry.needWeek)
  if (!d.section.trim()) out.push(S.entry.needSection)
  else if (d.section.trim().length > 120) out.push('Section / chainage is too long (120 characters max).')
  if (plans && !entryPlan(d, plans)) out.push(d.planId === null ? S.entry.needPlan : S.entry.planGone)
  return out
}

/** `plans` null = still loading (plan checks are skipped until they arrive). */
export function labourerProblems(d: Draft, plans: WagePlan[] | null): string[] {
  const out: string[] = []
  if (d.lines.length === 0) out.push('Add at least one labourer.')
  if (d.lines.length > MAX_LABOURERS) out.push(S.entry.maxReached)
  const seen = new Set<string>()
  const entry = plans ? entryPlan(d, plans) : null
  for (const l of d.lines) {
    if (seen.has(l.labourer_id)) out.push(`${l.name} is added twice.`)
    seen.add(l.labourer_id)
    if (!plans) continue
    const plan = linePlan(l, entry, plans)
    if (plan) out.push(...lineProblems(l.name, l, plan))
    else if (entry || l.planId !== null) out.push(`${l.name}: ${S.entry.planGone}`)
  }
  return out
}

export function allProblems(
  d: Draft,
  plans: WagePlan[] | null,
  latestWeek: string,
  periods: Period[] | null = null,
  today?: string,
): string[] {
  return [...weekSiteProblems(d, latestWeek, plans, periods, today), ...labourerProblems(d, plans)]
}
