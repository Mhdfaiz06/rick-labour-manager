import { CheckCircle2, Clock, Send, XCircle } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { formatDateTime } from '../../lib/dates'
import { S } from '../../lib/strings'
import { cn } from '../../lib/cn'
import type { Statement } from '../../lib/database.types'

export function Timeline({ s }: { s: Statement }) {
  const steps = [
    {
      icon: Send,
      tone: 'text-primary',
      title: S.statements.submitted,
      when: formatDateTime(s.created_at),
      who: s.supervisor_name,
      note: null as string | null,
    },
    s.status === 'pending'
      ? { icon: Clock, tone: 'text-warning', title: S.statements.awaiting, when: '', who: '', note: null }
      : {
          icon: s.status === 'approved' ? CheckCircle2 : XCircle,
          tone: s.status === 'approved' ? 'text-accent' : 'text-danger',
          title: s.status === 'approved' ? S.statements.approvedEvent : S.statements.rejectedEvent,
          when: s.reviewed_at ? formatDateTime(s.reviewed_at) : '',
          who: s.reviewer_name ?? '',
          note: s.review_note,
        },
  ]
  return (
    <Card title={S.statements.timeline}>
      <ol className="flex flex-col">
        {steps.map((st, i) => (
          <li key={st.title} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden="true" className="absolute top-7 bottom-0 left-[0.6875rem] w-0.5 bg-border" />}
            <st.icon className={cn('size-6 shrink-0', st.tone)} aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold">{st.title}</p>
              {(st.when || st.who) && (
                <p className="text-sm text-muted">
                  {st.when}
                  {st.who && ` · ${S.statements.by(st.who)}`}
                </p>
              )}
              {st.note && (
                <p className="mt-1 rounded-lg bg-surface-2 px-3 py-2 text-sm break-words">
                  <span className="font-semibold">{s.status === 'rejected' ? S.statements.reason : S.statements.note}: </span>
                  {st.note}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  )
}
