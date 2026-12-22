import type { DiscoverySource } from '@bookorbit/types'
import { currentRatingScale, toScaleValue } from '@/features/book/lib/rating-scale'
import { formatNumber } from '@/i18n/formatters'
import { sourceLabelKey } from './sources'

type Translate = (key: string, params?: Record<string, unknown>) => string

/** Fork. Sites rate out of 5; the score shows on the reader's own rating scale. */
export function formatSiteScore(rating: number): string {
  return formatNumber(toScaleValue(rating, currentRatingScale.value), { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

export function siteScoreLabel(t: Translate, rating: number, source?: DiscoverySource): string {
  const score = formatSiteScore(rating)
  const ten = currentRatingScale.value === 'ten'
  if (!source) return t(ten ? 'discover.ratingOfTen' : 'discover.rating', { score })
  return t(ten ? 'discover.ratingOnOfTen' : 'discover.ratingOn', { score, source: t(sourceLabelKey(source)) })
}
