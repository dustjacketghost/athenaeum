<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Star } from '@lucide/vue'
import { formatNumber } from '@/i18n/formatters'
import { starsPerUnit, toScaleValue, useCurrentRatingScale } from '../lib/rating-scale'
import { getRatingFilledClass } from '../lib/rating-stars'
import PersonalRatingNumber from './PersonalRatingNumber.vue'

const props = withDefaults(
  defineProps<{
    rating: number | null
    interactive?: boolean
    disabled?: boolean
    size?: number
    history?: boolean
  }>(),
  { size: 14 },
)
const emit = defineEmits<{ rate: [rating: number | null] }>()
const { t } = useI18n()
const { scale } = useCurrentRatingScale()

/** Each icon splits into quarters: quarter stars out of 5, quarter points out of 10. */
const STEPS_PER_UNIT = 4

const group = ref<HTMLElement | null>(null)
const hovered = ref<number | null>(null)
const focused = ref<number | null>(null)

const unit = computed(() => starsPerUnit(scale.value))
const step = computed(() => unit.value / STEPS_PER_UNIT)
const units = computed(() => Array.from({ length: Math.round(5 / unit.value) }, (_, index) => index + 1))
const shown = computed(() => (props.disabled ? props.rating : (hovered.value ?? props.rating)) ?? 0)
const filledClass = computed(() => (props.history ? 'fill-current text-[var(--pill-warning)]' : getRatingFilledClass(shown.value)))

/** Star values for the quarter buttons inside one icon, kept exact so they match stored ratings. */
function valuesFor(icon: number): number[] {
  return Array.from({ length: STEPS_PER_UNIT }, (_, index) => ((icon - 1) * STEPS_PER_UNIT + index + 1) * step.value)
}

/** How much of an icon is filled, from 0 to 1. */
function fillOf(icon: number): number {
  return Math.min(1, Math.max(0, shown.value / unit.value - (icon - 1)))
}

const iconBox = computed(() => ({ width: `${props.size}px`, height: `${props.size}px` }))

function fillStyle(icon: number) {
  return { width: `${fillOf(icon) * 100}%` }
}

function onScale(value: number): string {
  return formatNumber(toScaleValue(value, scale.value), { maximumFractionDigits: 2 })
}

function buttonLabel(value: number) {
  if (value === props.rating) return t(props.history ? 'readingHistory.rating.clear' : 'book.table.rating.remove')
  if (scale.value === 'ten') return t('ratingScale.rateOfTen', { star: onScale(value) })
  if (props.history && Number.isInteger(value)) return t('readingHistory.rating.rate', { count: value })
  return t('book.table.rating.rate', { star: onScale(value) })
}

const groupLabel = computed(() => {
  if (props.interactive) return t(props.history ? 'readingHistory.rating.group' : 'book.table.rating.label')
  if (props.rating === null) return t('readingHistory.rating.notRated')
  if (scale.value === 'ten') return t('ratingScale.ofTen', { rating: onScale(props.rating) })
  return t('readingHistory.rating.ofFive', { rating: onScale(props.rating) })
})

function forward(value: number | null) {
  emit('rate', value)
}

function pick(value: number) {
  if (!props.disabled) emit('rate', props.rating === value ? null : value)
}

function hover(value: number) {
  hovered.value = value
}

function leave() {
  hovered.value = null
}

function handleKeydown(event: KeyboardEvent) {
  const button = event.target as HTMLButtonElement
  const value = Number(button.dataset.rating)
  if (!value || !group.value) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    pick(value)
    return
  }
  const direction = getComputedStyle(group.value).direction === 'rtl' ? -1 : 1
  const next =
    event.key === 'ArrowRight'
      ? value + direction * step.value
      : event.key === 'ArrowLeft'
        ? value - direction * step.value
        : event.key === 'ArrowUp'
          ? value + unit.value
          : event.key === 'ArrowDown'
            ? value - unit.value
            : event.key === 'Home'
              ? step.value
              : event.key === 'End'
                ? 5
                : null
  if (next === null) return
  event.preventDefault()
  const target = Math.min(5, Math.max(step.value, Math.round(next / step.value) * step.value))
  focused.value = target
  hovered.value = target
  group.value.querySelector<HTMLButtonElement>(`button[data-rating="${target}"]`)?.focus()
}

function handleFocusOut(event: FocusEvent) {
  if (!group.value?.contains(event.relatedTarget as Node | null)) {
    focused.value = null
    hovered.value = null
  }
}

function tabIndexFor(value: number): number {
  return value === (focused.value ?? props.rating ?? unit.value) ? 0 : -1
}
</script>

<template>
  <PersonalRatingNumber
    v-if="scale === 'ten'"
    :rating="rating"
    :interactive="interactive"
    :disabled="disabled"
    :size="size"
    :history="history"
    @rate="forward"
  />
  <span
    v-else
    ref="group"
    class="inline-flex items-center"
    :role="interactive ? 'group' : 'img'"
    :aria-label="groupLabel"
    :data-scale="scale"
    @keydown="handleKeydown"
    @focusout="handleFocusOut"
    @pointerleave="leave"
  >
    <span v-for="icon in units" :key="icon" class="relative inline-grid place-items-center" :class="size < 14 ? 'p-px' : 'p-0.5'">
      <span class="relative block" :style="iconBox" aria-hidden="true">
        <Star :size="size" class="text-muted-foreground" />
        <span v-if="fillOf(icon) > 0" class="pointer-events-none absolute inset-y-0 start-0 overflow-hidden" :style="fillStyle(icon)">
          <Star :size="size" :class="filledClass" class="max-w-none" />
        </span>
      </span>
      <span v-if="interactive" class="absolute inset-0 flex">
        <button
          v-for="value in valuesFor(icon)"
          :key="value"
          type="button"
          class="min-w-0 flex-1 rounded-xs focus-visible:outline-2 focus-visible:outline-ring enabled:cursor-pointer"
          :data-rating="value"
          :tabindex="tabIndexFor(value)"
          :aria-label="buttonLabel(value)"
          :title="buttonLabel(value)"
          :aria-pressed="rating === value"
          :disabled="disabled"
          @pointerenter="hover(value)"
          @click="pick(value)"
        />
      </span>
    </span>
  </span>
</template>
