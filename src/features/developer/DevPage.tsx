import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { TriangleAlert } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { cn } from '../../lib/cn'
import { S } from '../../lib/strings'
import { useUnreadReports } from './reportsBadge'

const TABS = [
  { to: '/developer', label: S.dev.tabs.overview, end: true },
  { to: '/developer/users', label: S.dev.tabs.users },
  { to: '/developer/data', label: S.dev.tabs.data },
  { to: '/developer/entries', label: S.dev.tabs.entries },
  { to: '/developer/attendance', label: S.dev.tabs.attendance },
  { to: '/developer/reports', label: S.dev.tabs.reports },
  { to: '/developer/activity', label: S.dev.tabs.activity },
  { to: '/developer/audit', label: S.dev.tabs.audit },
  { to: '/developer/account', label: S.dev.tabs.account },
]

/** Every developer screen: red "live data" banner and the tabs stay pinned at the top. */
export function DevPage({
  title,
  actions,
  children,
}: {
  title: string
  actions?: ReactNode
  children: ReactNode
}) {
  const unread = useUnreadReports()
  return (
    <Page
      title={title}
      actions={actions}
      wide
      top={
        <div
          role="note"
          className="flex items-center justify-center gap-2 bg-danger px-3 py-1.5 text-center text-sm font-bold tracking-wide text-white dark:text-bg"
        >
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
          {S.dev.banner}
        </div>
      }
      sub={
        <nav aria-label={S.dev.title} className="mx-auto max-w-[1100px] overflow-x-auto px-2 md:px-6">
          <ul className="flex gap-1 pb-2">
            {TABS.map((t) => (
              <li key={t.to}>
                <NavLink
                  to={t.to}
                  end={t.end}
                  className={({ isActive }) =>
                    cn(
                      'inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold whitespace-nowrap',
                      isActive ? 'bg-primary text-primary-fg' : 'text-muted hover:bg-surface-2',
                    )
                  }
                >
                  {t.label}
                  {t.to === '/developer/reports' && unread > 0 && (
                    <span className="ml-1.5 min-w-5 rounded-full bg-danger px-1.5 text-center text-xs leading-5 font-bold text-primary-fg">
                      {unread}
                      <span className="sr-only"> {S.devReports.unreadSr}</span>
                    </span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      }
    >
      {children}
    </Page>
  )
}
