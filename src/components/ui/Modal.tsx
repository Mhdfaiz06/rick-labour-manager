import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../lib/cn'
import { IconButton } from './IconButton'
import { S } from '../../lib/strings'

interface Props {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  /** 'center' = dialog; 'sheet' = bottom sheet on phones, centred on desktop. */
  variant?: 'center' | 'sheet'
  /** Prevent closing with Esc/backdrop (e.g. while saving). */
  locked?: boolean
}

/**
 * Accessible modal built on the native <dialog> element:
 * focus is trapped, Esc closes, background is inert.
 */
export function Modal({ open, onClose, title, children, footer, variant = 'center', locked = false }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const sheet = variant === 'sheet'
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!locked) onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !locked) onClose()
      }}
      className={cn(
        'm-auto max-h-[90dvh] w-full max-w-lg overflow-hidden bg-surface p-0 text-text shadow-2xl',
        'backdrop:bg-black/50 open:flex open:flex-col',
        sheet
          ? 'mb-0 max-w-none rounded-t-2xl sm:mb-auto sm:max-w-lg sm:rounded-2xl open:animate-rise'
          : 'w-[calc(100%-2rem)] rounded-2xl open:animate-fade',
      )}
    >
      {open && (
        <>
          <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
            <h2 id="modal-title" className="text-lg font-semibold">
              {title}
            </h2>
            <IconButton label={S.common.close} onClick={onClose} disabled={locked}>
              <X className="size-5" aria-hidden="true" />
            </IconButton>
          </header>
          <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>
          {footer && <footer className="flex gap-2 border-t border-border px-4 py-3 pb-safe">{footer}</footer>}
        </>
      )}
    </dialog>
  )
}
