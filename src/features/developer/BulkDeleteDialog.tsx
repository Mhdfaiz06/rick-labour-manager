import { useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { StatusBadge } from '../../components/ui/Badge'
import { Skeleton } from '../../components/ui/Skeleton'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useAsync } from '../../hooks/useAsync'
import { S } from '../../lib/strings'
import { entriesImpact, type EntryFilter, type EntryImpact } from './api'

interface Props {
  filter: EntryFilter
  includeApproved: boolean
  busy: boolean
  onConfirm: (impact: EntryImpact) => void
  onCancel: () => void
}

/** "Delete all (filtered)": exact count + status breakdown; type DELETE <n> ENTRIES. */
export function BulkDeleteDialog({ filter, includeApproved, busy, onConfirm, onCancel }: Props) {
  const [typed, setTyped] = useState('')
  const impact = useAsync(() => entriesImpact(filter), [JSON.stringify(filter)])
  const i = impact.data
  const phrase = i ? `DELETE ${i.entries} ENTRIES` : ''
  const needsTick = !!i && !i.filtered && (i.by_status.approved ?? 0) > 0 && !includeApproved
  const ready = !!i && i.entries > 0 && !needsTick && typed === phrase
  return (
    <Modal
      open
      onClose={onCancel}
      title={S.dev.deleteAllTitle}
      locked={busy}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {S.common.cancel}
          </Button>
          <Button variant="danger" onClick={() => i && onConfirm(i)} loading={busy} disabled={!ready}>
            {S.dev.deleteBtn}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="rounded-lg bg-danger/[var(--badge-alpha)] px-3 py-2 text-sm font-semibold text-danger">
          {S.dev.deleteWarn}
        </p>
        {impact.status === 'error' ? (
          <ErrorCard message={impact.error} onRetry={impact.reload} />
        ) : !i ? (
          <Skeleton className="h-16" />
        ) : (
          <div className="flex flex-col gap-2 text-sm">
            <p className="text-lg font-bold">{S.dev.willDeleteCount(i.entries)}</p>
            <p className="font-semibold">{S.dev.breakdown}</p>
            <ul className="flex flex-wrap gap-2">
              {Object.entries(i.by_status).map(([status, n]) => (
                <li key={status} className="flex items-center gap-1 tabular">
                  <StatusBadge status={status} /> {n}
                </li>
              ))}
            </ul>
            <p>{S.dev.lines(i.lines)}</p>
            {i.linked > 0 && (
              <p>
                {S.dev.linkedRevisions} <span className="font-semibold tabular">{i.linked}</span>
              </p>
            )}
            {needsTick && <p className="font-semibold text-danger">{S.dev.noFilterApproved}</p>}
          </div>
        )}
        {i && i.entries > 0 && (
          <Input
            id="type-delete-all"
            label={S.dev.typeDeleteCount(i.entries)}
            value={typed}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={needsTick}
            onChange={(e) => setTyped(e.target.value.trim().replace(/\s+/g, ' '))}
          />
        )}
      </div>
    </Modal>
  )
}
