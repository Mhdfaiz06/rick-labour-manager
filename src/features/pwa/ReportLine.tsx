import { S, SUPPORT_EMAIL } from '../../lib/strings'

/** "Found a problem after updating? Report it in More → Help, or email …" with a tappable email link. */
export function ReportLine({ className }: { className?: string }) {
  return (
    <p className={className}>
      {S.pwa.reportBefore}
      <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold break-all text-primary underline underline-offset-2">
        {SUPPORT_EMAIL}
      </a>
      {S.pwa.reportAfter}
    </p>
  )
}
