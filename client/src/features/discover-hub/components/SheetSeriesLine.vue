<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { DiscoverSuggestion } from '@bookorbit/types'
import { useSeriesBooks } from '@/features/new-releases/composables/useSeriesBooks'
import SeriesName from './SeriesName.vue'

/** Fork: the series on a Discover card, which opens every book of it, as on Book Requests. */
const props = defineProps<{ item: DiscoverSuggestion }>()
const { t } = useI18n()
const { allowed, showSeries } = useSeriesBooks()

function open() {
  const { seriesName, seriesIndex, authors, title, links } = props.item
  if (!seriesName) return
  const index = Number.parseFloat(seriesIndex ?? '')
  const audible = links.find((link) => link.source === 'audible')?.id
  showSeries({
    name: seriesName,
    author: authors[0] ?? null,
    title,
    seriesIndex: Number.isFinite(index) ? index : null,
    audibleAsins: audible ? [audible] : [],
  })
}
</script>

<template>
  <div v-if="item.seriesName" class="flex justify-center text-sm text-muted-foreground" data-testid="discover-sheet-series">
    <button
      v-if="allowed"
      type="button"
      class="min-w-0 rounded-xs transition-colors hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
      :aria-label="t('newReleases.seriesBooks.open', { name: item.seriesName })"
      @click="open"
    >
      <SeriesName :name="item.seriesName" :index="item.seriesIndex" />
    </button>
    <SeriesName v-else :name="item.seriesName" :index="item.seriesIndex" />
  </div>
</template>
