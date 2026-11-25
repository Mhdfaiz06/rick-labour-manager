import { useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Download, Info } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { FilterChips } from '../../components/ui/FilterChips'
import { IconButton } from '../../components/ui/IconButton'
import { Segmented } from '../../components/ui/Segmented'
import { Select } from '../../components/ui/Select'
import { SkeletonList } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { toCsv, downloadCsv } from '../../lib/csv'
import { addDays, datesBetween, dayName, formatDay, formatShort } from '../../lib/dates'
import { cn } from '../../lib/cn'
import { formatRupees } from '../../lib/money'
import { S } from '../../lib/strings'
import { useRoads } from '../common/useRoads'
import { attendanceHistory, attendanceWeek, type AttendanceWeek, type HistoryRow, type WeekDay } from './api'
import { DaySheet } from './DaySheet'
import { WeekDayCard } from './WeekDayCard'

type View = 'week' | 'labourer'
type Status = 'all' | 'marked' | 'billed' | 'unbilled'

const dayMatches = (d: WeekDay, s: Status) =>
  s === 'all' || (s === 'marked' ? d.marked : s === 'billed' ? !!d.bill : d.marked && !d.bill)
const rowMatches = (r: HistoryRow, s: Status) =>
  s === 'all' || s === 'marked' || (s === 'billed' ? r.bill_no !== null : r.bill_no === null)

/** More → Attendance: everything the user can see, by week (per road) or by labourer, with CSV export. */
export default function AttendanceHistoryPage() {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const roads = useRoads()
  const mine = roads.mine
  const [road, setRoad] = useState<string>('') // '' = all my roads
  const [view, setView] = useState<View>('week')
  const [status, setStatus] = useState<Status>('all')
  const [labourer, setLabourer] = useState('')
  const week = params.get('week') ?? undefined
  const shownRoads = road ? mine.filter((r) => r.code === road) : mine
  const codes = shownRoads.map((r) => r.code).join(',')
  const open = (location.state as { attDay?: string; attRoad?: string } | null) ?? null

  // One week per road (the week follows the week-ending day setting).
  const weeks = useAsync(
    () => (codes ? Promise.all(codes.split(',').map((c) => attendanceWeek(c, week))) : Promise.resolve([] as AttendanceWeek[])),
    [codes, week],
  )
  const w0 = weeks.data?.[0]
  const hist = useAsync(
    () => (w0 ? attendanceHistory(road || null, w0.week_start, w0.week_end) : Promise.resolve(null)),
    [road, w0?.week_start, w0?.week_end],
  )
  const rows = useMemo(
    () => (hist.data?.rows ?? []).filter((r) => (!labourer || r.labourer_id === labourer) && rowMatches(r, status)),
    [hist.data, labourer, status],
  )
  const labourers = useMemo(() => {
    const m = new Map<string, string>()
    for (const r of hist.data?.rows ?? []) m.set(r.labourer_id, r.labourer_name)
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [hist.data])

  const setWeek = (d: string | null) => {
    const next = new URLSearchParams(params)
    if (d) next.set('week', d)
    else next.delete('week')
    setParams(next, { replace: true })
  }

  const exportCsv = () => {
    if (!w0) return
    const codesW = [...new Set(rows.flatMap((r) => Object.keys(r.work)))].sort()
    const csv = toCsv(
      [S.attHistory.csvRoad, S.attHistory.csvDate, S.attHistory.csvLabourer, S.attHistory.csvPresent, ...codesW, S.attHistory.csvExtras, S.attHistory.csvEntry, S.attHistory.csvStatus],
      rows.map((r) => [
        r.road_code,
        r.date,
        r.labourer_name,
        r.present ? S.common.yes : S.common.no,
        ...codesW.map((c) => (r.present && r.work[c] ? S.common.yes : '')),
        r.extras_total || '',
        r.bill_no ? `#${r.bill_no}` : '',
        r.bill_status ? (S.status[r.bill_status] ?? r.bill_status) : S.attHistory.notBilled,
      ]),
    )
    downloadCsv(`attendance-${road || 'all'}-week-ending-${w0.week_end}.csv`, csv)
    toast.success(S.attHistory.exported(rows.length))
  }

  return (
    <Page title={S.nav.attendance} back>
      <div className="mx-auto flex max-w-3xl flex-col gap-3">
        <Card>
          <div className="flex items-center gap-1">
            <IconButton label={S.att.prevWeek} disabled={!w0} onClick={() => w0 && setWeek(addDays(w0.week_start, -1))}>
              <ChevronLeft className="size-5" aria-hidden="true" />
            </IconButton>
            <p className="flex-1 text-center font-semibold" aria-live="polite">
              {w0 ? S.att.weekEnding(formatDay(w0.week_end)) : '…'}
            </p>
            <IconButton
              label={S.att.nextWeek}
              disabled={!w0 || w0.week_end === w0.current_week_end}
              onClick={() => w0 && setWeek(addDays(w0.week_end, 1))}
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </IconButton>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {mine.length > 1 && (
              <Select
                id="ah-road"
                label={S.att.road}
                value={road}
                onChange={(e) => {
                  setRoad(e.target.value)
                  setLabourer('')
                }}
                options={[{ value: '', label: S.attHistory.allRoads }, ...mine.map((r) => ({ value: r.code, label: r.name }))]}
              />
            )}
            <Select
              id="ah-lab"
              label={S.attHistory.labourer}
              value={labourer}
              onChange={(e) => setLabourer(e.target.value)}
              options={[{ value: '', label: S.attHistory.allLabourers }, ...labourers.map(([id, name]) => ({ value: id, label: name }))]}
            />
          </div>
          <FilterChips
            className="mt-2"
            label={S.attHistory.status}
            value={status}
            onChange={(v) => setStatus(v as Status)}
            options={[
              { value: 'all', label: S.attHistory.all },
              { value: 'marked', label: S.att.markedChip },
              { value: 'billed', label: S.attHistory.billed },
              { value: 'unbilled', label: S.attHistory.unbilled },
            ]}
          />
        </Card>

        <div className="flex flex-wrap items-center gap-2">
          <Segmented<View>
            className="min-w-0 flex-1"
            label={S.attHistory.view}
            value={view}
            onChange={setView}
            options={[
              { value: 'week', label: S.attHistory.byWeek },
              { value: 'labourer', label: S.attHistory.byLabourer },
            ]}
          />
          <Button variant="secondary" icon={<Download className="size-5" aria-hidden="true" />} disabled={!rows.length} onClick={exportCsv}>
            {S.attHistory.csv}
          </Button>
        </div>

        {roads.error ? (
          <ErrorCard message={roads.error} />
        ) : weeks.status === 'error' && !weeks.data ? (
          <ErrorCard message={weeks.error} onRetry={weeks.reload} />
        ) : !weeks.data || !mine.length ? (
          <SkeletonList rows={4} />
        ) : view === 'week' ? (
          weeks.data.map((w) => {
            const days = w.days.filter((d) => dayMatches(d, status))
            return (
              <section key={w.road_code} className="flex flex-col gap-2">
                {shownRoads.length > 1 && <h2 className="font-semibold">{w.road_name}</h2>}
                {days.length === 0 ? (
                  <p className="text-sm text-muted">{S.attHistory.noDays}</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {days.map((d) => (
                      <WeekDayCard
                        key={d.date}
                        day={d}
                        today={w.today}
                        onOpen={() =>
                          navigate(location.pathname + location.search, { state: { attDay: d.date, attRoad: w.road_code } })
                        }
                      />
                    ))}
                  </ul>
                )}
              </section>
            )
          })
        ) : hist.status === 'error' && !hist.data ? (
          <ErrorCard message={hist.error} onRetry={hist.reload} />
        ) : !hist.data || !w0 ? (
          <SkeletonList rows={4} />
        ) : rows.length === 0 ? (
          <EmptyState icon={Info} message={S.attHistory.noRows} />
        ) : (
          <ByLabourer rows={rows} start={w0.week_start} end={w0.week_end} />
        )}
      </div>
      {open?.attDay && open.attRoad && <DaySheet road={open.attRoad} date={open.attDay} onClose={() => navigate(-1)} />}
    </Page>
  )
}

/** Labourer × day table with totals (present days, work-type days, extras). Scrolls sideways inside its box. */
function ByLabourer({ rows, start, end }: { rows: HistoryRow[]; start: string; end: string }) {
  const dates = datesBetween(start, end)
  const codes = [...new Set(rows.flatMap((r) => Object.keys(r.work)))].sort()
  const people = new Map<string, { name: string; road: string; cells: Map<string, HistoryRow> }>()
  for (const r of rows) {
    const key = `${r.road_code}|${r.labourer_id}`
    if (!people.has(key)) people.set(key, { name: r.labourer_name, road: r.road_code, cells: new Map() })
    people.get(key)!.cells.set(r.date, r)
  }
  const list = [...people.values()].sort((a, b) => a.road.localeCompare(b.road) || a.name.localeCompare(b.name))
  return (
    <div className="overflow-x-auto rounded-[var(--radius-card)] border border-border bg-surface" tabIndex={0} role="region" aria-label={S.attHistory.byLabourer}>
      <table className="w-full min-w-[34rem] border-collapse text-sm">
        <thead className="bg-surface-2 text-xs text-muted">
          <tr>
            <th scope="col" className="sticky left-0 bg-surface-2 px-3 py-2 text-left">{S.attHistory.labourer}</th>
            {dates.map((d) => (
              <th key={d} scope="col" className="px-1 py-2 text-center font-semibold">
                {dayName(d)}
                <span className="block font-normal">{formatShort(d).split(' ')[0]}</span>
              </th>
            ))}
            <th scope="col" className="px-2 py-2 text-right">{S.attHistory.days}</th>
            {codes.map((c) => (
              <th key={c} scope="col" className="px-2 py-2 text-right">{c}</th>
            ))}
            <th scope="col" className="px-3 py-2 text-right">{S.attHistory.extras}</th>
          </tr>
        </thead>
        <tbody>
          {list.map((p) => {
            const cells = [...p.cells.values()]
            const present = cells.filter((c) => c.present)
            return (
              <tr key={`${p.road}${p.name}`} className="border-t border-border">
                <th scope="row" className="sticky left-0 bg-surface px-3 py-2 text-left font-medium">{p.name}</th>
                {dates.map((d) => {
                  const c = p.cells.get(d)
                  return (
                    <td key={d} className={cn('px-1 py-2 text-center', c?.present ? 'font-bold text-accent' : 'text-muted')}>
                      {!c ? '' : c.present ? '✓' : '–'}
                      {c?.present && Object.keys(c.work).length > 0 && <span className="text-[0.65rem] text-text"> {Object.keys(c.work).join('')}</span>}
                      <span className="sr-only">{!c ? S.att.notMarkedChip : c.present ? S.att.present : S.att.absent}</span>
                    </td>
                  )
                })}
                <td className="tabular px-2 py-2 text-right font-semibold">{present.length}</td>
                {codes.map((code) => (
                  <td key={code} className="tabular px-2 py-2 text-right">{present.filter((c) => c.work[code]).length}</td>
                ))}
                <td className="tabular px-3 py-2 text-right">{formatRupees(present.reduce((n, c) => n + c.extras_total, 0))}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
