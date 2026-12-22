import type { BookCommunityRating, MetadataProviderInfo } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'
import { getProviderLabel } from './metadata-fetch'
import { currentRatingScale, scaleMax, toScaleValue } from './rating-scale'

/** Fork. Site ratings are stored out of 5; this is the score on the reader's own rating scale, so it compares with theirs. */
export function formatCommunityScore(rating: number): string {
  const score = toScaleValue(rating, currentRatingScale.value)
  return Number.isInteger(score) ? score.toFixed(0) : score.toFixed(1)
}

export function formatCommunityRatingValue(rating: number | null | undefined, count?: number | null): string {
  if (rating == null || !Number.isFinite(rating)) return ''
  // Fork. A site that lists the book before anyone rates it reports 0, which is not a real 0-star average.
  if (rating <= 0) return 'no ratings yet'

  const ratingText = `${formatCommunityScore(rating)} / ${scaleMax(currentRatingScale.value)}`
  if (count == null || !Number.isFinite(count)) return ratingText

  return `${ratingText} (${formatNumber(count)} ratings)`
}

export function formatCommunityRatingLine(rating: BookCommunityRating, providers: readonly MetadataProviderInfo[] = []): string {
  const provider = getProviderLabel(rating.provider, providers)
  const value = formatCommunityRatingValue(rating.rating, rating.ratingCount)
  return value ? `${provider}: ${value}` : provider
}

export function formatCommunityRatingsValue(
  ratings: readonly BookCommunityRating[] | null | undefined,
  providers: readonly MetadataProviderInfo[] = [],
): string {
  if (!ratings?.length) return ''
  return ratings
    .map((rating) => formatCommunityRatingLine(rating, providers))
    .filter(Boolean)
    .join(', ')
}
