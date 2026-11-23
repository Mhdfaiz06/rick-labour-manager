import { useRef } from 'react'
import { NavLink } from 'react-router-dom'
import { useMeasuredVar } from '../../hooks/useMeasuredVar'
import { Menu, Plus } from 'lucide-react'
import { cn } from '../../lib/cn'
import { MAIN_NAV } from './nav'
import { S } from '../../lib/strings'

interface Props {
  pendingCount: number
  onMore: () => void
  moreActive: boolean
}

/** Phone navigation: Home · New entry (centre) · Statements · Labourers · More */
export function BottomNav({ pendingCount, onMore, moreActive }: Props) {
  const [home, entry, statements, labourers] = MAIN_NAV
  // Its real height (incl. the phone's safe area) for the action bar that sits right on top of it.
  const ref = useRef<HTMLElement>(null)
  useMeasuredVar(ref, '--bottomnav-h')
  const item = (active: boolean) =>
    cn(
      'relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium',
      active ? 'text-primary' : 'text-muted',
    )
  return (
    <nav
      ref={ref}
      aria-label="Main"
      className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-safe md:hidden"
    >
      <div className="mx-auto flex max-w-xl items-stretch">
        {[home, null, statements, labourers].map((n, i) =>
          n ? (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              data-tour={n.tour}
              className={({ isActive }) => item(isActive)}
            >
              {({ isActive }) => (
                <>
                  <n.icon className="size-6" aria-hidden="true" strokeWidth={isActive ? 2.5 : 2} />
                  <span>{n.label}</span>
                  {n.to === '/statements' && pendingCount > 0 && (
                    <span className="absolute top-1.5 left-1/2 ml-2 min-w-5 rounded-full bg-danger px-1.5 text-center text-[0.7rem] leading-5 font-bold text-primary-fg">
                      <span className="sr-only">, </span>
                      {pendingCount > 99 ? '99+' : pendingCount}
                      <span className="sr-only"> pending</span>
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ) : (
            <NavLink
              key={i}
              to={entry.to}
              data-tour={entry.tour}
              className={({ isActive }) => cn(item(isActive), 'text-primary')}
              aria-label={entry.label}
            >
              <span className="-mt-5 inline-flex size-13 items-center justify-center rounded-full bg-primary text-primary-fg shadow-lg ring-4 ring-surface">
                <Plus className="size-7" aria-hidden="true" />
              </span>
              <span aria-hidden="true">{entry.label}</span>
            </NavLink>
          ),
        )}
        <button
          type="button"
          onClick={onMore}
          className={item(moreActive)}
          aria-haspopup="dialog"
          data-tour="nav-more"
        >
          <Menu className="size-6" aria-hidden="true" />
          <span>{S.nav.more}</span>
        </button>
      </div>
    </nav>
  )
}
