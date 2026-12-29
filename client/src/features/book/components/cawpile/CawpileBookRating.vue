<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, Pencil, Star } from '@lucide/vue'
import { CAWPILE_SCORE_MAX, CAWPILE_SLOTS, cawpileStars } from '@bookorbit/types'
import type { CawpileRating } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'
import { useCawpileSetting } from '../../composables/useCawpileSetting'
import { cawpileScoreColor, cawpileStarsChangedByHand, formatCawpileScore, type CawpilePersist } from '../../lib/cawpile'
import { CAWPILE_SLOT_ICONS } from '../../lib/cawpile-slot-icons'
import { getRatingFilledClass } from '../../lib/rating-stars'
import CawpileRatingControl from './CawpileRatingControl.vue'

/**
 * Fork. The rating on a book's Details page. A book scored with CAWPILE shows its star and exact score,
 * which unfold into the seven scores; any other book shows the default slot. It has no box of its own,
 * so in a wrapping flex row the scores take a full line under everything else.
 */
const props = defineProps<{
  cawpile: CawpileRating | null
  stars: number | null
  readonly?: boolean
  disabled?: boolean
  /** Where the scores unfold, when the row this sits in is too narrow for them. */
  panelTarget?: HTMLElement | null
  persist: CawpilePersist
}>()

const { t } = useI18n()
const { enabled } = useCawpileSetting()
const panelId = useId()
const expanded = ref(false)

const changedByHand = computed(() => cawpileStarsChangedByHand(props.cawpile, props.stars))
const score = computed(() => (props.cawpile ? formatCawpileScore(props.cawpile.score) : ''))
const starClass = computed(() => getRatingFilledClass(props.cawpile ? cawpileStars(props.cawpile.score) : null))
const label = computed(() => t(changedByHand.value ? 'cawpile.chip.scoredByHand' : 'cawpile.chip.scored', { score: score.value }))
const toggleHint = computed(() => t(expanded.value ? 'cawpile.card.hide' : 'cawpile.card.show'))
const rows = computed(() => {
  const rating = props.cawpile
  if (!rating) return []
  return CAWPILE_SLOTS.map((slot) => {
    const value = rating.scores[slot]
    const color = cawpileScoreColor(value)
    return {
      slot,
      value: formatNumber(value),
      name: t(`cawpile.slots.${rating.variant}.${slot}.name`),
      icon: CAWPILE_SLOT_ICONS[slot],
      iconStyle: { color },
      barStyle: { width: `${(value / CAWPILE_SCORE_MAX) * 100}%`, backgroundColor: color },
    }
  })
})

watch(
  () => props.cawpile,
  (rating) => {
    if (!rating) expanded.value = false
  },
)

function toggle() {
  expanded.value = !expanded.value
}
</script>

<template>
  <template v-if="enabled && cawpile">
    <button
      type="button"
      data-cawpile-summary
      class="relative inline-flex h-9 flex-none cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card/80 px-2.5 leading-none whitespace-nowrap text-foreground transition-colors motion-reduce:transition-none hover:border-primary/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      :aria-label="label"
      :aria-expanded="expanded"
      :aria-controls="expanded ? panelId : undefined"
      :title="changedByHand ? label : toggleHint"
      @click="toggle"
    >
      <Star :size="20" class="shrink-0" :class="starClass" aria-hidden="true" />
      <span class="inline-flex items-baseline gap-0.5" aria-hidden="true">
        <span class="text-xl leading-none font-bold tabular-nums">{{ score }}</span>
        <span class="text-xs text-muted-foreground">{{ t('cawpile.editor.outOf', { max: formatNumber(CAWPILE_SCORE_MAX) }) }}</span>
      </span>
      <ChevronDown
        class="size-3.5 text-muted-foreground transition-transform motion-reduce:transition-none"
        :class="expanded ? 'rotate-180' : undefined"
        aria-hidden="true"
      />
      <span
        v-if="changedByHand"
        data-cawpile-hand-dot
        class="absolute -end-1 -top-1 size-[9px] rounded-full bg-[var(--pill-warning)] ring-2 ring-background"
        aria-hidden="true"
      />
    </button>

    <Teleport v-if="expanded" :to="panelTarget" :disabled="!panelTarget">
      <div :id="panelId" data-cawpile-panel class="@container order-last min-w-0 basis-full">
        <div class="flex max-w-[52rem] items-center gap-2 rounded-xl border border-border bg-card/80 py-3 ps-4 pe-3 @min-[26rem]:gap-4">
          <ul class="grid min-w-0 flex-1 gap-2 @min-[26rem]:grid-cols-7 @min-[26rem]:gap-x-3.5">
            <li
              v-for="row in rows"
              :key="row.slot"
              :data-cawpile-score="row.slot"
              :title="row.name"
              class="grid grid-cols-[1rem_4.5rem_minmax(0,1fr)_1.25rem] items-center gap-x-2 text-xs @min-[26rem]:grid-cols-[1rem_minmax(0,1fr)] @min-[26rem]:gap-x-1 @min-[26rem]:gap-y-1.5"
            >
              <component :is="row.icon" class="size-4" :style="row.iconStyle" aria-hidden="true" />
              <span
                class="truncate text-muted-foreground @min-[26rem]:sr-only @min-[42rem]:not-sr-only @min-[42rem]:order-last @min-[42rem]:col-span-2 @min-[42rem]:text-[11px]"
                >{{ row.name }}</span
              >
              <span class="h-1.5 overflow-hidden rounded-full bg-foreground/10 @min-[26rem]:order-1 @min-[26rem]:col-span-2" aria-hidden="true">
                <span class="block h-full rounded-full" :style="row.barStyle" />
              </span>
              <span class="text-end font-bold tabular-nums text-foreground">{{ row.value }}</span>
            </li>
          </ul>
          <CawpileRatingControl v-if="!readonly" class="flex-none" :cawpile="cawpile" :stars="stars" :disabled="disabled" :persist="persist">
            <template #trigger>
              <button
                type="button"
                data-cawpile-edit
                class="inline-grid size-7 cursor-pointer place-items-center rounded-md text-primary transition-colors motion-reduce:transition-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
                :aria-label="t('cawpile.card.edit')"
                :title="t('cawpile.card.edit')"
                :disabled="disabled"
              >
                <Pencil class="size-3.5" aria-hidden="true" />
              </button>
            </template>
          </CawpileRatingControl>
        </div>
      </div>
    </Teleport>
  </template>
  <slot v-else />
</template>
