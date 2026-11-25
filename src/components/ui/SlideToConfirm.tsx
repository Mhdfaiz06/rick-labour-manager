import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowRight, Check, Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn'

interface Props {
  /** Text in the track, e.g. "Slide to mark attendance". Also the button name for screen readers. */
  label: string
  /** Shown after a successful slide, e.g. "Attendance marked". */
  doneLabel: string
  /** Runs when the thumb reaches the end (or Enter / Space / a screen-reader tap). Return false to reset. */
  onConfirm: () => Promise<boolean | void> | boolean | void
  disabled?: boolean
  /** Reason shown in the track when disabled. */
  disabledLabel?: string
  tone?: 'green' | 'blue'
}

const THUMB = 52 // px, the round handle
const PAD = 4 // px around the thumb
const DONE_AT = 0.85 // release past 85% to confirm

/**
 * "Slide to …" control (like slide-to-answer). Drag the round thumb from left to right; the text fades
 * as it moves. Released before 85% it springs back. At the end: a check mark, the done text and a short
 * vibration. Keyboard and screen-reader users activate it like a normal button. Reduced motion: no spring.
 */
export function SlideToConfirm({ label, doneLabel, onConfirm, disabled = false, disabledLabel, tone = 'green' }: Props) {
  const track = useRef<HTMLDivElement>(null)
  const drag = useRef<{ startX: number; pointerId: number } | null>(null)
  const [x, setX] = useState(0)
  const [max, setMax] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    const el = track.current
    if (!el) return
    const measure = () => setMax(Math.max(0, el.clientWidth - THUMB - PAD * 2))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const confirm = async () => {
    if (disabled || state !== 'idle') return
    setX(max)
    setState('busy')
    let ok: boolean | void
    try {
      ok = await onConfirm()
    } catch {
      ok = false
    }
    if (ok === false) {
      setState('idle')
      setX(0)
      return
    }
    setState('done')
    try {
      navigator.vibrate?.(40)
    } catch {
      /* not supported */
    }
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || state !== 'idle') return
    drag.current = { startX: e.clientX - x, pointerId: e.pointerId }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* capture not available: moves still arrive while the finger stays on the thumb */
    }
    setDragging(true)
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.pointerId !== e.pointerId) return
    setX(Math.min(max, Math.max(0, e.clientX - drag.current.startX)))
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.pointerId !== e.pointerId) return
    drag.current = null
    setDragging(false)
    if (max > 0 && x >= max * DONE_AT) void confirm()
    else setX(0)
  }

  const progress = max > 0 ? x / max : 0
  const done = state === 'done'
  const busy = state === 'busy'
  const animate = !dragging && !reduce

  return (
    <div
      ref={track}
      className={cn(
        'relative h-[60px] w-full touch-pan-y overflow-hidden rounded-full select-none',
        // The hidden button below gets keyboard focus; the ring shows on the whole slider.
        'has-[button:focus-visible]:outline-3 has-[button:focus-visible]:outline-offset-2 has-[button:focus-visible]:outline-focus',
        disabled ? 'bg-surface-2' : tone === 'green' ? 'bg-accent' : 'bg-primary',
        !disabled && 'text-primary-fg',
      )}
    >
      {/* Keyboard and screen readers: a normal button (a tap on the slider itself does nothing). */}
      <button
        type="button"
        className="sr-only"
        disabled={disabled || busy || done}
        aria-busy={busy}
        onClick={() => void confirm()}
      >
        {done ? doneLabel : disabled && disabledLabel ? `${label} – ${disabledLabel}` : label}
      </button>
      {/* Filled part behind the thumb */}
      {!disabled && (
        <span
          aria-hidden="true"
          className={cn('absolute inset-y-0 left-0 rounded-full bg-primary-fg/15', animate && 'transition-[width] duration-300')}
          style={{ width: x + THUMB + PAD * 2 }}
        />
      )}
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-0 flex items-center justify-center pr-2 pl-16 text-center font-semibold',
          disabled && 'text-muted',
        )}
        style={{ opacity: done ? 1 : Math.max(0, 1 - progress * 1.4) }}
      >
        {done ? doneLabel : disabled && disabledLabel ? disabledLabel : label}
      </span>
      <div
        aria-hidden="true"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={cn(
          'absolute top-1 flex size-[52px] touch-none items-center justify-center rounded-full shadow-md',
          disabled ? 'cursor-not-allowed bg-surface text-muted' : 'cursor-grab bg-primary-fg active:cursor-grabbing',
          !disabled && (tone === 'green' ? 'text-accent' : 'text-primary'),
          animate && 'transition-[left] duration-300 ease-[cubic-bezier(.2,1.4,.4,1)]',
        )}
        style={{ left: PAD + x }}
      >
        {busy ? (
          <Loader2 className="size-6 animate-spin motion-reduce:animate-none" />
        ) : done ? (
          <Check className="size-7" strokeWidth={3} />
        ) : (
          <ArrowRight className="size-7" strokeWidth={2.5} />
        )}
      </div>
    </div>
  )
}
