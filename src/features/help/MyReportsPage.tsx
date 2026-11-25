import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Image as ImageIcon, Inbox, MessageSquare, Plus } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Badge } from '../../components/ui/Badge'
import { EmptyState } from '../../components/ui/EmptyState'
import { Modal } from '../../components/ui/Modal'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { SkeletonList } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/Toast'
import { buttonClasses } from '../../components/ui/styles'
import { cn } from '../../lib/cn'
import { useAsync } from '../../hooks/useAsync'
import { useProfile } from '../../hooks/useAuth'
import { formatDateTime } from '../../lib/dates'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { listMyReports, screenshotUrl, type MyReport } from './api'
import { STATUS_TONE, categoryLabel } from './reportInfo'

/** Help → My reports: what I sent, its status (and, from 2.4.2, the developer's replies). */
export default function MyReportsPage() {
  const profile = useProfile()
  const q = useAsync(() => listMyReports(profile.id), [profile.id])
  // From a "Reply to your report" notification: ?r=<report id> is scrolled to and outlined.
  const [params] = useSearchParams()
  const focus = params.get('r')
  useEffect(() => {
    if (focus && q.data) document.getElementById(`report-${focus}`)?.scrollIntoView({ block: 'center' })
  }, [focus, q.data])

  return (
    <Page title={S.help.myReports} back="/help">
      <div className="mx-auto flex max-w-xl flex-col gap-3">
        <Link to="/help/report" className={buttonClasses('secondary', 'md', false) + ' self-start'}>
          <Plus className="size-4" aria-hidden="true" />
          {S.help.report}
        </Link>
        {q.status === 'error' && !q.data ? (
          <ErrorCard message={q.error} onRetry={q.reload} />
        ) : !q.data ? (
          <SkeletonList rows={3} />
        ) : q.data.length === 0 ? (
          <EmptyState icon={Inbox} message={S.help.noReports} />
        ) : (
          <ul className="flex flex-col gap-3">
            {q.data.map((r) => (
              <ReportCard key={r.id} r={r} focused={r.id === focus} />
            ))}
          </ul>
        )}
      </div>
    </Page>
  )
}

function ReportCard({ r, focused }: { r: MyReport; focused: boolean }) {
  const toast = useToast()
  const [opening, setOpening] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const open = async () => {
    if (!r.screenshot_path) return
    setOpening(true)
    try {
      setUrl(await screenshotUrl(r.screenshot_path))
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setOpening(false)
    }
  }
  return (
    <li
      id={`report-${r.id}`}
      className={cn(
        'scroll-mt-20 rounded-[var(--radius-card)] border bg-surface p-4 shadow-[var(--shadow)]',
        focused ? 'border-primary ring-2 ring-primary' : 'border-border',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {S.help.reportNo(r.report_no)} · {categoryLabel(r.category)}
        </p>
        <Badge tone={STATUS_TONE[r.status]}>{S.help.status[r.status]}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted">{S.help.sentOn(formatDateTime(r.created_at))}</p>
      <p className="mt-2 break-words whitespace-pre-wrap">{r.description}</p>
      {r.screenshot_path && (
        <button
          type="button"
          disabled={opening}
          onClick={() => void open()}
          className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline underline-offset-2 disabled:opacity-60"
        >
          <ImageIcon className="size-4" aria-hidden="true" />
          {S.help.viewScreenshot}
        </button>
      )}
      {r.replies.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <MessageSquare className="size-4 text-primary" aria-hidden="true" />
            {S.help.replies}
          </h3>
          <ul className="flex flex-col gap-2">
            {r.replies.map((m) => (
              <li key={m.id} className="rounded-lg border-l-4 border-primary bg-surface-2 p-3">
                <p className="text-xs text-muted">
                  {S.help.replyFrom} · {formatDateTime(m.created_at)}
                </p>
                <p className="mt-1 break-words whitespace-pre-wrap">{m.body}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Modal open={!!url} onClose={() => setUrl(null)} title={S.help.reportNo(r.report_no)} titleId={`shot-${r.id}`}>
        {url && <img src={url} alt={S.help.screenshotOf(r.report_no)} className="mx-auto max-h-[70dvh] w-auto rounded-lg border border-border" />}
      </Modal>
    </li>
  )
}
