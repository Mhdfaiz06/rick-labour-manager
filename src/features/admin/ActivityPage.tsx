import { useState } from 'react'
import { Link } from 'react-router-dom'
import { History } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { SkeletonList } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useAsync } from '../../hooks/useAsync'
import { formatDate, formatDateTime } from '../../lib/dates'
import { formatRupees } from '../../lib/money'
import { formatPhone } from '../../lib/phone'
import { S } from '../../lib/strings'
import type { AuditEntry, Json } from '../../lib/database.types'
import { ACTIVITY_PAGE, listActivity, profileNames } from './api'
import { useRoads } from '../common/useRoads'
import { roadAccessLabel } from '../common/api'
import type { Road } from '../../lib/database.types'

type Details = Record<string, Json | undefined>

function tone(action: string) {
  if (action.endsWith('approved') || action.endsWith('reactivated')) return 'accent' as const
  if (action.endsWith('rejected') || action.endsWith('deactivated')) return 'danger' as const
  if (action.startsWith('rate.') || action.startsWith('road.') || action.startsWith('plan.')) return 'warning' as const
  return 'primary' as const
}

/** One plain-English line describing the event. */
function describe(e: AuditEntry, names: Record<string, string>, roads: Road[]): string {
  const d = (
    e.details && typeof e.details === 'object' && !Array.isArray(e.details) ? e.details : {}
  ) as Details
  const str = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : '')
  const num = (k: string) => (typeof d[k] === 'number' ? (d[k] as number) : null)
  if (e.action.startsWith('statement.')) {
    const parts = [
      str('road'),
      str('week_ending') ? `week ending ${formatDate(str('week_ending'))}` : '',
      str('section'),
    ]
    if (num('net') !== null) parts.push(formatRupees(num('net')!))
    if (str('note')) parts.push(`“${str('note')}”`)
    return parts.filter(Boolean).join(' · ')
  }
  if (e.action.startsWith('user.')) {
    const who = str('full_name') || (e.entity_id ? names[e.entity_id] : '') || ''
    const extra = [
      str('phone') ? formatPhone(str('phone')) : '',
      str('role') ? S.roles[str('role')] : '',
      str('road_access') ? roadAccessLabel(str('road_access'), roads) : '',
    ]
    return [who, ...extra].filter(Boolean).join(' · ')
  }
  if (e.action.startsWith('road.')) {
    const km = num('length_km')
    return [str('code'), str('name'), km !== null ? `${km} km` : ''].filter(Boolean).join(' · ')
  }
  if (e.action.startsWith('plan.')) {
    const obj = (k: string) => (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) ? (d[k] as Details) : {})
    if (e.action === 'plan.updated') {
      const o = obj('old')
      const n = obj('new')
      const show = (v: Json | undefined) => (typeof v === 'boolean' ? (v ? 'yes' : 'no') : v === null || v === undefined ? '–' : String(v))
      const changes = Object.keys(n).map((k) => `${k}: ${show(o[k])} → ${show(n[k])}`)
      return [str('name'), ...changes].filter(Boolean).join(' · ')
    }
    if (e.action === 'plan.deleted') return str('name')
    return [str('name'), Array.isArray(d.components) ? (d.components as { code?: string; rate?: number }[]).map((c) => `${c.code}:${c.rate}`).join('; ') : '']
      .filter(Boolean)
      .join(' · ')
  }
  if (e.action === 'rate.created') {
    return `From ${str('effective_from') ? formatDate(str('effective_from')) : '?'}: ${formatRupees(num('basic') ?? 0)}/day, ${formatRupees(num('grass') ?? 0)} grass allowance`
  }
  return ''
}

const FILTERS = [
  { value: '', label: S.admin.allActions },
  { value: 'statement.', label: 'Statements (all)' },
  { value: 'statement.approved', label: S.admin.actions['statement.approved'] },
  { value: 'statement.rejected', label: S.admin.actions['statement.rejected'] },
  { value: 'statement.submitted', label: S.admin.actions['statement.submitted'] },
  { value: 'statement.labour_rejected', label: S.admin.actions['statement.labour_rejected'] },
  { value: 'user.', label: 'Users (all)' },
  { value: 'plan.', label: 'Wage plans (all)' },
  { value: 'rate.created', label: S.admin.actions['rate.created'] },
  { value: 'road.', label: 'Roads (all)' },
]

export default function ActivityPage() {
  const [action, setAction] = useState('')
  const [pages, setPages] = useState(1)
  const names = useAsync(profileNames, [])
  const roads = useRoads()
  const log = useAsync(async () => {
    const rows: AuditEntry[] = []
    let total = 0
    for (let p = 0; p < pages; p++) {
      const r = await listActivity(action, p)
      rows.push(...r.rows)
      total = r.total
      if (r.rows.length < ACTIVITY_PAGE) break
    }
    return { rows, total }
  }, [action, pages])
  const n = names.data ?? {}

  return (
    <Page title={S.admin.activityTitle}>
      <div className="flex flex-col gap-3">
        <div className="max-w-xs">
          <Select
            id="a-filter"
            label="Show"
            value={action}
            onChange={(e) => {
              setPages(1)
              setAction(e.target.value)
            }}
            options={FILTERS}
          />
        </div>
        {log.status === 'error' && !log.data ? (
          <ErrorCard message={log.error} onRetry={log.reload} />
        ) : !log.data ? (
          <SkeletonList />
        ) : log.data.rows.length === 0 ? (
          <EmptyState icon={History} message={S.admin.noActivity} />
        ) : (
          <>
            <ol className="flex flex-col divide-y divide-border rounded-[var(--radius-card)] border border-border bg-surface">
              {log.data.rows.map((e) => {
                const text = describe(e, n, roads.all)
                const body = (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge tone={tone(e.action)}>{S.admin.actions[e.action] ?? e.action}</Badge>
                      <time className="text-xs text-muted" dateTime={e.at}>
                        {formatDateTime(e.at)}
                      </time>
                    </div>
                    {text && <p className="mt-1 text-sm break-words">{text}</p>}
                    <p className="text-xs text-muted">
                      {S.statements.by(e.actor ? (n[e.actor] ?? '…') : S.admin.system)}
                    </p>
                  </>
                )
                return (
                  <li key={e.id}>
                    {e.entity === 'statement' && e.entity_id ? (
                      <Link to={`/statements/${e.entity_id}`} className="block px-4 py-3 hover:bg-surface-2">
                        {body}
                      </Link>
                    ) : (
                      <div className="px-4 py-3">{body}</div>
                    )}
                  </li>
                )
              })}
            </ol>
            {log.data.rows.length < log.data.total && (
              <Button
                variant="secondary"
                block
                loading={log.status === 'loading'}
                onClick={() => setPages((p) => p + 1)}
              >
                {S.statements.loadMore}
              </Button>
            )}
          </>
        )}
      </div>
    </Page>
  )
}
