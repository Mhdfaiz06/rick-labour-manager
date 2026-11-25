import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Archive, Check, FileSearch, History, Pencil, Printer, UserX, X } from 'lucide-react'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import type { StatementLine } from '../../lib/database.types'
import { formatRupees } from '../../lib/money'
import { RejectLabourerDialog } from './RejectLabourerDialog'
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
import { TypeBadge } from './TypeBadge'
import { formatDay } from '../../lib/dates'
import { entryFormPath, entryTitle, isDaily } from '../../lib/entryTitle'
import { ActionBar } from '../../components/layout/ActionBar'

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
  // Labourers the DGM rejects before approving (line id → reason). Saved only on Approve.
  const [pending, setPending] = useState<Record<string, string>>({})
  const [rejecting, setRejecting] = useState<StatementLine | null>(null)
  const [allRejected, setAllRejected] = useState(false)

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
  const canResend =
    (s.status === 'rejected' || s.status === 'labour_rejected') && s.submitted_by === profile.id && !resentAs
  const rejectedNow = lines.filter((l) => pending[l.id])
  const askReject = (l: StatementLine) => {
    // Rejecting the last labourer left = rejecting the entry.
    if (lines.length - rejectedNow.length <= 1) setAllRejected(true)
    else setRejecting(l)
  }
  const savedRejected = lines.filter((l) => l.rejected).length
  // A revision of a labour-rejected entry is called a revision; of a rejected one, a resubmission.
  const isRevision = (st: string) => st === 'labour_rejected' || st === 'superseded'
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
    extra: s.total_extra,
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
                {entryTitle(s)}{' '}
                <span className="text-sm font-normal text-muted">#{s.entry_no}</span>
              </h2>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <StatusBadge status={s.status} />
                <TypeBadge type={s.entry_type} source={s.source} />
              </div>
            </div>
            {s.total_extra > 0 && (
              <p className="mb-2 inline-flex items-center rounded-full bg-extra px-3 py-1 text-sm font-bold text-extra-fg">
                {S.extra.flag(formatRupees(s.total_extra))}
              </p>
            )}
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted">{S.statements.road}</dt>
              <dd className="font-medium">{roadName(roads.all, s.road_code)}</dd>
              {s.source === 'attendance' ? (
                <>
                  <dt className="text-muted">{S.statements.covers}</dt>
                  <dd className="font-medium">
                    {formatDay(s.period_start)} – {formatDay(s.period_end)}
                  </dd>
                </>
              ) : (
                <>
                  <dt className="text-muted">{S.statements.section}</dt>
                  <dd className="font-medium break-words">{s.section}</dd>
                </>
              )}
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
                  <EntryLink
                    to={original.id}
                    label={(isRevision(original.status) ? S.statements.revisionOf : S.statements.resubmittedFrom)(original.entry_no)}
                    status={original.status}
                  />
                )}
                {resentAs && (
                  <EntryLink
                    to={resentAs.id}
                    label={(isRevision(s.status) ? S.statements.revisedAs : S.statements.resubmittedAs)(resentAs.entry_no)}
                    status={resentAs.status}
                  />
                )}
              </div>
            )}
            {original?.review_note && (
              <p className="mt-2 text-sm text-muted">
                {S.statements.originalReason}: “{original.review_note}”
              </p>
            )}
          </Card>
          {s.status === 'labour_rejected' && (
            <Banner icon={UserX} tone="danger">
              {S.statements.labourRejectedNote(savedRejected)}
            </Banner>
          )}
          {s.status === 'superseded' && <Banner icon={Archive}>{S.statements.supersededNote}</Banner>}
          {planChanged && (
            <Banner icon={History} tone="warning">
              {S.plans.changedSince}
            </Banner>
          )}
          <LabourerCards
            lines={lines}
            periodStart={s.period_start}
            periodEnd={s.period_end}
            daily={isDaily(s)}
            pending={pending}
            onReject={canReview ? askReject : undefined}
            onUndo={
              canReview
                ? (l) =>
                    setPending((p) => {
                      const next = { ...p }
                      delete next[l.id]
                      return next
                    })
                : undefined
            }
          />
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
        <ActionBar label={S.statements.actions}>
          {canReview && (
            <Button variant="danger" size="lg" block icon={<X className="size-5" aria-hidden="true" />} onClick={() => setReview('rejected')}>
              {S.statements.reject}
            </Button>
          )}
          {canReview && (
            <Button variant="success" size="lg" block icon={<Check className="size-5" aria-hidden="true" />} onClick={() => setReview('approved')}>
              {rejectedNow.length ? S.statements.approveWithout(rejectedNow.length) : S.statements.approve}
            </Button>
          )}
          {canEdit && (
            <Link to={`${entryFormPath(s)}?edit=${s.id}`} className={buttonClasses(canReview ? 'secondary' : 'primary', 'lg', true)}>
              <Pencil className="size-5" aria-hidden="true" />
              {S.statements.editEntry}
            </Link>
          )}
          {canResend && (
            <Link to={`${entryFormPath(s)}?resend=${s.id}`} className={buttonClasses('primary', 'lg', true)}>
              <Pencil className="size-5" aria-hidden="true" />
              {S.statements.fixResend}
            </Link>
          )}
        </ActionBar>
      )}

      {review && (
        <ReviewDialog
          decision={review}
          statementId={s.id}
          version={s.version}
          net={s.total_net}
          rejected={rejectedNow.map((l) => ({ lineId: l.id, reason: pending[l.id], name: l.labourer_name, net: l.net }))}
          onCancel={() => setReview(null)}
          onDone={() => {
            toast.success(
              review === 'rejected'
                ? S.statements.rejectedToast
                : rejectedNow.length
                  ? S.statements.labourRejectedToast
                  : S.statements.approvedToast,
            )
            setReview(null)
            setPending({})
            q.reload()
          }}
        />
      )}
      {rejecting && (
        <RejectLabourerDialog
          name={rejecting.labourer_name}
          onCancel={() => setRejecting(null)}
          onConfirm={(reason) => {
            setPending((p) => ({ ...p, [rejecting.id]: reason }))
            setRejecting(null)
          }}
        />
      )}
      <ConfirmDialog
        open={allRejected}
        title={S.statements.allRejectedTitle}
        confirmLabel={S.statements.rejectEntry}
        confirmVariant="danger"
        onConfirm={() => {
          setAllRejected(false)
          setReview('rejected')
        }}
        onCancel={() => setAllRejected(false)}
      >
        {S.statements.allRejectedBody}
      </ConfirmDialog>
    </Page>
  )
}
