<script setup lang="ts">
import { useId } from 'vue'
import SketchEditUnderline from './SketchEditUnderline.vue'
import SketchLines from './SketchLines.vue'
import SketchLock from './SketchLock.vue'
import SketchStars from './SketchStars.vue'

const { editing = false } = defineProps<{ editing?: boolean }>()

const backdropId = `cinematic-backdrop-${useId()}`
const colophon = [
  { x: 206, y: 130, w: 34 },
  { x: 260, y: 130, w: 28 },
  { x: 206, y: 143, w: 12 },
  { x: 260, y: 143, w: 8 },
  { x: 206, y: 156, w: 22 },
  { x: 260, y: 156, w: 40 },
]
</script>

<template>
  <g>
    <defs>
      <linearGradient :id="backdropId" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" style="stop-color: var(--primary); stop-opacity: 0.4" />
        <stop offset="1" style="stop-color: var(--card); stop-opacity: 0.9" />
      </linearGradient>
    </defs>
    <rect x="8" y="22" width="304" height="76" rx="4" :fill="`url(#${backdropId})`" class="stroke-border" stroke-width="0.75" />
    <rect x="48" y="34" width="16" height="56" rx="2" class="fill-muted-foreground/25" />
    <rect x="16" y="30" width="40" height="62" rx="2" class="fill-card" />
    <rect x="16" y="30" width="40" height="62" rx="2" class="fill-primary/75" />
    <SketchLines :x="21" :y="46" :widths="[26, 28, 20]" :step="5.5" :height="3" tone="fill-primary-foreground/70" />
    <rect x="72" y="30" width="48" height="2" rx="1" class="fill-primary" />
    <rect x="72" y="36" width="100" height="8" rx="1.5" class="fill-foreground/90" />
    <rect x="72" y="47" width="64" height="8" rx="1.5" class="fill-foreground/90" />
    <rect x="72" y="59" width="80" height="3" rx="1.5" class="fill-foreground/45" />
    <rect x="72" y="66" width="12" height="5" rx="1.5" class="fill-primary/80" />
    <rect x="86" y="66" width="10" height="5" rx="1.5" class="fill-warning/80" />
    <rect x="98" y="66" width="16" height="5" rx="1.5" class="fill-primary/40" />
    <rect x="72" y="75" width="96" height="2.5" rx="1.25" class="fill-foreground/50" />
    <rect x="72" y="82" width="44" height="9" rx="2" class="fill-primary" />
    <rect v-for="i in 3" :key="i" :x="120 + (i - 1) * 13" y="82" width="10" height="9" rx="2" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="238" y="30" width="66" height="40" rx="3" class="fill-card/80 stroke-border" stroke-width="0.75" />
    <rect x="244" y="35" width="28" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
    <rect x="244" y="40" width="20" height="10" rx="1.5" class="fill-foreground/90" />
    <rect x="244" y="54" width="26" height="2" rx="1" class="fill-muted-foreground/50" />
    <circle v-for="i in 5" :key="i" :cx="246 + (i - 1) * 10" cy="62" r="2" class="fill-warning/70" />

    <rect x="8" y="102" width="304" height="12" rx="3" class="fill-card/40 stroke-border" stroke-width="0.75" />
    <rect x="14" y="107" width="8" height="2" rx="1" class="fill-muted-foreground/50" />
    <SketchStars :x="30" :y="108" />
    <rect x="64" y="106.5" width="22" height="3" rx="1.5" class="fill-foreground/35" />
    <rect x="250" y="106.5" width="24" height="3" rx="1.5" class="fill-primary/70" />
    <rect x="278" y="106.5" width="28" height="3" rx="1.5" class="fill-primary/70" />

    <rect x="8" y="120" width="52" height="5" rx="1.5" class="fill-foreground/75" />
    <rect x="8" y="130" width="12" height="13" rx="1" class="fill-primary" />
    <SketchLines :x="24" :y="131" :widths="[172, 168, 172]" />
    <SketchLines :x="8" :y="147.5" :widths="[188, 184, 120]" />
    <rect x="8" y="167" width="14" height="2" rx="1" class="fill-muted-foreground/50" />
    <rect x="26" y="165" width="44" height="6" rx="3" class="fill-primary/40" />
    <rect x="74" y="165" width="28" height="6" rx="3" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="8" y="176" width="188" height="18" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <circle cx="20" cy="185" r="4.5" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="30" y="180.5" width="28" height="3" rx="1.5" class="fill-foreground/70" />
    <rect x="30" y="187" width="72" height="2" rx="1" class="fill-foreground/30" />

    <rect x="206" y="120" width="44" height="5" rx="1.5" class="fill-foreground/75" />
    <g v-for="(field, i) in colophon" :key="i">
      <rect :x="field.x" :y="field.y" width="18" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
      <rect :x="field.x" :y="field.y + 4" :width="field.w" height="3" rx="1.5" class="fill-foreground/70" />
      <template v-if="editing">
        <SketchEditUnderline :x="field.x" :y="field.y + 9.5" :width="46" />
        <SketchLock :x="field.x + 42" :y="field.y - 1.5" />
      </template>
    </g>
    <rect x="206" y="168" width="106" height="26" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <rect x="212" y="172" width="18" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
    <rect x="212" y="177" width="14" height="5" rx="1.5" class="fill-primary/80" />
    <rect x="212" y="185" width="14" height="5" rx="1.5" class="fill-warning/80" />
    <rect x="290" y="178.5" width="16" height="2" rx="1" class="fill-muted-foreground/45" />
    <rect x="294" y="186.5" width="12" height="2" rx="1" class="fill-muted-foreground/45" />

    <template v-if="editing">
      <SketchEditUnderline :x="72" :y="57" :width="140" />
      <SketchEditUnderline :x="72" :y="64.5" :width="140" />
      <SketchLock :x="216" :y="36" />
      <SketchLock :x="216" :y="58" />
      <rect x="4" y="127" width="196" height="35" rx="2" class="fill-none stroke-border" stroke-width="0.75" />
    </template>
  </g>
</template>
