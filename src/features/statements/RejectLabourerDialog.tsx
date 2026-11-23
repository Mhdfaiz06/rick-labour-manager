import { useState } from 'react'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Textarea } from '../../components/ui/Textarea'
import { ToggleChip } from '../../components/ui/ToggleChip'
import { S } from '../../lib/strings'

interface Props {
  name: string
  onConfirm: (reason: string) => void
  onCancel: () => void
}

/** Reason for rejecting one labourer (required). Nothing is saved until the DGM approves the entry. */
export function RejectLabourerDialog({ name, onConfirm, onCancel }: Props) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  return (
    <ConfirmDialog
      open
      title={S.statements.rejectLabourerTitle(name)}
      confirmLabel={S.common.ok}
      confirmVariant="danger"
      onConfirm={() => (reason.trim() ? onConfirm(reason.trim()) : setError(S.statements.rejectNeedsReason))}
      onCancel={onCancel}
    >
      <div className="flex flex-col gap-3">
        <div role="group" aria-label="Quick reasons" className="flex flex-wrap gap-2">
          {S.statements.labourerReasons.map((r) => (
            <ToggleChip key={r} pressed={reason === r} onToggle={() => setReason(reason === r ? '' : r)}>
              {r}
            </ToggleChip>
          ))}
        </div>
        <Textarea
          id="labourer-reject-reason"
          label={S.statements.rejectReason}
          value={reason}
          maxLength={300}
          error={error}
          onChange={(e) => setReason(e.target.value)}
        />
        <p className="text-sm text-muted">{S.statements.rejectLabourerNote}</p>
      </div>
    </ConfirmDialog>
  )
}
