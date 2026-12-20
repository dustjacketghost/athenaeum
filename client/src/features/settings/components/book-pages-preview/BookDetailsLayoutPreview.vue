<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BookDetailsLayout } from '@/composables/useDisplaySettings'
import DetailsCinematicSketch from './DetailsCinematicSketch.vue'
import DetailsOriginalSketch from './DetailsOriginalSketch.vue'
import DetailsSpreadSketch from './DetailsSpreadSketch.vue'
import LayoutPreviewFrame from './LayoutPreviewFrame.vue'

const { layout } = defineProps<{ layout: BookDetailsLayout }>()
const { t } = useI18n()

const sketches = { original: DetailsOriginalSketch, spread: DetailsSpreadSketch, cinematic: DetailsCinematicSketch }
const label = computed(() => t('settings.appearance.layout.layoutPreview', { layout: t(`settings.appearance.layout.bookDetailsLayout.${layout}`) }))
</script>

<template>
  <div class="w-full overflow-hidden rounded-lg border border-border md:w-80" data-testid="book-details-layout-preview">
    <Transition
      mode="out-in"
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-100"
      leave-to-class="opacity-0"
    >
      <LayoutPreviewFrame :key="layout" :label="label" chrome="details" :folded="layout !== 'original'" :data-layout="layout">
        <component :is="sketches[layout]" />
      </LayoutPreviewFrame>
    </Transition>
  </div>
</template>
