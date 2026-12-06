<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BookDetail } from '@bookorbit/types'

import { hasSeriesRecap, mayHaveStoryGuide } from '@/features/book/lib/book-detail-tabs'
import SeriesRecapPanel from '@/features/story-guide/components/SeriesRecapPanel.vue'
import StoryConstellations from '@/features/story-guide/components/StoryConstellations.vue'

type StorySection = 'recap' | 'constellations'

const props = defineProps<{ book: BookDetail }>()

const { t } = useI18n()
const seriesNames = computed(() => (props.book.seriesMemberships ?? []).map((membership) => membership.seriesName))
const sections = computed<StorySection[]>(() => [
  ...(hasSeriesRecap(props.book) ? (['recap'] as const) : []),
  ...(mayHaveStoryGuide(props.book) ? (['constellations'] as const) : []),
])
const section = ref<StorySection>('recap')

watch(
  () => props.book.id,
  () => {
    section.value = sections.value[0] ?? 'recap'
  },
  { immediate: true },
)

function sectionLabel(value: StorySection): string {
  return t(`book.detail.story.sections.${value}`)
}

function selectSection(value: StorySection) {
  section.value = value
}
</script>

<template>
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-5 pb-10">
    <div
      v-if="sections.length > 1"
      role="tablist"
      :aria-label="t('book.detail.story.sections.label')"
      class="inline-flex self-start rounded-lg bg-muted p-1"
      data-testid="story-sections"
    >
      <button
        v-for="value in sections"
        :key="value"
        type="button"
        role="tab"
        :aria-selected="section === value"
        class="rounded-md px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :class="section === value ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
        @click="selectSection(value)"
      >
        {{ sectionLabel(value) }}
      </button>
    </div>
    <SeriesRecapPanel v-if="section === 'recap' && sections.includes('recap')" :book-id="book.id" :series-names="seriesNames" />
    <StoryConstellations v-else-if="sections.includes('constellations')" :book-id="book.id" />
  </div>
</template>
