import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, Image as ImageIcon, MessageSquare } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { FilterChips } from '../../components/ui/FilterChips'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { SkeletonList } from '../../components/ui/Skeleton'
import { useAsync } from '../../hooks/useAsync'
import { cn } from '../../lib/cn'
import { formatDateTime } from '../../lib/dates'
import { S } from '../../lib/strings'
import { REPORT_CATEGORIES, STATUS_TONE, categoryLabel } from '../help/reportInfo'
import { DevPage } from './DevPage'
import { REPORT_PAGE, listReports, type ReportFilter } from './api'
import { refreshUnreadReports } from './reportsBadge'

/** Developer → Reports: every problem report, newest first, with filters and search. */
export default function DevReportsPage() {
  const [f, setF] = useState<ReportFilter>({})
  const [search, setSearch] = useState('')
  const [pages, setPages] = useState(1)

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (search !== (f.search ?? '')) {
        setF((x) => ({ ...x, search: search || undefined }))
        setPages(1)
      }
    }, 350)
    return () => window.clearTimeout(t)
  }, [search, f.search])

  const list = useAsync(() => listReports(f, REPORT_PAGE * pages), [JSON.stringify(f), pages])
  useEffect(() => {
    if (list.data) void refreshUnreadReports()
  }, [list.data])
  const set = (patch: Partial<ReportFilter>) => {
    setF((x) => ({ ...x, ...patch }))
    setPages(1)
  }
  const d = list.data
  const rows = d?.rows ?? []
  const moreFilters = [f.category, f.user_id, f.version, f.from, f.to].filter(Boolean).length

  return (
    <DevPage title={S.devReports.title}>
      <div className="flex flex-col gap-3">
        <FilterChips
          label={S.devReports.status}
          value={f.status ?? ''}
          onChange={(v) => set({ status: v || undefined })}
          options={[
            { value: '', label: S.devReports.allStatuses },
            ...(['new', 'in_progress', 'resolved', 'wont_fix'] as const).map((s) => ({
              value: s,
              label: S.help.status[s],
            })),
          ]}
        />
        <Input
          id="dr-q"
          type="search"
          label={S.devReports.search}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <details
          className="group rounded-[var(--radius-card)] border border-border bg-surface"
          open={moreFilters > 0 || undefined}
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 font-semibold [&::-webkit-details-marker]:hidden">
            <span className="flex-1">
              {S.devReports.moreFilters}
              {moreFilters > 0 && (
                <span className="ml-1 text-sm font-normal text-muted">({moreFilters})</span>
              )}
            </span>
            <ChevronDown
              className="size-5 text-muted transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="grid gap-2 px-3 pb-3 sm:grid-cols-3">
            <Select
              id="dr-category"
              label={S.devReports.category}
              value={f.category ?? ''}
              onChange={(e) => set({ category: e.target.value || undefined })}
              options={[{ value: '', label: S.devReports.allCategories }, ...REPORT_CATEGORIES]}
            />
            <Select
              id="dr-user"
              label={S.devReports.user}
              value={f.user_id ?? ''}
              onChange={(e) => set({ user_id: e.target.value || undefined })}
              options={[
                { value: '', label: S.devReports.allUsers },
                ...(d?.users ?? []).map((u) => ({ value: u.id, label: u.name })),
              ]}
            />
            <Select
              id="dr-version"
              label={S.devReports.version}
              value={f.version ?? ''}
              onChange={(e) => set({ version: e.target.value || undefined })}
              options={[
                { value: '', label: S.devReports.allVersions },
                ...(d?.versions ?? []).map((v) => ({ value: v, label: v })),
              ]}
            />
            <Input
              id="dr-from"
              type="date"
              label={S.devReports.from}
              value={f.from ?? ''}
              onChange={(e) => set({ from: e.target.value || undefined })}
            />
            <Input
              id="dr-to"
              type="date"
              label={S.devReports.to}
              value={f.to ?? ''}
              onChange={(e) => set({ to: e.target.value || undefined })}
            />
          </div>
        </details>
        <p className="text-sm text-muted" aria-live="polite">
          {d ? `${S.devReports.count(d.total)} · ${S.devReports.unread(d.unread)}` : '…'}
        </p>

        {list.status === 'error' && !d ? (
          <ErrorCard message={list.error} onRetry={list.reload} />
        ) : !d ? (
          <SkeletonList rows={5} />
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-muted">{S.devReports.none}</p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
            {rows.map((r) => {
              const unread = !r.dev_read_at
              return (
                <li key={r.id}>
                  <Link
                    to={`/developer/reports/${r.id}`}
                    className="flex items-start gap-2 px-3 py-3 hover:bg-surface-2"
                  >
                    <span
                      className={cn(
                        'mt-2 size-2.5 shrink-0 rounded-full',
                        unread ? 'bg-primary' : 'bg-transparent',
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className={cn('break-words', unread ? 'font-bold' : 'font-semibold')}>
                          #{r.report_no} · {categoryLabel(r.category)}
                        </span>
                        <Badge tone={STATUS_TONE[r.status]}>{S.help.status[r.status]}</Badge>
                        {unread && <span className="sr-only">{S.devReports.newBadge}</span>}
                      </span>
                      <span className="mt-0.5 block text-sm text-muted">
                        {r.user_name} · {formatDateTime(r.created_at)} · v{r.app_version || '?'}
                      </span>
                      <span className="mt-1 line-clamp-2 block text-sm break-words">{r.description}</span>
                      {(r.has_screenshot || r.replies > 0) && (
                        <span className="mt-1 flex gap-3 text-xs text-muted">
                          {r.has_screenshot && (
                            <span className="inline-flex items-center gap-1">
                              <ImageIcon className="size-3.5" aria-hidden="true" />
                              {S.devReports.screenshotFlag}
                            </span>
                          )}
                          {r.replies > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <MessageSquare className="size-3.5" aria-hidden="true" />
                              {S.devReports.replies(r.replies)}
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                    <ChevronRight className="mt-1 size-5 shrink-0 text-muted" aria-hidden="true" />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
        {d && rows.length < d.total && (
          <Button variant="secondary" className="self-center" onClick={() => setPages((p) => p + 1)}>
            {S.devReports.more}
          </Button>
        )}
      </div>
    </DevPage>
  )
}
