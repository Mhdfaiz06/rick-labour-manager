import { AlertTriangle, Check, X } from 'lucide-react'
import { Switch } from '../../components/ui/Switch'
import { cn } from '../../lib/cn'
import { formatRupees } from '../../lib/money'
import { S } from '../../lib/strings'
import { ExtraWorkEditor } from '../entry/ExtraWorkEditor'
import type { AttRow, Extra, PlanComponent } from './api'

interface Props {
  row: AttRow
  works: PlanComponent[]
  readOnly?: boolean
  onChange?: (update: (r: AttRow) => AttRow) => void
  /** Already paid in a typed entry for this day ("weekly entry #12"): Present is not allowed. */
  inEntry?: string
}

/** One labourer on the attendance sheet: Present / Absent, work types done, extra work. */
export function AttCard({ row, works, readOnly = false, onChange, inEntry }: Props) {
  const set = (patch: Partial<AttRow>) => onChange?.((r) => ({ ...r, ...patch }))
  const id = `att-${row.labourer_id}`
  const extrasTotal = row.extras.reduce((n, e) => n + (e.amount || 0), 0)

  return (
    <li
      className={cn(
        'rounded-[var(--radius-card)] border p-3',
        // Absent: dimmed (darker card, no shadow, muted name) – no transparency, so contrast stays AA.
        inEntry && row.present
          ? 'border-2 border-danger bg-surface'
          : row.present
            ? 'border-accent/50 bg-surface shadow-[var(--shadow)]'
            : 'border-border bg-surface-2',
      )}
    >
      <div className="flex items-center gap-3">
        <p className={cn('min-w-0 flex-1 font-semibold break-words', !row.present && 'text-muted')}>{row.labourer_name}</p>
        {readOnly ? (
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold',
              row.present ? 'bg-accent/[var(--badge-alpha)] text-accent' : 'bg-surface-2 text-muted',
            )}
          >
            {row.present ? <Check className="size-4" aria-hidden="true" /> : <X className="size-4" aria-hidden="true" />}
            {row.present ? S.att.present : S.att.absent}
          </span>
        ) : (
          <div role="radiogroup" aria-label={S.att.presentFor(row.labourer_name)} className="flex shrink-0 rounded-full bg-surface-2 p-1">
            {[true, false].map((v) => {
              const on = row.present === v
              return (
                <button
                  key={String(v)}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={v && !!inEntry && !on}
                  onClick={() => set({ present: v })}
                  className={cn(
                    'inline-flex min-h-11 min-w-[5.5rem] items-center justify-center gap-1 rounded-full px-3 font-semibold transition-colors',
                    on && v && 'bg-accent text-primary-fg shadow',
                    on && !v && 'bg-surface text-text shadow',
                    !on && 'text-muted',
                    v && !!inEntry && !on && 'cursor-not-allowed line-through',
                  )}
                >
                  {v ? <Check className="size-5" aria-hidden="true" /> : <X className="size-5" aria-hidden="true" />}
                  {v ? S.att.present : S.att.absent}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {inEntry && !readOnly && (
        <p className="mt-2 flex items-start gap-1.5 text-sm font-semibold text-danger">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="break-words">{S.refusal.inEntryRow(inEntry)}</span>
        </p>
      )}

      {row.present && works.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-2">
          {works.map((w) =>
            readOnly ? (
              row.work[w.code] ? (
                <span key={w.code} className="inline-flex items-center gap-1 text-sm font-medium">
                  <Check className="size-4 text-accent" aria-hidden="true" />
                  {w.name}
                </span>
              ) : null
            ) : (
              <label key={w.code} className="inline-flex items-center gap-2 font-medium">
                <Switch
                  checked={!!row.work[w.code]}
                  label={`${w.name} – ${row.labourer_name}`}
                  onChange={(on) => set({ work: { ...row.work, [w.code]: on } })}
                />
                <span aria-hidden="true">{w.name}</span>
              </label>
            ),
          )}
        </div>
      )}

      {row.present &&
        (readOnly ? (
          row.extras.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1">
              {row.extras.map((e, i) => (
                <li key={i} className="rounded-[var(--radius-ctl)] border-2 border-extra bg-extra-soft px-2 py-1 text-sm">
                  <span className="mr-2 rounded bg-extra px-1.5 text-xs font-bold text-extra-fg">{S.extra.badge}</span>
                  <span className="font-semibold">{e.name}</span> · {e.description} ·{' '}
                  <span className="tabular font-semibold">{formatRupees(e.amount)}</span>
                </li>
              ))}
            </ul>
          )
        ) : (
          <ExtraWorkEditor
            id={id}
            labourer={row.labourer_name}
            noQty
            extras={row.extras.map((e) => ({ ...e, qty: null }))}
            onChange={(update) =>
              onChange?.((r) => ({
                ...r,
                extras: update(r.extras.map((e) => ({ ...e, qty: null }))).map(
                  ({ name, description, amount }): Extra => ({ name, description, amount }),
                ),
              }))
            }
          />
        ))}
      {readOnly && row.present && extrasTotal > 0 && <span className="sr-only">{S.extra.flag(formatRupees(extrasTotal))}</span>}
    </li>
  )
}
