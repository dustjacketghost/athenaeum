<script setup lang="ts">
import { ref, watch } from 'vue'
import { History } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { STORY_SO_FAR_MIN_BOOKS, type SeriesRecapSeries } from '@bookorbit/types'

import { useSeriesRecap } from '../composables/useSeriesRecap'
import SeriesRecapBookCard from './SeriesRecapBookCard.vue'
import SeriesStorySoFarCard from './SeriesStorySoFarCard.vue'

const props = defineProps<{ bookId: number; seriesNames: string[] }>()

const { t } = useI18n()
const { data, loading, error, writing, writeErrors, storyStep, storyErrors, write, writeSoFar } = useSeriesRecap(() => props.bookId)

/**
 * The book just before this one starts open, unless the story so far already tells it; the rest
 * wait to be asked for. Reloads after writing keep what the reader opened.
 */
const expanded = ref<Set<number>>(new Set())
let openedFor: number | null = null

watch(data, (value) => {
  if (!value || openedFor === props.bookId) return
  openedFor = props.bookId
  expanded.value = new Set(
    value.series
      .filter((series) => !series.storySoFar)
      .map((series) => series.earlier.at(-1)?.bookId)
      .filter((id): id is number => id !== undefined),
  )
})

/** "The story so far" is worth offering once two earlier books could be recapped. */
function showsStorySoFar(series: SeriesRecapSeries): boolean {
  return series.storySoFar !== null || series.earlier.filter((book) => book.hasGuide).length >= STORY_SO_FAR_MIN_BOOKS
}

function stepFor(seriesId: number) {
  return storyStep.value?.seriesId === seriesId ? storyStep.value : null
}

function handleWriteSoFar(seriesId: number) {
  void writeSoFar(seriesId)
}

function handleToggle(bookId: number) {
  const next = new Set(expanded.value)
  if (next.has(bookId)) next.delete(bookId)
  else next.add(bookId)
  expanded.value = next
}

function handleWrite(bookId: number) {
  void write(bookId)
}
</script>

<template>
  <section class="space-y-6" data-testid="series-recap">
    <div v-if="loading && !data" class="space-y-3">
      <div class="h-5 w-56 rounded-xs bg-muted animate-shimmer" />
      <div class="h-40 rounded-xl bg-muted animate-shimmer" />
      <div class="h-20 rounded-xl bg-muted animate-shimmer" />
    </div>

    <p v-else-if="error" role="alert" class="rounded-md border border-destructive bg-destructive/10 px-4 py-3 text-sm text-destructive">
      {{ error }}
    </p>

    <template v-else-if="data">
      <div v-if="data.series.length === 0" class="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
        {{ t('book.detail.story.recap.firstBook', { series: seriesNames[0] ?? '' }) }}
      </div>
      <div v-for="series in data.series" :key="series.seriesId" class="space-y-3">
        <h2 class="flex items-center gap-2 text-base font-semibold text-foreground">
          <History class="size-4 text-muted-foreground" aria-hidden="true" />
          {{ t('book.detail.story.recap.title', { series: series.seriesName }) }}
        </h2>
        <div class="space-y-2.5">
          <SeriesStorySoFarCard
            v-if="showsStorySoFar(series)"
            :series="series"
            :can-write="data.canWrite"
            :step="stepFor(series.seriesId)"
            :busy="writing !== null || storyStep !== null"
            :error="storyErrors[series.seriesId] ?? null"
            @write="handleWriteSoFar"
          />
          <SeriesRecapBookCard
            v-for="book in [...series.earlier].reverse()"
            :key="book.bookId"
            :book="book"
            :can-write="data.canWrite"
            :expanded="expanded.has(book.bookId)"
            :writing="writing === book.bookId"
            :busy="writing !== null || storyStep !== null"
            :error="writeErrors[book.bookId] ?? null"
            @toggle="handleToggle"
            @write="handleWrite"
          />
        </div>
      </div>
    </template>
  </section>
</template>
