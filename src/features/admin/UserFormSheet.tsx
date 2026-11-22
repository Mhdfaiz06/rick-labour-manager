import { useState, type FormEvent } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { normalisePhone } from '../../lib/phone'
import { S } from '../../lib/strings'
import { friendlyError } from '../../lib/errors'
import type { Role, RoadAccessValue } from '../../lib/database.types'
import { createUser, updateUser, type ManagedUser } from './api'
import { useRoads } from '../common/useRoads'
import { roadAccessLabel } from '../common/api'

interface Props {
  user: ManagedUser | null // null = add
  isSelf: boolean
  onClose: () => void
  onCreated: (u: { name: string; phone: string; pin: string }) => void
  onSaved: () => void
}

export function UserFormSheet({ user, isSelf, onClose, onCreated, onSaved }: Props) {
  const [name, setName] = useState(user?.full_name ?? '')
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<Role>(user?.role ?? 'supervisor')
  const [road, setRoad] = useState<RoadAccessValue>(user?.road_access ?? 'ALL')
  const roads = useRoads()
  const [errors, setErrors] = useState<{ name?: string; phone?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim().replace(/\s+/g, ' ')
    const p = user ? null : normalisePhone(phone)
    const errs: typeof errors = {}
    if (n.length < 2 || n.length > 80) errs.name = S.labourers.badName
    if (!user && !p) errs.phone = S.auth.badPhone
    setErrors(errs)
    if (errs.name || errs.phone) return
    setBusy(true)
    try {
      const roadAccess = role === 'admin' ? 'ALL' : road
      if (user) {
        await updateUser(user.id, { full_name: n, role, road_access: roadAccess })
        onSaved()
      } else {
        const r = await createUser({ full_name: n, phone: p!, role, road_access: roadAccess })
        onCreated({ name: n, phone: p!, pin: r.tempPin })
      }
    } catch (err) {
      setErrors({ form: friendlyError(err) })
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={user ? S.admin.editUser : S.admin.addUser}
      variant="sheet"
      locked={busy}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          id="u-name"
          label={S.admin.fullName}
          value={name}
          maxLength={80}
          autoComplete="off"
          error={errors.name}
          onChange={(e) => setName(e.target.value)}
        />
        {!user && (
          <Input
            id="u-phone"
            label={S.admin.mobile}
            prefix="+91"
            type="tel"
            inputMode="numeric"
            value={phone}
            maxLength={16}
            error={errors.phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        )}
        <Select
          id="u-role"
          label={S.admin.role}
          value={role}
          disabled={isSelf}
          hint={isSelf ? S.admin.selfLock : undefined}
          onChange={(e) => setRole(e.target.value as Role)}
          options={[
            { value: 'supervisor', label: S.roles.supervisor },
            { value: 'admin', label: S.roles.admin },
          ]}
        />
        {role === 'supervisor' && (
          <Select
            id="u-road"
            label={S.admin.roadAccess}
            value={road}
            onChange={(e) => setRoad(e.target.value as RoadAccessValue)}
            options={['ALL', ...roads.all.map((r) => r.code)].map((v) => ({
              value: v,
              label: roadAccessLabel(v, roads.all),
            }))}
          />
        )}
        {errors.form && (
          <p role="alert" className="text-sm font-medium text-danger">
            {errors.form}
          </p>
        )}
        <Button type="submit" size="lg" block loading={busy}>
          {user ? S.common.save : S.admin.addUser}
        </Button>
      </form>
    </Modal>
  )
}
