import { useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { SkeletonList } from '../../components/ui/Skeleton'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useAsync } from '../../hooks/useAsync'
import { formatDateTime } from '../../lib/dates'
import { S } from '../../lib/strings'
import type { AuditEntry, Json } from '../../lib/database.types'
import { ACTIVITY_PAGE, listAuditEntries, profileOptions, type ActivityFilter } from './api'
import { display } from './format'

const ENTITIES = [
  'user',
  'statement',
  'wage_rate',
  'road',
  'labourers',
  'roads',
  'profiles',
  'wage_rates',
  'statements',
  'statement_lines',
]
const ACTIONS = [
  { value: 'auth.', label: 'Sign-ins (all)' },
  { value: 'statement.', label: 'Statements (all)' },
  { value: 'user.', label: 'Users (all)' },
  { value: 'labourer.', label: 'Labourers (all)' },
  { value: 'road.', label: 'Roads (all)' },
  { value: 'dev.', label: 'Developer changes (all)' },
  ...Object.entries(S.admin.actions).map(([value, label]) => ({ value, label })),
]

type Obj = Record<string, Json | undefined>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

function Details({ details }: { details: Json | null }) {
  if (details === null) return null
  const d = isObj(details) ? details : null
  const oldV = d && isObj(d.old) ? d.old : null
  const newV = d && isObj(d.new) ? d.new : null
  if (oldV || newV) {
    const keys = [...new Set([...Object.keys(oldV ?? {}), ...Object.keys(newV ?? {})])]
    return (
      <table className="mt-2 w-full text-left text-xs">
        <thead>
          <tr className="text-muted">
            <th className="pr-2 font-semibold">{S.dev.field}</th>
            {oldV && <th className="pr-2 font-semibold">{S.dev.oldValue}</th>}
            {newV && <th className="font-semibold">{S.dev.newValue}</th>}
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => (
            <tr key={k} className="border-t border-border align-top">
              <th scope="row" className="pr-2 font-medium">
                {k}
              </th>
              {oldV && <td className="pr-2 break-all text-danger">{display(oldV[k], 120)}</td>}
              {newV && <td className="break-all text-accent">{display(newV[k], 120)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    )
  }
  return (
    <pre className="mt-2 overflow-x-auto rounded bg-surface-2 p-2 text-xs">
      {JSON.stringify(details, null, 2)}
    </pre>
  )
}

function Entry({ e }: { e: AuditEntry }) {
  const label = S.admin.actions[e.action] ?? e.action
  const tone =
    e.action.startsWith('dev.') || e.action === 'auth.login_failed' || e.action === 'auth.locked'
      ? 'danger'
      : 'neutral'
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={tone}>{label}</Badge>
        <span className="text-sm font-medium">{e.actor_name ?? S.admin.system}</span>
        <span className="tabular ml-auto text-xs text-muted">{formatDateTime(e.at)}</span>
      </div>
      {(e.entity || e.entity_id) && (
        <p className="mt-1 text-xs break-all text-muted">
          {e.entity} {e.entity_id && `· ${e.entity_id}`}
        </p>
      )}
      {e.details !== null && (
        <details className="mt-1">
          <summary className="cursor-pointer text-sm font-semibold text-primary">{S.dev.details}</summary>
          <Details details={e.details} />
        </details>
      )}
    </li>
  )
}

/** Filterable, paginated timeline of audit_log. `actor` fixes the person (used for "My changes"). */
export function ActivityLog({ actor }: { actor?: string }) {
  const [f, setF] = useState<ActivityFilter>({ actor })
  const [pages, setPages] = useState(1)
  const people = useAsync(profileOptions, [])
  const log = useAsync(async () => {
    const rows: AuditEntry[] = []
    let total = 0
    for (let p = 0; p < pages; p++) {
      const r = await listAuditEntries(f, p)
      rows.push(...r.rows)
      total = r.total
    }
    return { rows, total }
  }, [f, pages])

  const set = (patch: Partial<ActivityFilter>) => {
    setF((x) => ({ ...x, ...patch }))
    setPages(1)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {!actor && (
          <Select
            id="af-user"
            label={S.dev.filterUser}
            value={f.actor ?? ''}
            onChange={(e) => set({ actor: e.target.value || undefined })}
            options={[{ value: '', label: S.dev.anyone }, ...(people.data ?? [])]}
          />
        )}
        <Select
          id="af-entity"
          label={S.dev.filterTable}
          value={f.entity ?? ''}
          onChange={(e) => set({ entity: e.target.value || undefined })}
          options={[{ value: '', label: S.dev.anything }, ...ENTITIES.map((x) => ({ value: x, label: x }))]}
        />
        <Select
          id="af-action"
          label={S.dev.filterAction}
          value={f.action ?? ''}
          onChange={(e) => set({ action: e.target.value || undefined })}
          options={[{ value: '', label: S.dev.anything }, ...ACTIONS]}
        />
        <Input
          id="af-from"
          type="date"
          label={S.dev.from}
          value={f.from ?? ''}
          onChange={(e) => set({ from: e.target.value || undefined })}
        />
        <Input
          id="af-to"
          type="date"
          label={S.dev.to}
          value={f.to ?? ''}
          onChange={(e) => set({ to: e.target.value || undefined })}
        />
      </div>

      {log.status === 'error' && !log.data ? (
        <ErrorCard message={log.error} onRetry={log.reload} />
      ) : !log.data ? (
        <SkeletonList rows={5} />
      ) : log.data.rows.length === 0 ? (
        <p className="py-6 text-center text-muted">{S.dev.noEntries}</p>
      ) : (
        <>
          <ul className="divide-y divide-border rounded-[var(--radius-card)] border border-border bg-surface">
            {log.data.rows.map((e) => (
              <Entry key={e.id} e={e} />
            ))}
          </ul>
          <p className="tabular text-center text-sm text-muted">
            {log.data.rows.length} / {log.data.total}
          </p>
          {log.data.rows.length < log.data.total && (
            <Button
              variant="secondary"
              onClick={() => setPages(pages + 1)}
              loading={log.status === 'loading'}
            >
              {S.dev.loadMore} ({ACTIVITY_PAGE})
            </Button>
          )}
        </>
      )}
    </div>
  )
}
