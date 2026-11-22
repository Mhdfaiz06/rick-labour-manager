import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { buttonClasses } from '../../components/ui/styles'
import { cn } from '../../lib/cn'
import { S } from '../../lib/strings'
import { findTarget, type TourStep } from './steps'

interface Box {
  top: number
  left: number
  width: number
  height: number
}

const PAD = 6
const GAP = 12
const EDGE = 16
const CARD_MAX = 360

interface Props {
  steps: TourStep[]
  onClose: () => void
}

/**
 * Spotlight tour: the screen is dimmed, one element at a time is lit up,
 * with a card explaining it. The app underneath can't be touched while it runs.
 */
export function Tour({ steps, onClose }: Props) {
  const [i, setI] = useState(0)
  const [box, setBox] = useState<Box | null>(null)
  const [cardH, setCardH] = useState(0)
  const nextRef = useRef<HTMLButtonElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const step = steps[i]
  const last = i === steps.length - 1

  // Find, scroll to and measure the highlighted element; follow scroll / resize / rotation.
  useEffect(() => {
    const el = step.target ? findTarget(step.target) : null
    el?.scrollIntoView({ block: 'center', behavior: 'instant' })
    let frame = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const r = el?.getBoundingClientRect()
        setCardH(cardRef.current?.offsetHeight ?? 0)
        setBox(
          r
            ? { top: r.top - PAD, left: r.left - PAD, width: r.width + 2 * PAD, height: r.height + 2 * PAD }
            : null,
        )
      })
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [step])

  useEffect(() => nextRef.current?.focus(), [i])

  // The app behind is unreachable (keyboard and screen readers too) while the tour is open.
  useEffect(() => {
    const root = document.getElementById('root')
    root?.setAttribute('inert', '')
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      root?.removeAttribute('inert')
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  // Card goes below the highlight if it fits, else above, else at the bottom edge.
  const vw = window.innerWidth
  const vh = window.innerHeight
  const width = Math.min(CARD_MAX, vw - 2 * EDGE)
  let card: CSSProperties
  if (!box) {
    card = { width, left: (vw - width) / 2, top: '50%', transform: 'translateY(-50%)' }
  } else {
    const left = Math.min(Math.max(box.left + box.width / 2 - width / 2, EDGE), vw - EDGE - width)
    const h = cardH || 220
    const belowTop = box.top + box.height + GAP
    const aboveTop = box.top - GAP - h
    const top = belowTop + h <= vh - EDGE ? belowTop : aboveTop >= EDGE ? aboveTop : vh - EDGE - h
    card = { width, left, top: Math.max(EDGE, top) }
  }

  return createPortal(
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label={S.tour.label}>
      {box ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-xl motion-safe:transition-all motion-safe:duration-300"
          // White outline + the dim layer (a huge shadow around the hole).
          style={{ ...box, boxShadow: '0 0 0 3px rgb(255 255 255 / 0.95), 0 0 0 200vmax rgb(2 6 23 / 0.75)' }}
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-[rgb(2_6_23/0.75)]" />
      )}

      <div
        ref={cardRef}
        style={card}
        className="absolute max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[var(--radius-card)] border border-border bg-surface p-4 text-text shadow-xl"
      >
        <div aria-live="polite">
          <p className="text-sm font-semibold text-muted">{S.tour.stepOf(i + 1, steps.length)}</p>
          <h2 className="mt-1 text-lg font-bold">{step.title}</h2>
          <p className="mt-1">{step.body}</p>
        </div>
        <div className="mt-3 flex gap-1.5" aria-hidden="true">
          {steps.map((_, n) => (
            <span
              key={n}
              className={cn('h-1.5 flex-1 rounded-full', n <= i ? 'bg-primary' : 'bg-surface-2')}
            />
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!last && (
            <button type="button" className={buttonClasses('ghost')} onClick={onClose}>
              {S.tour.skip}
            </button>
          )}
          <span className="flex-1" />
          {i > 0 && (
            <button type="button" className={buttonClasses('secondary')} onClick={() => setI(i - 1)}>
              {S.tour.back}
            </button>
          )}
          <button
            ref={nextRef}
            type="button"
            className={buttonClasses('primary')}
            onClick={() => (last ? onClose() : setI(i + 1))}
          >
            {last ? S.tour.finish : S.tour.next}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
