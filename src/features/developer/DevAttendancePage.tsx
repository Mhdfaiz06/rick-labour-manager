import { useEffect, useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { FilterChips } from '../../components/ui/FilterChips'
import { IconButton } from '../../components/ui/IconButton'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { SkeletonList } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { formatDay } from '../../lib/dates'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { useRoads } from '../common/useRoads'
import { DevPage } from './DevPage'
import { AttendanceSheetEditor } from './AttendanceSheetEditor'
import { ATT_PAGE, deleteAttendance, deleteAttendanceFiltered, listAttendance, type AttFilter, type DevAttRow } from './api'

type Dialog = { kind: 'one'; row: DevAttRow } | { kind: 'all'; count: number } | null

/** Developer → Attendance: every sheet on every road. View, change (no deadline), delete, release days. */
export default function DevAttendancePage() {
  const toast = useToast()
  const roads = useRoads()
  const [f, setF] = useState<AttFilter>({})
  const [search, setSearch] = useState('')
  const [pages, setPages] = useState(1)
  const [editing, setEditing] = useState<number | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (search !== (f.search ?? '')) {
        setF((x) => ({ ...x, search: search || undefined }))
        setPages(1)
      }
    }, 350)
    return () => window.clearTimeout(t)
  }, [search, f.search])

  const list = useAsync(() => listAttendance(f, ATT_PAGE * pages), [JSON.stringify(f), pages])
  const set = (patch: Partial<AttFilter>) => {
    setF((x) => ({ ...x, ...patch }))
    setPages(1)
  }

  const phrase = dialog?.kind === 'all' ? `DELETE ${dialog.count} SHEETS` : 'DELETE'
  const doDelete = async () => {
    if (!dialog) return
    setBusy(true)
    try {
      const r = dialog.kind === 'one' ? await deleteAttendance(dialog.row.id) : await deleteAttendanceFiltered(f, dialog.count)
      toast.success(S.devAtt.deleted(r.deleted))
      setDialog(null)
      setTyped('')
      list.reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  const rows = list.data?.rows ?? []
  return (
    <DevPage title={S.dev.tabs.attendance}>
      <div className="flex flex-col gap-3">
        <div className="grid gap-2 sm:grid-cols-4">
          <Select
            id="da-road"
            label={S.att.road}
            value={f.road ?? ''}
            onChange={(e) => set({ road: e.target.value || undefined })}
            options={[{ value: '', label: S.devAtt.allRoads }, ...roads.all.map((r) => ({ value: r.code, label: r.name }))]}
          />
          <Input id="da-from" type="date" label={S.devAtt.from} value={f.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />
          <Input id="da-to" type="date" label={S.devAtt.to} value={f.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} />
          <Input id="da-q" label={S.devAtt.search} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <FilterChips
          label={S.attHistory.status}
          value={f.status ?? ''}
          onChange={(v) => set({ status: (v || undefined) as AttFilter['status'] })}
          options={[
            { value: '', label: S.attHistory.all },
            { value: 'billed', label: S.attHistory.billed },
            { value: 'unbilled', label: S.attHistory.unbilled },
          ]}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted">
            {list.data ? S.devAtt.count(list.data.total, list.data.billed) : '…'}
          </p>
          <Button
            variant="danger"
            icon={<Trash2 className="size-4" aria-hidden="true" />}
            disabled={!list.data?.total}
            onClick={() => list.data && setDialog({ kind: 'all', count: list.data.total })}
          >
            {S.devAtt.deleteAll(list.data?.total ?? 0)}
          </Button>
        </div>

        {list.status === 'error' && !list.data ? (
          <ErrorCard message={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <SkeletonList rows={5} />
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-muted">{S.devAtt.none}</p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {r.road_code} · {formatDay(r.work_date)}{' '}
                    {r.bill ? (
                      <Badge tone={r.bill.status === 'approved' ? 'accent' : 'warning'}>
                        {S.att.billedChip(r.bill.entry_no, S.status[r.bill.status] ?? r.bill.status)}
                      </Badge>
                    ) : (
                      <Badge>{S.attHistory.unbilled}</Badge>
                    )}
                  </p>
                  <p className="truncate text-sm text-muted">
                    {S.att.presentOf(r.present, r.labourers)} · {r.edited_by_name ?? r.marked_by_name}
                    {r.released.length > 0 && ` · ${S.devAtt.releasedShort}`}
                  </p>
                </div>
                <IconButton label={S.devAtt.edit(r.road_code, formatDay(r.work_date))} onClick={() => setEditing(r.id)}>
                  <Pencil className="size-5" aria-hidden="true" />
                </IconButton>
                <IconButton label={S.devAtt.deleteOne(r.road_code, formatDay(r.work_date))} tone="danger" onClick={() => setDialog({ kind: 'one', row: r })}>
                  <Trash2 className="size-5" aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        {list.data && rows.length < list.data.total && (
          <Button variant="secondary" onClick={() => setPages((p) => p + 1)}>
            {S.devAtt.more}
          </Button>
        )}
      </div>

      {editing !== null && <AttendanceSheetEditor id={editing} onClose={() => setEditing(null)} onSaved={list.reload} />}

      {dialog && (
        <Modal
          open
          onClose={() => {
            setDialog(null)
            setTyped('')
          }}
          locked={busy}
          title={dialog.kind === 'one' ? S.devAtt.deleteOneTitle(dialog.row.road_code, formatDay(dialog.row.work_date)) : S.devAtt.deleteAllTitle}
          footer={
            <div className="flex w-full justify-end gap-2">
              <Button variant="secondary" disabled={busy} onClick={() => setDialog(null)}>
                {S.common.cancel}
              </Button>
              <Button variant="danger" loading={busy} disabled={typed !== phrase} onClick={() => void doDelete()}>
                {S.dev.deleteBtn}
              </Button>
            </div>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="rounded-lg bg-danger/[var(--badge-alpha)] px-3 py-2 text-sm font-semibold text-danger">{S.devAtt.deleteWarn}</p>
            <Input
              id="da-type"
              label={S.devAtt.typeToConfirm(phrase)}
              value={typed}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
        </Modal>
      )}
    </DevPage>
  )
}
