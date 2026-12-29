import type { BookRequestItem, BookRequestReleaseCheckSite } from '@bookorbit/types'
import { interruptionMessage } from '@/features/book/lib/provider-interruption'

type Translate = (key: string, params: Record<string, unknown>) => string

const ANSWER_KEYS = {
  no_date: 'bookRequests.releaseCheck.noDate',
  not_found: 'bookRequests.releaseCheck.notFound',
} as const

/** Fork: what one site said about a release date, in words. `formatDay` takes YYYY-MM-DD. */
export function releaseCheckLine(t: Translate, site: BookRequestReleaseCheckSite, formatDay: (day: string) => string): string {
  if (site.result === 'found') return t('bookRequests.releaseCheck.found', { provider: site.label, date: site.date ? formatDay(site.date) : '' })
  if (site.result !== 'failed') return t(ANSWER_KEYS[site.result], { provider: site.label })
  return interruptionMessage(t, { provider: site.provider, outcome: site.outcome ?? 'failed', problem: site.problem }, site.label)
}

export type ReleaseCheckOutcome = 'found' | 'failed' | 'none'

/** Fork: how a check that just finished went, taken as a whole. */
export function releaseCheckOutcome(request: BookRequestItem): ReleaseCheckOutcome {
  const sites = request.releaseCheck?.sites ?? []
  if (sites.some((site) => site.result === 'found')) return 'found'
  return sites.length === 0 || sites.some((site) => site.result === 'failed') ? 'failed' : 'none'
}
