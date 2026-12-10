<script setup lang="ts">
import { computed } from 'vue'
import { Loader2, RotateCcw, ScrollText, Sparkles } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { STORY_SO_FAR_MIN_BOOKS, type SeriesRecapSeries } from '@bookorbit/types'

import { Button } from '@/components/ui/button'
import { formatDate } from '@/i18n/formatters'
import type { StorySoFarStep } from '../composables/useSeriesRecap'
import { mergeCasts } from '../lib/recap-names'
import { recapParts } from '../lib/story-recap-text'
import RecapText from './RecapText.vue'

const props = defineProps<{
  series: SeriesRecapSeries
  canWrite: boolean
  /** What this card is writing right now, if anything. */
  step: StorySoFarStep | null
  /** Something else is being written; one at a time. */
  busy: boolean
  error: string | null
}>()

const emit = defineEmits<{ write: [seriesId: number] }>()

const { t } = useI18n()

const soFar = computed(() => props.series.storySoFar)
const parts = computed(() => (soFar.value ? recapParts(soFar.value.text) : null))
const people = computed(() => mergeCasts(props.series.earlier))
const numbers = computed(() =>
  props.series.earlier
    .map((book) => book.seriesIndex)
    .filter((index) => index !== null)
    .map((index) => String(Number(index))),
)
const range = computed(() => {
  const first = numbers.value[0]
  const last = numbers.value.at(-1)
  return first && last && first !== last ? t('book.detail.story.recap.soFar.range', { first, last }) : null
})
const withGuide = computed(() => props.series.earlier.filter((book) => book.hasGuide).length)
const missing = computed(() => props.series.earlier.filter((book) => book.hasGuide && !book.recap).length)
const canStart = computed(() => props.canWrite && withGuide.value >= STORY_SO_FAR_MIN_BOOKS)
const writtenOn = computed(() =>
  soFar.value
    ? t('book.detail.story.recap.soFar.written', {
        date: formatDate(new Date(soFar.value.writtenAt), { dateStyle: 'medium' }),
        count: soFar.value.bookCount,
      })
    : null,
)
const stepText = computed(() => {
  if (!props.step) return null
  if (props.step.step === 'summary') return t('book.detail.story.recap.soFar.writingSummary')
  return t('book.detail.story.recap.soFar.writingBook', { number: props.step.bookNumber ?? '?' })
})

function handleWrite() {
  emit('write', props.series.seriesId)
}
</script>

<template>
  <article class="rounded-xl border border-border bg-card" data-testid="story-so-far">
    <div class="flex items-center gap-3 border-b border-border px-3.5 py-3">
      <span class="flex h-14 w-10 shrink-0 items-center justify-center rounded-xs bg-primary/15 text-primary">
        <ScrollText class="size-5" aria-hidden="true" />
      </span>
      <span class="min-w-0 flex-1">
        <span v-if="range" class="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{{ range }}</span>
        <span class="block truncate text-sm font-semibold text-foreground">{{ t('book.detail.story.recap.soFar.title') }}</span>
      </span>
    </div>

    <div class="px-3.5 pb-4 pt-3">
      <template v-if="soFar && parts">
        <div class="space-y-3 text-[15px] leading-relaxed text-foreground" data-testid="story-so-far-text">
          <p v-for="(paragraph, i) in parts.paragraphs" :key="i"><RecapText :text="paragraph" :people="people" /></p>
        </div>
        <div v-if="parts.standing.length > 0" class="mt-4 rounded-lg bg-muted/60 px-3.5 py-3">
          <p class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{{ t('book.detail.story.recap.whereThingsStand') }}</p>
          <ul class="mt-2 list-disc space-y-1.5 ps-5 text-[14px] leading-snug text-foreground">
            <li v-for="(line, i) in parts.standing" :key="i"><RecapText :text="line" :people="people" /></li>
          </ul>
        </div>
        <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-muted-foreground">
          <span>{{ writtenOn }}</span>
          <span v-if="soFar.outdated">{{ t('book.detail.story.recap.soFar.outdated') }}</span>
          <Button
            v-if="canStart && soFar.outdated"
            size="sm"
            variant="outline"
            :disabled="busy"
            data-testid="story-so-far-write"
            @click="handleWrite"
          >
            <Loader2 v-if="step" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <RotateCcw v-else aria-hidden="true" />
            {{ stepText ?? t('book.detail.story.recap.writeAgain') }}
          </Button>
        </div>
        <p v-if="soFar.outdated && canStart && missing > 0" class="mt-1.5 text-[11px] text-muted-foreground">
          {{ t('book.detail.story.recap.soFar.missingFirst', { count: missing }) }}
        </p>
      </template>

      <template v-else>
        <p class="text-[13px] text-muted-foreground">{{ t('book.detail.story.recap.soFar.intro') }}</p>
        <div v-if="canStart" class="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Button size="sm" :disabled="busy" data-testid="story-so-far-write" @click="handleWrite">
            <Loader2 v-if="step" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <Sparkles v-else aria-hidden="true" />
            {{ stepText ?? t('book.detail.story.recap.soFar.write') }}
          </Button>
          <span class="text-[11px] text-muted-foreground">
            {{ missing > 0 ? t('book.detail.story.recap.soFar.hintMissing', { count: missing }) : t('book.detail.story.recap.soFar.hint') }}
          </span>
        </div>
        <p v-else-if="canWrite" class="mt-1.5 text-[12px] text-muted-foreground">{{ t('book.detail.story.recap.soFar.needGuides') }}</p>
        <p v-else class="mt-1.5 text-[12px] text-muted-foreground">{{ t('book.detail.story.recap.soFar.ask') }}</p>
      </template>

      <p v-if="error" role="alert" class="mt-2 text-[13px] text-destructive">{{ error }}</p>
    </div>
  </article>
</template>
