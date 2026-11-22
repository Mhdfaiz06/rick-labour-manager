import { useState } from 'react'
import { KeyRound, Pencil, ShieldAlert, Trash2, UserPlus } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Switch } from '../../components/ui/Switch'
import { IconButton } from '../../components/ui/IconButton'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { SkeletonList } from '../../components/ui/Skeleton'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { formatDateTime } from '../../lib/dates'
import { formatPhone } from '../../lib/phone'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { cn } from '../../lib/cn'
import { useRoads } from '../common/useRoads'
import { roadAccessLabel } from '../common/api'
import { TempPinSheet } from '../admin/TempPinSheet'
import { DevPage } from './DevPage'
import { DevUserSheet } from './DevUserSheet'
import { ChangesDialog } from './ChangesDialog'
import { DeleteDialog } from './DeleteDialog'
import {
  deleteDevUser,
  listDevUsers,
  resetDevUserPin,
  setDevUserActive,
  userDependents,
  type Dependent,
  type DevUser,
} from './api'

type Dialog =
  | { kind: 'form'; user: DevUser | null }
  | { kind: 'active'; user: DevUser; active: boolean }
  | { kind: 'reset'; user: DevUser }
  | { kind: 'delete'; user: DevUser; deps: Dependent[] | null }
  | { kind: 'pin'; name: string; phone: string; pin: string }

export default function DevUsersPage() {
  const toast = useToast()
  const roads = useRoads()
  const users = useAsync(listDevUsers, [])
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      toast.error(friendlyError(err))
      setDialog(null)
    } finally {
      setBusy(false)
    }
  }

  const askDelete = async (u: DevUser) => {
    setDialog({ kind: 'delete', user: u, deps: null })
    try {
      const deps = await userDependents(u.id)
      setDialog({ kind: 'delete', user: u, deps })
    } catch (err) {
      toast.error(friendlyError(err))
      setDialog(null)
    }
  }

  const list = [...(users.data ?? [])].sort(
    (a, b) => Number(b.protected) - Number(a.protected) || a.full_name.localeCompare(b.full_name),
  )

  return (
    <DevPage
      title={S.dev.tabs.users}
      actions={
        <Button
          icon={<UserPlus className="size-5" aria-hidden="true" />}
          onClick={() => setDialog({ kind: 'form', user: null })}
        >
          {S.dev.addUser}
        </Button>
      }
    >
      {users.status === 'error' && !users.data ? (
        <ErrorCard message={users.error} onRetry={users.reload} />
      ) : !users.data ? (
        <SkeletonList />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((u) => (
            <li
              key={u.id}
              className={cn(
                'rounded-[var(--radius-card)] border bg-surface p-4 shadow-[var(--shadow)]',
                u.protected
                  ? 'border-danger/60'
                  : u.active
                    ? 'border-border'
                    : 'border-dashed border-danger/50',
              )}
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{u.full_name}</p>
                  <p className="tabular text-sm text-muted">{formatPhone(u.phone)}</p>
                </div>
                {!u.protected && (
                  <Switch
                    checked={u.active}
                    label={`${S.labourers.active}: ${u.full_name}`}
                    onChange={(v) => setDialog({ kind: 'active', user: u, active: v })}
                  />
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {u.protected ? (
                  <Badge tone="danger">
                    <ShieldAlert className="mr-1 inline size-3.5" aria-hidden="true" />
                    {S.roles.developer}
                  </Badge>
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
                  {u.protected
                    ? S.dev.you
                    : u.last_sign_in_at
                      ? S.admin.lastSignIn(formatDateTime(u.last_sign_in_at))
                      : S.admin.neverSignedIn}
                </span>
                {!u.protected && (
                  <div className="flex">
                    <IconButton
                      label={`${S.admin.resetPin}: ${u.full_name}`}
                      onClick={() => setDialog({ kind: 'reset', user: u })}
                    >
                      <KeyRound className="size-5" aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={`${S.common.edit}: ${u.full_name}`}
                      onClick={() => setDialog({ kind: 'form', user: u })}
                    >
                      <Pencil className="size-5" aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      tone="danger"
                      label={`${S.dev.deleteUser}: ${u.full_name}`}
                      onClick={() => void askDelete(u)}
                    >
                      <Trash2 className="size-5" aria-hidden="true" />
                    </IconButton>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {dialog?.kind === 'form' && (
        <DevUserSheet
          user={dialog.user}
          onClose={() => setDialog(null)}
          onCreated={(c) => {
            setDialog({ kind: 'pin', ...c })
            users.reload()
          }}
          onSaved={() => {
            setDialog(null)
            toast.success(S.dev.saved)
            users.reload()
          }}
        />
      )}
      {dialog?.kind === 'active' && (
        <ChangesDialog
          title={S.dev.confirmEditTitle}
          changes={[
            { field: `active (${dialog.user.full_name})`, old: dialog.user.active, next: dialog.active },
          ]}
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={() =>
            void run(async () => {
              await setDevUserActive(dialog.user.id, dialog.active)
              setDialog(null)
              toast.success(S.dev.saved)
              users.reload()
            })
          }
        />
      )}
      {dialog?.kind === 'reset' && (
        <ConfirmDialog
          open
          title={S.admin.resetPin}
          confirmLabel={S.admin.resetPin}
          confirmVariant="danger"
          loading={busy}
          onCancel={() => setDialog(null)}
          onConfirm={() =>
            void run(async () => {
              const r = await resetDevUserPin(dialog.user.id)
              setDialog({
                kind: 'pin',
                name: dialog.user.full_name,
                phone: dialog.user.phone,
                pin: r.tempPin,
              })
              users.reload()
            })
          }
        >
          {S.admin.resetConfirm(dialog.user.full_name)}
        </ConfirmDialog>
      )}
      {dialog?.kind === 'delete' && (
        <DeleteDialog
          what={`${S.dev.deleteUser}: ${dialog.user.full_name} · ${formatPhone(dialog.user.phone)}`}
          dependents={dialog.deps}
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={() =>
            void run(async () => {
              await deleteDevUser(dialog.user.id)
              setDialog(null)
              toast.success(S.dev.deleted)
              users.reload()
            })
          }
        />
      )}
      {dialog?.kind === 'pin' && (
        <TempPinSheet
          name={dialog.name}
          phone={dialog.phone}
          pin={dialog.pin}
          onClose={() => setDialog(null)}
        />
      )}
    </DevPage>
  )
}
