import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, CalendarRange, Plus } from 'lucide-react'
import { cn } from '../../lib/cn'
import { S } from '../../lib/strings'

interface Props {
  /** data-tour anchor and label for the centre button. */
  tour?: string
  label: string
}

const PILL_W = 124
const OPTIONS = [
  { to: '/entry/daily', label: () => S.nav.daily, aria: () => S.home.newDaily, icon: CalendarDays, x: -70 },
  { to: '/entry', label: () => S.nav.weekly, aria: () => S.home.newEntry, icon: CalendarRange, x: 70 },
] as const

/**
 * Centre "+" of the bottom nav: opens two pills (Daily / Weekly) that are pulled out of the round
 * button with a gooey stretch (SVG goo filter on a shape layer behind the real buttons), then
 * spring apart. Open state lives in the browser history, so Android back / browser back closes it.
 * Only transform and opacity animate. With reduced motion: a simple fade, no goo.
 */
export function SpeedDial({ tour, label }: Props) {
  const location = useLocation()
  const navigate = useNavigate()
  const open = !!(location.state as { speedDial?: boolean } | null)?.speedDial
  const fab = useRef<HTMLButtonElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  // The "+" isn't always in the middle of the screen: shift the pills so both stay 12px inside it.
  const [shift, setShift] = useState(0)
  const measure = () => {
    const r = fab.current?.getBoundingClientRect()
    if (!r) return
    const cx = r.left + r.width / 2
    const left = cx + OPTIONS[0].x - PILL_W / 2
    const right = cx + OPTIONS[1].x + PILL_W / 2
    setShift(left < 12 ? 12 - left : right > window.innerWidth - 12 ? window.innerWidth - 12 - right : 0)
  }

  const show = () => {
    measure()
    navigate(location.pathname + location.search, { state: { speedDial: true } })
  }
  const hide = () => {
    if (open) navigate(-1)
  }
  const choose = (to: string) => navigate(to, { replace: true })

  // Focus moves into the dial when it opens and back to "+" when it closes; Escape closes.
  const wasOpen = useRef(open)
  useEffect(() => {
    if (open) first.current?.focus()
    else if (wasOpen.current) fab.current?.focus()
    wasOpen.current = open
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && navigate(-1)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, navigate])

  return (
    <>
      {/* Dimmed backdrop (inside the nav's layer, so it also dims the nav labels). */}
      <div
        aria-hidden="true"
        onClick={hide}
        className={cn(
          'speed-dial-fade fixed inset-0 z-10 bg-black/45',
          open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
        )}
      />
      <div className="relative z-20 flex flex-col items-center">
        {/* Goo shapes: a circle under the "+" and two pills, blurred + thresholded together. */}
        <div aria-hidden="true" className="speed-dial-goo pointer-events-none absolute top-[calc(-1.25rem+1.625rem)] left-1/2 size-0">
          <span className="absolute -top-[26px] -left-[26px] size-13 rounded-full bg-primary" />
          {OPTIONS.map((o, i) => (
            <span
              key={o.to}
              style={{ ['--x' as string]: `${o.x + shift}px`, transitionDelay: open ? `${i * 45}ms` : `${(1 - i) * 30}ms` }}
              className={cn('speed-dial-pill absolute -top-[22px] -left-[62px] h-11 w-31 rounded-full bg-primary', open && 'is-open')}
            />
          ))}
        </div>

        {/* Real, labelled buttons on top (crisp text, same motion). */}
        <div id="speed-dial" role="group" aria-label={label} className="absolute top-[calc(-1.25rem+1.625rem)] left-1/2 size-0">
          {OPTIONS.map((o, i) => (
            <button
              key={o.to}
              ref={i === 0 ? first : undefined}
              type="button"
              tabIndex={open ? 0 : -1}
              aria-hidden={!open}
              aria-label={o.aria()}
              onClick={() => choose(o.to)}
              style={{ ['--x' as string]: `${o.x + shift}px`, transitionDelay: open ? `${i * 45}ms` : `${(1 - i) * 30}ms` }}
              className={cn(
                'speed-dial-pill absolute -top-[22px] -left-[62px] inline-flex h-11 w-31 items-center justify-center gap-2 rounded-full bg-primary text-[0.95rem] font-semibold text-primary-fg shadow-lg',
                open ? 'is-open pointer-events-auto' : 'pointer-events-none',
              )}
            >
              <o.icon className="size-5" aria-hidden="true" />
              {o.label()}
            </button>
          ))}
        </div>

        <button
          ref={fab}
          type="button"
          data-tour={tour}
          aria-expanded={open}
          aria-controls="speed-dial"
          aria-label={label}
          onClick={() => (open ? hide() : show())}
          className="relative -mt-5 inline-flex size-13 items-center justify-center rounded-full bg-primary text-primary-fg shadow-lg ring-4 ring-surface"
        >
          <Plus
            className={cn('speed-dial-x size-7', open && 'rotate-[135deg]')}
            aria-hidden="true"
          />
        </button>
      </div>
      {/* The goo filter (referenced by .speed-dial-goo). */}
      <svg aria-hidden="true" width="0" height="0" className="absolute">
        <defs>
          <filter id="rick-goo">
            <feGaussianBlur in="SourceGraphic" stdDeviation="9" result="blur" />
            <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9" result="goo" />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>
    </>
  )
}
