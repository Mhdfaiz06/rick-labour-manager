import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import { cn } from '../../lib/cn'

interface Props {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  error?: string | null
  autoFocus?: boolean
  onComplete?: (v: string) => void
}

/**
 * Six boxes, numeric keypad, paste support. Digits are masked.
 * Each box is a real input so screen readers and autofill behave.
 */
export function PinInput({ id, label, value, onChange, error, autoFocus, onComplete }: Props) {
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '')

  const setAt = (i: number, d: string) => {
    const arr = [...digits]
    arr[i] = d
    const next = arr.join('').slice(0, 6)
    onChange(next)
    if (next.length === 6 && !next.includes('') && /^\d{6}$/.test(next)) onComplete?.(next)
  }

  const onInput = (i: number, raw: string) => {
    const only = raw.replace(/\D/g, '')
    if (only.length > 1) {
      // typed fast / autofill / paste into one box
      const next = (value.slice(0, i) + only).slice(0, 6)
      onChange(next)
      refs.current[Math.min(next.length, 5)]?.focus()
      if (next.length === 6) onComplete?.(next)
      return
    }
    setAt(i, only)
    if (only && i < 5) refs.current[i + 1]?.focus()
  }

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) {
      e.preventDefault()
      setAt(i - 1, '')
      refs.current[i - 1]?.focus()
    } else if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus()
    else if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus()
  }

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (!pasted) return
    e.preventDefault()
    onChange(pasted)
    refs.current[Math.min(pasted.length, 5)]?.focus()
    if (pasted.length === 6) onComplete?.(pasted)
  }

  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend id={`${id}-label`} className="mb-1.5 text-sm font-medium">
        {label}
      </legend>
      <div className="grid grid-cols-6 gap-2">
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => {
              refs.current[i] = el
            }}
            id={i === 0 ? id : `${id}-${i}`}
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={i === 0 ? 'current-password' : 'off'}
            maxLength={6}
            value={d}
            autoFocus={autoFocus && i === 0}
            aria-label={`${label}, digit ${i + 1} of 6`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => onInput(i, e.target.value)}
            onKeyDown={(e) => onKeyDown(i, e)}
            onPaste={onPaste}
            onFocus={(e) => e.target.select()}
            className={cn(
              'h-12 w-full min-w-0 rounded-[var(--radius-ctl)] border bg-surface-2 text-center text-xl font-bold',
              error ? 'border-danger' : 'border-border',
            )}
          />
        ))}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  )
}
