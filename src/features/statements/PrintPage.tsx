import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Printer } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { buttonClasses } from '../../components/ui/styles'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { Splash } from '../../components/layout/Guards'
import { useAsync } from '../../hooks/useAsync'
import { datesBetween, dayName, formatDate, formatDateTime } from '../../lib/dates'
import { formatRupees } from '../../lib/money'
import { dayKeyOf } from '../../lib/wages'
import { S } from '../../lib/strings'
import { listRoads, roadName } from '../common/api'
import { asBreakdown, asSnapshot, planSpec, workSummary } from '../../lib/plans'
import { isDaily } from '../../lib/entryTitle'
import { getStatement } from './api'

/** Clean A4 statement for printing / Save as PDF. Always light, no navigation. */
export default function PrintPage() {
  const { id = '' } = useParams()
  const q = useAsync(async () => ({ detail: await getStatement(id), roads: await listRoads() }), [id])

  // Paper is white: force the light theme while this page is open.
  useEffect(() => {
    const root = document.documentElement
    const prev = root.getAttribute('data-theme')
    root.setAttribute('data-theme', 'light')
    return () => {
      if (prev) root.setAttribute('data-theme', prev)
    }
  }, [])

  const s = q.data?.detail?.statement
  useEffect(() => {
    if (s) document.title = `Statement ${s.road_code} ${s.week_ending} – ${s.section}`
  }, [s])

  if (q.status === 'error') return <div className="p-4"><ErrorCard message={q.error} onRetry={q.reload} /></div>
  if (!q.data) return <Splash />
  if (!q.data.detail || !s) return <div className="p-4"><ErrorCard message={S.statements.notFound} /></div>

  const { lines } = q.data.detail
  const dates = datesBetween(s.period_start, s.period_end)
  const keys = dates.map(dayKeyOf)
  const plan = asSnapshot(s.plan_snapshot)
  const th = 'border border-[#999] px-1.5 py-1 font-semibold'
  const td = 'border border-[#999] px-1.5 py-1'

  return (
    <div className="min-h-dvh bg-white text-black">
      <div className="no-print sticky top-0 flex items-center gap-2 border-b border-border bg-surface p-3">
        <Link to={`/statements/${s.id}`} className={buttonClasses('secondary')}>
          <ArrowLeft className="size-5" aria-hidden="true" />
          {S.common.back}
        </Link>
        <Button icon={<Printer className="size-5" aria-hidden="true" />} onClick={() => window.print()}>
          {S.print.printNow}
        </Button>
      </div>

      <main className="mx-auto max-w-[210mm] p-6 text-[11pt] leading-snug print:p-0">
        <header className="mb-4 border-b-2 border-black pb-2">
          <p className="text-[10pt] tracking-wide uppercase">{S.appFullName}</p>
          <h1 className="text-[16pt] font-bold">{isDaily(s) ? S.print.dailyTitle : S.print.title}</h1>
        </header>

        <table className="mb-4 w-full text-[10.5pt]">
          <tbody>
            <tr>
              <td className="w-1/2 py-0.5"><b>{S.statements.road}:</b> {roadName(q.data.roads, s.road_code)}</td>
              <td className="py-0.5">
                {isDaily(s) ? (
                  <><b>{S.entry.date}:</b> {dayName(s.week_ending)} {formatDate(s.week_ending)}</>
                ) : (
                  <><b>{S.statements.weekEnding}:</b> {formatDate(s.week_ending)} ({formatDate(s.period_start)} – {formatDate(s.period_end)})</>
                )}
              </td>
            </tr>
            <tr>
              <td className="py-0.5"><b>{S.statements.section}:</b> {s.section}</td>
              <td className="py-0.5"><b>{S.statements.supervisor}:</b> {s.supervisor_name}</td>
            </tr>
            <tr>
              <td className="py-0.5"><b>{S.statements.status}:</b> {S.status[s.status]}{s.reviewed_at ? ` (${formatDateTime(s.reviewed_at)}${s.reviewer_name ? `, ${s.reviewer_name}` : ''})` : ''}</td>
              <td className="py-0.5"><b>{S.entry.planUsed}:</b> {plan?.name ?? '—'}{plan ? ` (${planSpec(plan)}, per day)` : ''}</td>
            </tr>
            {s.review_note && (
              <tr>
                <td colSpan={2} className="py-0.5"><b>{s.status === 'rejected' ? S.statements.reason : S.statements.note}:</b> {s.review_note}</td>
              </tr>
            )}
          </tbody>
        </table>

        <table className="tabular w-full border-collapse text-[9.5pt]">
          <thead>
            <tr className="bg-[#eee]">
              <th className={th}>#</th>
              <th className={`${th} text-left`}>{S.statements.labourer}</th>
              {dates.map((d) => (
                <th key={d} className={th}>{dayName(d)}<br />{Number(d.slice(8))}</th>
              ))}
              <th className={th}>{S.statements.daysShort}</th>
              <th className={th}>{S.statements.workShort}</th>
              <th className={th}>{S.statements.basicShort}</th>
              <th className={th}>{S.statements.allowanceShort}</th>
              <th className={th}>{S.extra.total}</th>
              <th className={th}>{S.statements.deductionShort}</th>
              <th className={th}>{S.statements.netShort}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => [
              <tr key={l.id} className="break-inside-avoid">
                <td className={`${td} text-center`}>{l.position}</td>
                <td className={td}>
                  {l.labourer_name}
                  {l.plan_overridden && <span className="block text-[8pt]">({S.entry.ownPlan}: {asSnapshot(l.plan_snapshot)?.name})</span>}
                  {l.rejected && <span className="block text-[8pt] font-bold">({S.statements.rejectedBy(l.reject_reason ?? '')})</span>}
                </td>
                {keys.map((k) => (
                  <td key={k} className={`${td} text-center`}>{l[k] ? 'P' : 'A'}</td>
                ))}
                <td className={`${td} text-right`}>{l.days}</td>
                <td className={td}>{workSummary(l.breakdown)}</td>
                <td className={`${td} text-right`}>{formatRupees(l.basic)}</td>
                <td className={`${td} text-right`}>{formatRupees(l.allowance)}</td>
                <td className={`${td} text-right`}>{l.extra ? formatRupees(l.extra) : '–'}</td>
                <td className={`${td} text-right`}>{formatRupees(l.deduction)}</td>
                <td className={`${td} text-right font-semibold`}>{formatRupees(l.net)}</td>
              </tr>,
              // Extra work items as their own clearly labelled lines (already included in Extra and Net above).
              ...asBreakdown(l.breakdown)
                .filter((b) => b.kind === 'extra')
                .map((b, i) => (
                  <tr key={`${l.id}-x${i}`} className="break-inside-avoid">
                    <td className={td} />
                    <td className={`${td} text-[8.5pt]`} colSpan={dates.length + 8}>
                      <b>{S.extra.badge}</b> – {l.labourer_name}: <b>{b.name}</b> – {b.description}
                      {b.qty !== null && b.qty !== undefined ? ` (${S.extra.qtyShort(b.qty)})` : ''}: {formatRupees(b.amount)}
                    </td>
                  </tr>
                )),
            ])}
            <tr className="bg-[#eee] font-bold">
              <td className={td} colSpan={dates.length + 2}>{S.statements.total} ({s.labourer_count} {S.statements.labourers.toLowerCase()})</td>
              <td className={`${td} text-right`}>{s.total_days}</td>
              <td className={td} />
              <td className={`${td} text-right`}>{formatRupees(s.total_basic)}</td>
              <td className={`${td} text-right`}>{formatRupees(s.total_allowance)}</td>
              <td className={`${td} text-right`}>{formatRupees(s.total_extra)}</td>
              <td className={`${td} text-right`}>{formatRupees(s.total_deduction)}</td>
              <td className={`${td} text-right`}>{formatRupees(s.total_net)}</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-1 text-[8.5pt]">P = present, A = absent.</p>

        <p className="mt-4 text-[12pt]">
          <b>{S.entry.netPayable}: {formatRupees(s.total_net)}</b>
        </p>

        <div className="mt-16 grid grid-cols-2 gap-12 break-inside-avoid text-[10pt]">
          {[S.print.preparedBy, S.print.approvedBy].map((label) => (
            <div key={label}>
              <div className="h-12 border-b border-black" />
              <p className="mt-1 font-semibold">{label}</p>
              <p>{S.print.signature}</p>
            </div>
          ))}
        </div>
        <p className="mt-8 text-[8pt] text-[#555]">{S.print.printedOn(formatDateTime(new Date()))}</p>
      </main>
    </div>
  )
}
