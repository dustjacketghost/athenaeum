<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BookDetailsLayout, EditMetadataLayout } from '@/composables/useDisplaySettings'
import DetailsCinematicSketch from './DetailsCinematicSketch.vue'
import DetailsOriginalSketch from './DetailsOriginalSketch.vue'
import DetailsSpreadSketch from './DetailsSpreadSketch.vue'
import EditOriginalSketch from './EditOriginalSketch.vue'
import EditSheetSketch from './EditSheetSketch.vue'
import LayoutPreviewFrame from './LayoutPreviewFrame.vue'

const { layout, detailsLayout } = defineProps<{ layout: EditMetadataLayout; detailsLayout: BookDetailsLayout }>()
const { t } = useI18n()

const detailsSketches = { original: DetailsOriginalSketch, spread: DetailsSpreadSketch, cinematic: DetailsCinematicSketch }
const sketch = computed(() => {
  if (layout === 'original') return EditOriginalSketch
  if (layout === 'sheet') return EditSheetSketch
  return detailsSketches[detailsLayout]
})
// Book spread and Cinematic keep their Editing switch above every Edit Metadata layout.
const editingSwitch = computed(() => detailsLayout !== 'original')
const previewKey = computed(() => (layout === 'details' ? `details-${detailsLayout}` : layout))
const label = computed(() => t('settings.appearance.layout.layoutPreview', { layout: t(`settings.appearance.layout.editMetadataLayout.${layout}`) }))
</script>

<template>
  <div class="w-full overflow-hidden rounded-lg border border-border md:w-80" data-testid="edit-metadata-layout-preview">
    <Transition
      mode="out-in"
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-100"
      leave-to-class="opacity-0"
    >
      <LayoutPreviewFrame
        :key="`${previewKey}-${editingSwitch}`"
        :label="label"
        :chrome="layout === 'details' ? 'inline-edit' : 'edit'"
        :data-layout="previewKey"
      >
        <component :is="sketch" v-if="layout === 'details'" editing />
        <component :is="sketch" v-else :editing-switch="editingSwitch" />
      </LayoutPreviewFrame>
    </Transition>
  </div>
</template>
