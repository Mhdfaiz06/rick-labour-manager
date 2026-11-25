import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Copy, Send, Trash2, UserPlus, Users, WifiOff } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { IconButton } from '../../components/ui/IconButton'
import { EmptyState } from '../../components/ui/EmptyState'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Banner } from '../../components/ui/Banner'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { SkeletonList } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/Toast'
import { useProfile } from '../../hooks/useAuth'
import { useAsync } from '../../hooks/useAsync'
import { useOnline } from '../../hooks/useOnline'
import { addDays, latestAllowedWeek, type Period } from '../../lib/dates'
import { useClock, useOnResume } from '../../hooks/useClock'
import { computeTotals, dailyDays, MAX_LABOURERS } from '../../lib/wages'
import { formatRupees } from '../../lib/money'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import type { Labourer } from '../../lib/database.types'
import { entryPeriods, listWagePlans, roadName } from '../common/api'
import { useRoads } from '../common/useRoads'
import { listLabourers } from '../labourers/api'
import {
  clearDraft,
  hasContent,
  loadDraft,
  newDraft,
  newLine,
  saveDraft,
  type Draft,
  type DraftLine,
  type EntryType,
} from './draft'
import { draftFromStatement, lastWeekLines, saveEdit, submitStatement } from './api'
import { labourerProblems, weekSiteProblems, allProblems } from './validation'
import { entryPlan, linePlan } from './planChoice'
import { StepWeekSite } from './StepWeekSite'
import { StepReview } from './StepReview'
import { LabourerCard } from './LabourerCard'
import { LabourerPicker } from './LabourerPicker'
import { ActionBar } from '../../components/layout/ActionBar'
import { NetTotal } from './NetTotal'
import { SentScreen } from './SentScreen'
import { useUnsavedWork } from '../pwa/unsavedWork'

/** Weekly (/entry) or daily (/entry/daily) entry form. Each type keeps its own draft on the phone. */
export default function EntryPage({ type = 'weekly' }: { type?: EntryType }) {
  const daily = type === 'daily'
  const profile = useProfile()
  const uid = profile.id
  const toast = useToast()
  const online = useOnline()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const resendId = params.get('resend')
  const editId = params.get('edit')
  // Opened from a statement: "Fix and resend" (rejected) or "Edit" (my pending entry).
  const sourceId = resendId ?? editId
  const sourceMode = resendId ? 'resend' : 'edit'
  const roads = useRoads()
  const plansQ = useAsync(listWagePlans, [])
  // Weeks come from the server (IST, week-ending setting); refreshed when the date changes or the app reopens.
  const clock = useClock()
  const periodsQ = useAsync(() => entryPeriods(8), [clock.today])
  useOnResume(periodsQ.reload)
  const periods = periodsQ.data ?? null
  // Weekly: the latest week. Daily: today (IST).
  const latest = daily ? clock.today : (periods?.periods[0]?.end ?? latestAllowedWeek())

  const [stored, setDraft] = useState<Draft>(() => loadDraft(uid, type) ?? newDraft('', latest, type))
  const [showErrors, setShowErrors] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [confirmSend, setConfirmSend] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [sentId, setSentId] = useState<string | null>(null)
  const [replaceOk, setReplaceOk] = useState(false)
  const [resendError, setResendError] = useState<string | null>(null)
  const [copying, setCopying] = useState(false)

  // A single accessible road is preselected.
  const road = stored.road || (roads.mine.length === 1 ? roads.mine[0].code : '')
  // A fresh draft (nothing typed yet) always shows the current week, even if the app was left open.
  // (Daily: a fresh draft is always for today.)
  const fresh = !stored.resubmissionOf && !stored.editOf && !hasContent(stored)
  const freshWeek = !fresh ? undefined : daily ? clock.today : periods?.periods[0]?.end
  const week = freshWeek ?? stored.week
  const draft = useMemo<Draft>(
    () => ({
      ...stored,
      type,
      road,
      week,
      // Daily: everyone in the entry is present on that one day.
      lines: daily ? stored.lines.map((l) => ({ ...l, days: dailyDays(week) })) : stored.lines,
    }),
    [stored, type, road, week, daily],
  )
  // Supervisors only ever get active plans; the DGM gets all, so filter here too.
  const plans = useMemo(() => plansQ.data?.filter((p) => p.active) ?? null, [plansQ.data])
  const plan = plans ? entryPlan(draft, plans) : null
  const labourers = useAsync(() => (road ? listLabourers(road) : Promise.resolve([])), [road])

  // Save on every change (only once something has been typed).
  const unsaved = !sentId && (hasContent(stored) || !!stored.resubmissionOf || !!stored.editOf)
  useEffect(() => {
    if (unsaved) saveDraft(uid, stored)
  }, [stored, uid, unsaved])
  // The update popup waits while this form has unsaved changes (they are kept in the draft).
  useUnsavedWork(unsaved, { hasDraft: true, flush: () => saveDraft(uid, stored) })

  // Load the statement into the draft (unless this draft already is that statement).
  const sourceLoaded = sourceMode === 'resend' ? stored.resubmissionOf === sourceId : stored.editOf === sourceId
  const resendPending = !!sourceId && !sourceLoaded
  const askReplace = resendPending && hasContent(stored) && !replaceOk
  useEffect(() => {
    if (!sourceId || !resendPending || askReplace) return
    let cancelled = false
    draftFromStatement(sourceId, sourceMode).then(
      (d) => {
        if (cancelled) return
        // Opened with the wrong form for this entry's type: switch to the right one.
        if ((d.type ?? 'weekly') !== type) {
          navigate(`/entry${d.type === 'daily' ? '/daily' : ''}?${sourceMode}=${sourceId}`, { replace: true })
          return
        }
        setDraft({ ...newDraft('', '', type), ...d, step: 2 })
      },
      (e) => !cancelled && setResendError(friendlyError(e)),
    )
    return () => {
      cancelled = true
    }
  }, [sourceId, sourceMode, resendPending, askReplace, type, navigate])
  const editing = !!draft.editOf

  const period: Period = daily
    ? { start: draft.week, end: draft.week, days: 1 }
    : periods?.periods.find((p) => p.end === draft.week) ?? {
    start: addDays(draft.week || latest, -6),
    end: draft.week || latest,
    days: 7,
  }

  const update = useCallback((patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch })), [])
  const goStep = (step: Draft['step']) => {
    update({ step })
    setShowErrors(false)
    window.scrollTo({ top: 0 })
  }

  const changeLine = useCallback(
    (i: number, fn: (l: DraftLine) => DraftLine) =>
      setDraft((d) => ({ ...d, lines: d.lines.map((l, j) => (j === i ? fn(l) : l)) })),
    [],
  )
  const removeLine = useCallback(
    (i: number, r: DraftLine) => {
      setDraft((d) => ({ ...d, lines: d.lines.filter((l) => l.labourer_id !== r.labourer_id) }))
      toast.info(S.entry.removed(r.name), {
        label: S.common.undo,
        onClick: () =>
          setDraft((d) =>
            d.lines.some((l) => l.labourer_id === r.labourer_id) || d.lines.length >= MAX_LABOURERS
              ? d
              : { ...d, lines: [...d.lines.slice(0, i), r, ...d.lines.slice(i)] },
          ),
      })
    },
    [toast],
  )

  const addLabourer = (l: Labourer) =>
    setDraft((d) =>
      d.lines.length >= MAX_LABOURERS || d.lines.some((x) => x.labourer_id === l.id)
        ? d
        : { ...d, road: d.road || road, lines: [...d.lines, newLine(l.id, l.full_name)] },
    )

  const copyLastWeek = async () => {
    setCopying(true)
    try {
      const lines = await lastWeekLines(uid, road, draft.section)
      const active = new Set((labourers.data ?? []).filter((l) => l.active).map((l) => l.id))
      const have = new Set(stored.lines.map((l) => l.labourer_id))
      const extra = lines
        .filter((l) => active.has(l.labourer_id) && !have.has(l.labourer_id))
        .slice(0, MAX_LABOURERS - stored.lines.length)
      const added = extra.length
      setDraft((d) => {
        const now = new Set(d.lines.map((l) => l.labourer_id))
        const next = [...d.lines, ...extra.filter((l) => !now.has(l.labourer_id))].slice(0, MAX_LABOURERS)
        return { ...d, road: d.road || road, lines: next }
      })
      if (added > 0) toast.success(S.entry.copiedLastWeek(added))
      else toast.info(S.entry.nothingToCopy)
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setCopying(false)
    }
  }

  const send = async () => {
    if (!online) {
      setConfirmSend(false)
      toast.error(S.entry.offlineBlocked)
      return
    }
    setSending(true)
    setSendError(null)
    try {
      if (draft.editOf) {
        const id = await saveEdit(draft, plans ?? [])
        clearDraft(uid, type)
        toast.success(S.entry.editSaved)
        navigate(`/statements/${id}`, { replace: true })
        return
      }
      const id = await submitStatement(draft, plans ?? [])
      clearDraft(uid, type)
      setSentId(id)
    } catch (e) {
      setSendError(friendlyError(e))
    } finally {
      setSending(false)
      setConfirmSend(false)
    }
  }

  const discard = () => {
    clearDraft(uid, type)
    setDraft(newDraft('', latest, type))
    setConfirmDiscard(false)
    toast.info(S.entry.draftDiscarded)
    if (editId) navigate(`/statements/${editId}`, { replace: true })
    else if (resendId) navigate('/entry', { replace: true })
  }

  const linePlans = plans ? draft.lines.map((l) => linePlan(l, plan, plans)) : []
  const totals =
    plans && linePlans.every(Boolean)
      ? computeTotals(draft.lines.map((l, i) => ({ line: l, plan: linePlans[i] as NonNullable<(typeof linePlans)[number]> })))
      : null
  const step1Problems = weekSiteProblems(draft, latest, plans, daily ? null : (periods?.periods ?? null), clock.today)
  const step2Problems = labourerProblems(draft, plans)
  const inactive = new Set((labourers.data ?? []).filter((l) => !l.active).map((l) => l.id))
  const problems = [
    ...allProblems(draft, plans, latest, daily ? null : (periods?.periods ?? null), clock.today),
    ...(plansQ.status === 'error' && !plans ? [plansQ.error] : []),
    ...draft.lines
      .filter((l) => inactive.has(l.labourer_id))
      .map((l) => `${l.name} is marked inactive. Turn them back on in Labourers first.`),
  ]
  const addedIds = useMemo(() => new Set(draft.lines.map((l) => l.labourer_id)), [draft.lines])

  if (sentId) return <SentScreen statementId={sentId} daily={daily} />

  const title = editing
    ? daily
      ? S.entry.editDailyTitle
      : S.entry.editTitle
    : draft.resubmissionOf
      ? S.entry.resendTitle
      : daily
        ? S.entry.dailyTitle
        : S.entry.title
  const stepName = (daily ? S.entry.stepNamesDaily : S.entry.stepNames)[draft.step - 1]

  if (resendError) {
    return (
      <Page title={title} back="/statements">
        <ErrorCard message={resendError} />
      </Page>
    )
  }
  if (askReplace) {
    return (
      <Page title={title} back="/statements">
        <ConfirmDialog
          open
          title={title}
          confirmLabel={S.entry.discardDraft}
          confirmVariant="danger"
          onConfirm={() => setReplaceOk(true)}
          onCancel={() => navigate('/entry', { replace: true })}
        >
          {S.entry.replaceDraft}
        </ConfirmDialog>
      </Page>
    )
  }
  if (resendPending || (roads.loading && !roads.all.length)) {
    return (
      <Page title={title}>
        <SkeletonList rows={3} />
      </Page>
    )
  }

  return (
    <Page
      title={title}
      bottomBar
      actions={
        (hasContent(stored) || stored.resubmissionOf || stored.editOf) && (
          <IconButton label={S.entry.discardDraft} tone="danger" onClick={() => setConfirmDiscard(true)}>
            <Trash2 className="size-5" aria-hidden="true" />
          </IconButton>
        )
      }
    >
      <div className="mx-auto max-w-2xl">
        <div className="mb-4">
          <p className="text-sm font-semibold text-primary">{S.entry.step(draft.step, 3, stepName)}</p>
          <div className="mt-2 grid grid-cols-3 gap-1.5" aria-hidden="true">
            {[1, 2, 3].map((n) => (
              <span key={n} className={`h-1.5 rounded-full ${n <= draft.step ? 'bg-primary' : 'bg-surface-2'}`} />
            ))}
          </div>
          {hasContent(stored) && <p className="mt-2 text-xs text-muted">{S.entry.draftSaved}</p>}
        </div>

        {!online && draft.step === 3 && (
          <Banner icon={WifiOff} tone="warning" className="mb-4">
            {S.entry.offlineBlocked}
          </Banner>
        )}

        {roads.error && !roads.all.length ? (
          <ErrorCard message={roads.error} onRetry={roads.reload} />
        ) : draft.step === 1 ? (
          <StepWeekSite
            draft={draft}
            roads={roads.mine}
            supervisorName={profile.full_name}
            plans={plans}
            plan={plan}
            periods={periods}
            period={period}
            daily={daily}
            today={clock.today}
            showErrors={showErrors}
            onChange={update}
          />
        ) : draft.step === 2 ? (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                icon={<Copy className="size-5" aria-hidden="true" />}
                loading={copying}
                disabled={!online || draft.lines.length >= MAX_LABOURERS}
                onClick={() => void copyLastWeek()}
              >
                {daily ? S.entry.copyLastEntry : S.entry.copyLastWeek}
              </Button>
              <Button
                icon={<UserPlus className="size-5" aria-hidden="true" />}
                onClick={() => setPickerOpen(true)}
                disabled={draft.lines.length >= MAX_LABOURERS}
              >
                {S.entry.addLabourer}
              </Button>
            </div>
            {draft.lines.length >= MAX_LABOURERS && <p className="text-sm text-muted">{S.entry.maxReached}</p>}
            {draft.lines.length === 0 ? (
              <EmptyState icon={Users} message={S.entry.noLabourers} hint={S.entry.noLabourersHint} />
            ) : !plans ? (
              plansQ.status === 'error' ? (
                <ErrorCard message={plansQ.error} onRetry={plansQ.reload} />
              ) : (
                <SkeletonList rows={2} />
              )
            ) : (
              draft.lines.map((l, i) => (
                <LabourerCard
                  key={l.labourer_id}
                  index={i}
                  line={l}
                  period={period}
                  daily={daily}
                  plans={plans}
                  entryPlan={plan}
                  plan={linePlans[i] ?? null}
                  onChange={changeLine}
                  onRemove={removeLine}
                />
              ))
            )}
            {showErrors && step2Problems.length > 0 && (
              <p role="alert" className="text-sm font-medium text-danger">
                {step2Problems[0]}
              </p>
            )}
          </div>
        ) : (
          <StepReview
            draft={draft}
            roadLabel={roadName(roads.all, draft.road)}
            daily={daily}
            plans={plans ?? []}
            plan={plan}
            problems={problems}
            sendError={sendError}
          />
        )}

        <ActionBar
          label={S.entry.actions}
          lead={
            <div className="flex items-center gap-3">
              <NetTotal net={totals ? totals.net : null} />
              {draft.step > 1 && (
                <Button
                  variant="secondary"
                  onClick={() => goStep((draft.step - 1) as Draft['step'])}
                  aria-label={S.common.back}
                >
                  <ArrowLeft className="size-5" aria-hidden="true" />
                </Button>
              )}
            </div>
          }
        >
          {draft.step < 3 ? (
            <Button
              size="lg"
              icon={<ArrowRight className="size-5" aria-hidden="true" />}
              onClick={() => {
                const p = draft.step === 1 ? step1Problems : step2Problems
                if (p.length) {
                  setShowErrors(true)
                  toast.error(p[0])
                  return
                }
                goStep((draft.step + 1) as Draft['step'])
              }}
            >
              {S.common.next}
            </Button>
          ) : (
            <Button
              size="lg"
              variant="success"
              icon={<Send className="size-5" aria-hidden="true" />}
              disabled={problems.length > 0}
              onClick={() => (online ? setConfirmSend(true) : toast.error(S.entry.offlineBlocked))}
            >
              {editing ? S.entry.saveChanges : S.entry.send}
            </Button>
          )}
        </ActionBar>
      </div>

      <LabourerPicker
        open={pickerOpen}
        road={road}
        labourers={labourers.data}
        loadError={labourers.status === 'error' ? labourers.error : undefined}
        onRetry={labourers.reload}
        addedIds={addedIds}
        count={draft.lines.length}
        onPick={addLabourer}
        onCreated={(l) => {
          addLabourer(l)
          labourers.reload()
        }}
        onClose={() => setPickerOpen(false)}
      />
      <ConfirmDialog
        open={confirmSend}
        title={editing ? S.entry.confirmEditTitle : S.entry.confirmTitle}
        confirmLabel={editing ? S.entry.saveChanges : S.entry.send}
        confirmVariant="success"
        loading={sending}
        onConfirm={() => void send()}
        onCancel={() => setConfirmSend(false)}
      >
        {editing ? S.entry.confirmEditBody(formatRupees(totals?.net ?? 0)) : S.entry.confirmBody(formatRupees(totals?.net ?? 0))}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirmDiscard}
        title={S.entry.discardDraft}
        confirmLabel={S.entry.discardDraft}
        confirmVariant="danger"
        onConfirm={discard}
        onCancel={() => setConfirmDiscard(false)}
      >
        {S.entry.discardConfirm}
      </ConfirmDialog>
    </Page>
  )
}
