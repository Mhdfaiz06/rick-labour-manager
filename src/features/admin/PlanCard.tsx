import type { ReactNode } from 'react'
import { Badge } from '../../components/ui/Badge'
import { formatRupees } from '../../lib/money'
import { S } from '../../lib/strings'
import type { WagePlan } from '../../lib/plans'

/** One wage plan: name, flags, description and every work type with its rate. */
export function PlanCard({ plan, note, actions }: { plan: WagePlan; note?: string; actions?: ReactNode }) {
  return (
    <li className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow)]">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 font-semibold break-words">{plan.name}</p>
        {plan.is_default && <Badge tone="accent">{S.plans.defaultBadge}</Badge>}
        {!plan.active && <Badge>{S.plans.inactiveBadge}</Badge>}
      </div>
      {plan.description && <p className="mt-1 text-sm break-words whitespace-pre-line text-muted">{plan.description}</p>}
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {plan.components.map((c) => (
          <li key={c.code} className="tabular rounded-lg bg-surface-2 px-2 py-1 text-sm">
            {c.name} <span className="text-muted">({c.code})</span>{' '}
            <span className="font-semibold">
              {formatRupees(c.rate)}
              {S.plans.perDay}
            </span>
          </li>
        ))}
      </ul>
      {note && <p className="mt-2 text-xs text-muted">{note}</p>}
      {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
    </li>
  )
}
