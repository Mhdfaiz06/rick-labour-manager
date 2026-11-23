import { useState, type FormEvent } from 'react'
import { Plus, X } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { IconButton } from '../../components/ui/IconButton'
import { Input } from '../../components/ui/Input'
import { Textarea } from '../../components/ui/Textarea'
import { Switch } from '../../components/ui/Switch'
import {
  autoName,
  basicOf,
  componentsProblem,
  MAX_COMPONENTS,
  suggestCode,
  workOf,
  type PlanComponent,
  type WagePlan,
} from '../../lib/plans'
import { parseRupees } from '../../lib/money'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { createPlan, updatePlan, type PlanInput } from './api'

interface Row {
  key: number
  kind: 'basic' | 'work'
  name: string
  code: string
  /** The code was typed by hand (stop suggesting one from the name). */
  codeTouched: boolean
  rate: string
}

interface Props {
  /** null = new plan. */
  plan: WagePlan | null
  onClose: () => void
  onSaved: () => void
}

// Row keys only need to be unique while the form is open.
let keySeq = 0
const row = (c: Partial<Row> & Pick<Row, 'kind' | 'name' | 'code'>): Row => ({
  key: keySeq++,
  codeTouched: true,
  rate: '',
  ...c,
})

/** Add or edit a wage plan: name, description, basic wage, work types (name, short code, rate), switches. */
export function PlanFormSheet({ plan, onClose, onSaved }: Props) {
  const [name, setName] = useState(plan?.custom_name ?? '')
  const [description, setDescription] = useState(plan?.description ?? '')
  const [rows, setRows] = useState<Row[]>(() => {
    const basic = plan && basicOf(plan)
    return [
      row({
        kind: 'basic',
        name: basic?.name ?? S.plans.basic,
        code: basic?.code ?? 'BW',
        rate: basic ? String(basic.rate) : '',
      }),
      ...(plan
        ? workOf(plan).map((c) => row({ kind: 'work', name: c.name, code: c.code, rate: String(c.rate) }))
        : [row({ kind: 'work', name: S.plans.grass, code: 'GC' })]),
    ]
  })
  const [active, setActive] = useState(plan?.active ?? true)
  const [isDefault, setIsDefault] = useState(plan?.is_default ?? false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const components = (): PlanComponent[] =>
    rows.map((r) => ({ kind: r.kind, code: r.code, name: r.name.trim(), rate: parseRupees(r.rate) ?? -1 }))
  const preview = autoName(components().filter((c) => c.rate >= 0 && c.code))

  const setRow = (key: number, patch: Partial<Row>) =>
    setRows((rs) =>
      rs.map((r) => {
        if (r.key !== key) return r
        const next = { ...r, ...patch }
        // Suggest a short code from the name until the code is typed by hand.
        if (patch.name !== undefined && !next.codeTouched) {
          next.code = suggestCode(next.name, rs.filter((x) => x.key !== key).map((x) => x.code))
        }
        return next
      }),
    )
  const addWork = (preset?: { name: string; code: string }) =>
    setRows((rs) => [
      ...rs,
      row(preset ? { kind: 'work', ...preset } : { kind: 'work', name: '', code: '', codeTouched: false }),
    ])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const problem = componentsProblem(rows)
    if (problem) return setError(problem)
    const input: PlanInput = {
      name: name.trim(),
      description: description.trim(),
      active: isDefault || active,
      is_default: isDefault,
      components: components(),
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
          <p className="-mt-1 text-xs text-muted">{S.plans.codeHint}</p>
          {rows.map((r, i) => (
            <div key={r.key} className="rounded-[var(--radius-card)] border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">
                  {r.kind === 'basic' ? S.plans.basicAlways : S.plans.workN(i)}
                </p>
                {r.kind === 'work' && (
                  <IconButton
                    label={S.plans.removeWork(r.name || S.plans.workN(i))}
                    tone="danger"
                    onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                  >
                    <X className="size-5" aria-hidden="true" />
                  </IconButton>
                )}
              </div>
              <div className="mt-1 grid grid-cols-[1fr_5.5rem] gap-2">
                <Input
                  id={`p-${r.key}-name`}
                  label={S.plans.workName}
                  value={r.name}
                  maxLength={40}
                  autoComplete="off"
                  placeholder={r.kind === 'basic' ? S.plans.basic : S.plans.workPlaceholder}
                  onChange={(e) => setRow(r.key, { name: e.target.value })}
                />
                <Input
                  id={`p-${r.key}-code`}
                  label={S.plans.code}
                  value={r.code}
                  maxLength={6}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  onChange={(e) =>
                    setRow(r.key, { code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''), codeTouched: true })
                  }
                />
              </div>
              <Input
                id={`p-${r.key}-rate`}
                className="mt-0"
                label={S.plans.rate}
                prefix="₹"
                inputMode="numeric"
                value={r.rate}
                placeholder={r.kind === 'basic' ? '850' : '150'}
                onChange={(e) => setRow(r.key, { rate: e.target.value })}
              />
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              icon={<Plus className="size-5" aria-hidden="true" />}
              disabled={rows.length >= MAX_COMPONENTS}
              onClick={() => addWork()}
            >
              {S.plans.addWork}
            </Button>
            {!rows.some((r) => r.code === 'GC') && rows.length < MAX_COMPONENTS && (
              <Button
                variant="secondary"
                icon={<Plus className="size-5" aria-hidden="true" />}
                onClick={() => addWork({ name: S.plans.grass, code: 'GC' })}
              >
                {S.plans.addGrassBack}
              </Button>
            )}
          </div>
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
