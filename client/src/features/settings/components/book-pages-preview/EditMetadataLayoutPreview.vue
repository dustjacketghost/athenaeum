<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BookDetailsLayout, EditMetadataLayout } from '@/composables/useDisplaySettings'
import DetailsCinematicSketch from './DetailsCinematicSketch.vue'
import DetailsSpreadSketch from './DetailsSpreadSketch.vue'
import EditOriginalSketch from './EditOriginalSketch.vue'
import EditSheetSketch from './EditSheetSketch.vue'
import LayoutPreviewFrame from './LayoutPreviewFrame.vue'

const { layout, detailsLayout } = defineProps<{ layout: EditMetadataLayout; detailsLayout: BookDetailsLayout }>()
const { t } = useI18n()

// "On the Details page" only works with Book spread or Cinematic; with Original the editor falls back to the
// property sheet, so the preview shows the spread dimmed until a supported details layout is picked.
const needsAltDetails = computed(() => layout === 'details' && detailsLayout === 'original')
const sketch = computed(() => {
  if (layout === 'original') return EditOriginalSketch
  if (layout === 'sheet') return EditSheetSketch
  return detailsLayout === 'cinematic' ? DetailsCinematicSketch : DetailsSpreadSketch
})
const folded = computed(() => detailsLayout !== 'original')
const previewKey = computed(() => (layout === 'details' ? `details-${detailsLayout}` : layout))
const label = computed(() => t('settings.appearance.layout.layoutPreview', { layout: t(`settings.appearance.layout.editMetadataLayout.${layout}`) }))
</script>

<template>
  <div class="relative w-full overflow-hidden rounded-lg border border-border md:w-80" data-testid="edit-metadata-layout-preview">
    <Transition
      mode="out-in"
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-100"
      leave-to-class="opacity-0"
    >
      <LayoutPreviewFrame
        :key="`${previewKey}-${folded}`"
        :label="label"
        :chrome="layout === 'details' ? 'inline-edit' : 'edit'"
        :folded="folded"
        :data-layout="previewKey"
        :class="{ 'opacity-35': needsAltDetails }"
      >
        <component :is="sketch" v-if="layout === 'details'" editing />
        <component :is="sketch" v-else :editing-switch="folded" />
      </LayoutPreviewFrame>
    </Transition>
    <p
      v-if="needsAltDetails"
      class="absolute inset-x-0 top-1/2 mx-auto w-fit -translate-y-1/2 rounded-full border border-border bg-background/90 px-2.5 py-1 text-[11px] font-medium text-foreground shadow-xs"
      data-testid="edit-metadata-layout-preview-note"
    >
      {{ t('settings.appearance.layout.editMetadataLayout.needsAltDetails') }}
    </p>
  </div>
</template>
