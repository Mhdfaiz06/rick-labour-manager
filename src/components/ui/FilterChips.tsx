import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

export interface ChipOption {
  value: string
  label: string
  /** Optional count shown inside the chip. */
  count?: number
}

interface Props {
  label: string
  options: ChipOption[]
  value: string
  onChange: (value: string) => void
  className?: string
}

/**
 * One row of filter pills that scrolls sideways (no wrapping). On a phone about four chips
 * show; the cut-off one, and a soft fade on that edge, say "swipe for more". Swiping the row
 * never moves the page. Bleeds to the screen edges but lines up with the page padding.
 */
export function FilterChips({ label, options, value, onChange, className }: Props) {
  const row = useRef<HTMLDivElement>(null)
  const [fade, setFade] = useState({ left: false, right: false })

  const update = useCallback(() => {
    const el = row.current
    if (!el) return
    setFade({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    })
  }, [])

  useEffect(() => {
    update()
    const el = row.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [update, options.length])

  return (
    <div className={cn('relative -mx-4 md:mx-0', className)}>
      <div
        ref={row}
        role="group"
        aria-label={label}
        onScroll={update}
        className="no-scrollbar flex snap-x snap-proximity gap-2 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 py-1 md:px-0"
      >
        {options.map((o) => (
          <Chip key={o.value} pressed={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
            {o.count !== undefined && (
              <span
                className={cn(
                  'tabular rounded-full px-1.5 text-xs leading-5',
                  o.value === value ? 'bg-primary-fg/20' : 'bg-surface-2',
                )}
              >
                {o.count}
              </span>
            )}
          </Chip>
        ))}
      </div>
      <Fade side="left" show={fade.left} />
      <Fade side="right" show={fade.right} />
    </div>
  )
}

function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        // 40px pill; the ::after extends the tap area to 48px tall.
        'relative inline-flex h-10 shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 text-sm font-semibold whitespace-nowrap',
        'after:absolute after:inset-x-0 after:-inset-y-1 after:content-[""]',
        'transition-colors duration-150 motion-reduce:transition-none',
        pressed
          ? 'border-primary bg-primary text-primary-fg'
          : 'border-border bg-surface text-text hover:border-primary',
      )}
    >
      {children}
    </button>
  )
}

function Fade({ side, show }: { side: 'left' | 'right'; show: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-y-0 w-8 from-bg to-transparent transition-opacity duration-150 motion-reduce:transition-none',
        side === 'left' ? 'left-0 bg-gradient-to-r' : 'right-0 bg-gradient-to-l',
        show ? 'opacity-100' : 'opacity-0',
      )}
    />
  )
}
