import { AlertTriangle } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Banner } from '../../components/ui/Banner'
import { computeLine, computeTotals, type Rates } from '../../lib/wages'
import { formatRupees } from '../../lib/money'
import { formatDate } from '../../lib/dates'
import { S } from '../../lib/strings'
import type { Draft } from './draft'
import { TotalsCard } from './TotalsCard'

interface Props {
  draft: Draft
  roadLabel: string
  rates: Rates | null
  problems: string[]
  sendError: string | null
}

export function StepReview({ draft, roadLabel, rates, problems, sendError }: Props) {
  const totals = rates ? computeTotals(draft.lines, rates) : null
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
          <dt className="text-muted">{S.statements.weekEnding}</dt>
          <dd className="font-medium">{draft.week ? formatDate(draft.week) : '—'}</dd>
          <dt className="text-muted">{S.entry.section}</dt>
          <dd className="font-medium break-words">{draft.section || '—'}</dd>
        </dl>
      </Card>

      <Card title={S.entry.review} padded={false}>
        <div className="overflow-x-auto">
          <table className="tabular w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted">
                <th scope="col" className="py-2 pr-1 pl-3 font-medium">{S.statements.labourer}</th>
                <th scope="col" className="px-1 py-2 text-right font-medium">{S.statements.daysShort}</th>
                <th scope="col" className="px-1 py-2 text-right font-medium">{S.statements.grassShort}</th>
                <th scope="col" className="px-1 py-2 text-right font-medium">{S.statements.deductionShort}</th>
                <th scope="col" className="py-2 pr-3 pl-1 text-right font-medium">{S.statements.netShort}</th>
              </tr>
            </thead>
            <tbody>
              {draft.lines.map((l) => {
                const r = rates ? computeLine(l, rates) : null
                return (
                  <tr key={l.labourer_id} className="border-b border-border last:border-0">
                    <th scope="row" className="max-w-[7.5rem] truncate py-2 pr-1 pl-3 text-left font-medium">{l.name}</th>
                    <td className="px-1 py-2 text-right">{r?.days ?? '—'}</td>
                    <td className="px-1 py-2 text-right">{l.grass_days}</td>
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
      {rates && (
        <p className="text-sm text-muted">{S.entry.rates(formatRupees(rates.basic_rate), formatRupees(rates.grass_rate))}</p>
      )}
    </div>
  )
}
