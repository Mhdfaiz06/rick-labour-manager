import { Link } from 'react-router-dom'
import { ChevronRight, GraduationCap, LogOut } from 'lucide-react'
import { requestTour } from '../../features/tour/tourState'
import { Modal } from '../ui/Modal'
import { ADMIN_NAV, ATTENDANCE_NAV, DEVELOPER_NAV, HELP_NAV, SETTINGS_NAV, type NavItem } from './nav'
import { S } from '../../lib/strings'
import { VersionStatus } from '../../features/pwa/VersionStatus'

interface Props {
  open: boolean
  onClose: () => void
  isAdmin: boolean
  isDeveloper: boolean
  onSignOut: () => void
}

function Row({ item, onClose }: { item: NavItem; onClose: () => void }) {
  return (
    <li>
      <Link
        to={item.to}
        onClick={onClose}
        className="flex min-h-12 items-center gap-3 rounded-lg px-2 hover:bg-surface-2"
      >
        <item.icon className="size-5 text-primary" aria-hidden="true" />
        <span className="flex-1 font-medium">{item.label}</span>
        <ChevronRight className="size-5 text-muted" aria-hidden="true" />
      </Link>
    </li>
  )
}

export function MoreSheet({ open, onClose, isAdmin, isDeveloper, onSignOut }: Props) {
  return (
    <Modal open={open} onClose={onClose} title={S.nav.more} variant="sheet">
      {isAdmin && (
        <>
          <h3 className="mb-1 px-2 text-xs font-semibold tracking-wide text-muted uppercase">
            {S.nav.admin}
          </h3>
          <ul className="mb-4">
            {ADMIN_NAV.map((n) => (
              <Row key={n.to} item={n} onClose={onClose} />
            ))}
            {isDeveloper && <Row item={DEVELOPER_NAV} onClose={onClose} />}
          </ul>
        </>
      )}
      <ul className="mb-2">
        <Row item={ATTENDANCE_NAV} onClose={onClose} />
        <Row item={HELP_NAV} onClose={onClose} />
        <Row item={SETTINGS_NAV} onClose={onClose} />
        <li>
          <button
            type="button"
            onClick={() => {
              onClose()
              requestTour()
            }}
            className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-surface-2"
          >
            <GraduationCap className="size-5 text-primary" aria-hidden="true" />
            <span className="flex-1 font-medium">{S.nav.tutorial}</span>
            <ChevronRight className="size-5 text-muted" aria-hidden="true" />
          </button>
        </li>
      </ul>
      <button
        type="button"
        onClick={() => {
          onClose()
          onSignOut()
        }}
        className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 font-medium text-danger hover:bg-surface-2"
      >
        <LogOut className="size-5" aria-hidden="true" />
        {S.nav.signOut}
      </button>
      <VersionStatus className="mt-2" onUpdate={onClose} />
    </Modal>
  )
}
