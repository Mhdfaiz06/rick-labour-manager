import { useState } from 'react'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Textarea } from '../../components/ui/Textarea'
import { ToggleChip } from '../../components/ui/ToggleChip'
import { formatRupees } from '../../lib/money'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { reviewStatement, type LabourerRejection } from './api'

interface Props {
  decision: 'approved' | 'rejected'
  statementId: string
  /** The version on screen: approving an entry that changed since is refused. */
  version: number
  net: number
  /** Labourers the DGM rejected (approve only). */
  rejected?: (LabourerRejection & { name: string; net: number })[]
  onDone: () => void
  onCancel: () => void
}

/** Approve (optional note; maybe with some labourers rejected) or Reject (reason required). Mount per use. */
export function ReviewDialog({ decision, statementId, version, net, rejected = [], onDone, onCancel }: Props) {
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const reject = decision === 'rejected'
  const partial = !reject && rejected.length > 0
  const adjusted = net - rejected.reduce((n, r) => n + r.net, 0)

  const confirm = async () => {
    if (reject && !note.trim()) {
      setError(S.statements.rejectNeedsReason)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await reviewStatement(statementId, decision, note, version, reject ? [] : rejected)
      onDone()
    } catch (e) {
      setError(friendlyError(e))
      setBusy(false)
    }
  }

  return (
    <ConfirmDialog
      open
      title={reject ? S.statements.rejectTitle : partial ? S.statements.approvePartTitle : S.statements.approveTitle}
      confirmLabel={reject ? S.statements.reject : S.statements.approve}
      confirmVariant={reject ? 'danger' : 'success'}
      loading={busy}
      onConfirm={() => void confirm()}
      onCancel={onCancel}
    >
      <div className="flex flex-col gap-3">
        {!reject && !partial && <p>{S.statements.approveBody(formatRupees(net))}</p>}
        {partial && (
          <>
            <dl className="tabular grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted">{S.statements.entryTotal}</dt>
              <dd className="text-right">{formatRupees(net)}</dd>
              <dt className="text-muted">{S.statements.rejectedLabourers(rejected.length)}</dt>
              <dd className="text-right text-danger">− {formatRupees(net - adjusted)}</dd>
              <dt className="font-semibold">{S.statements.adjustedTotal}</dt>
              <dd className="text-right text-lg font-bold">{formatRupees(adjusted)}</dd>
            </dl>
            <ul className="flex flex-col gap-1 rounded-lg bg-danger/[var(--badge-alpha)] p-3 text-sm">
              {rejected.map((r) => (
                <li key={r.lineId}>
                  <span className="font-semibold">{r.name}</span> ({formatRupees(r.net)}): {r.reason}
                </li>
              ))}
            </ul>
            <p className="text-sm">{S.statements.approvePartBody}</p>
          </>
        )}
        {reject && (
          <div role="group" aria-label="Quick reasons" className="flex flex-wrap gap-2">
            {S.statements.quickReasons.map((r) => (
              <ToggleChip key={r} pressed={note === r} onToggle={() => setNote(note === r ? '' : r)}>
                {r}
              </ToggleChip>
            ))}
          </div>
        )}
        <Textarea
          id="review-note"
          label={reject ? S.statements.rejectReason : S.statements.approveNote}
          value={note}
          maxLength={500}
          error={error}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
    </ConfirmDialog>
  )
}
