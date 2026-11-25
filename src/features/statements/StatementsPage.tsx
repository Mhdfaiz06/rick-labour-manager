import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronRight, ClipboardList, Download, RotateCw } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { IconButton } from '../../components/ui/IconButton'
import { FilterChips } from '../../components/ui/FilterChips'
import { Segmented } from '../../components/ui/Segmented'
import { TypeBadge } from './TypeBadge'
import { entryTitle } from '../../lib/entryTitle'
import { Select } from '../../components/ui/Select'
import { Input } from '../../components/ui/Input'
import { SearchInput } from '../../components/ui/SearchInput'
import { StatusBadge } from '../../components/ui/Badge'
import { SkeletonList } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useToast } from '../../components/ui/Toast'
import { useAuth } from '../../hooks/useAuth'
import { useAsync } from '../../hooks/useAsync'
import { useClock } from '../../hooks/useClock'
import { formatRupees } from '../../lib/money'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import type { Statement } from '../../lib/database.types'
import { useRoads } from '../common/useRoads'
import { roadName } from '../common/api'
import { listStatements, PAGE_SIZE } from './api'
import { useFilters, type Period } from './useFilters'
import { exportLabourerLines, exportStatements } from './exportCsv'

const STATUS_CHIPS = [
  { value: '', label: S.common.all },
  { value: 'pending', label: S.status.pending },
  { value: 'approved', label: S.status.approved },
  { value: 'rejected', label: S.status.rejected },
  { value: 'labour_rejected', label: S.status.labour_rejected },
  { value: 'superseded', label: S.status.superseded },
] as const

export default function StatementsPage() {
  const { isAdmin } = useAuth()
  const roads = useRoads()
  const toast = useToast()
  const navigate = useNavigate()
  // Re-render at IST midnight / on reopen so "This month" never goes stale.
  useClock()
  const [f, setF, query] = useFilters()
  const [search, setSearch] = useState(f.q)
  const [pages, setPages] = useState(1)
  const [exporting, setExporting] = useState<'' | 'statements' | 'lines'>('')

  // Debounce typing into the URL.
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (search !== f.q) setF({ q: search })
    }, 350)
    return () => window.clearTimeout(t)
  }, [search, f.q, setF])

  const key = JSON.stringify(query)
  const list = useAsync(async () => {
    const all: Statement[] = []
    let total = 0
    for (let p = 0; p < pages; p++) {
      const r = await listStatements(query, p)
      all.push(...r.rows)
      total = r.total
      if (r.rows.length < PAGE_SIZE) break
    }
    return { rows: all, total }
  }, [key, pages])

  const resetPages = (patch: Parameters<typeof setF>[0]) => {
    setPages(1)
    setF(patch)
  }

  const runExport = async (kind: 'statements' | 'lines') => {
    setExporting(kind)
    try {
      const n = kind === 'statements' ? await exportStatements(query, roads.all) : await exportLabourerLines(query, roads.all)
      toast.success(`${S.statements.exported} (${n} rows)`)
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setExporting('')
    }
  }

  const rows = list.data?.rows ?? []
  return (
    <Page
      title={S.statements.title}
      actions={
        <IconButton label={S.common.refresh} onClick={list.reload}>
          <RotateCw className="size-5" aria-hidden="true" />
        </IconButton>
      }
    >
      <div className="flex flex-col gap-3">
        <Segmented<'' | 'daily' | 'weekly'>
          label={S.statements.entryType}
          value={f.type}
          onChange={(v) => resetPages({ type: v })}
          options={[
            { value: '', label: S.statements.typeAll },
            { value: 'daily', label: S.statements.typeDaily },
            { value: 'weekly', label: S.statements.typeWeekly },
          ]}
        />
        <FilterChips
          label={S.statements.status}
          options={[...STATUS_CHIPS]}
          value={f.status}
          onChange={(v) => resetPages({ status: v as typeof f.status })}
        />

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {roads.mine.length > 1 && (
            <Select
              id="f-road"
              label={S.statements.filterRoad}
              value={f.road}
              onChange={(e) => resetPages({ road: e.target.value })}
              options={[{ value: '', label: S.statements.allRoads }, ...roads.mine.map((r) => ({ value: r.code, label: r.name }))]}
            />
          )}
          <Select
            id="f-period"
            label={S.statements.period}
            value={f.period}
            onChange={(e) => resetPages({ period: e.target.value as Period })}
            options={[
              { value: 'all', label: S.statements.allTime },
              { value: 'this', label: S.statements.thisMonth },
              { value: 'last', label: S.statements.lastMonth },
              { value: 'custom', label: S.statements.custom },
            ]}
          />
          {f.period === 'custom' && (
            <>
              <Input id="f-from" type="date" label={S.statements.from} value={f.from} onChange={(e) => resetPages({ from: e.target.value })} />
              <Input id="f-to" type="date" label={S.statements.to} value={f.to} onChange={(e) => resetPages({ to: e.target.value })} />
            </>
          )}
        </div>

        <SearchInput label={S.statements.searchPlaceholder} value={search} onChange={(v) => { setPages(1); setSearch(v) }} />

        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<Download className="size-4" aria-hidden="true" />} loading={exporting === 'statements'} disabled={!!exporting} onClick={() => void runExport('statements')}>
              {S.statements.exportCsv}
            </Button>
            <Button variant="secondary" icon={<Download className="size-4" aria-hidden="true" />} loading={exporting === 'lines'} disabled={!!exporting} onClick={() => void runExport('lines')}>
              {S.statements.exportLabourers}
            </Button>
          </div>
        )}

        {list.status === 'error' && !list.data ? (
          <ErrorCard message={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <SkeletonList />
        ) : rows.length === 0 ? (
          <EmptyState icon={ClipboardList} message={S.statements.empty} />
        ) : (
          <>
            <p className="text-sm text-muted" aria-live="polite">
              {list.data.total} {list.data.total === 1 ? 'statement' : 'statements'}
            </p>
            {/* Phone: cards */}
            <ul className="flex flex-col gap-2 md:hidden">
              {rows.map((s) => (
                <li key={s.id}>
                  <Link
                    to={`/statements/${s.id}`}
                    className="flex items-center gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-3 shadow-[var(--shadow)] hover:border-primary"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">
                          {entryTitle(s, true)}{' '}
                          <span className="text-xs font-normal text-muted">#{s.entry_no}</span>
                          {s.total_extra > 0 && (
                            <span className="ml-1 rounded bg-extra px-1.5 text-[0.7rem] font-bold text-extra-fg">{S.extra.badge}</span>
                          )}
                        </span>
                        <StatusBadge status={s.status} />
                      </div>
                      <p className="flex items-center gap-1.5 text-sm text-muted">
                        <TypeBadge type={s.entry_type} source={s.source} />
                        <span className="truncate">
                          {roadName(roads.all, s.road_code)} · {s.section}
                        </span>
                      </p>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="truncate text-muted">{s.supervisor_name}</span>
                        <span className="tabular font-bold">{formatRupees(s.total_net)}</span>
                      </div>
                    </div>
                    <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
            {/* Desktop: table */}
            <div className="hidden overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface md:block">
              <table className="tabular w-full text-sm">
                <thead className="bg-surface-2 text-left text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">#</th>
                    <th scope="col" className="px-3 py-2 font-medium">{S.statements.dateOrWeek}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{S.statements.road}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{S.statements.section}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{S.statements.supervisor}</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">{S.statements.net}</th>
                    <th scope="col" className="px-4 py-2 font-medium">{S.statements.status}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr
                      key={s.id}
                      className="cursor-pointer border-t border-border hover:bg-surface-2"
                      onClick={() => navigate(`/statements/${s.id}`)}
                    >
                      <td className="px-4 py-2.5 text-muted">{s.entry_no}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <Link to={`/statements/${s.id}`} className="font-medium text-primary hover:underline" onClick={(e) => e.stopPropagation()}>
                          {entryTitle(s, true)}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="flex items-center gap-1.5">
                          <TypeBadge type={s.entry_type} source={s.source} />
                          {roadName(roads.all, s.road_code)}
                        </span>
                      </td>
                      <td className="max-w-xs truncate px-3 py-2.5">{s.section}</td>
                      <td className="px-3 py-2.5">{s.supervisor_name}</td>
                      <td className="px-3 py-2.5 text-right font-semibold">{formatRupees(s.total_net)}</td>
                      <td className="px-4 py-2.5"><StatusBadge status={s.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length < list.data.total && (
              <Button variant="secondary" block loading={list.status === 'loading'} onClick={() => setPages((p) => p + 1)}>
                {S.statements.loadMore}
              </Button>
            )}
          </>
        )}
      </div>
    </Page>
  )
}
