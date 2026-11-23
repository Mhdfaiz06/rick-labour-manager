import { useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { StatusBadge } from '../../components/ui/Badge'
import { Skeleton } from '../../components/ui/Skeleton'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useAsync } from '../../hooks/useAsync'
import { formatDate, formatDateTime } from '../../lib/dates'
import { formatRupees } from '../../lib/money'
import { S } from '../../lib/strings'
import { entryDetail, type EntryRow } from './api'

interface Props {
  entry: EntryRow
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Delete one entry: its details, what goes with it, and the word DELETE typed. */
export function EntryDeleteDialog({ entry, busy, onConfirm, onCancel }: Props) {
  const [typed, setTyped] = useState('')
  const detail = useAsync(() => entryDetail(entry.id), [entry.id])
  const impact = detail.data?.impact
  const ready = typed === 'DELETE' && !!impact
  return (
    <Modal
      open
      onClose={onCancel}
      title={S.dev.deleteTitle}
      locked={busy}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {S.common.cancel}
          </Button>
          <Button variant="danger" onClick={onConfirm} loading={busy} disabled={!ready}>
            {S.dev.deleteBtn}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold">{S.dev.entryTitle(entry.entry_no)}</p>
          <StatusBadge status={entry.status} />
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted">{S.statements.road}</dt>
          <dd>{entry.road_code}</dd>
          <dt className="text-muted">{S.statements.weekEnding}</dt>
          <dd>{formatDate(entry.week_ending)}</dd>
          <dt className="text-muted">{S.statements.section}</dt>
          <dd className="break-words">{entry.section}</dd>
          <dt className="text-muted">{S.dev.supervisor}</dt>
          <dd>{entry.supervisor_name}</dd>
          <dt className="text-muted">{S.statements.net}</dt>
          <dd className="tabular">{formatRupees(entry.total_net)}</dd>
          <dt className="text-muted">{S.statements.submitted}</dt>
          <dd>{formatDateTime(entry.created_at)}</dd>
        </dl>
        <p className="rounded-lg bg-danger/[var(--badge-alpha)] px-3 py-2 text-sm font-semibold text-danger">
          {S.dev.deleteWarn}
        </p>
        {detail.status === 'error' ? (
          <ErrorCard message={detail.error} onRetry={detail.reload} />
        ) : !impact ? (
          <Skeleton className="h-12" />
        ) : (
          <div className="text-sm">
            <p className="font-semibold">{S.dev.willDelete}</p>
            <ul className="mt-1 list-disc pl-5">
              <li>{S.dev.entryTitle(entry.entry_no)}</li>
              <li>{S.dev.lines(impact.lines)}</li>
            </ul>
            {impact.revisions.length > 0 && (
              <>
                <p className="mt-2 font-semibold">{S.dev.linkedRevisions}</p>
                <ul className="mt-1 flex flex-wrap gap-2">
                  {impact.revisions.map((r) => (
                    <li key={r.id} className="flex items-center gap-1">
                      #{r.entry_no} <StatusBadge status={r.status} />
                    </li>
                  ))}
                </ul>
              </>
            )}
            {entry.resubmission_of_no && <p className="mt-2 text-muted">{S.dev.keptOriginal}</p>}
          </div>
        )}
        <Input
          id="type-delete-entry"
          label={S.dev.typeDelete}
          value={typed}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          onChange={(e) => setTyped(e.target.value.trim())}
        />
      </div>
    </Modal>
  )
}
