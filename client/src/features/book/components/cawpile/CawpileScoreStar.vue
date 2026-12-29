<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Star } from '@lucide/vue'
import { CAWPILE_SCORE_MAX, cawpileStars } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'
import { cawpileScoreChangedByHand, formatCawpileScore } from '../../lib/cawpile'
import { getRatingFilledClass } from '../../lib/rating-stars'
import { useCurrentRatingScale } from '../../lib/rating-scale'

/** Fork. A scored book's rating in a list: its star and exact score. It is changed on the book's own page. */
const props = withDefaults(defineProps<{ score: number; stars: number | null; size?: number }>(), { size: 14 })

const { t } = useI18n()
const { scale } = useCurrentRatingScale()

const changedByHand = computed(() => cawpileScoreChangedByHand(props.score, props.stars))
const shownScore = computed(() => formatCawpileScore(props.score))
const starClass = computed(() => getRatingFilledClass(cawpileStars(props.score)))
const label = computed(() => t(changedByHand.value ? 'cawpile.chip.scoredByHand' : 'cawpile.chip.scored', { score: shownScore.value }))
const textStyle = computed(() => ({ fontSize: `${Math.max(11, Math.round(props.size * 0.9))}px` }))
</script>

<template>
  <span
    data-cawpile-score-star
    class="inline-flex items-center gap-1 align-middle leading-none font-semibold whitespace-nowrap tabular-nums text-foreground"
    role="img"
    :aria-label="label"
    :title="label"
  >
    <Star :size="size" class="shrink-0" :class="starClass" aria-hidden="true" />
    <span class="inline-flex items-baseline" :style="textStyle" aria-hidden="true">
      {{ shownScore
      }}<span v-if="scale !== 'ten'" class="text-[0.8em] font-normal text-muted-foreground">{{
        t('cawpile.editor.outOf', { max: formatNumber(CAWPILE_SCORE_MAX) })
      }}</span>
    </span>
    <span v-if="changedByHand" data-cawpile-hand-dot class="size-1.5 shrink-0 rounded-full bg-[var(--pill-warning)]" aria-hidden="true" />
  </span>
</template>
