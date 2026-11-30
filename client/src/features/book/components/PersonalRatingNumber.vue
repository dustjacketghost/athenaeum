<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Star } from '@lucide/vue'
import { formatNumber } from '@/i18n/formatters'
import { parseTenPointRating, starsToTenPoints } from '../lib/rating-number'
import { getRatingFilledClass } from '../lib/rating-stars'

/**
 * Fork: the 10-point scale as a typed number instead of twenty half stars. Empty, it is a small field
 * taking 1 to 10 in halves ("8.5"); once rated it reads as a star and the number, and clicking that
 * opens the field again. Clearing the field and leaving it removes the rating.
 */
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

const editing = ref(false)
const draft = ref('')
const invalid = ref(false)
const field = ref<HTMLInputElement | null>(null)

const points = computed(() => (props.rating === null ? null : starsToTenPoints(props.rating)))
const shownPoints = computed(() => (points.value === null ? '' : formatNumber(points.value, { maximumFractionDigits: 2 })))
const starClass = computed(() => (props.history ? 'fill-current text-[var(--pill-warning)]' : getRatingFilledClass(props.rating ?? 0)))
const textStyle = computed(() => ({ fontSize: `${Math.max(11, Math.round(props.size * 0.9))}px` }))
const showField = computed(() => props.interactive && (editing.value || props.rating === null))
const label = computed(() => (props.rating === null ? t('readingHistory.rating.notRated') : t('ratingScale.ofTen', { rating: shownPoints.value })))

async function startEditing() {
  if (props.disabled) return
  draft.value = shownPoints.value
  invalid.value = false
  editing.value = true
  await nextTick()
  field.value?.focus()
  field.value?.select()
}

function commit() {
  if (!editing.value && props.rating !== null) return
  const text = draft.value.trim()
  if (text === '') {
    if (props.rating !== null) emit('rate', null)
    finish()
    return
  }
  const stars = parseTenPointRating(text)
  if (stars === null) {
    invalid.value = true
    return
  }
  if (stars !== props.rating) emit('rate', stars)
  finish()
}

function cancel() {
  finish()
  field.value?.blur()
}

function finish() {
  editing.value = false
  invalid.value = false
  draft.value = ''
}

function handleInput(event: Event) {
  draft.value = (event.target as HTMLInputElement).value
  invalid.value = false
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault()
    commit()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    cancel()
  }
}
</script>

<template>
  <span class="inline-flex items-center gap-1 tabular-nums" data-scale="ten" :style="textStyle">
    <template v-if="showField">
      <input
        ref="field"
        type="text"
        inputmode="decimal"
        maxlength="4"
        :value="draft"
        :disabled="disabled"
        :placeholder="t('ratingScale.input.placeholder')"
        :aria-label="t('ratingScale.input.label')"
        :aria-invalid="invalid || undefined"
        :title="invalid ? t('ratingScale.input.invalid') : t('ratingScale.input.hint')"
        class="h-[1.9em] w-[3.6em] rounded-md border border-input bg-background px-1.5 text-center text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60 aria-invalid:border-destructive aria-invalid:ring-destructive/30"
        @input="handleInput"
        @keydown="handleKeydown"
        @blur="commit"
      />
    </template>
    <button
      v-else-if="interactive"
      type="button"
      class="inline-flex items-center gap-1 rounded-md px-0.5 font-medium text-foreground enabled:cursor-pointer enabled:hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
      :disabled="disabled"
      :aria-label="t('ratingScale.input.change', { rating: shownPoints })"
      :title="t('ratingScale.input.change', { rating: shownPoints })"
      @click="startEditing"
    >
      <Star :size="size" class="shrink-0" :class="starClass" aria-hidden="true" />
      <span>{{ shownPoints }}</span>
    </button>
    <span v-else-if="rating !== null" class="inline-flex items-center gap-1 font-medium text-foreground" role="img" :aria-label="label">
      <Star :size="size" class="shrink-0" :class="starClass" aria-hidden="true" />
      <span aria-hidden="true">{{ shownPoints }}</span>
    </span>
    <span v-else class="inline-flex items-center" role="img" :aria-label="label">
      <Star :size="size" class="text-muted-foreground" aria-hidden="true" />
    </span>
  </span>
</template>
