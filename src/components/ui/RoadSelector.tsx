import { cn } from '../../lib/cn'
import { useScrollFade } from '../../hooks/useScrollFade'

interface Props {
  label: string
  roads: { code: string; name: string }[]
  value: string
  onChange: (code: string) => void
  disabled?: boolean
  className?: string
}

/**
 * Road picker used wherever one road is chosen.
 * 1–3 roads: equal-width capsules filling the row. 4+: each capsule keeps the 3-road width and the
 * row scrolls sideways (snap, momentum, hidden scrollbar, soft fade where more roads are hidden).
 * Long names get an ellipsis; the full name is in the title (long-press). The page never scrolls sideways.
 */
export function RoadSelector({ label, roads, value, onChange, disabled = false, className }: Props) {
  const { ref, fade, onScroll } = useScrollFade<HTMLDivElement>([roads.length])
  const many = roads.length > 3
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  return (
    <div className={cn('relative', className)}>
      <div
        ref={ref}
        role="radiogroup"
        aria-label={label}
        onScroll={onScroll}
        className={cn(
          'no-scrollbar flex gap-2',
          many && 'snap-x snap-mandatory overflow-x-auto overscroll-x-contain scroll-smooth motion-reduce:scroll-auto',
        )}
      >
        {roads.map((r) => {
          const active = r.code === value
          return (
            <button
              key={r.code}
              type="button"
              role="radio"
              aria-checked={active}
              title={r.name}
              disabled={disabled}
              onClick={(e) => {
                onChange(r.code)
                // A capsule half hidden at the edge scrolls fully into view.
                e.currentTarget.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' })
              }}
              className={cn(
                'inline-flex min-h-11 min-w-0 snap-start items-center justify-center rounded-full border px-3 text-sm font-semibold',
                'transition-colors duration-150 motion-reduce:transition-none disabled:opacity-60',
                many ? 'shrink-0 basis-[calc((100%-1rem)/3)]' : 'flex-1',
                active
                  ? 'border-primary bg-primary text-primary-fg'
                  : 'border-border bg-surface text-text hover:border-primary',
              )}
            >
              <span className="truncate">{r.name}</span>
            </button>
          )
        })}
      </div>
      {many && (
        <>
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-[var(--road-fade,var(--bg))] to-transparent transition-opacity',
              fade.left ? 'opacity-100' : 'opacity-0',
            )}
          />
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--road-fade,var(--bg))] to-transparent transition-opacity',
              fade.right ? 'opacity-100' : 'opacity-0',
            )}
          />
        </>
      )}
    </div>
  )
}
