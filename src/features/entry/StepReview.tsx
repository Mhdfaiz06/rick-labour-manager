import { AlertTriangle } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Banner } from '../../components/ui/Banner'
import { Badge } from '../../components/ui/Badge'
import { computeLine, computeTotals } from '../../lib/wages'
import { planSpec, type WagePlan } from '../../lib/plans'
import { formatRupees } from '../../lib/money'
import { dayName, formatDate } from '../../lib/dates'
import { S } from '../../lib/strings'
import type { Draft } from './draft'
import { isOverridden, linePlan } from './planChoice'
import { TotalsCard } from './TotalsCard'

interface Props {
  draft: Draft
  roadLabel: string
  /** Daily entry: show the date (not the week) and no Days column. */
  daily?: boolean
  plans: WagePlan[]
  plan: WagePlan | null
  problems: string[]
  sendError: string | null
}

export function StepReview({ draft, roadLabel, daily = false, plans, plan, problems, sendError }: Props) {
  const rows = draft.lines.map((l) => ({ l, plan: linePlan(l, plan, plans), own: isOverridden(l, plan) }))
  const ready = rows.every((r) => r.plan)
  const totals = ready ? computeTotals(rows.map((r) => ({ line: r.l, plan: r.plan as WagePlan }))) : null
  return (
    <div className="flex flex-col gap-4">
      {problems.length > 0 && (
        <Banner icon={AlertTriangle} tone="danger">
          <p className="font-semibold">{S.entry.fixThese}</p>
          <ul className="mt-1 list-disc pl-5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Banner>
      )}
      {sendError && (
        <Banner icon={AlertTriangle} tone="danger">
          {sendError}
        </Banner>
      )}

      <Card>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">{S.entry.road}</dt>
          <dd className="font-medium">{roadLabel}</dd>
          <dt className="text-muted">{daily ? S.entry.date : S.statements.weekEnding}</dt>
          <dd className="font-medium">
            {draft.week ? (daily ? `${dayName(draft.week)} ${formatDate(draft.week)}` : formatDate(draft.week)) : '—'}
          </dd>
          <dt className="text-muted">{S.entry.section}</dt>
          <dd className="font-medium break-words">{draft.section || '—'}</dd>
          <dt className="text-muted">{S.entry.planUsed}</dt>
          <dd>
            <span className="font-medium">{plan?.name ?? '—'}</span>
            {plan && <span className="block text-xs text-muted">{planSpec(plan)}</span>}
          </dd>
        </dl>
      </Card>

      <Card title={S.entry.review} padded={false}>
        <div className="overflow-x-auto">
          <table className="tabular w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted">
                <th scope="col" className="py-2 pr-1 pl-3 font-medium">{S.statements.labourer}</th>
                {!daily && <th scope="col" className="px-1 py-2 text-right font-medium">{S.statements.daysShort}</th>}
                <th scope="col" className="px-1 py-2 text-left font-medium">{S.statements.workShort}</th>
                <th scope="col" className="px-1 py-2 text-right font-medium">{S.statements.deductionShort}</th>
                <th scope="col" className="py-2 pr-3 pl-1 text-right font-medium">{S.statements.netShort}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ l, plan: p, own }) => {
                const r = p ? computeLine(l, p) : null
                const work = r?.breakdown.flatMap((b) => (b.kind === 'work' ? [`${b.code} ${b.qty}`] : [])) ?? []
                return (
                  <tr key={l.labourer_id} className="border-b border-border align-top last:border-0">
                    <th scope="row" className="max-w-[8rem] py-2 pr-1 pl-3 text-left font-medium">
                      <span className="block truncate">{l.name}</span>
                      {own && p && (
                        <Badge tone="primary" className="mt-0.5 max-w-full truncate">
                          {p.name}
                        </Badge>
                      )}
                      {r && r.extra > 0 && (
                        <span className="mt-0.5 block w-fit rounded bg-extra px-1.5 text-[0.7rem] font-bold text-extra-fg">
                          {S.extra.pill(formatRupees(r.extra))}
                        </span>
                      )}
                    </th>
                    {!daily && <td className="px-1 py-2 text-right">{r?.days ?? '—'}</td>}
                    <td className="px-1 py-2 text-left text-xs">{work.join(' · ') || '—'}</td>
                    <td className="px-1 py-2 text-right">{l.deduction ? formatRupees(l.deduction) : '—'}</td>
                    <td className="py-2 pr-3 pl-1 text-right font-semibold whitespace-nowrap">{r ? formatRupees(r.net) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {totals && <TotalsCard totals={totals} />}
      <p className="text-sm text-muted">{S.entry.perDayNote}</p>
    </div>
  )
}
