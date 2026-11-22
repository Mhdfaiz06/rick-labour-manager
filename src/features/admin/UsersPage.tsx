import { useState } from 'react'
import { KeyRound, Pencil, UserPlus, Users } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Switch } from '../../components/ui/Switch'
import { IconButton } from '../../components/ui/IconButton'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { SkeletonList } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useToast } from '../../components/ui/Toast'
import { useProfile } from '../../hooks/useAuth'
import { useAsync } from '../../hooks/useAsync'
import { formatDateTime } from '../../lib/dates'
import { formatPhone } from '../../lib/phone'
import { S } from '../../lib/strings'
import { friendlyError } from '../../lib/errors'
import { cn } from '../../lib/cn'
import { listUsers, resetPin, setActive, type ManagedUser } from './api'
import { UserFormSheet } from './UserFormSheet'
import { TempPinSheet } from './TempPinSheet'
import { useRoads } from '../common/useRoads'
import { roadAccessLabel } from '../common/api'

type Pending = { kind: 'reset' | 'deactivate'; user: ManagedUser } | null

export default function UsersPage() {
  const me = useProfile()
  const roads = useRoads()
  const toast = useToast()
  const users = useAsync(listUsers, [])
  const [form, setForm] = useState<{ user: ManagedUser | null; n: number } | null>(null)
  const [pin, setPin] = useState<{ name: string; phone: string; pin: string } | null>(null)
  const [confirm, setConfirm] = useState<Pending>(null)
  const [busy, setBusy] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)

  const doReset = async (u: ManagedUser) => {
    setBusy(true)
    try {
      const r = await resetPin(u.id)
      setConfirm(null)
      setPin({ name: u.full_name, phone: u.phone, pin: r.tempPin })
      users.reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  const doSetActive = async (u: ManagedUser, active: boolean) => {
    setBusy(true)
    setTogglingId(u.id)
    try {
      await setActive(u.id, active)
      setConfirm(null)
      toast.success(active ? S.admin.reactivatedToast(u.full_name) : S.admin.deactivatedToast(u.full_name))
      users.reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
      setTogglingId(null)
    }
  }

  const list = users.data ?? []
  const sorted = [...list].sort(
    (a, b) => Number(b.active) - Number(a.active) || a.full_name.localeCompare(b.full_name),
  )

  return (
    <Page
      title={S.admin.usersTitle}
      actions={
        <span className="hidden sm:block">
          <Button
            icon={<UserPlus className="size-5" aria-hidden="true" />}
            onClick={() => setForm({ user: null, n: Date.now() })}
          >
            {S.admin.addUser}
          </Button>
        </span>
      }
    >
      <div className="flex flex-col gap-3">
        <Button
          className="sm:!hidden"
          block
          icon={<UserPlus className="size-5" aria-hidden="true" />}
          onClick={() => setForm({ user: null, n: Date.now() })}
        >
          {S.admin.addUser}
        </Button>

        {users.status === 'error' && !users.data ? (
          <ErrorCard message={users.error} onRetry={users.reload} />
        ) : !users.data ? (
          <SkeletonList />
        ) : list.length === 0 ? (
          <EmptyState icon={Users} message="No users yet." />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {sorted.map((u) => {
              const self = u.id === me.id
              // The developer (system) account is shown but can't be changed here (the server refuses too).
              const locked = u.role === 'developer'
              return (
                <li
                  key={u.id}
                  className={cn(
                    'rounded-[var(--radius-card)] border bg-surface p-4 shadow-[var(--shadow)]',
                    u.active ? 'border-border' : 'border-dashed border-danger/50',
                  )}
                >
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">
                        {u.full_name}{' '}
                        {self && <span className="font-normal text-muted">({S.admin.you})</span>}
                      </p>
                      <p className="tabular text-sm text-muted">{formatPhone(u.phone)}</p>
                    </div>
                    {!locked && (
                      <Switch
                        checked={u.active}
                        disabled={self || togglingId === u.id}
                        label={`${S.labourers.active}: ${u.full_name}`}
                        onChange={(v) =>
                          v ? void doSetActive(u, true) : setConfirm({ kind: 'deactivate', user: u })
                        }
                      />
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {locked ? (
                      <Badge tone="danger">{S.admin.protectedAccount}</Badge>
                    ) : (
                      <>
                        <Badge tone={u.role === 'admin' ? 'primary' : 'neutral'}>{S.roles[u.role]}</Badge>
                        <Badge>{roadAccessLabel(u.road_access, roads.all)}</Badge>
                      </>
                    )}
                    {!u.active && <Badge tone="danger">{S.admin.inactive}</Badge>}
                    {u.must_change_pin && u.active && <Badge tone="warning">Temporary PIN</Badge>}
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
                    <span className="text-xs text-muted">
                      {u.last_sign_in_at
                        ? S.admin.lastSignIn(formatDateTime(u.last_sign_in_at))
                        : S.admin.neverSignedIn}
                    </span>
                    {locked ? (
                      <span className="text-xs text-muted">{S.admin.protectedNote}</span>
                    ) : (
                      <div className="flex">
                        <IconButton
                          label={`${S.admin.resetPin}: ${u.full_name}`}
                          onClick={() => setConfirm({ kind: 'reset', user: u })}
                          disabled={!u.active}
                        >
                          <KeyRound className="size-5" aria-hidden="true" />
                        </IconButton>
                        <IconButton
                          label={`${S.common.edit}: ${u.full_name}`}
                          onClick={() => setForm({ user: u, n: Date.now() })}
                        >
                          <Pencil className="size-5" aria-hidden="true" />
                        </IconButton>
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {form && (
        <UserFormSheet
          key={form.n}
          user={form.user}
          isSelf={form.user?.id === me.id}
          onClose={() => setForm(null)}
          onCreated={(u) => {
            setForm(null)
            setPin(u)
            toast.success(S.admin.userCreated)
            users.reload()
          }}
          onSaved={() => {
            setForm(null)
            toast.success(S.admin.userSaved)
            users.reload()
          }}
        />
      )}
      {pin && <TempPinSheet name={pin.name} phone={pin.phone} pin={pin.pin} onClose={() => setPin(null)} />}
      {confirm && (
        <ConfirmDialog
          open
          title={confirm.kind === 'reset' ? S.admin.resetPin : S.admin.deactivate}
          confirmLabel={confirm.kind === 'reset' ? S.admin.resetPin : S.admin.deactivate}
          confirmVariant={confirm.kind === 'reset' ? 'primary' : 'danger'}
          loading={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() =>
            void (confirm.kind === 'reset' ? doReset(confirm.user) : doSetActive(confirm.user, false))
          }
        >
          {confirm.kind === 'reset'
            ? S.admin.resetConfirm(confirm.user.full_name)
            : S.admin.deactivateConfirm(confirm.user.full_name)}
        </ConfirmDialog>
      )}
    </Page>
  )
}
