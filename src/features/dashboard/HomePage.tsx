import { Link } from 'react-router-dom'
import {
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FilePen,
  HardHat,
  IndianRupee,
  Plus,
  Route,
  Wallet,
  XCircle,
} from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Card } from '../../components/ui/Card'
import { Stat } from '../../components/ui/Stat'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import { Banner } from '../../components/ui/Banner'
import { Skeleton } from '../../components/ui/Skeleton'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { buttonClasses } from '../../components/ui/styles'
import { useAuth, useProfile } from '../../hooks/useAuth'
import { useAsync } from '../../hooks/useAsync'
import { formatDateTime, formatShort, greetingFor } from '../../lib/dates'
import { useClock, useOnResume } from '../../hooks/useClock'
import { entryTitle } from '../../lib/entryTitle'
import { formatRupees } from '../../lib/money'
import { S } from '../../lib/strings'
import type { Statement } from '../../lib/database.types'
import { useRoads } from '../common/useRoads'
import { roadAccessLabel, roadName } from '../common/api'
import { hasContent, loadDraft } from '../entry/draft'
import { InstallBanner } from '../pwa/InstallBanner'
import { PushPrompt } from '../notifications/PushPrompt'
import { AttendanceButtons } from '../attendance/AttendanceButtons'
import { dashboardSummary, myRejectedToFix, pendingQueue, recentStatements } from './api'

const GREETING = { morning: S.home.morning, afternoon: S.home.afternoon, evening: S.home.evening }

function StatementRow({ s, roadLabel, sub }: { s: Statement; roadLabel: string; sub?: string }) {
  return (
    <li>
      <Link to={`/statements/${s.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium">
              {roadLabel} · {entryTitle(s, true)}
            </span>
            <span className="tabular shrink-0 font-semibold">{formatRupees(s.total_net)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm text-muted">
            <span className="truncate">{sub ?? `${s.section} · ${s.supervisor_name}`}</span>
            <StatusBadge status={s.status} />
          </div>
        </div>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
      </Link>
    </li>
  )
}

export function HomePage() {
  const profile = useProfile()
  const { isAdmin } = useAuth()
  const roads = useRoads()
  // Greeting and stat cards stay current: new IST day / greeting boundary, or app reopened.
  const clock = useClock()
  const summary = useAsync(dashboardSummary, [clock.today])
  const recent = useAsync(() => recentStatements(5), [clock.today])
  const attention = useAsync(
    () => (isAdmin ? pendingQueue(5) : myRejectedToFix(profile.id)),
    [isAdmin, profile.id, clock.today],
  )
  useOnResume(() => {
    summary.reload()
    recent.reload()
    attention.reload()
  })
  const drafts = (['weekly', 'daily'] as const)
    .map((t) => ({ t, d: loadDraft(profile.id, t) }))
    .filter((x) => hasContent(x.d))
  const firstName = profile.full_name.split(' ')[0]
  const d = summary.data

  const roadLabel = (code: string) => roadName(roads.all, code)

  return (
    <Page title={S.nav.home}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold">
              {GREETING[greetingFor(clock.hour)]}, {firstName}
            </h2>
            <div className="mt-1 flex flex-wrap gap-2">
              <Badge tone="primary">{S.roles[profile.role]}</Badge>
              <Badge>{roadAccessLabel(profile.road_access, roads.all)}</Badge>
            </div>
          </div>
          <div data-tour="home-new-entry" className="grid w-full grid-cols-2 gap-2 sm:w-auto">
            <Link to="/entry/daily" className={`${buttonClasses('primary', 'lg')} px-3 whitespace-nowrap`}>
              <Plus className="size-5 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">{S.home.dailyShort}</span>
              <span className="hidden sm:inline">{S.home.newDaily}</span>
            </Link>
            <Link to="/entry" className={`${buttonClasses('primary', 'lg')} px-3 whitespace-nowrap`}>
              <Plus className="size-5 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">{S.home.weeklyShort}</span>
              <span className="hidden sm:inline">{S.home.newEntry}</span>
            </Link>
          </div>
        </div>

        <AttendanceButtons />

        <InstallBanner />
        <PushPrompt />

        {drafts.map(({ t, d: draft }) =>
          draft ? (
            <Banner
              key={t}
              icon={FilePen}
              action={
                <Link to={t === 'daily' ? '/entry/daily' : '/entry'} className={buttonClasses('secondary')}>
                  {S.home.continueDraft}
                </Link>
              }
            >
              <p className="font-semibold">{t === 'daily' ? S.home.continueDaily : S.home.continueDraft}</p>
              <p>
                {(t === 'daily' ? S.home.dailyDraftLabel : S.home.draftLabel)(
                  draft.road ? roadLabel(draft.road) : '…',
                  draft.week ? formatShort(draft.week) : '…',
                )}
              </p>
            </Banner>
          ) : null,
        )}

        {summary.status === 'error' && !d ? (
          <ErrorCard message={summary.error} onRetry={summary.reload} />
        ) : (
          <div data-tour="home-stats" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {d ? (
              <>
                <Stat
                  label={S.home.weekTotal}
                  value={formatRupees(d.week_total)}
                  icon={IndianRupee}
                  tone="accent"
                />
                <Stat
                  label={S.home.pending}
                  value={d.pending_count}
                  icon={ClipboardList}
                  tone="warning"
                  to="/statements?status=pending"
                />
                <Stat
                  label={S.home.approvedMonth}
                  value={formatRupees(d.approved_month)}
                  icon={ClipboardCheck}
                />
                <Stat
                  label={S.home.labourersActive}
                  value={d.labourers_active}
                  icon={HardHat}
                  tone="neutral"
                  to="/labourers"
                />
              </>
            ) : (
              [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)
            )}
          </div>
        )}

        {d && d.roads.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {d.roads.map((r) => (
              <Link
                key={r.code}
                to={`/statements?road=${r.code}&period=this`}
                className="flex items-center gap-4 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow)] hover:border-primary"
              >
                <span className="inline-flex size-11 items-center justify-center rounded-xl bg-primary/[var(--badge-alpha)] text-primary">
                  <Route className="size-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {r.name}{' '}
                    <span className="text-sm font-normal text-muted">{S.home.roadKm(r.length_km)}</span>
                  </p>
                  <p className="text-sm text-muted">
                    {S.home.approvedMonth}:{' '}
                    <span className="tabular font-semibold text-text">{formatRupees(r.approved_month)}</span>
                  </p>
                </div>
                {r.pending_count > 0 && <Badge tone="warning">{S.home.roadPending(r.pending_count)}</Badge>}
              </Link>
            ))}
          </div>
        )}

        <div data-tour="home-attention">
          <Card title={S.home.attention} padded={false}>
            {attention.status === 'error' && !attention.data ? (
              <div className="p-4">
                <ErrorCard message={attention.error} onRetry={attention.reload} />
              </div>
            ) : !attention.data ? (
              <div className="p-4">
                <Skeleton className="h-14" />
              </div>
            ) : attention.data.length === 0 ? (
              <p className="px-4 pb-4 text-muted">{S.home.nothingNeeded}</p>
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {attention.data.map((s) => (
                  <StatementRow
                    key={s.id}
                    s={s}
                    roadLabel={roadLabel(s.road_code)}
                    sub={
                      isAdmin
                        ? `${s.supervisor_name} · ${S.home.waitingSince(formatDateTime(s.created_at))}`
                        : s.status === 'labour_rejected'
                          ? S.home.labourRejected
                          : S.home.rejectedBecause(s.review_note ?? '')
                    }
                  />
                ))}
              </ul>
            )}
            {!isAdmin && attention.data && attention.data.length > 0 && (
              <p className="flex items-center gap-2 border-t border-border px-4 py-2 text-sm text-muted">
                <XCircle className="size-4 text-danger" aria-hidden="true" />
                Open a rejected statement and tap "{S.statements.fixResend}".
              </p>
            )}
          </Card>
        </div>

        <Card
          title={S.home.recent}
          padded={false}
          action={
            <Link to="/statements" className="mr-4 text-sm font-semibold text-primary hover:underline">
              {S.nav.statements}
            </Link>
          }
        >
          {recent.status === 'error' && !recent.data ? (
            <div className="p-4">
              <ErrorCard message={recent.error} onRetry={recent.reload} />
            </div>
          ) : !recent.data ? (
            <div className="p-4">
              <Skeleton className="h-14" />
            </div>
          ) : recent.data.length === 0 ? (
            <p className="flex items-center gap-2 px-4 pb-4 text-muted">
              <Wallet className="size-5" aria-hidden="true" />
              {S.home.noStatements}
            </p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {recent.data.map((s) => (
                <StatementRow key={s.id} s={s} roadLabel={roadLabel(s.road_code)} />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </Page>
  )
}
