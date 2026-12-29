import type { BookRequestItem, BookRequestReleaseCheckSite } from '@bookorbit/types'

type Translate = (key: string, params: Record<string, unknown>) => string

const ANSWER_KEYS = {
  no_date: 'bookRequests.releaseCheck.noDate',
  not_found: 'bookRequests.releaseCheck.notFound',
} as const

const OUTCOME_KEYS = {
  timeout: 'bookRequests.releaseCheck.timedOut',
  throttled: 'bookRequests.releaseCheck.throttled',
  failed: 'bookRequests.releaseCheck.unreachable',
} as const

function failureLine(t: Translate, { label: provider, outcome, problem }: BookRequestReleaseCheckSite): string {
  if (problem?.reason === 'bot_check') return t('bookRequests.releaseCheck.botCheck', { provider })
  if (problem?.reason === 'unreadable') return t('bookRequests.releaseCheck.unreadable', { provider })
  if (problem?.reason === 'refused') {
    return problem.httpStatus
      ? t('bookRequests.releaseCheck.refusedStatus', { provider, status: problem.httpStatus })
      : t('bookRequests.releaseCheck.refused', { provider })
  }
  return t(OUTCOME_KEYS[outcome ?? 'failed'], { provider })
}

/** Fork: what one site said about a release date, as a short label. `formatDay` takes YYYY-MM-DD. */
export function releaseCheckLine(t: Translate, site: BookRequestReleaseCheckSite, formatDay: (day: string) => string): string {
  if (site.result === 'found') return t('bookRequests.releaseCheck.found', { provider: site.label, date: site.date ? formatDay(site.date) : '' })
  if (site.result === 'failed') return failureLine(t, site)
  return t(ANSWER_KEYS[site.result], { provider: site.label })
}

export type ReleaseCheckOutcome = 'found' | 'failed' | 'none'

/** Fork: how a check that just finished went, taken as a whole. */
export function releaseCheckOutcome(request: BookRequestItem): ReleaseCheckOutcome {
  const sites = request.releaseCheck?.sites ?? []
  if (sites.some((site) => site.result === 'found')) return 'found'
  return sites.length === 0 || sites.some((site) => site.result === 'failed') ? 'failed' : 'none'
}
