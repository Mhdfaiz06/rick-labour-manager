import { ClipboardList, Home, PlusCircle, Settings, Users, Wallet, History, HardHat, type LucideIcon } from 'lucide-react'
import { S } from '../../lib/strings'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

export const MAIN_NAV: NavItem[] = [
  { to: '/', label: S.nav.home, icon: Home, end: true },
  { to: '/entry', label: S.nav.newEntry, icon: PlusCircle },
  { to: '/statements', label: S.nav.statements, icon: ClipboardList },
  { to: '/labourers', label: S.nav.labourers, icon: HardHat },
]

export const ADMIN_NAV: NavItem[] = [
  { to: '/admin/users', label: S.nav.users, icon: Users },
  { to: '/admin/rates', label: S.nav.rates, icon: Wallet },
  { to: '/admin/activity', label: S.nav.activity, icon: History },
]

export const SETTINGS_NAV: NavItem = { to: '/settings', label: S.nav.settings, icon: Settings }
