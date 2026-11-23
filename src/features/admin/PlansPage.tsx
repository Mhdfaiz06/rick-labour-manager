import { useState } from 'react'
import { Info, Plus, Wallet } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { Banner } from '../../components/ui/Banner'
import { SkeletonList } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { formatDate } from '../../lib/dates'
import { formatRupees } from '../../lib/money'
import { S } from '../../lib/strings'
import type { WagePlan } from '../../lib/plans'
import { listWagePlans } from '../common/api'
import { listRates } from './api'
import { PlanCard } from './PlanCard'
import { PlanFormSheet } from './PlanFormSheet'

type Dialog = { kind: 'form'; plan: WagePlan | null }

export default function PlansPage() {
  const toast = useToast()
  const plans = useAsync(listWagePlans, [])
  const rates = useAsync(listRates, [])
  const [dialog, setDialog] = useState<Dialog | null>(null)

  return (
    <Page
      title={S.plans.title}
      actions={
        <Button icon={<Plus className="size-5" aria-hidden="true" />} onClick={() => setDialog({ kind: 'form', plan: null })}>
          {S.plans.add}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Banner icon={Info}>{S.plans.intro}</Banner>
        {plans.status === 'error' && !plans.data ? (
          <ErrorCard message={plans.error} onRetry={plans.reload} />
        ) : !plans.data ? (
          <SkeletonList rows={2} />
        ) : plans.data.length === 0 ? (
          <EmptyState icon={Wallet} message={S.plans.empty} />
        ) : (
          <ul className="flex flex-col gap-2">
            {plans.data.map((p) => (
              <PlanCard key={p.id} plan={p} />
            ))}
          </ul>
        )}

        {!!rates.data?.length && (
          <details className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
            <summary className="cursor-pointer font-semibold">{S.plans.oldRates}</summary>
            <p className="mt-2 text-sm text-muted">{S.plans.oldRatesNote}</p>
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {rates.data.map((r) => (
                <li key={r.id} className="tabular">
                  {S.admin.effectiveFrom} {formatDate(r.effective_from)}: {formatRupees(r.basic_rate)} +{' '}
                  {formatRupees(r.grass_rate)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {dialog?.kind === 'form' && (
        <PlanFormSheet
          plan={dialog.plan}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null)
            toast.success(S.plans.created)
            plans.reload()
          }}
        />
      )}
    </Page>
  )
}
