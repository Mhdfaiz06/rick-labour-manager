import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ExternalLink, Send, Trash2 } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { Segmented } from '../../components/ui/Segmented'
import { SkeletonList } from '../../components/ui/Skeleton'
import { Textarea } from '../../components/ui/Textarea'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { formatDateTime } from '../../lib/dates'
import { friendlyError } from '../../lib/errors'
import { formatPhone } from '../../lib/phone'
import { S } from '../../lib/strings'
import { STATUS_TONE, categoryLabel, type ReportStatus } from '../help/reportInfo'
import { useUnsavedWork } from '../pwa/unsavedWork'
import { DevPage } from './DevPage'
import { deleteReport, replyToReport, reportDetail, setReportStatus, type DevReportDetail } from './api'
import { refreshUnreadReports } from './reportsBadge'

const STATUSES: ReportStatus[] = ['new', 'in_progress', 'resolved', 'wont_fix']

/** Developer → Reports → one report: everything sent, the screenshot, status, replies, delete. */
export default function DevReportPage() {
  const { id = '' } = useParams()
  const q = useAsync(() => reportDetail(id), [id])
  useEffect(() => {
    if (q.data) void refreshUnreadReports()
  }, [q.data])
  const title = q.data ? S.devReports.reportTitle(q.data.report.report_no) : S.devReports.title

  return (
    <DevPage title={title}>
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <Link to="/developer/reports" className="inline-flex min-h-11 items-center gap-2 self-start font-semibold text-primary">
          <ArrowLeft className="size-4" aria-hidden="true" />
          {S.devReports.back}
        </Link>
        {q.status === 'error' && !q.data ? (
          <ErrorCard message={q.error} onRetry={q.reload} />
        ) : !q.data ? (
          <SkeletonList rows={4} />
        ) : (
          <Detail d={q.data} onChanged={(d) => q.setData(d)} reload={q.reload} />
        )}
      </div>
    </DevPage>
  )
}

function Detail({ d, onChanged, reload }: { d: DevReportDetail; onChanged: (d: DevReportDetail) => void; reload: () => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const r = d.report
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState<'status' | 'reply' | 'delete' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  useUnsavedWork(reply.trim() !== '', { hasDraft: false })

  const changeStatus = async (s: ReportStatus) => {
    if (s === r.status || busy) return
    setBusy('status')
    try {
      await setReportStatus(r.id, s)
      onChanged({ ...d, report: { ...r, status: s } })
      toast.success(S.devReports.statusSaved(S.help.status[s]))
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(null)
    }
  }

  const send = async () => {
    if (!reply.trim() || busy) return
    setBusy('reply')
    try {
      await replyToReport(r.id, reply.trim())
      setReply('')
      toast.success(S.devReports.replySent)
      reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(null)
    }
  }

  const remove = async () => {
    setBusy('delete')
    try {
      await deleteReport(r.id)
      toast.success(S.devReports.deleted(r.report_no))
      void refreshUnreadReports()
      navigate('/developer/reports', { replace: true })
    } catch (e) {
      toast.error(friendlyError(e))
      setBusy(null)
    }
  }

  return (
    <>
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">{categoryLabel(r.category)}</h2>
          <Badge tone={STATUS_TONE[r.status]}>{S.help.status[r.status]}</Badge>
        </div>
        <p className="mt-2 break-words whitespace-pre-wrap">{r.description}</p>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted">{S.devReports.sentBy}</dt>
          <dd className="font-medium">
            {r.user_name} ({S.roles[r.user_role as keyof typeof S.roles] ?? r.user_role}){r.user_active === false && ` ${S.devReports.inactiveUser}`}
          </dd>
          {r.user_phone && (
            <>
              <dt className="text-muted">{S.devReports.phone}</dt>
              <dd className="tabular font-medium">{formatPhone(r.user_phone)}</dd>
            </>
          )}
          <dt className="text-muted">{S.devReports.sentAt}</dt>
          <dd className="font-medium">{formatDateTime(r.created_at)}</dd>
          <dt className="text-muted">{S.devReports.appVersion}</dt>
          <dd className="tabular font-medium">{r.app_version || '–'}</dd>
          <dt className="text-muted">{S.devReports.page}</dt>
          <dd className="font-medium break-all">{r.page || '–'}</dd>
          <dt className="text-muted">{S.devReports.device}</dt>
          <dd className="font-medium">{r.device || '–'}</dd>
          {r.entry_id && (
            <>
              <dt className="text-muted">{S.devReports.entry}</dt>
              <dd>
                <Link to={`/statements/${r.entry_id}`} className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary underline underline-offset-2">
                  {S.devReports.openEntry(r.entry_no)}
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </Link>
              </dd>
            </>
          )}
        </dl>
      </Card>

      <Card title={S.devReports.screenshot}>
        {d.screenshot_url ? (
          <a href={d.screenshot_url} target="_blank" rel="noopener noreferrer" className="block">
            <img src={d.screenshot_url} alt={S.devReports.screenshotAlt(r.report_no)} className="mx-auto max-h-96 rounded-lg border border-border" />
          </a>
        ) : (
          <p className="text-sm text-muted">{S.devReports.noScreenshot}</p>
        )}
      </Card>

      <Card title={S.devReports.status}>
        <Segmented<ReportStatus>
          label={S.devReports.status}
          value={r.status}
          onChange={(s) => void changeStatus(s)}
          options={STATUSES.map((s) => ({ value: s, label: S.help.status[s] }))}
        />
      </Card>

      <Card title={S.devReports.thread}>
        {d.messages.length === 0 ? (
          <p className="text-sm text-muted">{S.devReports.noReplies}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {d.messages.map((m) => (
              <li key={m.id} className="rounded-lg bg-surface-2 p-3">
                <p className="text-xs text-muted">
                  {m.author_name ?? S.devReports.you} · {formatDateTime(m.created_at)}
                </p>
                <p className="mt-1 break-words whitespace-pre-wrap">{m.body}</p>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-col gap-2">
          <Textarea
            id="dr-reply"
            label={S.devReports.reply}
            hint={S.devReports.replyHint}
            rows={3}
            maxLength={2000}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
          />
          <Button
            className="self-start"
            loading={busy === 'reply'}
            disabled={!reply.trim()}
            icon={<Send className="size-4" aria-hidden="true" />}
            onClick={() => void send()}
          >
            {S.devReports.sendReply}
          </Button>
        </div>
      </Card>

      <Button
        variant="danger"
        className="self-start"
        icon={<Trash2 className="size-4" aria-hidden="true" />}
        onClick={() => setConfirmDelete(true)}
      >
        {S.devReports.delete}
      </Button>
      <ConfirmDialog
        open={confirmDelete}
        title={S.devReports.deleteTitle(r.report_no)}
        confirmLabel={S.devReports.delete}
        confirmVariant="danger"
        loading={busy === 'delete'}
        onConfirm={() => void remove()}
        onCancel={() => setConfirmDelete(false)}
      >
        <p>{S.devReports.deleteBody}</p>
      </ConfirmDialog>
    </>
  )
}
