import { Card } from '../../components/ui/Card'
import { Select } from '../../components/ui/Select'
import { Input } from '../../components/ui/Input'
import { formatDate, recentSaturdays } from '../../lib/dates'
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
  showErrors: boolean
  onChange: (patch: Partial<Draft>) => void
}

export function StepWeekSite({ draft, roads, supervisorName, plans, plan, showErrors, onChange }: Props) {
  const weeks = recentSaturdays(8)
  if (draft.week && !weeks.includes(draft.week)) weeks.push(draft.week)
  const roadLocked = draft.lines.length > 0 || !!draft.resubmissionOf

  return (
    <Card>
      <div className="flex flex-col gap-4">
        <Select
          id="road"
          label={S.entry.road}
          value={draft.road}
          disabled={roadLocked || roads.length <= 1}
          hint={roadLocked && !draft.resubmissionOf ? 'Remove the labourers first to change road.' : undefined}
          error={showErrors && !draft.road ? S.entry.needRoad : null}
          onChange={(e) => onChange({ road: e.target.value })}
          options={[
            ...(draft.road ? [] : [{ value: '', label: 'Choose a road' }]),
            ...roads.map((r) => ({ value: r.code, label: `${r.name}${r.length_km ? ` (${r.length_km} km)` : ''}` })),
          ]}
        />
        <Select
          id="week"
          label={S.entry.week}
          value={draft.week}
          disabled={!!draft.resubmissionOf}
          error={showErrors && !draft.week ? S.entry.needWeek : null}
          onChange={(e) => onChange({ week: e.target.value })}
          options={weeks.map((w, i) => ({ value: w, label: S.entry.weekOptionLabel(formatDate(w), i === 0) }))}
        />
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
            ...(!plan ? [{ value: draft.planId === null ? '' : String(draft.planId), label: plans ? S.entry.needPlan : S.common.loading }] : []),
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
