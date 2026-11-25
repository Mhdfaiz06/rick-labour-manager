import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, Inbox, Mail, MessageSquareWarning } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Card } from '../../components/ui/Card'
import { S, SUPPORT_EMAIL } from '../../lib/strings'
import { VersionStatus } from '../pwa/VersionStatus'
import { RichText } from './RichText'

/** More → Help: short how-to guides, app version, contact, Report a problem and My reports. */
export default function HelpPage() {
  return (
    <Page title={S.help.title}>
      <div className="mx-auto flex max-w-xl flex-col gap-4">
        <Card padded={false}>
          <Link to="/help/report" className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface-2">
            <MessageSquareWarning className="size-6 shrink-0 text-primary" aria-hidden="true" />
            <span className="flex-1">
              <span className="block font-semibold">{S.help.report}</span>
              <span className="block text-sm text-muted">{S.help.reportHint}</span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden="true" />
          </Link>
          <Link to="/help/reports" className="flex min-h-14 items-center gap-3 border-t border-border px-4 py-3 hover:bg-surface-2">
            <Inbox className="size-6 shrink-0 text-primary" aria-hidden="true" />
            <span className="flex-1">
              <span className="block font-semibold">{S.help.myReports}</span>
              <span className="block text-sm text-muted">{S.help.myReportsHint}</span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden="true" />
          </Link>
        </Card>

        <Card title={S.help.guidesTitle} padded={false}>
          <ul className="pb-1">
            {S.help.guides.map((g) => (
              <li key={g.title} className="border-t border-border first:border-t-0">
                <details className="group">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 font-medium hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
                    <span className="flex-1">{g.title}</span>
                    <ChevronDown className="size-5 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <ol className="list-decimal space-y-1.5 pr-4 pb-4 pl-9 text-sm">
                    {g.steps.map((s) => (
                      <li key={s}>
                        <RichText text={s} />
                      </li>
                    ))}
                  </ol>
                </details>
              </li>
            ))}
          </ul>
        </Card>

        <Card title={S.help.appTitle}>
          <VersionStatus className="items-start" />
        </Card>

        <Card title={S.help.contactTitle}>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Mail className="size-5 text-primary" aria-hidden="true" />
            <span>{S.help.emailDeveloper}</span>
            <a href={`mailto:${SUPPORT_EMAIL}`} className="inline-flex min-h-11 items-center font-semibold break-all text-primary underline underline-offset-2">
              {SUPPORT_EMAIL}
            </a>
          </p>
        </Card>
      </div>
    </Page>
  )
}
