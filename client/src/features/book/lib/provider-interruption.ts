import type { MetadataProviderProblemReason, MetadataProviderSearchOutcome, MetadataProviderSearchStatus } from '@bookorbit/types'

const PANEL = 'book.detail.editMetadata.searchPanel'

const OUTCOME_KEYS: Record<MetadataProviderSearchOutcome, string> = {
  timeout: `${PANEL}.providerTimedOut`,
  throttled: `${PANEL}.providerThrottled`,
  failed: `${PANEL}.providerFailed`,
}

const PROBLEM_KEYS: Record<Exclude<MetadataProviderProblemReason, 'unreachable'>, string> = {
  bot_check: `${PANEL}.providerBotCheck`,
  refused: `${PANEL}.providerRefused`,
  unreadable: `${PANEL}.providerUnreadable`,
  unknown_id: `${PANEL}.providerUnknownId`,
}

type Translate = (key: string, params: Record<string, unknown>) => string

/** Why a source came back without a full answer, in words. A stated problem says more than the outcome. */
export function interruptionMessage(t: Translate, { outcome, problem }: MetadataProviderSearchStatus, provider: string): string {
  // The outcome already separates a site that timed out from one that could not be reached.
  if (!problem || problem.reason === 'unreachable') return t(OUTCOME_KEYS[outcome], { provider })
  if (problem.reason === 'refused' && problem.httpStatus) return t(`${PANEL}.providerRefusedStatus`, { provider, status: problem.httpStatus })
  if (problem.reason === 'unreadable' && problem.page) return t(`${PANEL}.providerUnreadablePage`, { provider, page: problem.page })
  return t(PROBLEM_KEYS[problem.reason], { provider })
}
