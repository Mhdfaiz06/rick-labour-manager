import { Link } from 'react-router-dom'
import { CalendarDays, Check, CloudOff, ListChecks } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAsync } from '../../hooks/useAsync'
import { useClock, useOnResume } from '../../hooks/useClock'
import { formatDay } from '../../lib/dates'
import { cn } from '../../lib/cn'
import { S } from '../../lib/strings'
import { useProfile } from '../../hooks/useAuth'
import { attendanceHome } from './api'
import { pendingAttDrafts } from './attDraft'

function LongButton({
  to,
  icon: Icon,
  title,
  sub,
  tone,
  badge,
  warn,
}: {
  to: string
  icon: LucideIcon
  title: string
  sub: string
  tone: 'green' | 'blue'
  badge?: string
  warn?: string
}) {
  return (
    <Link
      to={to}
      className={cn(
        'flex min-h-16 w-full items-center gap-3 rounded-[var(--radius-card)] px-4 py-2.5 text-primary-fg shadow-[var(--shadow)]',
        'transition-[filter] hover:brightness-110 active:brightness-95',
        tone === 'green' ? 'bg-accent' : 'bg-primary',
      )}
    >
      <Icon className="size-7 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-lg leading-tight font-semibold">{title}</span>
        <span className="block truncate text-sm opacity-90">{sub}</span>
      </span>
      {warn && (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning px-2 py-0.5 text-sm font-semibold text-primary-fg">
          <CloudOff className="size-4" aria-hidden="true" />
          {warn}
        </span>
      )}
      {!warn && badge && (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary-fg/20 px-2 py-0.5 text-sm font-semibold">
          <Check className="size-4" aria-hidden="true" />
          {badge}
        </span>
      )}
    </Link>
  )
}

/** Home: "Mark attendance" (green) and "Live attendance" (blue). */
export function AttendanceButtons() {
  const clock = useClock()
  const profile = useProfile()
  const unsynced = pendingAttDrafts(profile.id).length > 0
  const q = useAsync(attendanceHome, [clock.today])
  useOnResume(q.reload)
  const h = q.data
  const roads = h?.roads ?? []
  const allMarked = roads.length > 0 && roads.every((r) => r.today_marked)
  const marked = roads.reduce((n, r) => n + r.marked_days, 0)
  const unbilled = roads.reduce((n, r) => n + r.unbilled_days, 0)

  return (
    <div data-tour="home-attendance" className="grid gap-2 sm:grid-cols-2">
      <LongButton
        to="/attendance/mark"
        icon={ListChecks}
        tone="green"
        title={S.att.mark}
        sub={S.att.todaySub(formatDay(h?.today ?? clock.today))}
        badge={allMarked ? S.att.marked : undefined}
        warn={unsynced ? S.att.notSynced : undefined}
      />
      <LongButton
        to="/attendance/live"
        icon={CalendarDays}
        tone="blue"
        title={S.att.live}
        sub={h ? S.att.weekSub(marked, unbilled) : S.att.weekSubLoading}
      />
    </div>
  )
}
