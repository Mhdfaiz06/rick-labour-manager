import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { cn } from '../../lib/cn'
import { S } from '../../lib/strings'

type Kind = 'success' | 'error' | 'info'

interface ToastItem {
  id: number
  kind: Kind
  message: string
  action?: { label: string; onClick: () => void }
}

interface ToastApi {
  success: (message: string, action?: ToastItem['action']) => void
  error: (message: string) => void
  info: (message: string, action?: ToastItem['action']) => void
}

const ToastContext = createContext<ToastApi | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const nextId = useRef(1)

  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), [])

  const push = useCallback(
    (kind: Kind, message: string, action?: ToastItem['action']) => {
      const id = nextId.current++
      setItems((xs) => [...xs.slice(-2), { id, kind, message, action }])
      window.setTimeout(() => dismiss(id), action ? 6000 : kind === 'error' ? 6000 : 3500)
    },
    [dismiss],
  )

  const api = useMemo<ToastApi>(
    () => ({
      success: (m, a) => push('success', m, a),
      error: (m) => push('error', m),
      info: (m, a) => push('info', m, a),
    }),
    [push],
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="no-print pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 md:bottom-6"
      >
        {items.map((t) => {
          const Icon = t.kind === 'success' ? CheckCircle2 : t.kind === 'error' ? AlertCircle : Info
          return (
            <div
              key={t.id}
              role={t.kind === 'error' ? 'alert' : 'status'}
              className={cn(
                'animate-rise pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl px-4 py-2 shadow-lg',
                'bg-text text-bg',
              )}
            >
              <Icon
                className={cn('size-5 shrink-0', t.kind === 'error' && 'text-danger')}
                aria-hidden="true"
              />
              <p className="flex-1 py-1 text-sm font-medium">{t.message}</p>
              {t.action && (
                <button
                  type="button"
                  className="min-h-11 rounded-lg px-3 text-sm font-bold underline underline-offset-2"
                  onClick={() => {
                    t.action?.onClick()
                    dismiss(t.id)
                  }}
                >
                  {t.action.label}
                </button>
              )}
              <button
                type="button"
                aria-label={S.common.close}
                className="inline-flex size-11 items-center justify-center rounded-lg opacity-80"
                onClick={() => dismiss(t.id)}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
