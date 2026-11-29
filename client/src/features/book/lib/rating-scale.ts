import { computed, ref } from 'vue'
import type { RatingScale } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'

/**
 * The signed-in reader's rating scale, kept in step with their settings by `syncRatingScale`. It lives
 * here, apart from auth, so rating widgets can read it without pulling in the router.
 */
export const currentRatingScale = ref<RatingScale>('five')

/** Stars per icon on the scale: a ten-point icon is half a star. */
export function starsPerUnit(scale: RatingScale): number {
  return scale === 'ten' ? 0.5 : 1
}

export function scaleMax(scale: RatingScale): number {
  return scale === 'ten' ? 10 : 5
}

/** Stored ratings are stars out of 5; this is the number the reader sees. */
export function toScaleValue(stars: number, scale: RatingScale): number {
  return stars / starsPerUnit(scale)
}

export function formatRatingOnScale(stars: number | null | undefined, scale: RatingScale): string {
  return stars == null ? '' : formatNumber(toScaleValue(stars, scale), { maximumFractionDigits: 2 })
}

export function useCurrentRatingScale() {
  const scale = computed(() => currentRatingScale.value)
  const max = computed(() => scaleMax(scale.value))
  function format(stars: number | null | undefined): string {
    return formatRatingOnScale(stars, scale.value)
  }
  return { scale, max, format }
}
