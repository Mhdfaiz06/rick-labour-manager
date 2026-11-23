import { Card } from '../../components/ui/Card'
import { formatNumber, formatRupees } from '../../lib/money'
import { S } from '../../lib/strings'
import type { Totals } from '../../lib/wages'

/** Totals summary; used on the review step and on statement detail. */
export function TotalsCard({ totals, title = S.entry.summary }: { totals: Totals; title?: string }) {
  const row = (label: string, value: string, strong = false) => (
    <div className="flex items-baseline justify-between gap-2 py-1.5">
      <dt className={strong ? 'font-semibold' : 'text-muted'}>{label}</dt>
      <dd className={strong ? 'tabular text-2xl font-bold text-accent' : 'tabular font-medium'}>{value}</dd>
    </div>
  )
  return (
    <Card title={title}>
      <dl className="divide-y divide-border">
        {row(S.entry.labourersCount, formatNumber(totals.labourers))}
        {row(S.entry.totalDays, formatNumber(totals.days))}
        {row(S.entry.basic, formatRupees(totals.basic))}
        {row(S.entry.allowance, formatRupees(totals.allowance))}
        {totals.extra > 0 && row(S.extra.total, formatRupees(totals.extra))}
        {row(S.entry.deductions, `− ${formatRupees(totals.deduction)}`)}
        {row(S.entry.netPayable, formatRupees(totals.net), true)}
      </dl>
    </Card>
  )
}
