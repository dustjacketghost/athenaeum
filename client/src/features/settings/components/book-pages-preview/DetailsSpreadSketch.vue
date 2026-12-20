<script setup lang="ts">
import SketchEditUnderline from './SketchEditUnderline.vue'
import SketchLines from './SketchLines.vue'
import SketchLock from './SketchLock.vue'
import SketchStars from './SketchStars.vue'

const { editing = false } = defineProps<{ editing?: boolean }>()

const colophon = [
  { x: 22, y: 164, w: 38 },
  { x: 88, y: 164, w: 30 },
  { x: 22, y: 178, w: 26 },
  { x: 88, y: 178, w: 42 },
]
</script>

<template>
  <g>
    <rect x="8" y="22" width="304" height="172" rx="4" class="fill-card stroke-border" stroke-width="0.75" />
    <line x1="160" x2="160" y1="22" y2="194" class="stroke-border" stroke-width="0.75" />

    <rect x="88" y="36" width="22" height="66" rx="2" class="fill-muted-foreground/25" />
    <rect x="58" y="30" width="44" height="74" rx="2" class="fill-card" />
    <rect x="58" y="30" width="44" height="74" rx="2" class="fill-primary/70" />
    <SketchLines :x="64" :y="52" :widths="[28, 32, 22]" :step="6" :height="3.5" tone="fill-primary-foreground/70" />
    <rect x="22" y="110" width="124" height="9" rx="2" class="fill-primary" />
    <rect v-for="i in 5" :key="i" :x="22 + (i - 1) * 14" y="123" width="11" height="7" rx="1.5" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="22" y="135" width="124" height="14" rx="2.5" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="27" y="138" width="18" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
    <SketchStars :x="29" :y="144.5" />
    <line x1="22" x2="70" y1="158" y2="158" class="stroke-border" stroke-width="0.75" />
    <rect x="74" y="156.5" width="20" height="3" rx="1.5" class="fill-foreground/50" />
    <line x1="98" x2="146" y1="158" y2="158" class="stroke-border" stroke-width="0.75" />
    <g v-for="(field, i) in colophon" :key="i">
      <rect :x="field.x" :y="field.y" width="18" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
      <rect :x="field.x" :y="field.y + 4" :width="field.w" height="3" rx="1.5" class="fill-foreground/70" />
      <template v-if="editing">
        <SketchEditUnderline :x="field.x" :y="field.y + 10" :width="56" />
        <SketchLock :x="field.x + 52" :y="field.y - 1.5" />
      </template>
    </g>

    <rect x="172" y="32" width="54" height="2" rx="1" class="fill-primary" />
    <rect x="172" y="38" width="118" height="9" rx="1.5" class="fill-foreground/90" />
    <rect x="172" y="50" width="76" height="9" rx="1.5" class="fill-foreground/90" />
    <rect x="172" y="64" width="92" height="3" rx="1.5" class="fill-foreground/45" />
    <rect x="172" y="71" width="13" height="5" rx="1.5" class="fill-primary/80" />
    <rect x="187" y="71" width="11" height="5" rx="1.5" class="fill-warning/80" />
    <rect x="200" y="71" width="16" height="5" rx="1.5" class="fill-primary/40" />
    <SketchLines :x="172" :y="81" :widths="[120, 70]" :step="6" :height="3" tone="fill-foreground/55" />
    <line x1="172" x2="300" y1="98" y2="98" class="stroke-border" stroke-width="0.75" />
    <rect x="234" y="96" width="4" height="4" class="fill-primary" transform="rotate(45 236 98)" />
    <rect x="172" y="104" width="12" height="13" rx="1" class="fill-primary" />
    <SketchLines :x="188" :y="105" :widths="[112, 108, 112]" />
    <SketchLines :x="172" :y="121.5" :widths="[128, 124, 100]" />
    <rect x="172" y="143" width="14" height="2" rx="1" class="fill-muted-foreground/50" />
    <rect x="190" y="141" width="40" height="6" rx="3" class="fill-primary/40" />
    <rect x="234" y="141" width="26" height="6" rx="3" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="172" y="155" width="18" height="1.5" rx="0.75" class="fill-muted-foreground/50" />
    <rect x="172" y="160" width="22" height="11" rx="1.5" class="fill-foreground/90" />
    <rect x="198" y="168" width="28" height="2" rx="1" class="fill-muted-foreground/50" />
    <circle v-for="i in 5" :key="i" :cx="174 + (i - 1) * 12" cy="178" r="2" class="fill-warning/70" />

    <template v-if="editing">
      <SketchEditUnderline :x="172" :y="61.5" :width="124" />
      <SketchEditUnderline :x="172" :y="69.5" :width="124" />
      <SketchLock :x="300" :y="38" />
      <SketchLock :x="300" :y="62" />
      <rect x="168" y="101" width="136" height="38" rx="2" class="fill-none stroke-border" stroke-width="0.75" />
    </template>
  </g>
</template>
