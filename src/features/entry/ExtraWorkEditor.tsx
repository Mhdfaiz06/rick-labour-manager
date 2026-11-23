import { Plus, X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { IconButton } from '../../components/ui/IconButton'
import { Input } from '../../components/ui/Input'
import { MAX_EXTRAS, type Extra } from '../../lib/wages'
import { parseRupees } from '../../lib/money'
import { S } from '../../lib/strings'

interface Props {
  /** Prefix for input ids (unique per labourer card). */
  id: string
  labourer: string
  extras: Extra[]
  onChange: (update: (extras: Extra[]) => Extra[]) => void
  /** Daily entries: no quantity / days field. */
  noQty?: boolean
}

/** "+ Add extra work": work outside the wage plan, with name, description, amount and optional quantity. */
export function ExtraWorkEditor({ id, labourer, extras, onChange, noQty = false }: Props) {
  const set = (i: number, patch: Partial<Extra>) =>
    onChange((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  return (
    <div className="mt-3 flex flex-col gap-2">
      {extras.map((e, i) => (
        <fieldset key={i} className="rounded-[var(--radius-card)] border-2 border-extra bg-extra-soft p-3">
          <legend className="sr-only">{S.extra.itemLegend(labourer, i + 1)}</legend>
          <div className="flex items-center justify-between gap-2">
            <span className="rounded bg-extra px-2 py-0.5 text-xs font-bold tracking-wide text-extra-fg">
              {S.extra.badge}
            </span>
            <IconButton
              label={S.extra.remove(e.name || S.extra.item(i + 1))}
              tone="danger"
              onClick={() => onChange((xs) => xs.filter((_, j) => j !== i))}
            >
              <X className="size-5" aria-hidden="true" />
            </IconButton>
          </div>
          <div className="flex flex-col gap-2">
            <Input
              id={`${id}-x${i}-name`}
              label={S.extra.name}
              value={e.name}
              maxLength={60}
              autoComplete="off"
              placeholder={S.extra.namePlaceholder}
              onChange={(ev) => set(i, { name: ev.target.value })}
            />
            <Input
              id={`${id}-x${i}-desc`}
              label={S.extra.description}
              value={e.description}
              maxLength={200}
              autoComplete="off"
              placeholder={S.extra.descriptionPlaceholder}
              onChange={(ev) => set(i, { description: ev.target.value })}
            />
            <div className={noQty ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-2 gap-2'}>
              <Input
                id={`${id}-x${i}-amount`}
                label={S.extra.amount}
                prefix="₹"
                inputMode="numeric"
                autoComplete="off"
                maxLength={7}
                value={e.amount ? String(e.amount) : ''}
                placeholder="0"
                onChange={(ev) => {
                  const v = parseRupees(ev.target.value)
                  if (v !== null) set(i, { amount: v })
                }}
              />
              {!noQty && (
                <Input
                  id={`${id}-x${i}-qty`}
                  label={S.extra.qty}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={5}
                  value={e.qty === null ? '' : String(e.qty)}
                  placeholder={S.extra.optional}
                  onChange={(ev) => {
                    const t = ev.target.value.trim()
                    if (t === '') set(i, { qty: null })
                    else if (/^\d{0,3}(\.\d?)?$/.test(t)) set(i, { qty: Number(t) })
                  }}
                />
              )}
            </div>
          </div>
        </fieldset>
      ))}
      {extras.length < MAX_EXTRAS && (
        <Button
          variant="secondary"
          icon={<Plus className="size-5" aria-hidden="true" />}
          onClick={() => onChange((xs) => [...xs, { name: '', description: '', qty: null, amount: 0 }])}
        >
          {S.extra.add}
        </Button>
      )}
    </div>
  )
}
