import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { IconButton } from '../../components/ui/IconButton'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { FilterChips } from '../../components/ui/FilterChips'
import { Segmented } from '../../components/ui/Segmented'
import { TypeBadge } from '../statements/TypeBadge'
import { entryTitle } from '../../lib/entryTitle'
import { StatusBadge } from '../../components/ui/Badge'
import { SkeletonList } from '../../components/ui/Skeleton'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { formatRupees } from '../../lib/money'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { DevPage } from './DevPage'
import { EntryDeleteDialog } from './EntryDeleteDialog'
import { BulkDeleteDialog } from './BulkDeleteDialog'
import {
  deleteEntries,
  deleteEntry,
  ENTRY_PAGE,
  isFiltered,
  listEntries,
  profileOptions,
  type EntryFilter,
  type EntryImpact,
  type EntryRow,
} from './api'

const STATUSES = ['pending', 'approved', 'rejected', 'labour_rejected', 'superseded']

type Dialog = { kind: 'one'; entry: EntryRow } | { kind: 'all' }

export default function EntriesPage() {
  const toast = useToast()
  const [f, setF] = useState<EntryFilter>({})
  const [search, setSearch] = useState('')
  const [pages, setPages] = useState(1)
  const [includeApproved, setIncludeApproved] = useState(false)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [busy, setBusy] = useState(false)
  const people = useAsync(profileOptions, [])

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (search !== (f.search ?? '')) {
        setF((x) => ({ ...x, search: search || undefined }))
        setPages(1)
      }
    }, 350)
    return () => window.clearTimeout(t)
  }, [search, f.search])

  const key = JSON.stringify(f)
  const list = useAsync(async () => {
    const rows: EntryRow[] = []
    let total = 0
    let byStatus: Record<string, number> = {}
    for (let p = 0; p < pages; p++) {
      const r = await listEntries(f, p * ENTRY_PAGE)
      rows.push(...r.rows)
      total = r.total
      byStatus = r.by_status
      if (r.rows.length < ENTRY_PAGE) break
    }
    return { rows, total, byStatus }
  }, [key, pages])

  const set = (patch: Partial<EntryFilter>) => {
    setF((x) => ({ ...x, ...patch }))
    setPages(1)
  }
  const clear = () => {
    setF({})
    setSearch('')
    setPages(1)
  }

  const total = list.data?.total ?? 0
  const approved = list.data?.byStatus.approved ?? 0
  const filtered = isFiltered(f)
  const bulkBlocked = total === 0 || (!filtered && approved > 0 && !includeApproved)

  const doDelete = async (fn: () => Promise<{ deleted: number }>) => {
    setBusy(true)
    try {
      const r = await fn()
      toast.success(S.dev.entriesDeleted(r.deleted))
      setDialog(null)
      list.reload()
    } catch (e) {
      toast.error(friendlyError(e))
      setDialog(null)
      list.reload()
    } finally {
      setBusy(false)
    }
  }

  return (
    <DevPage title={S.dev.tabs.entries}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">{S.dev.entriesIntro}</p>
        <Segmented<string>
          label={S.statements.entryType}
          value={f.type ?? ''}
          onChange={(v) => set({ type: v || undefined })}
          options={[
            { value: '', label: S.statements.typeAll },
            { value: 'daily', label: S.statements.typeDaily },
            { value: 'weekly', label: S.statements.typeWeekly },
          ]}
        />
        <FilterChips
          label={S.dev.status}
          value={f.status ?? ''}
          onChange={(v) => set({ status: v || undefined })}
          options={[
            { value: '', label: S.dev.anyStatus },
            ...STATUSES.map((s) => ({ value: s, label: S.status[s] })),
          ]}
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            id="ef-by"
            label={S.dev.supervisor}
            value={f.submitted_by ?? ''}
            onChange={(e) => set({ submitted_by: e.target.value || undefined })}
            options={[{ value: '', label: S.dev.anyone }, ...(people.data ?? [])]}
          />
          <Input
            id="ef-from"
            type="date"
            label={S.dev.weekFrom}
            value={f.from ?? ''}
            onChange={(e) => set({ from: e.target.value || undefined })}
          />
          <Input
            id="ef-to"
            type="date"
            label={S.dev.weekTo}
            value={f.to ?? ''}
            onChange={(e) => set({ to: e.target.value || undefined })}
          />
          <Input
            id="ef-search"
            type="search"
            label={S.dev.searchEntries}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-3">
          <span className="tabular text-sm font-semibold">
            {S.dev.entriesCount(list.data?.rows.length ?? 0, total)}
          </span>
          {filtered && (
            <Button variant="secondary" onClick={clear}>
              {S.dev.clearFilters}
            </Button>
          )}
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-[var(--color-danger)]"
              checked={includeApproved}
              onChange={(e) => setIncludeApproved(e.target.checked)}
              aria-describedby="ef-incl-hint"
            />
            {S.dev.includeApproved}
          </label>
          <span id="ef-incl-hint" className="sr-only">
            {S.dev.includeApprovedHint}
          </span>
          <Button
            variant="danger"
            className="ml-auto"
            disabled={bulkBlocked || !list.data}
            onClick={() => setDialog({ kind: 'all' })}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            {S.dev.deleteAll(total)}
          </Button>
          {!filtered && approved > 0 && !includeApproved && (
            <p className="w-full text-xs text-muted">{S.dev.includeApprovedHint}</p>
          )}
        </div>

        {list.status === 'error' && !list.data ? (
          <ErrorCard message={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <SkeletonList rows={5} />
        ) : list.data.rows.length === 0 ? (
          <p className="py-6 text-center text-muted">{S.dev.noEntries}</p>
        ) : (
          <>
            <ul className="divide-y divide-border rounded-[var(--radius-card)] border border-border bg-surface">
              {list.data.rows.map((e) => (
                <li key={e.id} className="flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/statements/${e.id}`} className="font-semibold text-primary underline-offset-2 hover:underline">
                        #{e.entry_no}
                      </Link>
                      <StatusBadge status={e.status} />
                      {e.resubmission_of_no && (
                        <span className="text-xs text-muted">{S.dev.resentFrom(e.resubmission_of_no)}</span>
                      )}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm break-words">
                      <TypeBadge type={e.entry_type} source={e.source} />
                      {e.road_code} · {entryTitle(e, true)} · {e.section}
                    </p>
                    <p className="text-sm text-muted">
                      {e.supervisor_name} · {e.labourer_count} {S.statements.labourers.toLowerCase()} ·{' '}
                      <span className="tabular">{formatRupees(e.total_net)}</span>
                    </p>
                  </div>
                  <IconButton label={`${S.dev.deleteEntry} #${e.entry_no}`} onClick={() => setDialog({ kind: 'one', entry: e })}>
                    <Trash2 className="size-5 text-danger" aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
            {list.data.rows.length < total && (
              <Button variant="secondary" onClick={() => setPages(pages + 1)} loading={list.status === 'loading'}>
                {S.dev.loadMore}
              </Button>
            )}
          </>
        )}
      </div>

      {dialog?.kind === 'one' && (
        <EntryDeleteDialog
          entry={dialog.entry}
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={() => doDelete(() => deleteEntry(dialog.entry.id))}
        />
      )}
      {dialog?.kind === 'all' && (
        <BulkDeleteDialog
          filter={f}
          includeApproved={includeApproved}
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={(i: EntryImpact) => doDelete(() => deleteEntries(f, i.entries, includeApproved))}
        />
      )}
    </DevPage>
  )
}
