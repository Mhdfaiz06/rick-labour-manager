import { useState, type FormEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Textarea } from '../../components/ui/Textarea'
import { useToast } from '../../components/ui/Toast'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import {
  deleteRow,
  getDependents,
  insertRow,
  updateRow,
  type Column,
  type Dependent,
  type Option,
  type Row,
  type TableInfo,
} from './api'
import { collectChanges, display, kindOf, toInput, type Change } from './format'
import { ChangesDialog } from './ChangesDialog'
import { DeleteDialog } from './DeleteDialog'
import { useUnsavedWork } from '../pwa/unsavedWork'

interface Props {
  info: TableInfo
  row: Row | null // null = add
  fkOptions: Record<string, Option[]>
  onClose: () => void
  onSaved: () => void
}

function Field({
  c,
  value,
  disabled,
  options,
  onChange,
}: {
  c: Column
  value: string
  disabled: boolean
  options?: Option[]
  onChange: (v: string) => void
}) {
  const id = `f-${c.name}`
  const kind = kindOf(c)
  const label = (
    <span>
      {c.name} <span className="text-xs font-normal text-muted">{c.type}</span>
    </span>
  )
  const hint = c.readonly ? S.dev.calculated : undefined
  const empty =
    c.nullable || c.has_default ? [{ value: '', label: c.nullable ? S.dev.nullValue : '(default)' }] : []

  if (!disabled && (options || c.enum || kind === 'bool')) {
    const opts: Option[] = options
      ? options
      : c.enum
        ? c.enum.map((e) => ({ value: e, label: e }))
        : [
            { value: 'true', label: 'yes (true)' },
            { value: 'false', label: 'no (false)' },
          ]
    // Keep an unknown current value visible rather than silently changing it.
    const all = value && !opts.some((o) => o.value === value) ? [{ value, label: value }, ...opts] : opts
    return (
      <Select
        id={id}
        label={label}
        hint={hint}
        value={value}
        options={[...empty, ...all]}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }
  if (kind === 'json') {
    return (
      <Textarea
        id={id}
        label={label}
        hint={hint ?? S.dev.jsonHint}
        value={value}
        rows={5}
        disabled={disabled}
        className="font-mono text-sm"
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }
  const shown = disabled && options ? (options.find((o) => o.value === value)?.label ?? value) : value
  return (
    <Input
      id={id}
      label={label}
      hint={hint}
      value={disabled ? shown || S.dev.empty : value}
      disabled={disabled}
      type={kind === 'date' && !disabled ? 'date' : 'text'}
      inputMode={kind === 'int' ? 'numeric' : kind === 'num' ? 'decimal' : undefined}
      autoComplete="off"
      spellCheck={false}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

/** View / add / edit one record. Every save shows old → new first; every delete needs DELETE typed. */
export function RecordSheet({ info, row, fkOptions, onClose, onSaved }: Props) {
  useUnsavedWork(true, { hasDraft: false })
  const toast = useToast()
  const viewOnly = !!info.readonly
  const [form, setForm] = useState<Record<string, string>>(() =>
    Object.fromEntries(info.columns.map((c) => [c.name, row ? toInput(row[c.name], kindOf(c)) : ''])),
  )
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<{ values: Record<string, unknown>; changes: Change[] } | null>(null)
  const [deleting, setDeleting] = useState<Dependent[] | null | false>(false)
  const [busy, setBusy] = useState(false)
  const pk = row ? String(row[info.pk]) : ''

  const review = (e: FormEvent) => {
    e.preventDefault()
    const r = collectChanges(info.columns, row, form)
    if ('error' in r) return setError(r.error)
    setError(null)
    if (row && r.changes.length === 0) return setError(S.dev.noChanges)
    setPending(r)
  }

  const save = async () => {
    if (!pending) return
    setBusy(true)
    try {
      if (row) await updateRow(info.name, pk, pending.values)
      else await insertRow(info.name, pending.values)
      toast.success(row ? S.dev.saved : S.dev.added)
      onSaved()
    } catch (err) {
      setError(friendlyError(err))
      setPending(null)
      setBusy(false)
    }
  }

  const askDelete = async () => {
    setDeleting(null)
    try {
      setDeleting(await getDependents(info.name, pk))
    } catch (err) {
      setDeleting(false)
      setError(friendlyError(err))
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await deleteRow(info.name, pk)
      toast.success(S.dev.deleted)
      onSaved()
    } catch (err) {
      setError(friendlyError(err))
      setDeleting(false)
      setBusy(false)
    }
  }

  const title = viewOnly ? S.dev.viewRecord : row ? S.dev.editRecord : S.dev.addRecord
  const columns = row ? info.columns : info.columns.filter((c) => !c.readonly)

  return (
    <>
      <Modal
        open={pending === null && deleting === false}
        onClose={onClose}
        title={`${title} · ${info.name}`}
        variant="sheet"
        locked={busy}
      >
        <form onSubmit={review} noValidate className="flex flex-col gap-4">
          {viewOnly && <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">{info.readonly}</p>}
          {columns.map((c) => (
            <Field
              key={c.name}
              c={c}
              value={form[c.name]}
              disabled={viewOnly || c.readonly}
              options={c.fk ? fkOptions[c.fk.table] : undefined}
              onChange={(v) => setForm((f) => ({ ...f, [c.name]: v }))}
            />
          ))}
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
          {!viewOnly && (
            <div className="flex flex-wrap gap-2">
              {row && (
                <Button
                  variant="danger"
                  icon={<Trash2 className="size-5" aria-hidden="true" />}
                  onClick={askDelete}
                >
                  {S.dev.deleteBtn}
                </Button>
              )}
              <span className="flex-1" />
              <Button type="submit" size="lg">
                {row ? S.dev.saveChanges : S.dev.addRecord}
              </Button>
            </div>
          )}
        </form>
      </Modal>
      {pending && (
        <ChangesDialog
          title={row ? S.dev.confirmEditTitle : S.dev.confirmAddTitle}
          changes={pending.changes}
          adding={!row}
          busy={busy}
          onConfirm={save}
          onCancel={() => setPending(null)}
        />
      )}
      {deleting !== false && (
        <DeleteDialog
          what={`${info.name} · ${info.pk} = ${pk}${row ? ` · ${display(row.full_name ?? row.name ?? row.section ?? row.action ?? '', 40)}` : ''}`}
          dependents={deleting}
          busy={busy}
          onConfirm={remove}
          onCancel={() => setDeleting(false)}
        />
      )}
    </>
  )
}
