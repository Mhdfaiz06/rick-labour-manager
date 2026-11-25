import { CheckCircle2, RefreshCw } from 'lucide-react'
import { useToast } from '../../components/ui/Toast'
import { cn } from '../../lib/cn'
import { S } from '../../lib/strings'
import { RUNNING_VERSION, checkForUpdates, showUpdate, useAppUpdate } from './appUpdate'

/** "Version 2.4.0 · Up to date ✓" or "Update available → Update now", with a "Check for updates" link. */
export function VersionStatus({ className, onUpdate }: { className?: string; onUpdate?: () => void }) {
  const u = useAppUpdate()
  const toast = useToast()

  const check = async () => {
    const s = await checkForUpdates('manual')
    if (s.available) showUpdate()
    else if (s.checkedAt && Date.now() - s.checkedAt < 15_000) toast.success(S.pwa.latest)
    else toast.error(S.pwa.checkFailed)
  }

  return (
    <div className={cn('flex flex-col items-center gap-1 text-sm', className)}>
      <p className="text-muted">
        {S.settings.version} <span className="tabular font-semibold text-text">{RUNNING_VERSION}</span>
        {!u.available && u.checkedAt && (
          <>
            {' · '}
            <span className="inline-flex items-center gap-1 font-semibold text-accent">
              <CheckCircle2 className="size-4" aria-hidden="true" />
              {S.pwa.upToDate}
            </span>
          </>
        )}
      </p>
      {u.available ? (
        <button
          type="button"
          onClick={() => {
            onUpdate?.()
            showUpdate()
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-semibold text-primary hover:bg-surface-2"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          {S.pwa.updateAvailableShort} → {S.pwa.updateNow}
        </button>
      ) : (
        <button
          type="button"
          disabled={u.checking}
          onClick={() => void check()}
          className="min-h-11 rounded-lg px-3 font-semibold text-primary underline underline-offset-2 hover:bg-surface-2 disabled:opacity-60"
        >
          {u.checking ? S.pwa.checking : S.pwa.checkUpdates}
        </button>
      )}
    </div>
  )
}
