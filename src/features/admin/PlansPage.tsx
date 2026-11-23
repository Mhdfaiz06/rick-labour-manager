import { useState } from 'react'
import { Info, Pencil, Plus, Power, Trash2, Wallet } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { Banner } from '../../components/ui/Banner'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { SkeletonList } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { formatDate } from '../../lib/dates'
import { formatRupees } from '../../lib/money'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import type { WagePlan } from '../../lib/plans'
import { listWagePlans } from '../common/api'
import { deletePlan, listRates, updatePlan } from './api'
import { PlanCard } from './PlanCard'
import { PlanFormSheet } from './PlanFormSheet'

type Dialog =
  | { kind: 'form'; plan: WagePlan | null }
  | { kind: 'delete'; plan: WagePlan }
  | { kind: 'used'; plan: WagePlan }

export default function PlansPage() {
  const toast = useToast()
  const plans = useAsync(listWagePlans, [])
  const rates = useAsync(listRates, [])
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true)
    try {
      await fn()
      toast.success(done)
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
      setDialog(null)
      plans.reload()
    }
  }
  const setActive = (p: WagePlan, active: boolean) =>
    run(() => updatePlan(p.id, { active }), active ? S.plans.activated : S.plans.deactivated)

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
              <PlanCard
                key={p.id}
                plan={p}
                note={S.plans.usedBy(p.used_count ?? 0)}
                actions={
                  <>
                    <Button
                      variant="secondary"
                      icon={<Pencil className="size-4" aria-hidden="true" />}
                      onClick={() => setDialog({ kind: 'form', plan: p })}
                    >
                      {S.common.edit}
                    </Button>
                    {!p.is_default && (
                      <Button
                        variant="secondary"
                        icon={<Power className="size-4" aria-hidden="true" />}
                        disabled={busy}
                        onClick={() => void setActive(p, !p.active)}
                      >
                        {p.active ? S.plans.deactivate : S.plans.activate}
                      </Button>
                    )}
                    {!p.is_default && (
                      <Button
                        variant="secondary"
                        className="text-danger"
                        icon={<Trash2 className="size-4" aria-hidden="true" />}
                        onClick={() => setDialog({ kind: p.used ? 'used' : 'delete', plan: p })}
                      >
                        {S.plans.deletePlan}
                      </Button>
                    )}
                  </>
                }
              />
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
            toast.success(dialog.plan ? S.plans.saved : S.plans.created)
            setDialog(null)
            plans.reload()
          }}
        />
      )}
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        title={S.plans.deleteTitle}
        confirmLabel={S.plans.deletePlan}
        confirmVariant="danger"
        loading={busy}
        onConfirm={() => {
          if (dialog?.kind === 'delete') void run(() => deletePlan(dialog.plan.id), S.plans.deleted)
        }}
        onCancel={() => setDialog(null)}
      >
        {dialog?.kind === 'delete' && S.plans.deleteBody(dialog.plan.name)}
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.kind === 'used'}
        title={S.plans.usedTitle}
        confirmLabel={S.plans.deactivate}
        loading={busy}
        onConfirm={() => {
          if (dialog?.kind === 'used') void setActive(dialog.plan, false)
        }}
        onCancel={() => setDialog(null)}
      >
        {dialog?.kind === 'used' && S.plans.usedBody(dialog.plan.name, dialog.plan.used_count ?? 1)}
      </ConfirmDialog>
    </Page>
  )
}
