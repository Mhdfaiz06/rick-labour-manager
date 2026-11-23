import { Card } from '../../components/ui/Card'
import { Select } from '../../components/ui/Select'
import { Input } from '../../components/ui/Input'
import { addDays, dayName, formatDate, formatShort, type Period } from '../../lib/dates'
import { FilterChips } from '../../components/ui/FilterChips'
import { RoadSelector } from '../../components/ui/RoadSelector'
import { WEEKDAY_NAMES, type EntryPeriods } from '../common/api'
import { S } from '../../lib/strings'
import type { Road } from '../../lib/database.types'
import { planOptionLabel, planSpec, type WagePlan } from '../../lib/plans'
import type { Draft } from './draft'

interface Props {
  draft: Draft
  roads: Road[]
  supervisorName: string
  /** Active plans (null while loading). */
  plans: WagePlan[] | null
  /** The entry's plan as resolved (null = not available). */
  plan: WagePlan | null
  /** Weeks from the server (null while loading). */
  periods: EntryPeriods | null
  /** The selected week's dates. */
  period: Period
  /** Daily entry: pick one of the last 5 days instead of a week. */
  daily?: boolean
  /** Today's IST date (for the daily date chips). */
  today?: string
  showErrors: boolean
  onChange: (patch: Partial<Draft>) => void
}

export function StepWeekSite({
  draft,
  roads,
  supervisorName,
  plans,
  plan,
  periods,
  period,
  daily = false,
  today = '',
  showErrors,
  onChange,
}: Props) {
  // Daily: today and the 4 days before (the server checks the same window in IST).
  const days = today ? [0, 1, 2, 3, 4].map((n) => addDays(today, -n)) : []
  if (daily && draft.week && !days.includes(draft.week)) days.push(draft.week)
  const dayLabel = (d: string) =>
    d === today ? S.entry.todayChip(Number(d.slice(8))) : `${dayName(d)} ${Number(d.slice(8))}`
  const weeks: Period[] = [...(periods?.periods ?? [])]
  if (draft.week && !weeks.some((w) => w.end === draft.week)) weeks.push(period)
  const label = (w: Period, i: number) =>
    S.entry.weekOptionLabel(`${formatShort(w.start)} – ${formatDate(w.end)}`, i === 0 && !!periods) +
    (w.days !== 7 ? ` · ${S.entry.days(w.days)}` : '')
  const pending = periods?.pending
  const roadLocked = draft.lines.length > 0 || !!draft.resubmissionOf

  return (
    <Card>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{S.entry.road}</span>
          <RoadSelector
            label={S.entry.road}
            roads={roads}
            value={draft.road}
            disabled={roadLocked}
            className="[--road-fade:var(--surface)]"
            onChange={(code) => onChange({ road: code })}
          />
          {roadLocked && !draft.resubmissionOf && (
            <p className="text-sm text-muted">Remove the labourers first to change road.</p>
          )}
          {showErrors && !draft.road && (
            <p role="alert" className="text-sm font-medium text-danger">
              {S.entry.needRoad}
            </p>
          )}
        </div>
        {daily ? (
          <div className="flex flex-col gap-1.5">
            <span id="date-label" className="text-sm font-medium">
              {S.entry.date}: {draft.week ? formatDate(draft.week) : '—'}
            </span>
            <FilterChips
              label={S.entry.date}
              value={draft.week}
              onChange={(v) => onChange({ week: v })}
              options={days.map((d) => ({ value: d, label: dayLabel(d) }))}
            />
            <p
              className={
                showErrors && !days.slice(0, 5).includes(draft.week) && !draft.editOf
                  ? 'text-sm font-medium text-danger'
                  : 'text-sm text-muted'
              }
            >
              {S.entry.dateHint}
            </p>
          </div>
        ) : (
          <Select
            id="week"
            label={S.entry.week}
            value={draft.week}
            disabled={!!draft.resubmissionOf}
            error={showErrors && !draft.week ? S.entry.needWeek : null}
            onChange={(e) => onChange({ week: e.target.value })}
            options={weeks.map((w, i) => ({ value: w.end, label: label(w, i) }))}
            hint={period.days !== 7 ? S.entry.shortWeek(period.days) : undefined}
          />
        )}
        {!daily && pending && (
          <p className="-mt-2 text-sm text-muted">
            {S.entry.weekEndChange(
              formatDate(pending.effective_from),
              WEEKDAY_NAMES[pending.week_end_day - 1],
            )}
          </p>
        )}
        <Input
          id="section"
          label={S.entry.section}
          hint={S.entry.sectionHint}
          value={draft.section}
          maxLength={120}
          autoComplete="off"
          error={showErrors && !draft.section.trim() ? S.entry.needSection : null}
          onChange={(e) => onChange({ section: e.target.value })}
        />
        <Select
          id="plan"
          label={S.entry.plan}
          value={plan ? String(plan.id) : draft.planId === null ? '' : String(draft.planId)}
          disabled={!plans}
          hint={plan ? `${planSpec(plan)}. ${S.entry.perDayNote} ${S.entry.planHint}` : S.entry.planHint}
          error={plans && !plan ? (draft.planId === null ? S.entry.needPlan : S.entry.planGone) : null}
          onChange={(e) => onChange({ planId: e.target.value ? Number(e.target.value) : null })}
          options={[
            ...(!plan
              ? [
                  {
                    value: draft.planId === null ? '' : String(draft.planId),
                    label: plans ? S.entry.needPlan : S.common.loading,
                  },
                ]
              : []),
            ...(plans ?? []).map((p) => ({
              value: String(p.id),
              label: p.is_default ? `${planOptionLabel(p)} ${S.plans.defaultMark}` : planOptionLabel(p),
            })),
          ]}
        />
        {plan?.description && <p className="-mt-2 text-sm text-muted">{plan.description}</p>}
        <Input id="supervisor" label={S.entry.supervisor} value={supervisorName} readOnly disabled />
      </div>
    </Card>
  )
}
