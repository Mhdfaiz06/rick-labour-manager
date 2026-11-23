import { Clock, Database, HeartPulse, UserCheck, UserX } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Stat } from '../../components/ui/Stat'
import { Skeleton } from '../../components/ui/Skeleton'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { Button } from '../../components/ui/Button'
import { useAsync } from '../../hooks/useAsync'
import { formatDateTime } from '../../lib/dates'
import { formatNumber } from '../../lib/money'
import { S } from '../../lib/strings'
import { DevPage } from './DevPage'
import { getStats } from './api'
import { cn } from '../../lib/cn'

const n = (v: number | null) => (v === null ? '—' : formatNumber(v))
/** The daily ping is late when it is more than 48 hours old (or has never run). */
const KEEPALIVE_LATE_MS = 48 * 3600 * 1000
const isLate = (t: string | null) => !t || Date.now() - new Date(t).getTime() > KEEPALIVE_LATE_MS

export default function OverviewPage() {
  const stats = useAsync(getStats, [])
  const d = stats.data

  return (
    <DevPage
      title={S.dev.tabs.overview}
      actions={
        <Button variant="ghost" onClick={stats.reload}>
          {S.common.retry}
        </Button>
      }
    >
      {stats.status === 'error' && !d ? (
        <ErrorCard message={stats.error} onRetry={stats.reload} />
      ) : !d ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={S.dev.activeUsers} value={d.active_users} icon={UserCheck} tone="accent" />
            <Stat label={S.dev.inactiveUsers} value={d.inactive_users} icon={UserX} tone="neutral" />
            <Stat
              label={S.dev.lastActivity}
              value={
                <span className="text-base">{d.last_activity ? formatDateTime(d.last_activity) : '—'}</span>
              }
              icon={Clock}
              tone="primary"
            />
            <Stat label={S.dev.dbSize} value={d.db_size} icon={Database} tone="warning" />
          </div>

          <Card>
            <div className="flex items-start gap-3" role="status">
              <HeartPulse
                className={cn('mt-0.5 size-5 shrink-0', isLate(d.last_keepalive) ? 'text-danger' : 'text-accent')}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-medium">{S.dev.keepalive}</p>
                <p className={cn('tabular', isLate(d.last_keepalive) ? 'font-semibold text-danger' : 'text-muted')}>
                  {d.last_keepalive ? formatDateTime(d.last_keepalive) : S.dev.keepaliveNever}
                  {d.last_keepalive && isLate(d.last_keepalive) && ` – ${S.dev.keepaliveLate}`}
                </p>
                {isLate(d.last_keepalive) && <p className="text-sm text-muted">{S.dev.keepaliveCheck}</p>}
              </div>
            </div>
          </Card>

          <Card title={S.dev.usersByRole}>
            <ul className="flex flex-wrap gap-x-6 gap-y-2">
              {Object.entries(d.roles).map(([role, count]) => (
                <li key={role}>
                  <span className="text-muted">{S.roles[role] ?? role}: </span>
                  <span className="tabular font-semibold">{count}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card title={S.dev.records} padded={false}>
            {/* Keyboard users can scroll the wide table on a phone. */}
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={S.dev.records}>
              <table className="tabular w-full text-sm">
                <thead>
                  <tr className="border-y border-border text-left text-muted">
                    <th className="px-4 py-2 font-semibold">{S.dev.colTable}</th>
                    <th className="px-3 py-2 text-right font-semibold">{S.dev.colTotal}</th>
                    <th className="px-3 py-2 text-right font-semibold">{S.dev.colToday}</th>
                    <th className="px-3 py-2 text-right font-semibold">{S.dev.colWeek}</th>
                    <th className="px-4 py-2 text-right font-semibold">{S.dev.colMonth}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.tables.map((t) => (
                    <tr key={t.table} className="border-b border-border">
                      <th scope="row" className="px-4 py-2 text-left font-medium">
                        {t.table}
                      </th>
                      <td className="px-3 py-2 text-right font-semibold">{n(t.total)}</td>
                      <td className="px-3 py-2 text-right">{n(t.today)}</td>
                      <td className="px-3 py-2 text-right">{n(t.week)}</td>
                      <td className="px-4 py-2 text-right">{n(t.month)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </DevPage>
  )
}
