// Client-side checks for a draft, in plain English. The database enforces the same
// rules again on submit; these exist so the supervisor sees problems before sending.
import { isSaturday } from '../../lib/dates'
import { lineProblems, MAX_LABOURERS, type Rates } from '../../lib/wages'
import { S } from '../../lib/strings'
import type { Draft } from './draft'

export function weekSiteProblems(d: Draft, latestWeek: string): string[] {
  const out: string[] = []
  if (!d.road) out.push(S.entry.needRoad)
  if (!d.week || !isSaturday(d.week)) out.push(S.entry.needWeek)
  else if (d.week > latestWeek) out.push("You can't enter a week that hasn't started yet.")
  if (!d.section.trim()) out.push(S.entry.needSection)
  else if (d.section.trim().length > 120) out.push('Section / chainage is too long (120 characters max).')
  return out
}

export function labourerProblems(d: Draft, rates: Rates | null): string[] {
  const out: string[] = []
  if (d.lines.length === 0) out.push('Add at least one labourer.')
  if (d.lines.length > MAX_LABOURERS) out.push(S.entry.maxReached)
  const seen = new Set<string>()
  for (const l of d.lines) {
    if (seen.has(l.labourer_id)) out.push(`${l.name} is added twice.`)
    seen.add(l.labourer_id)
    if (rates) out.push(...lineProblems(l.name, l, rates))
  }
  if (!rates) out.push('No wage rate is set for this week. Please contact the DGM.')
  return out
}

export function allProblems(d: Draft, rates: Rates | null, latestWeek: string): string[] {
  return [...weekSiteProblems(d, latestWeek), ...labourerProblems(d, rates)]
}
