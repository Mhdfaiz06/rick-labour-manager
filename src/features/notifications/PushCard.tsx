import { useState } from 'react'
import { BellRing, Share } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Switch } from '../../components/ui/Switch'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { disablePush, enablePush, pushState, type PushState } from './api'

/** "Notifications on this phone": on / off, or why it isn't possible (iPhone not installed, blocked…). */
export function PushCard({ compact = false }: { compact?: boolean }) {
  const toast = useToast()
  const q = useAsync(pushState, [])
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const s = state ?? q.data
  if (!s || s === 'not-configured' || (compact && s === 'on')) return null

  const toggle = async (on: boolean) => {
    setBusy(true)
    try {
      const next = on ? await enablePush() : await disablePush()
      setState(next)
      if (on && next === 'on') toast.success(S.notifications.pushOn)
      if (on && next === 'denied') toast.error(S.notifications.pushDenied)
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={compact ? undefined : S.notifications.pushTitle}>
      {s === 'ios-install' ? (
        <p className="flex items-start gap-2 text-sm">
          <Share className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          {S.notifications.iosHint}
        </p>
      ) : s === 'unsupported' ? (
        <p className="text-sm text-muted">{S.notifications.unsupported}</p>
      ) : s === 'denied' ? (
        <p className="text-sm text-muted">{S.notifications.blocked}</p>
      ) : (
        <div className="flex items-center gap-3">
          <BellRing className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{S.notifications.pushLabel}</p>
            <p className="text-sm text-muted">{S.notifications.pushHint}</p>
          </div>
          <Switch checked={s === 'on'} disabled={busy} onChange={(v) => void toggle(v)} label={S.notifications.pushLabel} />
        </div>
      )}
    </Card>
  )
}
