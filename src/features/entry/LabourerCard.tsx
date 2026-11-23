import { memo } from 'react'
import { Trash2, UserX } from 'lucide-react'
import { cn } from '../../lib/cn'
import { IconButton } from '../../components/ui/IconButton'
import { ToggleChip } from '../../components/ui/ToggleChip'
import { NumberStepper } from '../../components/ui/NumberStepper'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Badge } from '../../components/ui/Badge'
import { allDays, computeLine, countDays, DAY_KEYS, emptyDays, lineProblems, type DayKey } from '../../lib/wages'
import { planOptionLabel, planSpec, workOf, type WagePlan } from '../../lib/plans'
import { formatRupees, parseRupees } from '../../lib/money'
import { dayName, weekDates } from '../../lib/dates'
import { S } from '../../lib/strings'
import type { DraftLine } from './draft'
import { ExtraWorkEditor } from './ExtraWorkEditor'

interface Props {
  index: number
  line: DraftLine
  week: string
  /** Active plans the supervisor can pick from. */
  plans: WagePlan[]
  /** The entry's plan (null while loading / not available). */
  entryPlan: WagePlan | null
  /** This labourer's plan: their own or the entry's (null = not available). */
  plan: WagePlan | null
  /** Receives an updater so quick successive taps never overwrite each other. */
  onChange: (index: number, update: (line: DraftLine) => DraftLine) => void
  onRemove: (index: number, line: DraftLine) => void
}

function LabourerCardInner({ index, line, week, plans, entryPlan, plan, onChange, onRemove }: Props) {
  const days = countDays(line.days)
  const dates = week ? weekDates(week) : []
  const result = plan ? computeLine(line, plan) : null
  const problems = plan ? lineProblems(line.name, line, plan).filter((p) => !p.includes('tick at least')) : []
  const overridden = line.planId !== null && line.planId !== entryPlan?.id
  const id = `l${index}`

  // Fewer days present: no work type may have more days than that.
  const withDays = (l: DraftLine, next: DraftLine['days']): DraftLine => {
    const n = countDays(next)
    return { ...l, days: next, work: Object.fromEntries(Object.entries(l.work).map(([k, v]) => [k, Math.min(v, n)])) }
  }
  const toggleDay = (k: DayKey) => onChange(index, (l) => withDays(l, { ...l.days, [k]: !l.days[k] }))

  const planOptions = [
    { value: '', label: S.entry.sameAsEntry(entryPlan?.name ?? '—') },
    ...plans.filter((p) => p.id !== entryPlan?.id).map((p) => ({ value: String(p.id), label: planOptionLabel(p) })),
    ...(overridden && !plan ? [{ value: String(line.planId), label: S.entry.planGone }] : []),
  ]

  return (
    <article
      aria-labelledby={`${id}-name`}
      className={cn(
        'rounded-[var(--radius-card)] border bg-surface p-4 shadow-[var(--shadow)]',
        line.rejectReason ? 'border-2 border-danger' : 'border-border',
      )}
    >
      <header className="-mt-2 -mr-2 mb-2 flex items-center gap-2">
        <span className="tabular inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-bold text-muted">
          {index + 1}
        </span>
        <h3 id={`${id}-name`} className="min-w-0 flex-1 truncate font-semibold">
          {line.name}
        </h3>
        {overridden && <Badge tone="primary">{S.entry.ownPlan}</Badge>}
        <IconButton label={`${S.common.remove} ${line.name}`} tone="danger" onClick={() => onRemove(index, line)}>
          <Trash2 className="size-5" aria-hidden="true" />
        </IconButton>
      </header>

      {line.rejectReason && (
        <p className="mb-3 rounded-lg bg-danger/[var(--badge-alpha)] px-3 py-2 text-sm font-semibold text-danger">
          <UserX className="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
          {S.entry.dgmRejected(line.rejectReason)}
        </p>
      )}
      <div role="group" aria-label={`${line.name}: days present`} className="grid grid-cols-6 gap-1.5">
        {DAY_KEYS.map((k, i) => (
          <ToggleChip
            key={k}
            pressed={line.days[k]}
            onToggle={() => toggleDay(k)}
            className="min-w-0 flex-col gap-0 rounded-xl px-0 py-1 leading-tight"
            label={`${dates[i] ? dayName(dates[i]) : k}${dates[i] ? ' ' + dates[i].slice(8) : ''}`}
          >
            <span>{dates[i] ? dayName(dates[i]) : k}</span>
            {dates[i] && <span className="text-[0.7rem] font-normal opacity-85">{Number(dates[i].slice(8))}</span>}
          </ToggleChip>
        ))}
      </div>
      <div className="mt-1 flex items-center justify-between">
        <button
          type="button"
          className="min-h-11 rounded-lg px-1 text-sm font-semibold text-primary underline-offset-2 hover:underline"
          onClick={() => onChange(index, (l) => withDays(l, countDays(l.days) === 6 ? emptyDays() : allDays()))}
        >
          {days === 6 ? S.entry.clearDays : S.entry.allDays}
        </button>
        <span className="text-sm text-muted">{S.entry.days(days)}</span>
      </div>

      <Select
        id={`${id}-plan`}
        label={S.entry.linePlan}
        value={line.planId === null || line.planId === entryPlan?.id ? '' : String(line.planId)}
        hint={plan ? planSpec(plan) : undefined}
        onChange={(e) => {
          const v = e.target.value
          onChange(index, (l) => ({ ...l, planId: v ? Number(v) : null }))
        }}
        options={planOptions}
      />

      <div className="mt-3 grid grid-cols-2 gap-3">
        {plan &&
          workOf(plan).map((c) => (
            <NumberStepper
              key={c.code}
              id={`${id}-w-${c.code}`}
              label={S.entry.workDays(c.name)}
              value={line.work[c.code] ?? 0}
              max={days}
              onChange={(v) =>
                onChange(index, (l) => ({ ...l, work: { ...l.work, [c.code]: Math.min(v, countDays(l.days)) } }))
              }
            />
          ))}
        <Input
          id={`${id}-ded`}
          label={S.entry.deduction}
          prefix="₹"
          inputMode="numeric"
          autoComplete="off"
          value={line.deduction ? String(line.deduction) : ''}
          placeholder="0"
          maxLength={7}
          onChange={(e) => {
            const v = parseRupees(e.target.value)
            if (v !== null) onChange(index, (l) => ({ ...l, deduction: v }))
          }}
        />
      </div>

      <ExtraWorkEditor
        id={id}
        labourer={line.name}
        extras={line.extras}
        onChange={(fn) => onChange(index, (l) => ({ ...l, extras: fn(l.extras) }))}
      />

      {(problems.length > 0 || !plan) && (
        <ul className="mt-3 flex flex-col gap-1" role="alert">
          {!plan && <li className="text-sm font-medium text-danger">{S.entry.planGone}</li>}
          {problems.map((p) => (
            <li key={p} className="text-sm font-medium text-danger">
              {p.replace(`${line.name}: `, '')}
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 flex items-baseline justify-between border-t border-border pt-3">
        <span className="text-sm text-muted">{S.entry.lineNet}</span>
        <span className="tabular text-lg font-bold text-accent">{result ? formatRupees(result.net) : '—'}</span>
      </p>
    </article>
  )
}

export const LabourerCard = memo(LabourerCardInner)
