import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { GraduationCap, LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { requestTour } from '../../features/tour/tourState'
import { cn } from '../../lib/cn'
import { ADMIN_NAV, ATTENDANCE_NAV, DEVELOPER_NAV, HELP_NAV, MAIN_NAV, SETTINGS_NAV, type NavItem } from './nav'
import { S } from '../../lib/strings'
import { readStore, writeStore } from '../../lib/storage'
import { Logo } from './Logo'
import { useUnreadReports } from '../../features/developer/reportsBadge'

interface Props {
  isAdmin: boolean
  isDeveloper: boolean
  pendingCount: number
  onSignOut: () => void
}

const KEY = 'rick.sidenavCollapsed'

/** Desktop / tablet navigation (≥ 768px). Collapsible; state remembered on this device. */
export function SideNav({ isAdmin, isDeveloper, pendingCount, onSignOut }: Props) {
  const [collapsed, setCollapsed] = useState(() => readStore(KEY) === '1')
  const unreadReports = useUnreadReports()
  const toggle = () => {
    writeStore(KEY, collapsed ? null : '1')
    setCollapsed(!collapsed)
  }

  const link = (n: NavItem) => (
    <li key={n.to}>
      <NavLink
        to={n.to}
        end={n.end}
        data-tour={n.tour}
        title={collapsed ? n.label : undefined}
        className={({ isActive }) =>
          cn(
            'flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium',
            isActive ? 'bg-primary text-primary-fg' : 'text-text hover:bg-surface-2',
          )
        }
      >
        <n.icon className="size-5 shrink-0" aria-hidden="true" />
        <span className={cn('flex-1', collapsed && 'sr-only')}>{n.label}</span>
        {n.to === '/statements' && pendingCount > 0 && (
          <span
            className={cn(
              'min-w-6 rounded-full bg-danger px-1.5 text-center text-xs leading-6 font-bold text-primary-fg',
              collapsed && 'sr-only',
            )}
          >
            {pendingCount}
            <span className="sr-only"> pending</span>
          </span>
        )}
        {n.to === '/developer' && isDeveloper && unreadReports > 0 && (
          <span
            className={cn(
              'min-w-6 rounded-full bg-danger px-1.5 text-center text-xs leading-6 font-bold text-primary-fg',
              collapsed && 'sr-only',
            )}
          >
            {unreadReports}
            <span className="sr-only"> {S.devReports.unreadSr}</span>
          </span>
        )}
      </NavLink>
    </li>
  )

  return (
    <nav
      aria-label="Main"
      className={cn(
        'no-print sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface p-3 md:flex',
        collapsed ? 'w-[4.5rem]' : 'w-64',
      )}
    >
      <div className={cn('mb-4 flex items-center gap-2', collapsed ? 'justify-center' : 'px-1')}>
        {!collapsed && (
          <>
            <Logo className="size-9" />
            <span className="flex-1 leading-tight font-bold">{S.appName}</span>
          </>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? S.nav.expand : S.nav.collapse}
          title={collapsed ? S.nav.expand : S.nav.collapse}
          className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-surface-2"
        >
          {collapsed ? (
            <PanelLeftOpen className="size-5" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="size-5" aria-hidden="true" />
          )}
        </button>
      </div>

      <ul className="flex flex-col gap-1">
        {MAIN_NAV.map(link)}
        {link(ATTENDANCE_NAV)}
      </ul>

      {isAdmin && (
        <>
          <h2
            className={cn(
              'mt-6 mb-1 px-3 text-xs font-semibold tracking-wide text-muted uppercase',
              collapsed && 'sr-only',
            )}
          >
            {S.nav.admin}
          </h2>
          <ul data-tour="nav-admin" className={cn('flex flex-col gap-1', collapsed && 'mt-6')}>
            {ADMIN_NAV.map(link)}
            {isDeveloper && link(DEVELOPER_NAV)}
          </ul>
        </>
      )}

      <div className="mt-auto flex flex-col gap-1 border-t border-border pt-3">
        <ul>
          {link(HELP_NAV)}
          {link(SETTINGS_NAV)}
        </ul>
        <button
          type="button"
          onClick={requestTour}
          data-tour="nav-tutorial"
          title={collapsed ? S.nav.tutorial : undefined}
          className="flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium text-text hover:bg-surface-2"
        >
          <GraduationCap className="size-5 shrink-0" aria-hidden="true" />
          <span className={cn(collapsed && 'sr-only')}>{S.nav.tutorial}</span>
        </button>
        <button
          type="button"
          onClick={onSignOut}
          title={collapsed ? S.nav.signOut : undefined}
          className="flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium text-danger hover:bg-surface-2"
        >
          <LogOut className="size-5 shrink-0" aria-hidden="true" />
          <span className={cn(collapsed && 'sr-only')}>{S.nav.signOut}</span>
        </button>
      </div>
    </nav>
  )
}
