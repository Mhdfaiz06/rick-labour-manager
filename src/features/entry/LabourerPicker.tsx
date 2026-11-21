import { useMemo, useState, type FormEvent } from 'react'
import { Check, Plus, UserPlus } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { SearchInput } from '../../components/ui/SearchInput'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { SkeletonList } from '../../components/ui/Skeleton'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { Banner } from '../../components/ui/Banner'
import { friendlyError } from '../../lib/errors'
import { formatShort } from '../../lib/dates'
import { MAX_LABOURERS } from '../../lib/wages'
import { S } from '../../lib/strings'
import { cn } from '../../lib/cn'
import type { Labourer } from '../../lib/database.types'
import { addLabourer, type LabourerWithLastSeen } from '../labourers/api'
import { AlertCircle } from 'lucide-react'

interface Props {
  open: boolean
  road: string
  labourers: LabourerWithLastSeen[] | undefined
  loadError?: string
  onRetry: () => void
  addedIds: Set<string>
  count: number
  onPick: (l: Labourer) => void
  onCreated: (l: Labourer) => void
  onClose: () => void
}

/** Bottom sheet: search the road's labourer list (recent first) or add a new labourer. */
export function LabourerPicker({ open, road, labourers, loadError, onRetry, addedIds, count, onPick, onCreated, onClose }: Props) {
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const full = count >= MAX_LABOURERS

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (labourers ?? [])
      .filter((l) => l.active && (!needle || l.full_name.toLowerCase().includes(needle)))
      .sort((a, b) => {
        // recently used first, then A–Z
        if ((a.last_week ?? '') !== (b.last_week ?? '')) return (b.last_week ?? '') < (a.last_week ?? '') ? -1 : 1
        return a.full_name.localeCompare(b.full_name)
      })
  }, [labourers, q])

  const create = async (e: FormEvent) => {
    e.preventDefault()
    const name = newName.trim().replace(/\s+/g, ' ')
    if (name.length < 2 || name.length > 80) {
      setError(S.labourers.badName)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const l = await addLabourer(road, name, null)
      onCreated(l)
      setAdding(false)
      setNewName('')
      setQ('')
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={S.entry.pickTitle}
      variant="sheet"
      footer={
        <Button block onClick={onClose}>
          {S.common.close}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        {full && (
          <Banner icon={AlertCircle} tone="warning">
            {S.entry.maxReached}
          </Banner>
        )}
        {adding ? (
          <form onSubmit={create} noValidate className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-border p-3">
            <Input
              id="new-labourer"
              label={S.entry.newLabourerName}
              value={newName}
              autoFocus
              autoComplete="off"
              maxLength={80}
              error={error}
              onChange={(e) => setNewName(e.target.value)}
            />
            <div className="flex gap-2">
              <Button variant="secondary" block onClick={() => setAdding(false)} disabled={busy}>
                {S.common.cancel}
              </Button>
              <Button type="submit" block loading={busy} disabled={full}>
                {S.entry.addLabourer}
              </Button>
            </div>
          </form>
        ) : (
          <>
            <SearchInput label={S.entry.searchLabourers} value={q} onChange={setQ} />
            <Button
              variant="secondary"
              block
              disabled={full}
              icon={<UserPlus className="size-5" aria-hidden="true" />}
              onClick={() => {
                setNewName(q.trim())
                setError(null)
                setAdding(true)
              }}
            >
              {S.entry.addNewLabourer}
            </Button>
          </>
        )}

        {loadError && !labourers ? (
          <ErrorCard message={loadError} onRetry={onRetry} />
        ) : !labourers ? (
          <SkeletonList rows={3} />
        ) : shown.length === 0 ? (
          <p className="py-4 text-center text-muted">{q ? S.entry.noMatch : S.labourers.empty}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {shown.map((l) => {
              const added = addedIds.has(l.id)
              return (
                <li key={l.id}>
                  <button
                    type="button"
                    disabled={added || full}
                    onClick={() => onPick(l)}
                    className={cn(
                      'flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-left',
                      added ? 'text-muted' : 'hover:bg-surface-2 disabled:opacity-50',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{l.full_name}</span>
                      {l.last_week && <span className="text-sm text-muted">{S.labourers.lastSeen(formatShort(l.last_week))}</span>}
                    </span>
                    {added ? (
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-accent">
                        <Check className="size-4" aria-hidden="true" />
                        {S.entry.alreadyAdded}
                      </span>
                    ) : (
                      <Plus className="size-5 text-primary" aria-hidden="true" />
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Modal>
  )
}
