// What counts for pay. Mirrors the database (dashboard_summary, review_statement):
// only APPROVED entries are paid. A labour-rejected entry pays nothing until its revision is
// approved; then it becomes "superseded" and never counts. So an original and its approved
// revision are never both counted.

export const PAID_STATUS = 'approved'

export function countsForPayroll(status: string): boolean {
  return status === PAID_STATUS
}

/** Total of the given entries that is actually payable. */
export function payableTotal(entries: { status: string; total_net: number }[]): number {
  return entries.reduce((n, e) => n + (countsForPayroll(e.status) ? e.total_net : 0), 0)
}

/** Entry total without the rejected labourers (shown to the DGM before approving). */
export function adjustedNet(lines: { id: string; net: number }[], rejectedIds: Iterable<string>): number {
  const out = new Set(rejectedIds)
  return lines.reduce((n, l) => n + (out.has(l.id) ? 0 : l.net), 0)
}
