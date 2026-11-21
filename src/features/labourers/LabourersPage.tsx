import { useMemo, useState } from 'react'
import { HardHat, Pencil, Phone, UserPlus } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { IconButton } from '../../components/ui/IconButton'
import { Segmented } from '../../components/ui/Segmented'
import { SearchInput } from '../../components/ui/SearchInput'
import { Switch } from '../../components/ui/Switch'
import { SkeletonList } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { Badge } from '../../components/ui/Badge'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { readStore, writeStore } from '../../lib/storage'
import { formatDate } from '../../lib/dates'
import { formatPhone } from '../../lib/phone'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { cn } from '../../lib/cn'
import type { Labourer } from '../../lib/database.types'
import { useRoads } from '../common/useRoads'
import { listLabourers, updateLabourer, type LabourerWithLastSeen } from './api'
import { LabourerFormSheet } from './LabourerFormSheet'

const ROAD_KEY = 'rick.labourersRoad'

export default function LabourersPage() {
  const roads = useRoads()
  const toast = useToast()
  const [picked, setPicked] = useState(() => readStore(ROAD_KEY) ?? '')
  const road = roads.mine.find((r) => r.code === picked)?.code ?? roads.mine[0]?.code ?? ''
  const [q, setQ] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [form, setForm] = useState<{ labourer: Labourer | null; n: number } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const list = useAsync(() => (road ? listLabourers(road) : Promise.resolve([])), [road])

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (list.data ?? []).filter(
      (l) => (showInactive || l.active) && (!needle || l.full_name.toLowerCase().includes(needle)),
    )
  }, [list.data, q, showInactive])

  const replace = (l: Labourer) => {
    const rows = list.data ?? []
    const old = rows.find((x) => x.id === l.id)
    const merged: LabourerWithLastSeen = { ...l, last_week: old?.last_week ?? null }
    list.setData(old ? rows.map((x) => (x.id === l.id ? merged : x)) : [...rows, merged].sort((a, b) => a.full_name.localeCompare(b.full_name)))
  }

  const toggleActive = async (l: LabourerWithLastSeen) => {
    setBusyId(l.id)
    try {
      const saved = await updateLabourer(l.id, { active: !l.active })
      replace(saved)
      toast.success(saved.active ? S.labourers.reactivated(saved.full_name) : S.labourers.deactivated(saved.full_name))
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Page
      title={S.labourers.title}
      actions={
        <span className="hidden sm:block">
          <Button
            icon={<UserPlus className="size-5" aria-hidden="true" />}
            onClick={() => setForm({ labourer: null, n: Date.now() })}
            disabled={!road}
          >
            {S.labourers.add}
          </Button>
        </span>
      }
    >
      <div className="flex flex-col gap-4">
        {roads.mine.length > 1 && (
          <Segmented
            label="Road"
            value={road}
            onChange={(v) => {
              writeStore(ROAD_KEY, v)
              setPicked(v)
            }}
            options={roads.mine.map((r) => ({ value: r.code, label: r.name }))}
          />
        )}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SearchInput className="flex-1" label={S.labourers.search} value={q} onChange={setQ} />
          <Switch checked={showInactive} onChange={setShowInactive} label={S.labourers.showInactive} showLabel />
        </div>
        <Button
          className="sm:!hidden"
          block
          icon={<UserPlus className="size-5" aria-hidden="true" />}
          onClick={() => setForm({ labourer: null, n: Date.now() })}
          disabled={!road}
        >
          {S.labourers.add}
        </Button>

        {roads.error && !roads.all.length ? (
          <ErrorCard message={roads.error} onRetry={roads.reload} />
        ) : list.status === 'error' && !list.data ? (
          <ErrorCard message={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <SkeletonList />
        ) : shown.length === 0 ? (
          <EmptyState icon={HardHat} message={q ? S.entry.noMatch : S.labourers.empty} />
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-[var(--radius-card)] border border-border bg-surface">
            {shown.map((l) => (
              <li key={l.id} className={cn('flex items-center gap-2 py-2 pr-2 pl-4', !l.active && 'bg-surface-2')}>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    <span className="truncate">{l.full_name}</span>
                    {!l.active && <Badge>{S.labourers.inactive}</Badge>}
                  </p>
                  <p className="flex flex-wrap gap-x-3 text-sm text-muted">
                    {l.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="size-3.5" aria-hidden="true" />
                        {formatPhone(l.phone)}
                      </span>
                    )}
                    <span>{l.last_week ? S.labourers.lastSeen(formatDate(l.last_week)) : S.labourers.neverUsed}</span>
                  </p>
                </div>
                <IconButton label={`${S.common.edit} ${l.full_name}`} onClick={() => setForm({ labourer: l, n: Date.now() })}>
                  <Pencil className="size-5" aria-hidden="true" />
                </IconButton>
                <Switch
                  checked={l.active}
                  disabled={busyId === l.id}
                  onChange={() => void toggleActive(l)}
                  label={`${S.labourers.active}: ${l.full_name}`}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {form && (
        <LabourerFormSheet
          key={form.n}
          open
          road={road}
          labourer={form.labourer}
          onClose={() => setForm(null)}
          onSaved={(l) => {
            replace(l)
            toast.success(form.labourer ? S.labourers.saved : S.labourers.added)
            setForm(null)
          }}
        />
      )}
    </Page>
  )
}
