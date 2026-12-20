<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BOOK_DETAILS_LAYOUTS, EDIT_METADATA_LAYOUTS } from '@bookorbit/types'
import { useDisplaySettings } from '@/composables/useDisplaySettings'

/** Fork. The Book Pages layouts (Settings > Display > Layout) as a quick switch in the Appearance menu. */
const props = defineProps<{ kind: 'bookDetailsLayout' | 'editMetadataLayout' }>()

const { t } = useI18n()
const { bookDetailsLayout, editMetadataLayout } = useDisplaySettings()

const options = computed<readonly string[]>(() => (props.kind === 'bookDetailsLayout' ? BOOK_DETAILS_LAYOUTS : EDIT_METADATA_LAYOUTS))
const current = computed<string>(() => (props.kind === 'bookDetailsLayout' ? bookDetailsLayout.value : editMetadataLayout.value))

function labelOf(id: string): string {
  return t(`settings.appearance.layout.${props.kind}.${id}`)
}

function select(id: string) {
  if (props.kind === 'bookDetailsLayout') bookDetailsLayout.value = id as (typeof BOOK_DETAILS_LAYOUTS)[number]
  else editMetadataLayout.value = id as (typeof EDIT_METADATA_LAYOUTS)[number]
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/50 p-1" role="group" :data-testid="`quick-${kind}`">
    <button
      v-for="id in options"
      :key="id"
      type="button"
      class="rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      :class="current === id ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
      :aria-pressed="current === id"
      :data-option="id"
      @click="select(id)"
    >
      {{ labelOf(id) }}
    </button>
  </div>
</template>
