<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus } from '@lucide/vue'
import { CAWPILE_SLOTS } from '@bookorbit/types'
import type { CawpileRating } from '@bookorbit/types'
import { cn } from '@/lib/utils'
import { cawpileScoreColor, cawpileStarsChangedByHand, formatCawpileScore } from '../../lib/cawpile'
import { CAWPILE_SLOT_ICONS } from '../../lib/cawpile-slot-icons'

const props = withDefaults(
  defineProps<{
    cawpile: CawpileRating | null
    /** The stars shown beside the chip, which decide whether they were changed by hand. */
    stars: number | null
    size?: 'md' | 'sm'
    readonly?: boolean
    disabled?: boolean
  }>(),
  { size: 'md' },
)

const { t } = useI18n()

const small = computed(() => props.size === 'sm')
const changedByHand = computed(() => cawpileStarsChangedByHand(props.cawpile, props.stars))
const label = computed(() => {
  if (!props.cawpile) return t('cawpile.chip.empty')
  const score = formatCawpileScore(props.cawpile.score)
  return changedByHand.value ? t('cawpile.chip.scoredByHand', { score }) : t('cawpile.chip.scored', { score })
})
// Fork: each slot shows its icon (named on hover) instead of its letter.
const cells = computed(() => {
  const variant = props.cawpile?.variant ?? 'fiction'
  return CAWPILE_SLOTS.map((slot) => {
    const value = props.cawpile?.scores[slot]
    const name = t(`cawpile.slots.${variant}.${slot}.name`)
    if (!value) return { slot, name, icon: CAWPILE_SLOT_ICONS[slot], style: undefined }
    const color = cawpileScoreColor(value)
    return { slot, name, icon: CAWPILE_SLOT_ICONS[slot], style: { backgroundColor: `color-mix(in oklch, ${color} 24%, transparent)`, color } }
  })
})
const scoreColor = computed(() => (props.cawpile ? cawpileScoreColor(props.cawpile.score) : undefined))
const buttonClass = computed(() =>
  cn(
    'relative inline-flex flex-none items-center border border-border bg-card leading-none whitespace-nowrap text-foreground transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60',
    small.value ? 'h-5 gap-[5px] rounded-[5px] px-[5px]' : 'h-6 gap-1.5 rounded-md px-[7px]',
    !props.cawpile && 'border-dashed',
    props.readonly ? 'cursor-default' : 'cursor-pointer enabled:hover:border-primary/55',
  ),
)
const cellClass = computed(() => (small.value ? 'grid size-4 place-items-center rounded-[3px]' : 'grid size-[18px] place-items-center rounded-[3px]'))
const iconClass = computed(() => (small.value ? 'size-3' : 'size-3.5'))
</script>

<template>
  <button
    type="button"
    data-cawpile-chip
    :class="buttonClass"
    :aria-label="label"
    :title="label"
    :aria-disabled="readonly || undefined"
    :disabled="disabled"
  >
    <span class="inline-flex gap-px" aria-hidden="true">
      <span
        v-for="cell in cells"
        :key="cell.slot"
        data-cawpile-cell
        :class="[cellClass, cell.style ? undefined : 'bg-muted text-muted-foreground']"
        :style="cell.style"
        :title="cell.name"
      >
        <component :is="cell.icon" :class="iconClass" />
      </span>
    </span>
    <span
      v-if="cawpile"
      class="font-bold tabular-nums"
      :class="small ? 'text-[11px]' : 'text-xs'"
      :style="{ color: scoreColor }"
      aria-hidden="true"
      >{{ formatCawpileScore(cawpile.score) }}</span
    >
    <Plus v-else :class="small ? 'size-2.5' : 'size-3'" class="text-muted-foreground" aria-hidden="true" />
    <span
      v-if="changedByHand"
      data-cawpile-hand-dot
      class="absolute -end-1 -top-1 size-[9px] rounded-full bg-[var(--pill-warning)] ring-2 ring-background"
      aria-hidden="true"
    />
  </button>
</template>
