import { Check, Plus, X } from 'lucide-react'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Switch } from '../../components/ui/Switch'
import { cn } from '../../lib/cn'
import { dayName, formatDay, formatShort } from '../../lib/dates'
import { formatRupees, parseRupees } from '../../lib/money'
import { planOptionLabel, workOf, type PlanSnapshot, type WagePlan } from '../../lib/plans'
import { S } from '../../lib/strings'
import { computeLine } from '../../lib/wages'
import { billLine, dayStates, mergeExtras, unpaidWork, type BillAttendance, type BillChoice } from './billing'
import type { PreviewLabourer } from './api'

interface Props {
  lab: PreviewLabourer
  choice: BillChoice
  plan: PlanSnapshot
  billPlanId: number | null
  plans: WagePlan[]
  week: { start: string; end: string }
  period: { start: string; end: string }
  today: string
  canExclude: boolean
  onChange: (patch: Partial<BillChoice>) => void
}

/**
 * One labourer on the billing screen: the week's days (attendance days fixed, days outside the bill crossed
 * out, at most ONE day can be added), work types, extra work from the attendance, advance and net.
 */
export function BillCard({ lab, choice, plan, billPlanId, plans, week, period, today, canExclude, onChange }: Props) {
  const att: BillAttendance = { dates: lab.dates, work: lab.work, extras: lab.extras }
  const line = billLine(att, choice, plan)
  const r = computeLine(line, plan)
  const days = dayStates(week, period, att, choice.addedDay, today)
  const unpaid = unpaidWork(att, plan)
  const works = workOf(plan)
  const extras = mergeExtras(lab.extras)
  const id = `bill-${lab.labourer_id}`

  if (choice.exclude)
    return (
      <li className="flex items-center gap-3 rounded-[var(--radius-card)] border border-dashed border-border bg-surface-2 p-3">
        <p className="min-w-0 flex-1 text-muted">
          <span className="font-semibold">{lab.full_name}</span> · {S.att.leftOut}
        </p>
        {canExclude && (
          <button type="button" className="min-h-11 px-2 font-semibold text-primary" onClick={() => onChange({ exclude: false })}>
            {S.att.includeAgain}
          </button>
        )}
      </li>
    )

  return (
    <li className="rounded-[var(--radius-card)] border border-border bg-surface p-3 shadow-[var(--shadow)]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold break-words">{lab.full_name}</p>
          {lab.line?.rejected && <p className="text-sm text-danger">{S.entry.dgmRejected(lab.line.reject_reason ?? '')}</p>}
        </div>
        <p className="tabular shrink-0 text-right">
          <span className="block text-xs text-muted">{S.att.net}</span>
          <span className="text-lg font-bold">{formatRupees(r.net)}</span>
        </p>
      </div>

      <div className="mt-2 grid grid-cols-7 gap-1" role="group" aria-label={S.att.daysFor(lab.full_name)}>
        {days.map(({ date, state }) => {
          const label = `${dayName(date)} ${formatShort(date)}`
          const common = 'flex min-h-11 flex-col items-center justify-center rounded-[var(--radius-ctl)] text-xs leading-tight'
          if (state === 'addable' || state === 'added')
            return (
              <button
                key={date}
                type="button"
                aria-pressed={state === 'added'}
                aria-label={state === 'added' ? S.att.removeAdded(label) : S.att.addDay(label)}
                onClick={() => onChange({ addedDay: state === 'added' ? null : date, addedWork: {} })}
                className={cn(
                  common,
                  state === 'added'
                    ? 'relative bg-extra font-bold text-extra-fg'
                    : 'border-2 border-dashed border-border text-muted hover:border-primary hover:text-primary',
                )}
              >
                <span>{dayName(date)}</span>
                {state === 'added' ? <Check className="size-3.5" aria-hidden="true" /> : <Plus className="size-3.5" aria-hidden="true" />}
              </button>
            )
          return (
            <span
              key={date}
              aria-label={`${label}: ${state === 'present' ? S.att.present : state === 'outside' ? S.att.notInBill : S.att.absent}`}
              className={cn(
                common,
                state === 'present' && 'bg-accent font-bold text-primary-fg',
                state === 'off' && 'bg-surface-2 text-muted',
                state === 'outside' && 'border border-dashed border-border text-muted line-through',
              )}
            >
              <span>{dayName(date)}</span>
              {state === 'present' ? <Check className="size-3.5" aria-hidden="true" /> : <X className="size-3.5" aria-hidden="true" />}
            </span>
          )
        })}
      </div>

      <p className="mt-2 text-sm">
        <span className="font-medium">{S.att.billDays(r.days)}</span>
        {works.map((w) => (line.work[w.code] ? ` · ${w.code} ${line.work[w.code]}` : '')).join('')}
      </p>

      {choice.addedDay && (
        <div className="mt-2 rounded-[var(--radius-ctl)] border-2 border-extra bg-extra-soft p-2">
          <p className="text-sm font-semibold">{S.att.addedAtBilling(formatDay(choice.addedDay))}</p>
          {works.length > 0 && (
            <div className="flex flex-wrap gap-x-4">
              {works.map((w) => (
                <label key={w.code} className="inline-flex items-center gap-2 text-sm font-medium">
                  <Switch
                    checked={!!choice.addedWork[w.code]}
                    label={S.att.addedWork(w.name, lab.full_name)}
                    onChange={(on) => onChange({ addedWork: { ...choice.addedWork, [w.code]: on } })}
                  />
                  <span aria-hidden="true">{w.name}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {unpaid.length > 0 && <p className="mt-1 text-sm text-warning">{S.att.notPaidInPlan(unpaid.join(', '))}</p>}

      {extras.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1">
          {extras.map((e) => (
            <li key={e.name} className="rounded-[var(--radius-ctl)] border-2 border-extra bg-extra-soft px-2 py-1 text-sm">
              <span className="mr-2 rounded bg-extra px-1.5 text-xs font-bold text-extra-fg">{S.extra.badge}</span>
              <span className="font-semibold">{e.name}</span> · <span className="tabular font-semibold">{formatRupees(e.amount)}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Input
          id={`${id}-ded`}
          label={S.att.deduction}
          prefix="₹"
          inputMode="numeric"
          autoComplete="off"
          maxLength={7}
          value={choice.deduction ? String(choice.deduction) : ''}
          placeholder="0"
          onChange={(e) => {
            const v = parseRupees(e.target.value)
            if (v !== null) onChange({ deduction: v })
          }}
        />
        <Select
          id={`${id}-plan`}
          label={S.att.labourerPlan}
          value={choice.planId === null || choice.planId === billPlanId ? '' : String(choice.planId)}
          onChange={(e) => onChange({ planId: e.target.value ? Number(e.target.value) : null })}
          options={[
            { value: '', label: S.att.samePlan },
            ...plans.filter((p) => p.active && p.id !== billPlanId).map((p) => ({ value: String(p.id), label: planOptionLabel(p) })),
          ]}
        />
      </div>

      {canExclude && (
        <button type="button" className="mt-2 min-h-11 text-sm font-semibold text-danger" onClick={() => onChange({ exclude: true })}>
          {S.att.leaveOut}
        </button>
      )}
    </li>
  )
}
