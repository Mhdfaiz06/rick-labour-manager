import { useNavigate } from 'react-router-dom'
import { BellOff, CheckCheck } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { SkeletonList } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { formatDateTime } from '../../lib/dates'
import { friendlyError } from '../../lib/errors'
import { cn } from '../../lib/cn'
import { S } from '../../lib/strings'
import { isReviewType, listNotifications, markRead, notificationLink, type AppNotification } from './api'
import { useNotifications } from './NotificationsProvider'
import { PushCard } from './PushCard'

/** Newest first; unread highlighted; Review / View opens the entry and marks it read. */
export default function NotificationsPage() {
  const ctx = useNotifications()
  const toast = useToast()
  const navigate = useNavigate()
  const list = useAsync(() => listNotifications(), [ctx?.version ?? 0])

  const open = async (n: AppNotification) => {
    if (!n.read_at) {
      await markRead([n.id]).catch(() => {})
      ctx?.refresh()
    }
    const to = notificationLink(n)
    if (to) navigate(to)
  }
  const readOne = async (n: AppNotification) => {
    if (n.read_at) return
    try {
      await markRead([n.id])
      ctx?.refresh()
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }
  const readAll = async () => {
    try {
      await markRead(null)
      ctx?.refresh()
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }

  const unread = list.data?.some((n) => !n.read_at)
  return (
    <Page
      title={S.notifications.title}
      back
      actions={
        unread ? (
          <Button variant="secondary" icon={<CheckCheck className="size-4" aria-hidden="true" />} onClick={() => void readAll()}>
            <span className="hidden sm:inline">{S.notifications.markAll}</span>
            <span className="sm:hidden">{S.notifications.markAllShort}</span>
          </Button>
        ) : undefined
      }
    >
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <PushCard compact />
        {list.status === 'error' && !list.data ? (
          <ErrorCard message={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <SkeletonList rows={4} />
        ) : list.data.length === 0 ? (
          <EmptyState icon={BellOff} message={S.notifications.empty} hint={S.notifications.emptyHint} />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
            {list.data.map((n) => (
              <li
                key={n.id}
                className={cn('flex items-start gap-3 px-4 py-3', !n.read_at && 'bg-primary/[var(--badge-alpha)]')}
                onClick={() => void readOne(n)}
              >
                <span
                  aria-hidden="true"
                  className={cn('mt-2 size-2.5 shrink-0 rounded-full', n.read_at ? 'bg-transparent' : 'bg-primary')}
                />
                <div className="min-w-0 flex-1">
                  <p className={cn('break-words', !n.read_at && 'font-semibold')}>
                    {!n.read_at && <span className="sr-only">{S.notifications.unread}: </span>}
                    {n.title}
                  </p>
                  {n.body && <p className="text-sm break-words text-muted">{n.body}</p>}
                  <p className="mt-0.5 text-xs text-muted">{formatDateTime(n.created_at)}</p>
                </div>
                {notificationLink(n) && (
                  <Button
                    variant={n.read_at ? 'secondary' : 'primary'}
                    className="shrink-0"
                    onClick={(e) => {
                      e.stopPropagation()
                      void open(n)
                    }}
                  >
                    {isReviewType(n.type) ? S.notifications.review : S.notifications.view}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-center text-xs text-muted">{S.notifications.keptFor}</p>
      </div>
    </Page>
  )
}
