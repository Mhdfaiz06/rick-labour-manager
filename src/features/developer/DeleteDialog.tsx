import { useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Skeleton } from '../../components/ui/Skeleton'
import { S } from '../../lib/strings'
import type { Dependent } from './api'

interface Props {
  /** What is being deleted, e.g. "labourers · Ravi K". */
  what: string
  /** null while loading. */
  dependents: Dependent[] | null
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Shown before every delete: what else is affected, and the word DELETE must be typed. */
export function DeleteDialog({ what, dependents, busy, onConfirm, onCancel }: Props) {
  const [typed, setTyped] = useState('')
  // A record that others still point to (no cascade) can't be deleted: say so up front.
  const blocked = !!dependents?.some((d) => d.effect === 'blocks the delete')
  const ready = typed === 'DELETE' && dependents !== null && !blocked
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
        <p className="font-semibold break-all">{what}</p>
        <p className="rounded-lg bg-danger/[var(--badge-alpha)] px-3 py-2 text-sm font-semibold text-danger">
          {S.dev.deleteWarn}
        </p>
        {dependents === null ? (
          <Skeleton className="h-10" />
        ) : dependents.length === 0 ? (
          <p className="text-sm text-muted">{S.dev.nothingElse}</p>
        ) : (
          <div>
            <p className="text-sm font-semibold">{S.dev.affects}</p>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {dependents.map((d) => (
                <li
                  key={`${d.table}.${d.column}`}
                  className={d.effect === 'blocks the delete' ? 'text-danger' : ''}
                >
                  {S.dev.effect(d.count, `${d.table}.${d.column}`, d.effect)}
                </li>
              ))}
            </ul>
            {blocked && <p className="mt-2 text-sm font-semibold">{S.dev.blocked}</p>}
          </div>
        )}
        <Input
          id="type-delete"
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
