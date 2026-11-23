import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Check, FileSearch, History, Pencil, Printer, X } from 'lucide-react'
import { Banner } from '../../components/ui/Banner'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { buttonClasses } from '../../components/ui/styles'
import { Card } from '../../components/ui/Card'
import { StatusBadge } from '../../components/ui/Badge'
import { SkeletonList } from '../../components/ui/Skeleton'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { EmptyState } from '../../components/ui/EmptyState'
import { useToast } from '../../components/ui/Toast'
import { useAuth, useProfile } from '../../hooks/useAuth'
import { useAsync } from '../../hooks/useAsync'
import { formatDate } from '../../lib/dates'
import { S } from '../../lib/strings'
import { useRoads } from '../common/useRoads'
import { roadName } from '../common/api'
import { TotalsCard } from '../entry/TotalsCard'
import { asSnapshot, planChangedSince, planSpec } from '../../lib/plans'
import { listWagePlans } from '../common/api'
import { getStatement } from './api'
import { Timeline } from './Timeline'
import { LabourerCards } from './LabourerCards'
import { ReviewDialog } from './ReviewDialog'
import { EditHistory } from './EditHistory'
import { EntryLink } from './EntryLink'

export default function StatementDetailPage() {
  const { id = '' } = useParams()
  const profile = useProfile()
  const { isAdmin } = useAuth()
  const roads = useRoads()
  const toast = useToast()
  const q = useAsync(() => getStatement(id), [id])
  // The DGM reviews against the plan copies; say so when a plan was edited after sending.
  const livePlans = useAsync(() => (isAdmin ? listWagePlans() : Promise.resolve([])), [isAdmin])
  const [review, setReview] = useState<'approved' | 'rejected' | null>(null)

  const title = S.statements.detailTitle
  if (q.status === 'error' && !q.data) {
    return (
      <Page title={title} back="/statements">
        <ErrorCard message={q.error} onRetry={q.reload} />
      </Page>
    )
  }
  if (!q.data && q.status === 'loading') {
    return (
      <Page title={title} back="/statements">
        <SkeletonList rows={3} />
      </Page>
    )
  }
  if (!q.data) {
    return (
      <Page title={title} back="/statements">
        <EmptyState icon={FileSearch} message={S.statements.notFound} />
      </Page>
    )
  }

  const { statement: s, lines, resentAs, edits, original } = q.data
  const canReview = isAdmin && s.status === 'pending'
  const canResend = s.status === 'rejected' && s.submitted_by === profile.id && !resentAs
  const canEdit = s.status === 'pending' && s.submitted_by === profile.id
  const plan = asSnapshot(s.plan_snapshot)
  const planChanged =
    s.status === 'pending' &&
    planChangedSince([plan, ...lines.map((l) => asSnapshot(l.plan_snapshot))], livePlans.data ?? [])
  const totals = {
    labourers: s.labourer_count,
    days: s.total_days,
    basic: s.total_basic,
    allowance: s.total_allowance,
    deduction: s.total_deduction,
    net: s.total_net,
  }

  return (
    <Page title={title} back="/statements" bottomBar={canReview || canResend || canEdit}>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_20rem] md:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <div className="mb-2 flex items-start justify-between gap-2">
              <h2 className="text-lg font-bold">
                {S.home.weekEnding(formatDate(s.week_ending))}{' '}
                <span className="text-sm font-normal text-muted">#{s.entry_no}</span>
              </h2>
              <StatusBadge status={s.status} />
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted">{S.statements.road}</dt>
              <dd className="font-medium">{roadName(roads.all, s.road_code)}</dd>
              <dt className="text-muted">{S.statements.section}</dt>
              <dd className="font-medium break-words">{s.section}</dd>
              <dt className="text-muted">{S.statements.supervisor}</dt>
              <dd className="font-medium">{s.supervisor_name}</dd>
              <dt className="text-muted">{S.entry.planUsed}</dt>
              <dd>
                <span className="font-medium">{plan?.name ?? '—'}</span>
                {plan && <span className="block text-xs text-muted">{planSpec(plan)}. {S.entry.perDayNote}</span>}
              </dd>
            </dl>
            {(original || resentAs) && (
              <div className="mt-3 flex flex-wrap gap-2">
                {original && (
                  <EntryLink to={original.id} label={S.statements.resubmittedFrom(original.entry_no)} status={original.status} />
                )}
                {resentAs && (
                  <EntryLink to={resentAs.id} label={S.statements.resubmittedAs(resentAs.entry_no)} status={resentAs.status} />
                )}
              </div>
            )}
            {original?.review_note && (
              <p className="mt-2 text-sm text-muted">
                {S.statements.originalReason}: “{original.review_note}”
              </p>
            )}
          </Card>
          {planChanged && (
            <Banner icon={History} tone="warning">
              {S.plans.changedSince}
            </Banner>
          )}
          <LabourerCards lines={lines} week={s.week_ending} />
        </div>
        <div className="flex flex-col gap-4">
          <Timeline s={s} />
          <EditHistory edits={edits} />
          <TotalsCard totals={totals} />
          <Link to={`/statements/${s.id}/print`} className={buttonClasses('secondary', 'md', true)}>
            <Printer className="size-5" aria-hidden="true" />
            {S.statements.print}
          </Link>
        </div>
      </div>

      {(canReview || canResend || canEdit) && (
        <div className="no-print sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 mt-6 flex gap-2 border-t border-border bg-surface px-4 py-3 md:bottom-0 md:mx-0 md:rounded-t-[var(--radius-card)] md:border-x">
          {canReview && (
            <>
              <Button variant="danger" size="lg" block icon={<X className="size-5" aria-hidden="true" />} onClick={() => setReview('rejected')}>
                {S.statements.reject}
              </Button>
              <Button variant="success" size="lg" block icon={<Check className="size-5" aria-hidden="true" />} onClick={() => setReview('approved')}>
                {S.statements.approve}
              </Button>
            </>
          )}
          {canEdit && (
            <Link to={`/entry?edit=${s.id}`} className={buttonClasses(canReview ? 'secondary' : 'primary', 'lg', true)}>
              <Pencil className="size-5" aria-hidden="true" />
              {S.statements.editEntry}
            </Link>
          )}
          {canResend && (
            <Link to={`/entry?resend=${s.id}`} className={buttonClasses('primary', 'lg', true)}>
              <Pencil className="size-5" aria-hidden="true" />
              {S.statements.fixResend}
            </Link>
          )}
        </div>
      )}

      {review && (
        <ReviewDialog
          decision={review}
          statementId={s.id}
          version={s.version}
          net={s.total_net}
          onCancel={() => setReview(null)}
          onDone={() => {
            toast.success(review === 'approved' ? S.statements.approvedToast : S.statements.rejectedToast)
            setReview(null)
            q.reload()
          }}
        />
      )}
    </Page>
  )
}
