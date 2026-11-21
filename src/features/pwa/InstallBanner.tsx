import { useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { readStore, writeStore } from '../../lib/storage'
import { S } from '../../lib/strings'
import { useInstallPrompt } from './installPrompt'
import { isInstalled } from './update'

const KEY = 'rick.installHintDismissed'

/** Small picture of Chrome's ⋮ menu with "Add to Home screen" highlighted. */
function ChromeMenuPicture() {
  return (
    <svg viewBox="0 0 120 72" className="h-16 w-28 shrink-0" aria-hidden="true">
      <rect x="1" y="1" width="118" height="70" rx="8" fill="var(--surface)" stroke="var(--border)" />
      <rect x="1" y="1" width="118" height="14" rx="8" fill="var(--surface-2)" />
      <circle cx="111" cy="8" r="1.4" fill="var(--text)" />
      <circle cx="111" cy="4.5" r="1.4" fill="var(--text)" />
      <circle cx="111" cy="11.5" r="1.4" fill="var(--text)" />
      <rect x="52" y="17" width="64" height="50" rx="4" fill="var(--surface)" stroke="var(--border)" />
      <rect x="57" y="23" width="40" height="4" rx="2" fill="var(--border)" />
      <rect x="55" y="31" width="58" height="11" rx="3" fill="var(--primary)" />
      <rect x="59" y="35" width="44" height="3" rx="1.5" fill="var(--primary-fg)" />
      <rect x="57" y="47" width="34" height="4" rx="2" fill="var(--border)" />
      <rect x="57" y="56" width="44" height="4" rx="2" fill="var(--border)" />
    </svg>
  )
}

/** First-visit hint to install the app (hidden once installed or dismissed). */
export function InstallBanner() {
  const install = useInstallPrompt()
  const [hidden, setHidden] = useState(() => readStore(KEY) === '1' || isInstalled())
  if (hidden) return null

  const dismiss = () => {
    writeStore(KEY, '1')
    setHidden(true)
  }

  return (
    <aside
      aria-label={S.pwa.installTitle}
      className="no-print flex items-center gap-3 rounded-[var(--radius-card)] border border-primary/40 bg-primary/[var(--badge-alpha)] p-3"
    >
      <ChromeMenuPicture />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">{S.pwa.installTitle}</p>
        <p>{S.pwa.installBody}</p>
        {install && (
          <Button
            className="mt-2"
            onClick={() => {
              void install().then(dismiss)
            }}
          >
            {S.pwa.installNow}
          </Button>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={S.pwa.dismiss}
        className="-m-1 inline-flex size-11 shrink-0 items-center justify-center self-start rounded-full text-muted hover:bg-surface-2"
      >
        <X className="size-5" aria-hidden="true" />
      </button>
    </aside>
  )
}
