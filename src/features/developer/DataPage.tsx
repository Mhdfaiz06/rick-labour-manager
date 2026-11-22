import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Select } from '../../components/ui/Select'
import { SearchInput } from '../../components/ui/SearchInput'
import { SkeletonList } from '../../components/ui/Skeleton'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useAsync } from '../../hooks/useAsync'
import { S } from '../../lib/strings'
import { DevPage } from './DevPage'
import { RecordSheet } from './RecordSheet'
import { getFkOptions, getRows, getSchema, type Option, type Row, type TableInfo } from './api'
import { display } from './format'

const PAGE = 25

function useDebounced(value: string, ms = 300): string {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

async function loadFkOptions(info: TableInfo): Promise<Record<string, Option[]>> {
  const tables = [...new Set(info.columns.flatMap((c) => (c.fk ? [c.fk.table] : [])))]
  const lists = await Promise.all(tables.map((t) => getFkOptions(t)))
  return Object.fromEntries(tables.map((t, i) => [t, lists[i]]))
}

function Browser({ info }: { info: TableInfo }) {
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<Row | null | 'new'>(null)
  const rows = useAsync(() => getRows(info.name, q, page * PAGE, PAGE), [info.name, q, page])
  const fk = useAsync(() => loadFkOptions(info), [info])
  const labels = useMemo(() => {
    const m: Record<string, Map<string, string>> = {}
    for (const [t, opts] of Object.entries(fk.data ?? {})) m[t] = new Map(opts.map((o) => [o.value, o.label]))
    return m
  }, [fk.data])

  const cell = (r: Row, col: TableInfo['columns'][number]) => {
    const v = r[col.name]
    if (col.fk && v !== null && v !== undefined) return labels[col.fk.table]?.get(String(v)) ?? display(v)
    return display(v)
  }

  const total = rows.data?.total ?? 0
  const from = total === 0 ? 0 : page * PAGE + 1
  const to = Math.min(total, (page + 1) * PAGE)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v)
            setPage(0)
          }}
          label={S.dev.search}
          placeholder={S.dev.search}
          className="min-w-0 flex-1"
        />
        {info.readonly ? (
          <Badge>{S.dev.readonlyTable}</Badge>
        ) : (
          <Button icon={<Plus className="size-5" aria-hidden="true" />} onClick={() => setOpen('new')}>
            {S.dev.addRecord}
          </Button>
        )}
      </div>
      {info.readonly && <p className="text-sm text-muted">{info.readonly}</p>}

      {rows.status === 'error' && !rows.data ? (
        <ErrorCard message={rows.error} onRetry={rows.reload} />
      ) : !rows.data ? (
        <SkeletonList rows={4} />
      ) : rows.data.rows.length === 0 ? (
        <p className="py-6 text-center text-muted">{S.dev.noRows}</p>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-border bg-surface">
          <table className="tabular w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted">
                {info.columns.map((c) => (
                  <th key={c.name} scope="col" className="px-3 py-2 font-semibold whitespace-nowrap">
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.data.rows.map((r) => (
                <tr key={String(r[info.pk])} className="border-b border-border hover:bg-surface-2">
                  {info.columns.map((c, i) => (
                    <td key={c.name} className="max-w-64 truncate px-3 py-2 whitespace-nowrap">
                      {i === 0 ? (
                        <button
                          type="button"
                          className="min-h-11 text-left font-semibold text-primary underline-offset-2 hover:underline"
                          onClick={() => setOpen(r)}
                        >
                          {cell(r, c)}
                        </button>
                      ) : (
                        cell(r, c)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 && (
        <div className="flex items-center justify-between gap-2">
          <Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>
            {S.dev.prev}
          </Button>
          <span className="tabular text-sm text-muted">{S.dev.page(from, to, total)}</span>
          <Button variant="secondary" disabled={to >= total} onClick={() => setPage(page + 1)}>
            {S.dev.next}
          </Button>
        </div>
      )}

      {open && (
        <RecordSheet
          info={info}
          row={open === 'new' ? null : open}
          fkOptions={fk.data ?? {}}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null)
            rows.reload()
          }}
        />
      )}
    </div>
  )
}

export default function DataPage() {
  const { table } = useParams()
  const navigate = useNavigate()
  const schema = useAsync(getSchema, [])
  const info = schema.data?.find((t) => t.name === table) ?? schema.data?.[0]

  return (
    <DevPage title={S.dev.tabs.data}>
      {schema.status === 'error' && !schema.data ? (
        <ErrorCard message={schema.error} onRetry={schema.reload} />
      ) : !schema.data || !info ? (
        <SkeletonList rows={3} />
      ) : (
        <div className="flex flex-col gap-4">
          <Select
            id="dev-table"
            label={S.dev.chooseTable}
            value={info.name}
            options={schema.data.map((t) => ({
              value: t.name,
              label: t.readonly ? `${t.name} (${S.dev.readonlyTable})` : t.name,
            }))}
            onChange={(e) => navigate(`/developer/data/${e.target.value}`)}
          />
          {/* key: a fresh browser (search, page) per table */}
          <Browser key={info.name} info={info} />
        </div>
      )}
    </DevPage>
  )
}
