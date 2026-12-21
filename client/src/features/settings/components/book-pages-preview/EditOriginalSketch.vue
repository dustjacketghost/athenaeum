<script setup lang="ts">
import EditCoverColumnSketch from './EditCoverColumnSketch.vue'
import EditToolbarSketch from './EditToolbarSketch.vue'
import SketchLines from './SketchLines.vue'
import SketchLock from './SketchLock.vue'

const { editingSwitch = false } = defineProps<{ editingSwitch?: boolean }>()

const identityFields = [
  { y: 45, h: 9, w: 60 },
  { y: 61, h: 9, w: 54 },
  { y: 77, h: 9, w: 0 },
  { y: 93, h: 9, w: 30 },
  { y: 109, h: 14, w: 0 },
  { y: 130, h: 9, w: 40 },
  { y: 146, h: 22, w: 0 },
  { y: 175, h: 9, w: 0 },
]
const catalogFields = [
  { y: 45, w: 10 },
  { y: 61, w: 22 },
  { y: 77, w: 0 },
  { y: 93, w: 28 },
  { y: 109, w: 16 },
  { y: 125, w: 0 },
  { y: 141, w: 0 },
  { y: 157, w: 34 },
  { y: 173, w: 0 },
]
</script>

<template>
  <g>
    <EditToolbarSketch :y="20" :editing-switch="editingSwitch" />
    <EditCoverColumnSketch />

    <rect x="66" y="34" width="108" height="162" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <rect x="72" y="38" width="24" height="2" rx="1" class="fill-muted-foreground/60" />
    <g v-for="(field, i) in identityFields" :key="i">
      <rect x="72" :y="field.y" width="18" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
      <rect x="72" :y="field.y + 3" width="96" :height="field.h" rx="2" class="fill-background/40 stroke-input" stroke-width="0.75" />
      <rect v-if="field.w" x="76" :y="field.y + 6.5" :width="field.w" height="2" rx="1" class="fill-foreground/55" />
      <template v-if="i === 6">
        <rect v-for="j in 3" :key="j" :x="76 + (j - 1) * 24" :y="field.y + 6" width="21" height="5" rx="1.5" class="fill-muted" />
        <rect v-for="j in 2" :key="`b${j}`" :x="76 + (j - 1) * 28" :y="field.y + 13" width="25" height="5" rx="1.5" class="fill-muted" />
      </template>
      <SketchLock :x="161" :y="field.y + 4" />
    </g>

    <rect x="180" y="34" width="60" height="162" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <rect x="186" y="38" width="22" height="2" rx="1" class="fill-muted-foreground/60" />
    <g v-for="(field, i) in catalogFields" :key="i">
      <rect x="186" :y="field.y" width="16" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
      <rect x="186" :y="field.y + 3" width="48" height="9" rx="2" class="fill-background/40 stroke-input" stroke-width="0.75" />
      <rect v-if="field.w" x="190" :y="field.y + 6.5" :width="field.w" height="2" rx="1" class="fill-foreground/55" />
      <SketchLock :x="227" :y="field.y + 4" />
    </g>

    <rect x="246" y="34" width="66" height="162" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <rect x="252" y="38" width="28" height="2" rx="1" class="fill-muted-foreground/60" />
    <rect v-for="i in 7" :key="i" :x="252 + (i - 1) * 8" y="45" width="4" height="4" rx="1" class="fill-muted-foreground/40" />
    <line x1="246" x2="312" y1="54" y2="54" class="stroke-border" stroke-width="0.75" />
    <SketchLines :x="252" :y="59" :widths="[54, 50, 54, 48, 52, 30, 0, 54, 50, 54, 46, 52, 54, 36]" />
  </g>
</template>
