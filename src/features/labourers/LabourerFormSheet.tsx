import { useState, type FormEvent } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { normalisePhone } from '../../lib/phone'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import type { Labourer } from '../../lib/database.types'
import { addLabourer, updateLabourer } from './api'

interface Props {
  open: boolean
  road: string
  /** Edit this labourer; omit to add a new one. */
  labourer?: Labourer | null
  initialName?: string
  onClose: () => void
  onSaved: (l: Labourer) => void
}

/** Add or edit a labourer (name + optional phone). Remounted per open via `key`. */
export function LabourerFormSheet({ open, road, labourer, initialName = '', onClose, onSaved }: Props) {
  const [name, setName] = useState(labourer?.full_name ?? initialName)
  const [phone, setPhone] = useState(labourer?.phone ? labourer.phone.slice(3) : '')
  const [nameError, setNameError] = useState<string | null>(null)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim().replace(/\s+/g, ' ')
    const p = phone.trim() ? normalisePhone(phone) : null
    setNameError(n.length >= 2 && n.length <= 80 ? null : S.labourers.badName)
    setPhoneError(phone.trim() && !p ? S.labourers.badPhone : null)
    if (n.length < 2 || n.length > 80 || (phone.trim() && !p)) return
    setBusy(true)
    setError(null)
    try {
      const saved = labourer
        ? await updateLabourer(labourer.id, { full_name: n, phone: p })
        : await addLabourer(road, n, p)
      onSaved(saved)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={labourer ? S.labourers.rename : S.labourers.add} variant="sheet" locked={busy}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          id="lab-name"
          label={S.labourers.name}
          value={name}
          autoFocus
          autoComplete="off"
          maxLength={80}
          error={nameError}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          id="lab-phone"
          label={S.labourers.phone}
          prefix="+91"
          type="tel"
          inputMode="numeric"
          value={phone}
          maxLength={16}
          error={phoneError}
          onChange={(e) => setPhone(e.target.value)}
        />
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
