import { useState } from 'react'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Textarea } from '../../components/ui/Textarea'
import { ToggleChip } from '../../components/ui/ToggleChip'
import { formatRupees } from '../../lib/money'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { reviewStatement } from './api'

interface Props {
  decision: 'approved' | 'rejected'
  statementId: string
  /** The version on screen: approving an entry that changed since is refused. */
  version: number
  net: number
  onDone: () => void
  onCancel: () => void
}

/** Approve (optional note) or Reject (reason required, quick picks). Mount per use. */
export function ReviewDialog({ decision, statementId, version, net, onDone, onCancel }: Props) {
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const reject = decision === 'rejected'

  const confirm = async () => {
    if (reject && !note.trim()) {
      setError(S.statements.rejectNeedsReason)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await reviewStatement(statementId, decision, note, version)
      onDone()
    } catch (e) {
      setError(friendlyError(e))
      setBusy(false)
    }
  }

  return (
    <ConfirmDialog
      open
      title={reject ? S.statements.rejectTitle : S.statements.approveTitle}
      confirmLabel={reject ? S.statements.reject : S.statements.approve}
      confirmVariant={reject ? 'danger' : 'success'}
      loading={busy}
      onConfirm={() => void confirm()}
      onCancel={onCancel}
    >
      <div className="flex flex-col gap-3">
        {!reject && <p>{S.statements.approveBody(formatRupees(net))}</p>}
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
