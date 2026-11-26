import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AlertTriangle, CheckCheck, CloudOff, Info, Lock, UserX } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { ActionBar } from '../../components/layout/ActionBar'
import { Banner } from '../../components/ui/Banner'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { RoadSelector } from '../../components/ui/RoadSelector'
import { SearchInput } from '../../components/ui/SearchInput'
import { SkeletonList } from '../../components/ui/Skeleton'
import { SlideToConfirm } from '../../components/ui/SlideToConfirm'
import { useToast } from '../../components/ui/Toast'
import { useProfile } from '../../hooks/useAuth'
import { useAsync } from '../../hooks/useAsync'
import { useOnline } from '../../hooks/useOnline'
import { addDays, formatDay, formatDateTime } from '../../lib/dates'
import { friendlyError, isNetworkError } from '../../lib/errors'
import { sendKey } from '../../lib/refusal'
import { useRefusal } from '../../hooks/useRefusal'
import { RefusalBody, RefusalDialog } from '../../components/ui/RefusalDialog'
import { formatRupees } from '../../lib/money'
import { S } from '../../lib/strings'
import { getAttendance, saveAttendance, type AttendanceDay, type AttRow } from './api'
import { AttCard } from './AttCard'
import { clearAttDraft, loadAttDraft, saveAttDraft } from './attDraft'
import { useAttendanceRoad } from './useAttendanceRoad'
import { useUnsavedWork } from '../pwa/unsavedWork'

const SEARCH_FROM = 10 // labourers

/** Rows for every labourer on the road: the saved sheet (or a draft on this phone), the rest absent. */
function initialRows(day: AttendanceDay, draftRows: AttRow[] | null): AttRow[] {
  const byId = new Map<string, AttRow>()
  for (const r of draftRows ?? day.sheet?.rows ?? []) byId.set(r.labourer_id, r)
  for (const l of day.labourers) {
    if (!byId.has(l.id)) byId.set(l.id, { labourer_id: l.id, labourer_name: l.full_name, present: false, work: {}, extras: [] })
  }
  return [...byId.values()].sort((a, b) => a.labourer_name.localeCompare(b.labourer_name))
}

/** Home → Mark attendance: one screen. `?date=` (yesterday, before noon) and `?road=` come from Live attendance. */
export default function MarkAttendancePage() {
  const [params] = useSearchParams()
  const att = useAttendanceRoad(params.get('road'))
  const date = params.get('date') ?? undefined
  const day = useAsync(() => (att.road ? getAttendance(att.road, date) : Promise.resolve(null)), [att.road, date])
  const d = day.data && day.data.road_code === att.road ? day.data : null

  // Pinned under the title: the date, until when it can be changed, and the road (2+ roads).
  const sub = (
    <div className="mx-auto flex max-w-2xl flex-col gap-2 px-4 pb-2">
      {d && (
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          <span className="font-semibold">{formatDay(d.date)}</span>
          <span className="inline-flex items-center gap-1 text-muted">
            {!d.editable && <Lock className="size-4" aria-hidden="true" />}
            {!d.editable
              ? d.bill
                ? S.att.lockedBill(d.bill.entry_no)
                : S.att.lockedDeadline(formatDay(addDays(d.date, 1)))
              : S.att.editableUntil(formatDay(addDays(d.date, 1)))}
          </span>
        </p>
      )}
      {att.showSelector && att.road && (
        <RoadSelector label={S.att.road} roads={att.roads} value={att.road} onChange={att.setRoad} />
      )}
    </div>
  )

  return (
    <Page title={d ? S.att.markTitle(formatDay(d.date)) : S.att.mark} shortTitle={S.att.mark} back bottomBar sub={sub}>
      <div className="mx-auto flex max-w-2xl flex-col gap-3">
        {att.error ? (
          <ErrorCard message={att.error} />
        ) : !att.loading && !att.road ? (
          <EmptyState icon={Info} message={S.att.noRoad} />
        ) : day.status === 'error' && !d ? (
          <ErrorCard message={day.error} onRetry={day.reload} />
        ) : !d ? (
          <SkeletonList rows={5} />
        ) : (
          <Sheet key={`${d.road_code}-${d.date}-${d.sheet?.version ?? 0}`} day={d} />
        )}
      </div>
    </Page>
  )
}

function Sheet({ day }: { day: AttendanceDay }) {
  const profile = useProfile()
  const toast = useToast()
  const navigate = useNavigate()
  const online = useOnline()
  const serverVersion = day.sheet?.version ?? null
  // A draft on this phone counts only if it was made on the sheet as it is now.
  const [draft] = useState(() => {
    const x = loadAttDraft(profile.id, day.road_code, day.date)
    return x && x.version === serverVersion ? x : null
  })
  const [rows, setRows] = useState<AttRow[]>(() => initialRows(day, draft?.rows ?? null))
  const [dirty, setDirty] = useState(!!draft)
  const [notSynced, setNotSynced] = useState(!!draft?.pending)
  const [q, setQ] = useState('')
  const saving = useRef(false)
  const works = useMemo(() => (day.plan?.components ?? []).filter((c) => c.kind === 'work'), [day.plan])
  const readOnly = !day.editable
  // Already paid in a typed entry for this day: can't be marked present (the server refuses it).
  const inEntry = useMemo(() => {
    const m = new Map<string, string>()
    for (const x of day.in_entries ?? [])
      m.set(x.labourer_id, S.refusal.clashEntryName(x.entry_no, x.entry_type, false))
    return m
  }, [day.in_entries])
  const refused = useRefusal(sendKey(rows))

  // The update popup waits while there are changes not saved on the server (they are in the draft).
  useUnsavedWork(dirty && !readOnly, {
    hasDraft: true,
    flush: () => saveAttDraft(profile.id, { road: day.road_code, date: day.date, version: serverVersion, rows, pending: notSynced }),
  })

  // Keep every change on the phone until it is saved.
  useEffect(() => {
    if (dirty && !readOnly)
      saveAttDraft(profile.id, { road: day.road_code, date: day.date, version: serverVersion, rows, pending: notSynced })
  }, [dirty, readOnly, rows, notSynced, profile.id, day.road_code, day.date, serverVersion])

  const update = (id: string, fn: (r: AttRow) => AttRow) => {
    setRows((rs) => rs.map((r) => (r.labourer_id === id ? fn(r) : r)))
    setDirty(true)
  }
  const markAll = () => {
    setRows((rs) => rs.map((r) => ({ ...r, present: !inEntry.has(r.labourer_id) || r.present })))
    setDirty(true)
  }

  const send = async (silent: boolean): Promise<boolean> => {
    if (saving.current) return false
    saving.current = true
    try {
      await saveAttendance(day.road_code, day.date, rows, serverVersion)
      clearAttDraft(profile.id, day.road_code, day.date)
      setNotSynced(false)
      setDirty(false)
      toast.success(serverVersion ? S.att.updated : S.att.saved)
      const today = day.date === day.today
      navigate(`/attendance/live?road=${day.road_code}&tab=${today ? 'today' : 'week'}`, { replace: true })
      return true
    } catch (e) {
      if (isNetworkError(e)) {
        saveAttDraft(profile.id, { road: day.road_code, date: day.date, version: serverVersion, rows, pending: true })
        setNotSynced(true)
        setDirty(true)
        if (!silent) toast.info(S.att.keptOffline)
      } else if (!silent) {
        refused.refuse(friendlyError(e))
      }
      return false
    } finally {
      saving.current = false
    }
  }

  // Not synced: try again when the phone is back online, and every 20 seconds.
  useEffect(() => {
    if (!notSynced || !online) return
    const t = window.setTimeout(() => void send(true), 1500)
    const i = window.setInterval(() => void send(true), 20_000)
    return () => {
      window.clearTimeout(t)
      window.clearInterval(i)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- send uses the latest rows; restart only on these
  }, [notSynced, online])

  const present = rows.filter((r) => r.present)
  const lockedPresent = present.filter((r) => inEntry.has(r.labourer_id))
  const markAbsent = () => {
    setRows((rs) => rs.map((r) => (inEntry.has(r.labourer_id) ? { ...r, present: false, work: {}, extras: [] } : r)))
    setDirty(true)
    refused.closePopup()
  }
  const blocked = lockedPresent.length > 0 || refused.blocked
  const workCounts = works.map((w) => ({ code: w.code, n: present.filter((r) => r.work[w.code]).length }))
  const extras = present.reduce((n, r) => n + r.extras.reduce((m, e) => m + (e.amount || 0), 0), 0)
  const shown = q.trim()
    ? rows.filter((r) => r.labourer_name.toLowerCase().includes(q.trim().toLowerCase()))
    : rows
  const edited = day.sheet?.edited_by_name ?? day.sheet?.marked_by_name
  const editedAt = day.sheet?.edited_at ?? day.sheet?.marked_at

  return (
    <>
      {day.sheet && edited && editedAt && (
        <p className="text-sm text-muted">{S.att.lastEdited(edited, formatDateTime(editedAt))}</p>
      )}
      {day.plan && (
        <p className="flex items-start gap-1.5 text-sm text-muted">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {S.att.planInfo(day.plan.name)}
        </p>
      )}
      {notSynced && (
        <Banner icon={CloudOff} tone="warning">
          <p className="font-semibold">{S.att.notSynced}</p>
          <p>{online ? S.att.retrying : S.att.waitingForNetwork}</p>
        </Banner>
      )}
      {readOnly && (
        <Banner icon={Lock} tone="info">
          {day.bill ? S.att.lockedBillLong(day.bill.entry_no) : S.att.lockedLong}
        </Banner>
      )}

      {!readOnly && lockedPresent.length > 0 && (
        <Banner icon={AlertTriangle} tone="danger">
          <p className="font-semibold">{S.refusal.inEntryBanner(lockedPresent.length)}</p>
          <p className="text-sm">{lockedPresent.map((r) => r.labourer_name).join(', ')}</p>
          <Button variant="danger" className="mt-2" icon={<UserX className="size-5" aria-hidden="true" />} onClick={markAbsent}>
            {S.refusal.markAbsent(lockedPresent.length)}
          </Button>
        </Banner>
      )}
      {refused.refusal && (
        <div role="alert" className="rounded-[var(--radius-card)] border-2 border-danger bg-surface p-4">
          <RefusalBody refusal={refused.refusal} />
        </div>
      )}
      <RefusalDialog
        refusal={refused.refusal}
        open={refused.popupOpen}
        title={S.refusal.notSaved}
        onClose={refused.closePopup}
        actions={
          refused.refusal?.kind === 'stale' ? (
            <Button block onClick={() => window.location.reload()}>
              {S.refusal.openAgain}
            </Button>
          ) : lockedPresent.length > 0 ? (
            <Button variant="danger" block icon={<UserX className="size-5" aria-hidden="true" />} onClick={markAbsent}>
              {S.refusal.markAbsent(lockedPresent.length)}
            </Button>
          ) : undefined
        }
      />

      {readOnly && !day.sheet ? (
        <EmptyState icon={Info} message={S.att.notMarked} />
      ) : rows.length === 0 ? (
        <EmptyState icon={Info} message={S.att.noLabourers} hint={S.att.noLabourersHint} />
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {rows.length > SEARCH_FROM && (
              <SearchInput className="min-w-0 sm:flex-1" value={q} onChange={setQ} label={S.att.search} />
            )}
            {!readOnly && rows.some((r) => !r.present && !inEntry.has(r.labourer_id)) && (
              <Button variant="secondary" icon={<CheckCheck className="size-5" aria-hidden="true" />} onClick={markAll}>
                {S.att.markAll}
              </Button>
            )}
          </div>
          <ul className="flex flex-col gap-2">
            {shown.map((r) => (
              <AttCard
                key={r.labourer_id}
                row={r}
                works={works}
                readOnly={readOnly}
                inEntry={inEntry.get(r.labourer_id)}
                onChange={(fn) => update(r.labourer_id, fn)}
              />
            ))}
            {shown.length === 0 && <p className="py-6 text-center text-muted">{S.att.noMatch}</p>}
          </ul>
        </>
      )}

      {!readOnly && rows.length > 0 && (
        <ActionBar label={S.att.mark}>
          <div className="flex w-full flex-col gap-2">
            <p className="tabular text-center text-sm font-medium" aria-live="polite">
              {S.att.counter(present.length, rows.length)}
              {workCounts.map((w) => ` · ${w.code} ${w.n}`).join('')}
              {extras > 0 && ` · ${S.att.extrasShort} ${formatRupees(extras)}`}
            </p>
            <SlideToConfirm
              label={day.sheet ? S.att.slideUpdate : S.att.slideMark}
              doneLabel={S.att.slideDone}
              onConfirm={() => send(false)}
              disabled={blocked}
              disabledLabel={S.refusal.blockedSlide}
            />
          </div>
        </ActionBar>
      )}
    </>
  )
}
