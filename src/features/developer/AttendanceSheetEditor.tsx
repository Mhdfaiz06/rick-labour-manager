import { useState } from 'react'
import { AlertTriangle, Unlock } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { StatusBadge } from '../../components/ui/Badge'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { SkeletonList } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { formatDay, formatShort } from '../../lib/dates'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { AttCard } from '../attendance/AttCard'
import type { AttRow } from '../attendance/api'
import { attendanceDetail, releaseDays, saveAttendanceDev, type DevAttDetail } from './api'
import { useUnsavedWork } from '../pwa/unsavedWork'

/**
 * Developer: change one attendance sheet (no deadline). A day in an APPROVED bill must be released first –
 * releasing lets the attendance change; it never changes the bill's money.
 */
export function AttendanceSheetEditor({ id, onClose, onSaved }: { id: number; onClose: () => void; onSaved: () => void }) {
  useUnsavedWork(true, { hasDraft: false })
  const q = useAsync(() => attendanceDetail(id), [id])
  return (
    <Modal open onClose={onClose} variant="sheet" title={q.data ? `${q.data.road_code} · ${formatDay(q.data.work_date)}` : S.devAtt.sheet}>
      {q.status === 'error' && !q.data ? (
        <ErrorCard message={q.error} onRetry={q.reload} />
      ) : !q.data ? (
        <SkeletonList rows={4} />
      ) : (
        <Editor key={q.data.version + JSON.stringify(q.data.bill)} d={q.data} reload={q.reload} onSaved={onSaved} />
      )}
    </Modal>
  )
}

function Editor({ d, reload, onSaved }: { d: DevAttDetail; reload: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [rows, setRows] = useState<AttRow[]>(() => {
    const byId = new Map(d.sheet.rows.map((r) => [r.labourer_id, r]))
    for (const l of d.road_labourers)
      if (l.active && !byId.has(l.id)) byId.set(l.id, { labourer_id: l.id, labourer_name: l.full_name, present: false, work: {}, extras: [] })
    return [...byId.values()].sort((a, b) => a.labourer_name.localeCompare(b.labourer_name))
  })
  const [busy, setBusy] = useState(false)
  const [release, setRelease] = useState<DevAttDetail['bills'][number] | null>(null)
  const works = (d.plan?.components ?? []).filter((c) => c.kind === 'work')
  const approved = d.bill?.status === 'approved'

  const save = async () => {
    setBusy(true)
    try {
      await saveAttendanceDev(d.id, d.version, rows)
      toast.success(S.devAtt.saved)
      onSaved()
      reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        {S.att.lastEdited(d.edited_by_name ?? d.marked_by_name, formatShort(d.work_date))} · {S.devAtt.noDeadline}
      </p>
      {d.bills.length > 0 && (
        <div className="rounded-[var(--radius-card)] border-2 border-danger/50 bg-danger/[var(--badge-alpha)] p-3">
          <p className="flex items-center gap-2 font-semibold text-danger">
            <AlertTriangle className="size-5" aria-hidden="true" />
            {approved ? S.devAtt.inApproved(d.bill!.entry_no) : S.devAtt.inBill}
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {d.bills.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">#{b.entry_no}</span>
                <StatusBadge status={b.status} />
                <span className="text-muted">
                  {formatShort(b.period_start)} – {formatShort(b.period_end)}
                </span>
                <Button variant="danger" icon={<Unlock className="size-4" aria-hidden="true" />} onClick={() => setRelease(b)}>
                  {S.devAtt.release}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {d.released.length > 0 && (
        <p className="text-sm text-warning">
          {S.devAtt.releasedFrom(d.released.map((r) => `#${r.entry_no} (${r.reason})`).join(', '))}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <AttCard
            key={r.labourer_id}
            row={r}
            works={works}
            readOnly={approved}
            onChange={(fn) => setRows((rs) => rs.map((x) => (x.labourer_id === r.labourer_id ? fn(x) : x)))}
          />
        ))}
      </ul>
      {!approved && (
        <Button size="lg" loading={busy} onClick={() => void save()}>
          {S.devAtt.save}
        </Button>
      )}
      {release && (
        <ReleaseDialog
          bill={release}
          date={d.work_date}
          onCancel={() => setRelease(null)}
          onDone={() => {
            setRelease(null)
            onSaved()
            reload()
          }}
        />
      )}
    </div>
  )
}

/** Strong warning; a reason and typing RELEASE are required. */
function ReleaseDialog({
  bill,
  date,
  onCancel,
  onDone,
}: {
  bill: DevAttDetail['bills'][number]
  date: string
  onCancel: () => void
  onDone: () => void
}) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = reason.trim().length >= 3 && typed === 'RELEASE'
  const go = async () => {
    setBusy(true)
    try {
      await releaseDays(bill.id, [date], reason.trim())
      toast.success(S.devAtt.released)
      onDone()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onCancel}
      title={S.devAtt.releaseTitle(formatDay(date), bill.entry_no)}
      locked={busy}
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {S.common.cancel}
          </Button>
          <Button variant="danger" loading={busy} disabled={!ready} onClick={() => void go()}>
            {S.devAtt.release}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="rounded-lg bg-danger/[var(--badge-alpha)] px-3 py-2 text-sm font-semibold text-danger">
          {bill.status === 'approved' ? S.devAtt.releaseWarnApproved : S.devAtt.releaseWarn}
        </p>
        <Input id="rel-reason" label={S.devAtt.reason} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        <Input
          id="rel-type"
          label={S.devAtt.typeRelease}
          value={typed}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          onChange={(e) => setTyped(e.target.value)}
        />
      </div>
    </Modal>
  )
}
