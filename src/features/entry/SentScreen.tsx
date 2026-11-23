import { Link } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { buttonClasses } from '../../components/ui/styles'
import { S } from '../../lib/strings'

export function SentScreen({ statementId, daily = false }: { statementId: string; daily?: boolean }) {
  return (
    <Page title={daily ? S.entry.dailyTitle : S.entry.title}>
      <div className="mx-auto flex max-w-sm flex-col items-center gap-4 py-10 text-center">
        <CheckCircle2 className="size-20 text-accent" aria-hidden="true" />
        <h2 className="text-2xl font-bold" role="status">
          {S.entry.sentTitle}
        </h2>
        <p className="text-muted">{S.entry.sentBody}</p>
        <Link to={`/statements/${statementId}`} className={buttonClasses('primary', 'lg', true)}>
          {S.entry.viewStatement}
        </Link>
        <Link to="/" className={buttonClasses('secondary', 'lg', true)}>
          {S.entry.backHome}
        </Link>
      </div>
    </Page>
  )
}
