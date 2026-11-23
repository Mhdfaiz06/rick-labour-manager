import { useState, type FormEvent } from 'react'
import { Plus, X } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { IconButton } from '../../components/ui/IconButton'
import { Input } from '../../components/ui/Input'
import { Textarea } from '../../components/ui/Textarea'
import { Switch } from '../../components/ui/Switch'
import { autoName, basicOf, workOf, type PlanComponent, type WagePlan } from '../../lib/plans'
import { parseRupees } from '../../lib/money'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { createPlan, updatePlan, type PlanInput } from './api'

interface WorkRow {
  code: string
  name: string
  rate: string
}

const GRASS: WorkRow = { code: 'GC', name: S.plans.grass, rate: '' }

interface Props {
  /** null = new plan. */
  plan: WagePlan | null
  onClose: () => void
  onSaved: () => void
}

/** Add a wage plan: name, description, basic wage, work types with rates, active / default. */
export function PlanFormSheet({ plan, onClose, onSaved }: Props) {
  const [name, setName] = useState(plan?.custom_name ?? '')
  const [description, setDescription] = useState(plan?.description ?? '')
  const [basic, setBasic] = useState(plan ? String(basicOf(plan)?.rate ?? '') : '')
  const [works, setWorks] = useState<WorkRow[]>(
    plan ? workOf(plan).map((c) => ({ code: c.code, name: c.name, rate: String(c.rate) })) : [GRASS],
  )
  const [active, setActive] = useState(plan?.active ?? true)
  const [isDefault, setIsDefault] = useState(plan?.is_default ?? false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const components = (): PlanComponent[] => [
    { kind: 'basic', code: 'BW', name: S.plans.basic, rate: parseRupees(basic) ?? 0 },
    ...works.map((w) => ({ kind: 'work' as const, code: w.code, name: w.name, rate: parseRupees(w.rate) ?? -1 })),
  ]
  const preview = autoName(components().filter((c) => c.rate >= 0))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const comps = components()
    if (comps[0].rate <= 0) return setError(S.plans.basicRequired)
    const bad = comps.find((c) => c.rate < 0)
    if (bad) return setError(`${bad.name}: enter a rate between ₹0 and ₹1,00,000.`)
    const input: PlanInput = {
      name: name.trim(),
      description: description.trim(),
      active: isDefault || active,
      is_default: isDefault,
      components: comps,
    }
    setBusy(true)
    setError(null)
    try {
      if (plan) await updatePlan(plan.id, input)
      else await createPlan(input)
      onSaved()
    } catch (err) {
      setError(friendlyError(err))
      setBusy(false)
    }
  }

  const setWork = (i: number, patch: Partial<WorkRow>) =>
    setWorks((ws) => ws.map((w, j) => (j === i ? { ...w, ...patch } : w)))

  return (
    <Modal open onClose={onClose} title={plan ? S.plans.edit : S.plans.add} variant="sheet" locked={busy}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {plan && (
          <p className="rounded-lg bg-warning/[var(--badge-alpha)] px-3 py-2 text-sm text-warning">{S.plans.editNote}</p>
        )}
        <Input
          id="p-name"
          label={S.plans.name}
          value={name}
          maxLength={80}
          autoComplete="off"
          placeholder={preview}
          hint={S.plans.nameHint(preview)}
          onChange={(e) => setName(e.target.value)}
        />
        <Textarea
          id="p-desc"
          label={S.plans.description}
          value={description}
          maxLength={500}
          onChange={(e) => setDescription(e.target.value)}
        />

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-semibold">{S.plans.components}</legend>
          <Input
            id="p-basic"
            label={`${S.plans.basic} (BW) – ${S.plans.rate}`}
            prefix="₹"
            inputMode="numeric"
            value={basic}
            placeholder="850"
            onChange={(e) => setBasic(e.target.value)}
          />
          {works.map((w, i) => (
            <div key={w.code} className="flex items-end gap-2">
              <Input
                id={`p-w-${w.code}`}
                className="flex-1"
                label={`${w.name} (${w.code}) – ${S.plans.rate}`}
                prefix="₹"
                inputMode="numeric"
                value={w.rate}
                placeholder="150"
                onChange={(e) => setWork(i, { rate: e.target.value })}
              />
              <IconButton
                label={S.plans.removeWork(w.name)}
                tone="danger"
                onClick={() => setWorks((ws) => ws.filter((_, j) => j !== i))}
              >
                <X className="size-5" aria-hidden="true" />
              </IconButton>
            </div>
          ))}
          {!works.some((w) => w.code === 'GC') && (
            <Button
              variant="secondary"
              icon={<Plus className="size-5" aria-hidden="true" />}
              onClick={() => setWorks((ws) => [GRASS, ...ws])}
            >
              {S.plans.addGrassBack}
            </Button>
          )}
        </fieldset>

        <div className="flex flex-col gap-1">
          <Switch checked={active || isDefault} disabled={isDefault} onChange={setActive} label={S.plans.active} showLabel />
          <Switch
            checked={isDefault}
            disabled={!!plan?.is_default}
            onChange={setIsDefault}
            label={S.plans.makeDefault}
            showLabel
          />
          {plan?.is_default && <p className="text-xs text-muted">{S.plans.defaultLocked}</p>}
        </div>

        {error && (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" block loading={busy}>
          {S.common.save}
        </Button>
      </form>
    </Modal>
  )
}
