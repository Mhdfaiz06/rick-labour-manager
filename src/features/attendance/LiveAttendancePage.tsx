import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertTriangle, ChevronLeft, ChevronRight, Info, ListChecks, Pencil } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { ActionBar } from '../../components/layout/ActionBar'
import { Banner } from '../../components/ui/Banner'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { IconButton } from '../../components/ui/IconButton'
import { RoadSelector } from '../../components/ui/RoadSelector'
import { Segmented } from '../../components/ui/Segmented'
import { Skeleton, SkeletonList } from '../../components/ui/Skeleton'
import { SlideToConfirm } from '../../components/ui/SlideToConfirm'
import { buttonClasses } from '../../components/ui/styles'
import { useAsync } from '../../hooks/useAsync'
import { useOnResume } from '../../hooks/useClock'
import { addDays, formatDay, formatShort } from '../../lib/dates'
import { formatRupees } from '../../lib/money'
import { S } from '../../lib/strings'
import { attendanceWeek, getAttendance, type AttendanceWeek } from './api'
import { AttCard } from './AttCard'
import { DaySheet } from './DaySheet'
import { WeekDayCard } from './WeekDayCard'
import { useAttendanceRoad } from './useAttendanceRoad'

type Tab = 'today' | 'week'

/**
 * Home → Live attendance: one screen. Road (2+ roads), week with ‹ ›, Today | This week, the money so far,
 * older unbilled weeks, and "Slide to enter weekly billing". A day's details open in a bottom sheet
 * (kept in the history state, so the phone's Back button closes it first).
 */
export default function LiveAttendancePage() {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const att = useAttendanceRoad(params.get('road'))
  const weekParam = params.get('week') ?? undefined
  const week = useAsync(() => (att.road ? attendanceWeek(att.road, weekParam) : Promise.resolve(null)), [att.road, weekParam])
  useOnResume(week.reload)
  const w = week.data && week.data.road_code === att.road ? week.data : null
  const current = !!w && w.week_end === w.current_week_end
  const tab: Tab = current && params.get('tab') !== 'week' ? 'today' : 'week'
  const openDay = (location.state as { attDay?: string } | null)?.attDay ?? null

  const setParam = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }
  const goWeek = (day: string | null) => setParam({ week: day, tab: day ? 'week' : null })

  const sub = (
    <div className="mx-auto flex max-w-2xl flex-col gap-2 px-4 pb-2">
      {att.showSelector && att.road && (
        <RoadSelector
          label={S.att.road}
          roads={att.roads}
          value={att.road}
          onChange={(code) => {
            att.setRoad(code)
            setParam({ road: code })
          }}
        />
      )}
      <div className="flex items-center gap-1">
        <IconButton label={S.att.prevWeek} disabled={!w} onClick={() => w && goWeek(addDays(w.week_start, -1))}>
          <ChevronLeft className="size-5" aria-hidden="true" />
        </IconButton>
        <p className="flex-1 text-center font-semibold" aria-live="polite">
          {w ? S.att.weekEnding(formatDay(w.week_end)) : '…'}
        </p>
        <IconButton label={S.att.nextWeek} disabled={!w || current} onClick={() => w && goWeek(addDays(w.week_end, 1))}>
          <ChevronRight className="size-5" aria-hidden="true" />
        </IconButton>
      </div>
    </div>
  )

  return (
    <Page title={S.att.live} back bottomBar={tab === 'week' && !!w} sub={sub}>
      <div className="mx-auto flex max-w-2xl flex-col gap-3">
        {att.error ? (
          <ErrorCard message={att.error} />
        ) : !att.loading && !att.road ? (
          <EmptyState icon={Info} message={S.att.noRoad} />
        ) : week.status === 'error' && !w ? (
          <ErrorCard message={week.error} onRetry={week.reload} />
        ) : !w ? (
          <>
            <Skeleton className="h-24" />
            <SkeletonList rows={4} />
          </>
        ) : (
          <>
            {w.older_unbilled.map((o) => (
              <Banner
                key={o.week_end}
                icon={AlertTriangle}
                tone="warning"
                action={
                  <button type="button" className={buttonClasses('secondary')} onClick={() => goWeek(o.week_end)}>
                    {S.att.billNow}
                  </button>
                }
              >
                {S.att.olderUnbilled(formatShort(o.week_end), o.days)}
              </Banner>
            ))}

            <Money w={w} current={current} />

            {current && (
              <Segmented<Tab>
                label={S.att.view}
                value={tab}
                onChange={(t) => setParam({ tab: t === 'week' ? 'week' : null })}
                options={[
                  { value: 'today', label: S.att.tabToday },
                  { value: 'week', label: S.att.tabWeek },
                ]}
              />
            )}

            {tab === 'today' ? (
              <TodayView road={w.road_code} />
            ) : (
              <ul className="flex flex-col gap-2">
                {w.days.map((d) => (
                  <WeekDayCard
                    key={d.date}
                    day={d}
                    today={w.today}
                    onOpen={() => navigate(location.pathname + location.search, { state: { attDay: d.date } })}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {att.road && <DaySheet road={att.road} date={openDay} onClose={() => navigate(-1)} />}

      {tab === 'week' && w && (
        <ActionBar label={S.att.billing}>
          <div className="flex w-full flex-col gap-1.5">
            {w.billing.can_bill && w.billing.period_start && w.billing.period_end && (
              <p className="text-center text-sm">
                {S.att.billCovers(formatDay(w.billing.period_start), formatDay(w.billing.period_end))}
              </p>
            )}
            <SlideToConfirm
              key={`${w.road_code}-${w.week_end}`}
              tone="blue"
              label={S.att.slideBill}
              doneLabel={S.att.slideBillDone}
              disabled={!w.billing.can_bill}
              disabledLabel={w.billing.reason ?? S.att.nothingToBill}
              onConfirm={() => {
                navigate(`/attendance/bill?road=${w.road_code}&week=${w.week_end}`)
                return true
              }}
            />
          </div>
        </ActionBar>
      )}
    </Page>
  )
}

/** Money so far this week (estimate with the default plan), unbilled part, and the week's bills. */
function Money({ w, current }: { w: AttendanceWeek; current: boolean }) {
  return (
    <Card>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <p className="text-sm text-muted">{current ? S.att.earnedToday : S.att.earnedWeek}</p>
          <p className="tabular text-2xl font-bold">{formatRupees(w.earned)}</p>
        </div>
        <div className="text-right text-sm">
          <p>{S.att.markedDays(w.marked_days)}</p>
          <p className={w.unbilled_days ? 'font-semibold text-warning' : 'text-muted'}>
            {S.att.unbilled(w.unbilled_days, formatRupees(w.unbilled_amount))}
          </p>
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">{S.att.estimate(w.plan?.name ?? '')}</p>
      {w.bills.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 border-t border-border pt-2">
          {w.bills.map((b) => (
            <li key={b.id}>
              <Link to={`/statements/${b.id}`} className="flex items-center gap-2 py-1 text-sm hover:underline">
                <span className="font-semibold">#{b.entry_no}</span>
                <span className="min-w-0 flex-1 truncate text-muted">
                  {formatShort(b.period_start)} – {formatShort(b.period_end)} · {formatRupees(b.total_net)}
                </span>
                <StatusBadge status={b.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Today's sheet, read-only, with Edit while it can still be changed. */
function TodayView({ road }: { road: string }) {
  const q = useAsync(() => getAttendance(road), [road])
  const d = q.data && q.data.road_code === road ? q.data : null
  const works = (d?.plan?.components ?? []).filter((c) => c.kind === 'work')
  if (q.status === 'error' && !d) return <ErrorCard message={q.error} onRetry={q.reload} />
  if (!d) return <SkeletonList rows={4} />
  if (!d.sheet)
    return (
      <EmptyState
        icon={ListChecks}
        message={S.att.todayNotMarked}
        action={
          <Link to={`/attendance/mark?road=${road}`} className={buttonClasses('primary', 'lg')}>
            <ListChecks className="size-5" aria-hidden="true" />
            {S.att.mark}
          </Link>
        }
      />
    )
  const present = d.sheet.rows.filter((r) => r.present).length
  const rows = [...d.sheet.rows].sort((a, b) => Number(b.present) - Number(a.present) || a.labourer_name.localeCompare(b.labourer_name))
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          <Badge tone="accent">{S.att.presentOf(present, d.sheet.rows.length)}</Badge>{' '}
          <span className="text-muted">
            {S.att.lastEditedShort(d.sheet.edited_by_name ?? d.sheet.marked_by_name)}
          </span>
        </p>
        {d.editable && (
          <Link to={`/attendance/mark?road=${road}`} className={buttonClasses('secondary')}>
            <Pencil className="size-4" aria-hidden="true" />
            {S.att.edit}
          </Link>
        )}
      </div>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <AttCard key={r.labourer_id} row={r} works={works} readOnly />
        ))}
      </ul>
    </div>
  )
}
