<script setup lang="ts">
import { computed } from 'vue'
import type { BookDetail } from '@bookorbit/types'

import SeriesRecapPanel from '@/features/story-guide/components/SeriesRecapPanel.vue'

const props = defineProps<{ book: BookDetail }>()

const seriesNames = computed(() => (props.book.seriesMemberships ?? []).map((membership) => membership.seriesName))
</script>

<template>
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-8 pb-10">
    <SeriesRecapPanel :book-id="book.id" :series-names="seriesNames" />
  </div>
</template>
