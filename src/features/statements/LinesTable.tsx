import { Card } from '../../components/ui/Card'
import { formatRupees } from '../../lib/money'
import { dayName, weekDates } from '../../lib/dates'
import { DAY_KEYS } from '../../lib/wages'
import { S } from '../../lib/strings'
import type { StatementLine } from '../../lib/database.types'

/** Per-labourer breakdown: cards on phones, a full table from md up. */
export function LinesTable({ lines, week }: { lines: StatementLine[]; week: string }) {
  const dates = weekDates(week)
  return (
    <Card title={`${S.statements.labourers} (${lines.length})`} padded={false}>
      <ul className="divide-y divide-border md:hidden">
        {lines.map((l) => (
          <li key={l.id} className="px-4 py-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold">{l.labourer_name}</span>
              <span className="tabular font-bold">{formatRupees(l.net)}</span>
            </div>
            <p className="mt-1 flex flex-wrap gap-1">
              <span className="sr-only">
                Days present: {DAY_KEYS.flatMap((k, i) => (l[k] ? [dayName(dates[i])] : [])).join(', ') || 'none'}
              </span>
              {DAY_KEYS.map((k, i) => (
                <span
                  key={k}
                  aria-hidden="true"
                  className={`rounded px-1.5 text-xs font-semibold ${l[k] ? 'bg-primary text-primary-fg' : 'bg-surface-2 text-muted line-through'}`}
                >
                  {dayName(dates[i])}
                </span>
              ))}
            </p>
            <p className="tabular mt-1 text-sm text-muted">
              {S.entry.days(l.days ?? 0)} · {S.statements.grassShort} {l.grass_days} · {S.statements.deductionShort} {formatRupees(l.deduction)}
            </p>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <table className="tabular w-full text-sm">
          <thead className="bg-surface-2 text-muted">
            <tr>
              <th scope="col" className="px-4 py-2 text-left font-medium">{S.statements.labourer}</th>
              {dates.map((d) => (
                <th key={d} scope="col" className="px-1 py-2 text-center font-medium">{dayName(d)}</th>
              ))}
              <th scope="col" className="px-2 py-2 text-right font-medium">{S.statements.daysShort}</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">{S.statements.grassShort}</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">{S.statements.basicShort}</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">{S.statements.allowanceShort}</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">{S.statements.deductionShort}</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">{S.statements.netShort}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id} className="border-t border-border">
                <th scope="row" className="px-4 py-2 text-left font-medium">{l.labourer_name}</th>
                {DAY_KEYS.map((k) => (
                  <td key={k} className="px-1 py-2 text-center">
                    {l[k] ? <span aria-label="present">✓</span> : <span className="text-muted" aria-label="absent">–</span>}
                  </td>
                ))}
                <td className="px-2 py-2 text-right">{l.days}</td>
                <td className="px-2 py-2 text-right">{l.grass_days}</td>
                <td className="px-2 py-2 text-right">{formatRupees(l.basic)}</td>
                <td className="px-2 py-2 text-right">{formatRupees(l.allowance)}</td>
                <td className="px-2 py-2 text-right">{formatRupees(l.deduction)}</td>
                <td className="px-4 py-2 text-right font-semibold">{formatRupees(l.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
