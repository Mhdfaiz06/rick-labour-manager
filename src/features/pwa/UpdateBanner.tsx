import { RefreshCw } from 'lucide-react'
import { S } from '../../lib/strings'
import { useAppUpdate } from './appUpdate'
import { promptMode } from './checkTriggers'
import { useUnsavedSnapshot } from './unsavedWork'

/** Small strip at the top while an update is waiting and a form with unsaved changes is open. */
export function UpdateBanner() {
  const u = useAppUpdate()
  const unsaved = useUnsavedSnapshot()
  const mode = promptMode({ ...u, unsaved: unsaved.unsaved, unsavedHasDraft: unsaved.hasDraft })
  if (mode !== 'banner' && mode !== 'required-banner') return null
  return (
    <div
      role="status"
      className="no-print sticky top-0 z-40 flex items-center justify-center gap-2 bg-primary px-4 py-1.5 text-sm font-semibold text-primary-fg"
    >
      <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
      <span>{mode === 'required-banner' ? S.pwa.bannerRequired : S.pwa.banner}</span>
    </div>
  )
}
