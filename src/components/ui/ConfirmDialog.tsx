import type { ReactNode } from 'react'
import { Button, type ButtonVariant } from './Button'
import { Modal } from './Modal'
import { S } from '../../lib/strings'

interface Props {
  open: boolean
  title: string
  children?: ReactNode
  confirmLabel: string
  confirmVariant?: ButtonVariant
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  confirmVariant = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      locked={loading}
      footer={
        <>
          <Button variant="secondary" block onClick={onCancel} disabled={loading}>
            {S.common.cancel}
          </Button>
          <Button variant={confirmVariant} block onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  )
}
