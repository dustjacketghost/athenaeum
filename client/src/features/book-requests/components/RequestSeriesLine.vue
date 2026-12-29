<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BookRequestItem } from '@bookorbit/types'
import { useSeriesBooks } from '@/features/new-releases/composables/useSeriesBooks'

/** Fork: "The Expanse #6.5" under a request's title. Opens every book of the series, as in the request's details. */
const props = defineProps<{ request: BookRequestItem }>()

const { t } = useI18n()
const { allowed, showSeries } = useSeriesBooks()

const label = computed(() => {
  const { seriesName, seriesIndex } = props.request
  if (!seriesName) return null
  return seriesIndex === null ? seriesName : t('newReleases.item.seriesNumber', { series: seriesName, number: seriesIndex })
})

function handleClick() {
  const { seriesName, seriesIndex, authors, title } = props.request
  if (seriesName) showSeries({ name: seriesName, author: authors[0] ?? null, title, seriesIndex })
}
</script>

<template>
  <p v-if="label" class="mt-0.5 flex min-w-0 text-xs text-muted-foreground" data-testid="request-series-line">
    <button
      v-if="allowed"
      type="button"
      class="min-w-0 truncate rounded-xs text-start transition-colors hover:text-foreground hover:underline focus-visible:underline focus-visible:outline-none motion-reduce:transition-none"
      :title="t('newReleases.seriesBooks.open', { name: request.seriesName })"
      @click="handleClick"
    >
      {{ label }}
    </button>
    <span v-else class="min-w-0 truncate" :title="label">{{ label }}</span>
  </p>
</template>
