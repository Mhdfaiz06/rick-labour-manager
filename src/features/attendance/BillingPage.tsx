import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Info, Send } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { ActionBar } from '../../components/layout/ActionBar'
import { Banner } from '../../components/ui/Banner'
import { Button } from '../../components/ui/Button'
import { blockedClasses } from '../../components/ui/styles'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { Select } from '../../components/ui/Select'
import { SkeletonList } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { formatDay, formatShort } from '../../lib/dates'
import { friendlyError, isNetworkError } from '../../lib/errors'
import { sendKey } from '../../lib/refusal'
import { useRefusal } from '../../hooks/useRefusal'
import { RefusalBody, RefusalDialog } from '../../components/ui/RefusalDialog'
import { notifyStatementsChanged } from '../../lib/events'
import { formatRupees } from '../../lib/money'
import { planOptionLabel, planSpec, type PlanSnapshot, type WagePlan } from '../../lib/plans'
import { S } from '../../lib/strings'
import { computeTotals } from '../../lib/wages'
import { listWagePlans } from '../common/api'
import { billPreview, createBill, updateBill, type BillPreview } from './api'
import { BillCard } from './BillCard'
import { billLine, emptyChoice, type BillChoice } from './billing'
import { clearBillDraft, loadBillDraft, mergeBillChoices, saveBillDraft, type BillDraftKey } from './billDraft'
import { useProfile } from '../../hooks/useAuth'
import { useUnsavedWork } from '../pwa/unsavedWork'

type Mode = 'new' | 'edit' | 'resend'

/**
 * Live attendance → slide → Weekly billing (one screen). Also opens existing bills: `?edit=<id>` (a pending
 * bill) and `?resend=<id>` (Edit & resend a rejected bill). The server rebuilds every line from the attendance.
 */
export default function BillingPage() {
  const [params] = useSearchParams()
  const entryId = params.get('edit') ?? params.get('resend')
  const mode: Mode = params.get('edit') ? 'edit' : params.get('resend') ? 'resend' : 'new'
  const road = params.get('road') ?? ''
  const week = params.get('week') ?? ''
  const preview = useAsync(() => billPreview(road, week || '2000-01-01', entryId ?? undefined), [road, week, entryId])
  const plans = useAsync(listWagePlans, [])
  const p = preview.data
  const title = mode === 'edit' && p?.entry ? S.att.editBill(p.entry.entry_no) : mode === 'resend' && p?.entry ? S.att.resendBill(p.entry.entry_no) : S.att.billing

  return (
    <Page title={title} back bottomBar>
      <div className="mx-auto flex max-w-2xl flex-col gap-3">
        {preview.status === 'error' && !p ? (
          <ErrorCard message={preview.error} onRetry={preview.reload} />
        ) : plans.status === 'error' && !plans.data ? (
          <ErrorCard message={plans.error} onRetry={plans.reload} />
        ) : !p || !plans.data ? (
          <SkeletonList rows={4} />
        ) : !p.period_start || !p.period_end ? (
          <EmptyState icon={Info} message={S.att.nothingToBill} />
        ) : (
          <Bill key={p.entry?.id ?? `${p.road_code}-${p.period_start}`} p={p} plans={plans.data} mode={mode} />
        )}
      </div>
    </Page>
  )
}

function initialChoices(p: BillPreview, mode: Mode): Record<string, BillChoice> {
  const out: Record<string, BillChoice> = {}
  for (const l of p.labourers) {
    const c = emptyChoice()
    if (l.line) {
      c.deduction = l.line.deduction
      c.planId = l.line.plan_overridden ? l.line.plan_id : null
      c.addedDay = l.line.added_day
      if (l.line.added_day)
        for (const [k, n] of Object.entries(l.line.work)) if (n > (l.work[k] ?? 0)) c.addedWork[k] = true
      // Edit & resend: labourers the DGM rejected start left out (they can be put back).
      c.exclude = mode === 'resend' && l.line.rejected
    } else if (mode === 'resend' && p.entry) {
      // Not in the rejected bill: start left out.
      c.exclude = l.dates.length > 0
    }
    out[l.labourer_id] = c
  }
  return out
}

function Bill({ p, plans, mode }: { p: BillPreview; plans: WagePlan[]; mode: Mode }) {
  const toast = useToast()
  const navigate = useNavigate()
  const profile = useProfile()
  const active = plans.filter((x) => x.active)
  const draftKey: BillDraftKey = {
    uid: profile.id,
    road: p.road_code,
    periodStart: p.period_start as string,
    periodEnd: p.period_end as string,
    entryId: p.entry?.id ?? null,
    entryVersion: p.entry?.version ?? null,
  }
  const [saved] = useState(() => loadBillDraft(draftKey))
  const [planId, setPlanId] = useState<number | null>(
    (saved?.planId && active.some((x) => x.id === saved.planId) ? saved.planId : null) ??
      p.entry?.plan_id ?? p.default_plan_id ?? active.find((x) => x.is_default)?.id ?? active[0]?.id ?? null,
  )
  const [choices, setChoices] = useState(() => mergeBillChoices(initialChoices(p, mode), saved?.choices))
  const [touched, setTouched] = useState(!!saved)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const dirty = touched && !sent
  // A refused send greys the button out until the plan or a labourer's choices are changed.
  const refused = useRefusal(sendKey({ planId, choices }))

  // Kept on the phone until sent; the update popup waits meanwhile.
  useEffect(() => {
    if (dirty) saveBillDraft(draftKey, { planId, choices })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- draftKey is rebuilt every render from p
  }, [dirty, planId, choices])
  useUnsavedWork(dirty, { hasDraft: true, flush: () => saveBillDraft(draftKey, { planId, choices }) })
  const billPlan = plans.find((x) => x.id === planId) ?? null
  const planOf = (c: BillChoice): PlanSnapshot | null => (c.planId ? (plans.find((x) => x.id === c.planId) ?? billPlan) : billPlan)
  const period = { start: p.period_start as string, end: p.period_end as string }
  const weekRange = { start: p.week_start, end: p.week_end }
  // Who is on the bill: present at least once, or a day added for them.
  const shown = p.labourers.filter((l) => l.dates.length > 0 || choices[l.labourer_id]?.addedDay || l.line)
  const canExclude = mode === 'resend'
  const included = shown.filter((l) => !choices[l.labourer_id]?.exclude)

  const totals = useMemo(
    () =>
      computeTotals(
        included.flatMap((l) => {
          const c = choices[l.labourer_id]
          const plan = planOf(c)
          return plan ? [{ line: billLine({ dates: l.dates, work: l.work, extras: l.extras }, c, plan), plan }] : []
        }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- planOf depends on planId and plans
    [included, choices, planId, plans],
  )

  const set = (id: string, patch: Partial<BillChoice>) => {
    setTouched(true)
    setChoices((cs) => ({ ...cs, [id]: { ...cs[id], ...patch } }))
  }

  const send = async () => {
    if (!planId) return
    setBusy(true)
    const lines = shown.map((l) => {
      const c = choices[l.labourer_id]
      return {
        labourer_id: l.labourer_id,
        plan_id: c.planId,
        deduction: c.deduction,
        added_day: c.addedDay,
        added_work: c.addedWork,
        exclude: c.exclude,
      }
    })
    try {
      let id: string
      if (mode === 'edit' && p.entry) {
        await updateBill(p.entry.id, p.entry.version, { plan_id: planId, lines })
        id = p.entry.id
        toast.success(S.att.billUpdated)
      } else {
        id = await createBill(
          mode === 'resend' && p.entry
            ? { resubmission_of: p.entry.id, plan_id: planId, lines }
            : { road_code: p.road_code, week_ending: p.week_end, plan_id: planId, lines },
        )
        toast.success(S.att.billSent)
      }
      setSent(true)
      clearBillDraft(draftKey)
      notifyStatementsChanged()
      navigate(`/statements/${id}`, { replace: true })
    } catch (e) {
      if (isNetworkError(e)) toast.error(friendlyError(e))
      else refused.refuse(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  const earlier = p.earlier_bills.map((b) => `#${b.entry_no} (${formatShort(b.period_start)} – ${formatShort(b.period_end)})`).join(', ')

  return (
    <>
      <Card>
        <p className="font-semibold">{S.att.billHead(formatDay(p.week_end), p.road_name)}</p>
        <p className="text-sm">
          {S.att.billCovers(formatDay(period.start), formatDay(period.end))}
          {earlier && <span className="text-muted"> · {S.att.earlierBills(earlier)}</span>}
        </p>
        {p.unmarked_days.length > 0 && (
          <p className="mt-1 text-sm text-muted">{S.att.unmarkedLocked(p.unmarked_days.map((d) => formatDay(d)).join(', '))}</p>
        )}
        <div className="mt-3">
          <Select
            id="bill-plan"
            label={S.entry.plan}
            value={planId ? String(planId) : ''}
            hint={billPlan ? planSpec(billPlan) : undefined}
            onChange={(e) => {
              setTouched(true)
              setPlanId(e.target.value ? Number(e.target.value) : null)
            }}
            options={active.map((x) => ({
              value: String(x.id),
              label: x.is_default ? `${planOptionLabel(x)} ${S.plans.defaultMark}` : planOptionLabel(x),
            }))}
          />
        </div>
      </Card>

      <Banner icon={Info} tone="info">
        {S.att.billHelp}
      </Banner>

      {shown.length === 0 ? (
        <EmptyState icon={Info} message={S.att.nobodyPresent} />
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((l) => {
            const plan = planOf(choices[l.labourer_id])
            return plan ? (
              <BillCard
                key={l.labourer_id}
                lab={l}
                choice={choices[l.labourer_id]}
                plan={plan}
                billPlanId={planId}
                plans={plans}
                week={weekRange}
                period={period}
                today={p.today}
                canExclude={canExclude}
                onChange={(patch) => set(l.labourer_id, patch)}
              />
            ) : null
          })}
        </ul>
      )}

      <Card title={S.att.summary}>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          <dt>{S.att.sumLabourers}</dt>
          <dd className="tabular text-right">{totals.labourers}</dd>
          <dt>{S.att.sumDays}</dt>
          <dd className="tabular text-right">{totals.days}</dd>
          <dt>{S.att.sumBasic}</dt>
          <dd className="tabular text-right">{formatRupees(totals.basic)}</dd>
          <dt>{S.att.sumOther}</dt>
          <dd className="tabular text-right">{formatRupees(totals.allowance)}</dd>
          <dt>{S.att.sumExtra}</dt>
          <dd className="tabular text-right">{formatRupees(totals.extra)}</dd>
          <dt>{S.att.sumDeductions}</dt>
          <dd className="tabular text-right">− {formatRupees(totals.deduction)}</dd>
          <dt className="border-t border-border pt-1 text-base font-bold">{S.att.sumNet}</dt>
          <dd className="tabular border-t border-border pt-1 text-right text-base font-bold">{formatRupees(totals.net)}</dd>
        </dl>
      </Card>

      {refused.refusal && (
        <div id="bill-refusal" role="alert" className="rounded-[var(--radius-card)] border-2 border-danger bg-surface p-4">
          <RefusalBody
            refusal={refused.refusal}
            extra={refused.refusal.kind === 'stale' && <ReloadButton />}
          />
        </div>
      )}
      <RefusalDialog
        refusal={refused.refusal}
        open={refused.popupOpen}
        title={mode === 'edit' ? S.refusal.notSaved : S.refusal.notSent}
        onClose={refused.closePopup}
        actions={refused.refusal?.kind === 'stale' ? <ReloadButton /> : undefined}
      />

      <ActionBar
        label={S.att.billing}
        lead={
          <p className="tabular leading-tight">
            <span className="block text-xs text-muted">{S.att.sumNet}</span>
            <span className="text-lg font-bold">{formatRupees(totals.net)}</span>
          </p>
        }
      >
        <Button size="lg" loading={busy} disabled={!planId || included.length === 0 || refused.blocked} aria-describedby={refused.blocked ? 'bill-refusal' : undefined} className={refused.blocked ? blockedClasses : undefined} onClick={() => void send()} icon={<Send className="size-5" aria-hidden="true" />}>
          {mode === 'edit' ? S.att.saveChanges : S.att.sendForApproval}
        </Button>
      </ActionBar>
    </>
  )
}

/** Load the bill again from the server (what you chose is kept on the phone). */
function ReloadButton() {
  return (
    <Button variant="secondary" block onClick={() => window.location.reload()}>
      {S.refusal.openAgain}
    </Button>
  )
}
