import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../ui/Toast'
import { S } from '../../lib/strings'

export function SignOutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { signOut } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  return (
    <ConfirmDialog
      open={open}
      title={S.auth.signOutConfirm}
      confirmLabel={S.nav.signOut}
      confirmVariant="danger"
      loading={busy}
      onCancel={onClose}
      onConfirm={async () => {
        setBusy(true)
        await signOut()
        setBusy(false)
        onClose()
        toast.info(S.auth.signedOut)
        navigate('/login', { replace: true })
      }}
    />
  )
}
