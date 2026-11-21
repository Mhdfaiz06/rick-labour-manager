import { memo } from 'react'
import { Trash2 } from 'lucide-react'
import { IconButton } from '../../components/ui/IconButton'
import { ToggleChip } from '../../components/ui/ToggleChip'
import { NumberStepper } from '../../components/ui/NumberStepper'
import { Input } from '../../components/ui/Input'
import { allDays, computeLine, countDays, DAY_KEYS, emptyDays, lineProblems, type DayKey, type Rates } from '../../lib/wages'
import { formatRupees, parseRupees } from '../../lib/money'
import { dayName, weekDates } from '../../lib/dates'
import { S } from '../../lib/strings'
import type { DraftLine } from './draft'

interface Props {
  index: number
  line: DraftLine
  week: string
  rates: Rates | null
  /** Receives an updater so quick successive taps never overwrite each other. */
  onChange: (index: number, update: (line: DraftLine) => DraftLine) => void
  onRemove: (index: number, line: DraftLine) => void
}

function LabourerCardInner({ index, line, week, rates, onChange, onRemove }: Props) {
  const days = countDays(line.days)
  const dates = week ? weekDates(week) : []
  const result = rates ? computeLine(line, rates) : null
  const problems = rates ? lineProblems(line.name, line, rates).filter((p) => !p.includes('tick at least')) : []
  const id = `l${index}`

  const withDays = (l: DraftLine, next: DraftLine['days']): DraftLine => ({
    ...l,
    days: next,
    grass_days: Math.min(l.grass_days, countDays(next)),
  })
  const toggleDay = (k: DayKey) => onChange(index, (l) => withDays(l, { ...l.days, [k]: !l.days[k] }))

  return (
    <article
      aria-labelledby={`${id}-name`}
      className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow)]"
    >
      <header className="-mt-2 -mr-2 mb-2 flex items-center gap-2">
        <span className="tabular inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-bold text-muted">
          {index + 1}
        </span>
        <h3 id={`${id}-name`} className="min-w-0 flex-1 truncate font-semibold">
          {line.name}
        </h3>
        <IconButton label={`${S.common.remove} ${line.name}`} tone="danger" onClick={() => onRemove(index, line)}>
          <Trash2 className="size-5" aria-hidden="true" />
        </IconButton>
      </header>

      <div role="group" aria-label={`${line.name}: days present`} className="grid grid-cols-6 gap-1.5">
        {DAY_KEYS.map((k, i) => (
          <ToggleChip
            key={k}
            pressed={line.days[k]}
            onToggle={() => toggleDay(k)}
            className="min-w-0 flex-col gap-0 rounded-xl px-0 py-1 leading-tight"
            label={`${dates[i] ? dayName(dates[i]) : k}${dates[i] ? ' ' + dates[i].slice(8) : ''}`}
          >
            <span>{dates[i] ? dayName(dates[i]) : k}</span>
            {dates[i] && <span className="text-[0.7rem] font-normal opacity-85">{Number(dates[i].slice(8))}</span>}
          </ToggleChip>
        ))}
      </div>
      <div className="mt-1 flex items-center justify-between">
        <button
          type="button"
          className="min-h-11 rounded-lg px-1 text-sm font-semibold text-primary underline-offset-2 hover:underline"
          onClick={() => onChange(index, (l) => withDays(l, countDays(l.days) === 6 ? emptyDays() : allDays()))}
        >
          {days === 6 ? S.entry.clearDays : S.entry.allDays}
        </button>
        <span className="text-sm text-muted">{S.entry.days(days)}</span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-3">
        <NumberStepper
          id={`${id}-grass`}
          label={S.entry.grassDays}
          value={line.grass_days}
          max={days}
          onChange={(v) => onChange(index, (l) => ({ ...l, grass_days: Math.min(v, countDays(l.days)) }))}
        />
        <Input
          id={`${id}-ded`}
          label={S.entry.deduction}
          prefix="₹"
          inputMode="numeric"
          autoComplete="off"
          value={line.deduction ? String(line.deduction) : ''}
          placeholder="0"
          maxLength={7}
          onChange={(e) => {
            const v = parseRupees(e.target.value)
            if (v !== null) onChange(index, (l) => ({ ...l, deduction: v }))
          }}
        />
      </div>

      {problems.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1" role="alert">
          {problems.map((p) => (
            <li key={p} className="text-sm font-medium text-danger">
              {p.replace(`${line.name}: `, '')}
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 flex items-baseline justify-between border-t border-border pt-3">
        <span className="text-sm text-muted">{S.entry.lineNet}</span>
        <span className="tabular text-lg font-bold text-accent">{result ? formatRupees(result.net) : '—'}</span>
      </p>
    </article>
  )
}

export const LabourerCard = memo(LabourerCardInner)
