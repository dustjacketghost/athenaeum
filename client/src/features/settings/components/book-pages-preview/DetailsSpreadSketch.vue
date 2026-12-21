<script setup lang="ts">
import SketchEditUnderline from './SketchEditUnderline.vue'
import SketchLines from './SketchLines.vue'
import SketchLock from './SketchLock.vue'
import SketchStars from './SketchStars.vue'

const { editing = false } = defineProps<{ editing?: boolean }>()

const editionFacts = [
  { x: 106, y: 116, w: 38 },
  { x: 172, y: 116, w: 30 },
  { x: 238, y: 116, w: 44 },
  { x: 106, y: 130, w: 26 },
  { x: 172, y: 130, w: 42 },
  { x: 238, y: 130, w: 34 },
]
</script>

<template>
  <g>
    <rect x="8" y="22" width="304" height="172" rx="4" class="fill-card stroke-border" stroke-width="0.75" />
    <path d="M12 22 h80 v172 h-80 a4 4 0 0 1 -4 -4 v-164 a4 4 0 0 1 4 -4 z" class="fill-background/35" />
    <line x1="92" x2="92" y1="22" y2="194" class="stroke-border" stroke-width="0.75" />

    <rect x="50" y="34" width="16" height="46" rx="1.5" class="fill-muted-foreground/25" />
    <rect x="30" y="30" width="30" height="54" rx="1.5" class="fill-card" />
    <rect x="30" y="30" width="30" height="54" rx="1.5" class="fill-primary/70" />
    <SketchLines :x="34" :y="46" :widths="[20, 22, 14]" :step="5" :height="2.5" tone="fill-primary-foreground/70" />
    <rect x="16" y="92" width="68" height="8" rx="2" class="fill-primary" />
    <rect
      v-for="i in 5"
      :key="i"
      :x="16 + (i - 1) * 14.5"
      y="104"
      width="10"
      height="7"
      rx="1.5"
      class="fill-none stroke-border"
      stroke-width="0.75"
    />
    <line x1="16" x2="84" y1="119" y2="119" class="stroke-border" stroke-width="0.75" />
    <rect x="16" y="124" width="22" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
    <SketchStars :x="18" :y="132" />
    <rect x="50" y="129.5" width="22" height="5" rx="2.5" class="fill-primary/40" />
    <rect x="16" y="146" width="68" height="24" rx="2.5" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="21" y="151" width="20" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
    <SketchLines :x="21" :y="156" :widths="[46, 38]" :step="5" />

    <rect x="106" y="32" width="44" height="2" rx="1" class="fill-primary" />
    <rect x="106" y="38" width="150" height="10" rx="1.5" class="fill-foreground/90" />
    <rect x="106" y="53" width="92" height="3" rx="1.5" class="fill-foreground/45" />
    <rect x="106" y="60" width="13" height="5" rx="1.5" class="fill-primary/80" />
    <rect x="121" y="60" width="11" height="5" rx="1.5" class="fill-warning/80" />
    <rect x="134" y="60" width="16" height="5" rx="1.5" class="fill-primary/40" />
    <rect x="106" y="73" width="30" height="3" rx="1.5" class="fill-foreground/70" />
    <SketchLines :x="106" :y="80" :widths="[196, 190, 148]" :step="5" />
    <rect x="106" y="106" width="36" height="3" rx="1.5" class="fill-foreground/70" />
    <g v-for="(fact, i) in editionFacts" :key="i">
      <rect :x="fact.x" :y="fact.y" width="18" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
      <rect :x="fact.x" :y="fact.y + 4" :width="fact.w" height="3" rx="1.5" class="fill-foreground/70" />
      <template v-if="editing">
        <SketchEditUnderline :x="fact.x" :y="fact.y + 10" :width="56" />
        <SketchLock :x="fact.x + 52" :y="fact.y - 1.5" />
      </template>
    </g>
    <line x1="106" x2="302" y1="148" y2="148" class="stroke-border" stroke-width="0.75" />
    <rect x="106" y="155" width="22" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
    <rect x="106" y="161" width="40" height="6" rx="3" class="fill-primary/40" />
    <rect x="150" y="161" width="26" height="6" rx="3" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="210" y="155" width="18" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
    <rect x="210" y="160" width="20" height="11" rx="1.5" class="fill-foreground/90" />
    <rect x="234" y="168" width="28" height="2" rx="1" class="fill-muted-foreground/50" />
    <circle v-for="i in 5" :key="i" :cx="212 + (i - 1) * 12" cy="178" r="2" class="fill-warning/70" />

    <template v-if="editing">
      <SketchEditUnderline :x="106" :y="50.5" :width="186" />
      <SketchEditUnderline :x="106" :y="58" :width="186" />
      <SketchLock :x="298" :y="38" />
      <SketchLock :x="298" :y="51" />
      <rect x="102" y="77" width="204" height="22" rx="2" class="fill-none stroke-border" stroke-width="0.75" />
    </template>
  </g>
</template>
