import { Children, useEffect, useRef, type ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { useMeasuredVar } from '../../hooks/useMeasuredVar'

interface Props {
  /** Left side (e.g. the running Net total). */
  lead?: ReactNode
  /** The action buttons. Two share the width; three or more scroll sideways (swipe for the rest). */
  children: ReactNode
  /** Accessible name of the bar. */
  label?: string
}

/**
 * Bottom action bar shared by every screen that has one.
 * Phone: position FIXED directly on top of the bottom nav (its height comes from --bottomnav-h),
 * so it never moves when the page scrolls, overscrolls or bounces. Its own height is published
 * as --actionbar-h so Page can pad the content and nothing is hidden behind it.
 * Desktop: sticks to the bottom of the content column, as before.
 */
export function ActionBar({ lead, children, label }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useMeasuredVar(ref, '--actionbar-h')
  const actions = Children.toArray(children).filter(Boolean)
  const many = actions.length > 2
  const row = useRef<HTMLDivElement>(null)

  // Start at the first action (e.g. after a re-render that changed the buttons).
  useEffect(() => {
    row.current?.scrollTo({ left: 0 })
  }, [actions.length])

  return (
    <div
      ref={ref}
      role="region"
      aria-label={label}
      className={cn(
        'no-print fixed inset-x-0 bottom-[var(--bottomnav-h,calc(3.5rem+env(safe-area-inset-bottom)))] z-20',
        'border-t border-border bg-surface shadow-[0_-4px_12px_rgb(0_0_0/8%)]',
        // Room for the round "New entry" button that rises out of the bottom nav.
        'pt-3 pb-7',
        'md:sticky md:inset-x-auto md:bottom-0 md:mt-6 md:rounded-t-[var(--radius-card)] md:border-x md:pb-3',
      )}
    >
      <div className="mx-auto flex max-w-[1100px] items-center gap-3 md:px-4">
        {lead && <div className="shrink-0 pl-4 md:pl-0">{lead}</div>}
        <div
          ref={row}
          className={cn(
            'no-scrollbar flex min-w-0 flex-1 gap-2 pr-4 md:pr-0',
            !lead && 'pl-4 md:pl-0',
            many && 'snap-x snap-proximity overflow-x-auto overscroll-x-contain scroll-pl-4',
          )}
        >
          {actions.map((a, i) => (
            <div
              key={i}
              className={cn(
                'flex [&>*]:w-full',
                // 3+: two fully visible, the third peeking in from the right edge.
                many
                  ? 'shrink-0 basis-[42%] snap-start whitespace-nowrap sm:basis-auto sm:flex-1'
                  : 'min-w-0 flex-1',
              )}
            >
              {a}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
