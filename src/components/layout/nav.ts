import { CalendarCheck, ClipboardList, Home, LifeBuoy, PlusCircle, Settings, Users, Wallet, History, HardHat, Route, ShieldAlert, type LucideIcon } from 'lucide-react'
import { S } from '../../lib/strings'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  /** data-tour anchor for the guided tour */
  tour?: string
}

export const MAIN_NAV: NavItem[] = [
  { to: '/', label: S.nav.home, icon: Home, end: true, tour: 'nav-home' },
  { to: '/entry', label: S.nav.newEntry, icon: PlusCircle, tour: 'nav-entry' },
  { to: '/statements', label: S.nav.statements, icon: ClipboardList, tour: 'nav-statements' },
  { to: '/labourers', label: S.nav.labourers, icon: HardHat, tour: 'nav-labourers' },
]

export const ADMIN_NAV: NavItem[] = [
  { to: '/admin/users', label: S.nav.users, icon: Users },
  { to: '/admin/plans', label: S.nav.plans, icon: Wallet },
  { to: '/admin/roads', label: S.nav.roads, icon: Route },
  { to: '/admin/activity', label: S.nav.activity, icon: History },
]

/** Only for the developer (system) account. */
export const DEVELOPER_NAV: NavItem = { to: '/developer', label: S.nav.developer, icon: ShieldAlert }

/** Attendance history (everyone). */
export const ATTENDANCE_NAV: NavItem = { to: '/attendance', label: S.nav.attendance, icon: CalendarCheck, end: true }

/** Help: guides, Report a problem, My reports (everyone). */
export const HELP_NAV: NavItem = { to: '/help', label: S.nav.help, icon: LifeBuoy }

export const SETTINGS_NAV: NavItem = { to: '/settings', label: S.nav.settings, icon: Settings, tour: 'nav-settings' }
