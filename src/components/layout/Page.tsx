import { useEffect, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Moon, Sun } from 'lucide-react'
import { IconButton } from '../ui/IconButton'
import { useTheme } from '../../hooks/useTheme'
import { S } from '../../lib/strings'
import { cn } from '../../lib/cn'
import { NotificationBell } from '../../features/notifications/NotificationBell'

interface Props {
  title: string
  /** Shown instead of the title on phones when the full title would not fit. */
  shortTitle?: string
  /** Show a back arrow; string = where to go, true = browser back. */
  back?: string | boolean
  actions?: ReactNode
  children: ReactNode
  /** Extra space at the bottom for a sticky action bar. */
  bottomBar?: boolean
  wide?: boolean
  /** Pinned above / below the title row (e.g. developer-mode banner and tabs). */
  top?: ReactNode
  sub?: ReactNode
}

/** Screen wrapper: sticky top bar (title, back, theme toggle) + content column. */
export function Page({ title, shortTitle, back, actions, children, bottomBar, wide, top, sub }: Props) {
  const navigate = useNavigate()
  const { resolved, toggle } = useTheme()

  useEffect(() => {
    document.title = `${title} · ${S.appName}`
  }, [title])

  return (
    <div className="flex min-h-screen-dvh min-w-0 flex-col">
      <header className="no-print sticky top-0 z-20 border-b border-border bg-surface">
        {top}
        <div
          className={cn(
            'mx-auto flex min-h-14 items-center gap-1 px-2 md:px-6',
            wide ? 'max-w-[1100px]' : 'max-w-[1100px]',
          )}
        >
          {back && (
            <IconButton
              label={S.common.back}
              onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))}
            >
              <ArrowLeft className="size-5" aria-hidden="true" />
            </IconButton>
          )}
          <h1 className={cn('flex-1 truncate text-lg font-semibold', !back && 'pl-2 md:pl-0')}>
            {shortTitle ? (
              <>
                <span className="sm:hidden">{shortTitle}</span>
                <span className="hidden sm:inline">{title}</span>
              </>
            ) : (
              title
            )}
          </h1>
          {actions}
          <NotificationBell />
          <IconButton label={S.nav.toggleTheme} onClick={toggle}>
            {resolved === 'dark' ? (
              <Sun className="size-5" aria-hidden="true" />
            ) : (
              <Moon className="size-5" aria-hidden="true" />
            )}
          </IconButton>
        </div>
        {sub}
      </header>
      <main
        id="main"
        className={cn(
          'mx-auto w-full max-w-[1100px] flex-1 px-4 pt-4 md:px-6 md:pt-6',
          bottomBar ? 'pb-actionbar' : 'pb-28 md:pb-10',
        )}
      >
        {children}
      </main>
    </div>
  )
}
