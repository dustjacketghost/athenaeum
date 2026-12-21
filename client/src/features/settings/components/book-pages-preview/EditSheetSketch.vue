<script setup lang="ts">
import EditCoverColumnSketch from './EditCoverColumnSketch.vue'
import EditToolbarSketch from './EditToolbarSketch.vue'
import SketchLines from './SketchLines.vue'
import SketchLock from './SketchLock.vue'

const { editingSwitch = false } = defineProps<{ editingSwitch?: boolean }>()

type Row =
  | { kind: 'section'; y: number; w: number }
  | { kind: 'row'; y: number; label: number; value: number; tone?: string; chips?: number[]; chipStyle?: 'plain' | 'colored' | 'checkbox' }

const rows: Row[] = [
  { kind: 'section', y: 57, w: 14 },
  { kind: 'row', y: 63, label: 22, value: 52 },
  { kind: 'row', y: 73, label: 20, value: 0, chips: [28], chipStyle: 'plain' },
  { kind: 'row', y: 83, label: 26, value: 46, tone: 'fill-muted-foreground/40' },
  { kind: 'row', y: 93, label: 16, value: 0, chips: [56], chipStyle: 'plain' },
  { kind: 'row', y: 103, label: 24, value: 40 },
  { kind: 'row', y: 113, label: 26, value: 58, tone: 'fill-muted-foreground/40' },
  { kind: 'row', y: 123, label: 22, value: 8 },
  { kind: 'section', y: 135, w: 26 },
  { kind: 'row', y: 141, label: 22, value: 0, chips: [18, 18, 16, 12], chipStyle: 'colored' },
  { kind: 'row', y: 151, label: 18, value: 0, chips: [5], chipStyle: 'checkbox' },
  { kind: 'row', y: 161, label: 18, value: 0, chips: [20, 18, 16], chipStyle: 'plain' },
  { kind: 'row', y: 171, label: 12, value: 0, chips: [22, 18, 20], chipStyle: 'plain' },
  { kind: 'section', y: 183, w: 24 },
  { kind: 'row', y: 189, label: 28, value: 30 },
]
const chipTones = ['fill-warning/50', 'fill-primary/45', 'fill-primary/30', 'fill-info/45']

function chipX(chips: number[], index: number) {
  return 110 + chips.slice(0, index).reduce((sum, w) => sum + w + 3, 0)
}

function chipClass(style: 'plain' | 'colored' | 'checkbox' | undefined, index: number) {
  if (style === 'checkbox') return 'fill-none stroke-border'
  if (style === 'colored') return chipTones[index % chipTones.length]
  return 'fill-muted'
}
</script>

<template>
  <g>
    <EditToolbarSketch :y="20" :editing-switch="editingSwitch" />
    <EditCoverColumnSketch />

    <rect x="66" y="34" width="154" height="162" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <rect x="72" y="41" width="96" height="6" rx="1.5" class="fill-foreground/70" />
    <rect x="205" y="39.5" width="9" height="9" rx="2" class="fill-primary/25" />
    <SketchLock :x="207.5" :y="40.5" />
    <line x1="72" x2="214" y1="52" y2="52" class="stroke-border" stroke-width="0.75" />
    <template v-for="(row, i) in rows" :key="i">
      <rect v-if="row.kind === 'section'" x="72" :y="row.y" :width="row.w" height="2" rx="1" class="fill-primary" />
      <g v-else>
        <rect x="72" :y="row.y" :width="row.label" height="2.5" rx="1.25" class="fill-muted-foreground/60" />
        <rect v-if="row.value" x="110" :y="row.y" :width="row.value" height="2.5" rx="1.25" :class="row.tone ?? 'fill-foreground/60'" />
        <rect
          v-for="(w, j) in row.chips ?? []"
          :key="j"
          :x="chipX(row.chips ?? [], j)"
          :y="row.y - 1.5"
          :width="w"
          height="5"
          rx="1.5"
          :class="chipClass(row.chipStyle, j)"
          stroke-width="0.75"
        />
        <SketchLock :x="209" :y="row.y - 2" />
        <line x1="72" x2="214" :y1="row.y + 6" :y2="row.y + 6" class="stroke-border/60" stroke-width="0.5" />
      </g>
    </template>

    <rect x="226" y="34" width="86" height="96" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <rect x="232" y="40" width="30" height="2" rx="1" class="fill-primary" />
    <SketchLock :x="302" :y="38" />
    <rect v-for="i in 8" :key="i" :x="232 + (i - 1) * 9" y="48" width="4.5" height="4.5" rx="1" class="fill-muted-foreground/40" />
    <line x1="226" x2="312" y1="57" y2="57" class="stroke-border" stroke-width="0.75" />
    <SketchLines :x="232" :y="62" :widths="[74, 70, 74, 40, 0, 74, 72, 74, 66, 74, 50]" :step="5.8" />

    <rect x="226" y="134" width="86" height="62" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <rect x="232" y="140" width="34" height="2" rx="1" class="fill-primary" />
    <g v-for="(w, i) in [36, 26, 0, 0]" :key="i">
      <rect x="232" :y="149 + i * 11" width="22" height="2.5" rx="1.25" class="fill-muted-foreground/60" />
      <rect v-if="w" x="262" :y="149 + i * 11" :width="w" height="2.5" rx="1.25" class="fill-foreground/60" />
      <SketchLock :x="302" :y="147 + i * 11" />
    </g>
  </g>
</template>
