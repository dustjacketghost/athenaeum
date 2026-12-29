<script setup lang="ts">
import { computed } from 'vue'
import EditToolbarSketch from './EditToolbarSketch.vue'

// `folded`: editing on the Details page folds the Edit Metadata tab into Details.
const { label, chrome, folded = false } = defineProps<{ label: string; chrome: 'details' | 'edit' | 'inline-edit'; folded?: boolean }>()

const tabs = computed(() => {
  const fold = folded || chrome === 'inline-edit'
  const widths = fold ? [18, 14, 26, 22, 14] : [18, 26, 14, 26, 22, 14]
  const active = chrome === 'edit' && !fold ? 1 : 0
  let x = 28
  return widths.map((width, i) => {
    const tab = { x, width, active: i === active }
    x += width + 9
    return tab
  })
})
</script>

<template>
  <svg viewBox="0 0 320 200" role="img" :aria-label="label" class="block h-auto w-full" data-testid="layout-preview">
    <rect width="320" height="200" class="fill-background" />
    <rect x="8" y="6" width="12" height="3" rx="1.5" class="fill-muted-foreground/40" />
    <template v-for="tab in tabs" :key="tab.x">
      <rect :x="tab.x" y="6" :width="tab.width" height="3" rx="1.5" :class="tab.active ? 'fill-foreground/80' : 'fill-muted-foreground/40'" />
      <rect v-if="tab.active" :x="tab.x - 2" y="12" :width="tab.width + 4" height="1.5" class="fill-primary" />
    </template>
    <line x1="0" x2="320" y1="14.5" y2="14.5" class="stroke-border" stroke-width="0.5" />
    <template v-if="chrome === 'inline-edit'">
      <EditToolbarSketch :y="19" editing-switch />
      <!-- The Details page sketches are drawn from y=22; squeeze them under the editing toolbar. -->
      <g transform="translate(0 32) scale(1 0.95) translate(0 -22)">
        <slot />
      </g>
    </template>
    <slot v-else />
  </svg>
</template>
