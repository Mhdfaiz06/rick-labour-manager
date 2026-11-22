import { useState, type FormEvent } from 'react'
import { Info, Pencil, Plus, Route, Trash2 } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Banner } from '../../components/ui/Banner'
import { Modal } from '../../components/ui/Modal'
import { Input } from '../../components/ui/Input'
import { IconButton } from '../../components/ui/IconButton'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { SkeletonList } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import type { Road } from '../../lib/database.types'
import { listRoads } from '../common/api'
import { addRoad, deleteRoad, updateRoad } from './api'
import { validateRoad } from './roadValidation'

function RoadSheet({
  road,
  onClose,
  onSaved,
}: {
  road: Road | null
  onClose: () => void
  onSaved: () => void
}) {
  const [code, setCode] = useState(road?.code ?? '')
  const [name, setName] = useState(road?.name ?? '')
  const [length, setLength] = useState(road?.length_km != null ? String(road.length_km) : '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const v = validateRoad(code, name, length)
    if (v.error) return setError(v.error)
    setBusy(true)
    setError(null)
    try {
      const input = { code, name: name.trim().replace(/\s+/g, ' '), length_km: v.km }
      if (road) await updateRoad(input)
      else await addRoad(input)
      onSaved()
    } catch (err) {
      setError(friendlyError(err))
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={road ? S.admin.editRoad : S.admin.addRoad}
      variant="sheet"
      locked={busy}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          id="road-code"
          label={S.admin.roadCode}
          hint={S.admin.roadCodeHint}
          value={code}
          disabled={!!road}
          maxLength={4}
          autoCapitalize="characters"
          autoComplete="off"
          placeholder="KK"
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
        />
        <Input
          id="road-name"
          label={S.admin.roadName}
          value={name}
          maxLength={60}
          placeholder="KK Road"
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          id="road-length"
          label={S.admin.roadLength}
          inputMode="decimal"
          value={length}
          placeholder="36.1"
          onChange={(e) => setLength(e.target.value)}
        />
        {error && (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" block loading={busy}>
          {S.common.save}
        </Button>
      </form>
    </Modal>
  )
}

export default function RoadsPage() {
  const toast = useToast()
  const roads = useAsync(listRoads, [])
  const [editing, setEditing] = useState<Road | null | 'new'>(null)
  const [removing, setRemoving] = useState<Road | null>(null)
  const [busy, setBusy] = useState(false)

  const remove = async () => {
    if (!removing) return
    setBusy(true)
    try {
      await deleteRoad(removing.code)
      toast.success(S.admin.roadDeleted)
      roads.reload()
    } catch (err) {
      toast.error(friendlyError(err))
    } finally {
      setBusy(false)
      setRemoving(null)
    }
  }

  return (
    <Page
      title={S.admin.roadsTitle}
      actions={
        <Button icon={<Plus className="size-5" aria-hidden="true" />} onClick={() => setEditing('new')}>
          {S.admin.addRoad}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Banner icon={Info}>{S.admin.roadNote}</Banner>
        {roads.status === 'error' && !roads.data ? (
          <ErrorCard message={roads.error} onRetry={roads.reload} />
        ) : !roads.data ? (
          <SkeletonList rows={2} />
        ) : roads.data.length === 0 ? (
          <EmptyState icon={Route} message={S.admin.noRoads} />
        ) : (
          <ul className="flex flex-col gap-2">
            {roads.data.map((r) => (
              <li
                key={r.code}
                className="flex items-center gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow)]"
              >
                <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/[var(--badge-alpha)] text-primary">
                  <Route className="size-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{r.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                    <Badge>{r.code}</Badge>
                    {r.length_km != null && <span>{S.home.roadKm(r.length_km)}</span>}
                  </div>
                </div>
                <IconButton label={`${S.common.edit} ${r.name}`} onClick={() => setEditing(r)}>
                  <Pencil className="size-5" aria-hidden="true" />
                </IconButton>
                <IconButton
                  tone="danger"
                  label={`${S.admin.removeRoad}: ${r.name}`}
                  onClick={() => setRemoving(r)}
                >
                  <Trash2 className="size-5" aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>
      {editing && (
        <RoadSheet
          road={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            toast.success(editing === 'new' ? S.admin.roadAdded : S.admin.roadSaved)
            setEditing(null)
            roads.reload()
          }}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        title={S.admin.removeRoad}
        confirmLabel={S.admin.removeRoad}
        confirmVariant="danger"
        loading={busy}
        onConfirm={remove}
        onCancel={() => setRemoving(null)}
      >
        {removing && S.admin.removeRoadConfirm(removing.name)}
      </ConfirmDialog>
    </Page>
  )
}
