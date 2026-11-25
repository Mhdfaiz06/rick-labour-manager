import { useState, type FormEvent } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { normalisePhone } from '../../lib/phone'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { useRoads } from '../common/useRoads'
import { roadAccessLabel } from '../common/api'
import { ChangesDialog } from './ChangesDialog'
import { createDevUser, updateDevUser, type DevUser } from './api'
import type { Change } from './format'
import { useUnsavedWork } from '../pwa/unsavedWork'

interface Props {
  user: DevUser | null // null = add
  onClose: () => void
  onCreated: (u: { name: string; phone: string; pin: string }) => void
  onSaved: () => void
}

/** Add or edit any user except the developer. Every save shows old → new first. */
export function DevUserSheet({ user, onClose, onCreated, onSaved }: Props) {
  useUnsavedWork(true, { hasDraft: false })
  const roads = useRoads()
  const [name, setName] = useState(user?.full_name ?? '')
  const [phone, setPhone] = useState(user ? user.phone.slice(3) : '')
  const [role, setRole] = useState<string>(user?.role ?? 'supervisor')
  const [road, setRoad] = useState(user?.road_access ?? 'ALL')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<{ patch: Record<string, string>; changes: Change[] } | null>(null)
  const [busy, setBusy] = useState(false)

  const review = (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim().replace(/\s+/g, ' ')
    const p = normalisePhone(phone)
    if (n.length < 2 || n.length > 80) return setError('Please enter a name (2 to 80 letters).')
    if (!p) return setError(S.auth.badPhone)
    const next: Record<string, string> = {
      full_name: n,
      phone: p,
      role,
      road_access: role === 'admin' ? 'ALL' : road,
    }
    const old: Record<string, string> = user
      ? { full_name: user.full_name, phone: user.phone, role: user.role, road_access: user.road_access }
      : {}
    const patch: Record<string, string> = {}
    const changes: Change[] = []
    for (const k of Object.keys(next)) {
      if (!user || next[k] !== old[k]) {
        patch[k] = next[k]
        changes.push({ field: k, old: old[k], next: next[k] })
      }
    }
    if (user && changes.length === 0) return setError(S.dev.noChanges)
    setError(null)
    setPending({ patch, changes })
  }

  const save = async () => {
    if (!pending) return
    setBusy(true)
    try {
      if (user) {
        await updateDevUser(user.id, pending.patch)
        onSaved()
      } else {
        const r = await createDevUser({
          full_name: pending.patch.full_name,
          phone: pending.patch.phone,
          role: pending.patch.role,
          road_access: pending.patch.road_access,
        })
        onCreated({ name: r.user.full_name, phone: r.user.phone, pin: r.tempPin })
      }
    } catch (err) {
      setError(friendlyError(err))
      setPending(null)
      setBusy(false)
    }
  }

  return (
    <>
      <Modal
        open={!pending}
        onClose={onClose}
        title={user ? S.dev.editUser : S.dev.addUser}
        variant="sheet"
        locked={busy}
      >
        <form onSubmit={review} noValidate className="flex flex-col gap-4">
          <Input
            id="du-name"
            label={S.admin.fullName}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
          <Input
            id="du-phone"
            label={S.admin.mobile}
            prefix="+91"
            type="tel"
            inputMode="numeric"
            value={phone}
            maxLength={16}
            onChange={(e) => setPhone(e.target.value)}
          />
          <Select
            id="du-role"
            label={S.admin.role}
            value={role}
            onChange={(e) => setRole(e.target.value)}
            options={[
              { value: 'supervisor', label: S.roles.supervisor },
              { value: 'admin', label: S.roles.admin },
            ]}
          />
          {role === 'supervisor' && (
            <Select
              id="du-road"
              label={S.admin.roadAccess}
              value={road}
              onChange={(e) => setRoad(e.target.value)}
              options={['ALL', ...roads.all.map((r) => r.code)].map((v) => ({
                value: v,
                label: roadAccessLabel(v, roads.all),
              }))}
            />
          )}
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" block>
            {user ? S.dev.saveChanges : S.dev.addUser}
          </Button>
        </form>
      </Modal>
      {pending && (
        <ChangesDialog
          title={user ? S.dev.confirmEditTitle : S.dev.confirmAddTitle}
          changes={pending.changes}
          adding={!user}
          busy={busy}
          onConfirm={save}
          onCancel={() => setPending(null)}
        />
      )}
    </>
  )
}
