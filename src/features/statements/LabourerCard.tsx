import { ChevronDown, Undo2, UserX } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { formatRupees } from '../../lib/money'
import { datesBetween, dayName } from '../../lib/dates'
import { dayKeyOf } from '../../lib/wages'
import { asBreakdown, asSnapshot, planSpec, workSummary } from '../../lib/plans'
import { cn } from '../../lib/cn'
import { S } from '../../lib/strings'
import type { StatementLine } from '../../lib/database.types'
import { Collapse } from './Collapse'

interface Props {
  line: StatementLine
  /** The entry's own stored period (its day chips). */
  periodStart: string
  periodEnd: string
  /** Daily entry: "Present" and the work types done, instead of day chips. */
  daily?: boolean
  open: boolean
  onToggle: () => void
  breakdownOpen: boolean
  onToggleBreakdown: () => void
  /** Reason when this labourer is rejected (saved, or chosen by the DGM before approving). */
  rejection: string | null
  /** The DGM is reviewing: show Reject labourer / Undo. */
  onReject?: () => void
  onUndo?: () => void
}

/** One labourer: summary always visible; tap to see plan, breakdown and actions. */
export function LabourerCard({
  line: l,
  periodStart,
  periodEnd,
  daily = false,
  open,
  onToggle,
  breakdownOpen,
  onToggleBreakdown,
  rejection,
  onReject,
  onUndo,
}: Props) {
  const dates = datesBetween(periodStart, periodEnd)
  const plan = asSnapshot(l.plan_snapshot)
  const items = asBreakdown(l.breakdown)
  const extras = items.filter((b) => b.kind === 'extra')
  const panelId = `lab-${l.id}`
  const bdId = `bd-${l.id}`
  return (
    <li className={cn(rejection && 'bg-danger/[var(--badge-alpha)]')}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface-2 focus-visible:bg-surface-2"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-semibold">{l.labourer_name}</span>
            <span className={cn('tabular font-bold', rejection && 'text-danger line-through')}>{formatRupees(l.net)}</span>
          </div>
          {l.extra > 0 && (
            <span className="extra-pulse mt-1 inline-flex items-center rounded-full bg-extra px-2.5 py-0.5 text-xs font-bold text-extra-fg">
              {S.extra.pill(formatRupees(l.extra))}
            </span>
          )}
          {rejection && (
            <p className="mt-0.5 text-sm font-semibold break-words text-danger">
              <UserX className="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
              {S.statements.rejectedBy(rejection)}
            </p>
          )}
          {l.plan_overridden && (
            <Badge tone="primary" className="mt-0.5 max-w-full truncate">
              {S.entry.ownPlan}: {plan?.name}
            </Badge>
          )}
          {daily ? (
            <p className="mt-1 text-sm">
              <span className="font-semibold text-accent">
                {S.entry.present} · {dayName(periodStart)} {Number(periodStart.slice(8))}
              </span>
              {items.filter((b) => b.kind === 'work').map((b) => (
                <span key={b.name} className="ml-2 inline-flex rounded bg-surface-2 px-1.5 text-xs font-semibold">
                  ✓ {b.name}
                </span>
              ))}
            </p>
          ) : (
          <p className="mt-1 flex flex-wrap gap-1">
            <span className="sr-only">
              {S.statements.daysPresent}: {dates.flatMap((d) => (l[dayKeyOf(d)] ? [dayName(d)] : [])).join(', ') || 'none'}
            </span>
            {dates.map((d) => (
              <span
                key={d}
                aria-hidden="true"
                className={`rounded px-1.5 text-xs font-semibold ${
                  d === l.added_day
                    ? 'bg-extra text-extra-fg ring-1 ring-extra-fg/40'
                    : l[dayKeyOf(d)]
                      ? 'bg-primary text-primary-fg'
                      : 'bg-surface-2 text-muted line-through'
                }`}
              >
                {dayName(d)}
                {d === l.added_day && ' +1'}
              </span>
            ))}
          </p>
          )}
          {!daily && l.added_day && (
            <p className="mt-1 text-sm font-semibold text-warning">{S.att.addedAtBilling(`${dayName(l.added_day)} ${Number(l.added_day.slice(8))}`)}</p>
          )}
          <p className="tabular mt-1 text-sm text-muted">
            {[daily ? '' : S.entry.days(l.days ?? 0), daily ? '' : workSummary(l.breakdown), `${S.statements.deductionShort} ${formatRupees(l.deduction)}`]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <ChevronDown
          className={cn(
            'mt-1 size-5 shrink-0 text-muted transition-transform duration-300 motion-reduce:transition-none',
            open && 'rotate-180',
          )}
          aria-hidden="true"
        />
      </button>

      <Collapse open={open} id={panelId}>
        <div className="flex flex-col gap-3 px-4 pb-4">
          {extras.length > 0 && (
            <section aria-label={S.extra.section} className="rounded-lg border-2 border-extra bg-extra-soft p-3 text-sm">
              <h3 className="font-semibold">{S.extra.section}</h3>
              <ul className="mt-2 flex flex-col gap-2">
                {extras.map((x, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="rounded bg-extra px-1.5 py-0.5 text-[0.7rem] font-bold text-extra-fg">{S.extra.badge}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold break-words">{x.name}</p>
                      <p className="break-words text-muted">
                        {x.description}
                        {x.qty !== null && x.qty !== undefined && ` · ${S.extra.qtyShort(x.qty)}`}
                      </p>
                    </div>
                    <span className="tabular font-bold">{formatRupees(x.amount)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="rounded-lg bg-surface-2 p-3 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-muted">{S.entry.planUsed}:</span>
              <span className="font-semibold">{plan?.name ?? '—'}</span>
              {l.plan_overridden && <Badge tone="primary">{S.statements.differsFromEntry}</Badge>}
            </p>
            {plan && <p className="mt-1 text-xs text-muted">{planSpec(plan)} · {S.entry.perDayNote}</p>}
          </div>

          {(onReject || onUndo) &&
            (rejection ? (
              <Button variant="secondary" icon={<Undo2 className="size-4" aria-hidden="true" />} onClick={onUndo}>
                {S.statements.undoReject}
              </Button>
            ) : (
              <Button
                variant="secondary"
                className="border-danger text-danger"
                icon={<UserX className="size-4" aria-hidden="true" />}
                onClick={onReject}
              >
                {S.statements.rejectLabourer}
              </Button>
            ))}

          <div className="rounded-lg border border-border">
            <button
              type="button"
              aria-expanded={breakdownOpen}
              aria-controls={bdId}
              onClick={onToggleBreakdown}
              className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-sm font-semibold"
            >
              {S.statements.breakdown}
              <ChevronDown
                className={cn('size-4 transition-transform duration-300 motion-reduce:transition-none', breakdownOpen && 'rotate-180')}
                aria-hidden="true"
              />
            </button>
            <Collapse open={breakdownOpen} id={bdId}>
              <table className="tabular w-full text-sm">
                <tbody>
                  {items.map((b, i) => (
                    <tr key={i} className={cn('border-t border-border', b.kind === 'extra' && 'bg-extra-soft')}>
                      <th scope="row" className="px-3 py-1.5 text-left font-normal">
                        {b.kind === 'extra' && (
                          <span className="mr-1 rounded bg-extra px-1 text-[0.65rem] font-bold text-extra-fg">{S.extra.badge}</span>
                        )}
                        {b.name} {b.code && <span className="text-muted">({b.code})</span>}
                      </th>
                      <td className="px-2 py-1.5 text-right text-muted whitespace-nowrap">
                        {b.kind === 'extra'
                          ? b.qty !== null && b.qty !== undefined
                            ? S.extra.qtyShort(b.qty)
                            : ''
                          : `${b.qty ?? '–'} × ${formatRupees(b.rate ?? 0)}`}
                      </td>
                      <td className="px-3 py-1.5 text-right whitespace-nowrap">{formatRupees(b.amount)}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-border">
                    <th scope="row" className="px-3 py-1.5 text-left font-normal">{S.entry.deduction}</th>
                    <td />
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">− {formatRupees(l.deduction)}</td>
                  </tr>
                  <tr className="border-t border-border font-bold">
                    <th scope="row" className="px-3 py-1.5 text-left">{S.statements.total}</th>
                    <td />
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">{formatRupees(l.net)}</td>
                  </tr>
                </tbody>
              </table>
            </Collapse>
          </div>
        </div>
      </Collapse>
    </li>
  )
}
