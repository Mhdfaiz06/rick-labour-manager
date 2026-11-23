import { Link } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { S } from '../../lib/strings'
import { useNotifications } from './NotificationsProvider'

/** Bell in the top bar with the unread count. */
export function NotificationBell() {
  const n = useNotifications()
  if (!n) return null
  const label = n.unread ? S.notifications.bellUnread(n.unread) : S.notifications.title
  return (
    <Link
      to="/notifications"
      aria-label={label}
      title={label}
      className="relative inline-flex size-11 items-center justify-center rounded-full text-text hover:bg-surface-2"
    >
      <Bell className="size-5" aria-hidden="true" />
      {n.unread > 0 && (
        <span className="absolute top-1 right-1 min-w-5 rounded-full bg-danger px-1 text-center text-[0.7rem] leading-5 font-bold text-primary-fg">
          {n.unread > 99 ? '99+' : n.unread}
        </span>
      )}
    </Link>
  )
}
