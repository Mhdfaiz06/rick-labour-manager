import { S } from '../../lib/strings'

export interface TourStep {
  /** data-tour value of the element to highlight; none = a centred message. */
  target?: string
  title: string
  body: string
}

/** Steps in order. Steps whose target isn't on screen (phone vs computer) are skipped. */
export function tourSteps(isAdmin: boolean, phone: boolean): TourStep[] {
  const t = S.tour
  return [
    { title: t.welcomeTitle, body: t.welcomeBody },
    { target: 'home-new-entry', title: t.newEntryTitle, body: t.newEntryBody },
    { target: 'home-attendance', title: t.attendanceTitle, body: isAdmin ? t.attendanceBodyAdmin : t.attendanceBody },
    { target: 'nav-entry', title: t.navEntryTitle, body: t.navEntryBody },
    { target: 'home-stats', title: t.statsTitle, body: t.statsBody },
    isAdmin
      ? { target: 'home-attention', title: t.attentionTitleAdmin, body: t.attentionBodyAdmin }
      : { target: 'home-attention', title: t.attentionTitleSup, body: t.attentionBodySup },
    {
      target: 'nav-statements',
      title: t.statementsTitle,
      body: isAdmin ? t.statementsBodyAdmin : t.statementsBodySup,
    },
    { target: 'nav-labourers', title: t.labourersTitle, body: t.labourersBody },
    // Phone: everything else lives under More.
    { target: 'nav-more', title: t.moreTitle, body: isAdmin ? t.moreBodyAdmin : t.moreBodySup },
    // Computer: side menu sections.
    ...(isAdmin ? [{ target: 'nav-admin', title: t.adminTitle, body: t.adminBody }] : []),
    { target: 'nav-settings', title: t.settingsTitle, body: t.settingsBody },
    { target: 'nav-tutorial', title: t.tutorialTitle, body: t.tutorialBody },
    { title: t.doneTitle, body: phone ? t.doneBodyPhone : t.doneBodyDesktop },
  ]
}

/** The visible element for a data-tour value (both navs exist; one is hidden by CSS). */
export function findTarget(name: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)
  for (const el of all) if (el.getClientRects().length > 0) return el
  return null
}
