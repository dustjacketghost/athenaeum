<script setup lang="ts">
import SketchEditUnderline from './SketchEditUnderline.vue'
import SketchLines from './SketchLines.vue'
import SketchLock from './SketchLock.vue'
import SketchStars from './SketchStars.vue'

const { editing = false } = defineProps<{ editing?: boolean }>()

const genrePills = [
  { x: 116, y: 69, w: 16 },
  { x: 135, y: 69, w: 24 },
  { x: 162, y: 69, w: 28 },
  { x: 116, y: 76, w: 22 },
  { x: 141, y: 76, w: 28 },
  { x: 172, y: 76, w: 18 },
  { x: 116, y: 83, w: 20 },
  { x: 139, y: 83, w: 14 },
]
const detailRows = [26, 18, 8, 6, 12, 22, 30, 14]
</script>

<template>
  <g>
    <rect x="56" y="32" width="20" height="72" rx="2" class="fill-muted-foreground/25" />
    <rect x="10" y="24" width="54" height="86" rx="2" class="fill-card" />
    <rect x="10" y="24" width="54" height="86" rx="2" class="fill-primary/70" />
    <SketchLines :x="16" :y="52" :widths="[32, 36, 28]" :step="6" :height="3.5" tone="fill-primary-foreground/70" />
    <rect x="10" y="116" width="46" height="10" rx="2" class="fill-primary" />
    <rect x="59" y="116" width="17" height="10" rx="2" class="fill-none stroke-border" stroke-width="0.75" />
    <rect v-for="i in 4" :key="i" :x="10 + (i - 1) * 17" y="130" width="14" height="8" rx="2" class="fill-none stroke-border" stroke-width="0.75" />

    <rect x="84" y="24" width="108" height="7" rx="1.5" class="fill-foreground/85" />
    <rect x="84" y="35" width="82" height="3" rx="1.5" class="fill-foreground/40" />
    <SketchStars :x="86" :y="45" />
    <rect x="118" y="43.5" width="20" height="3" rx="1.5" class="fill-foreground/25" />
    <rect x="84" y="51" width="14" height="5" rx="1.5" class="fill-primary/80" />
    <rect x="100" y="51" width="12" height="5" rx="1.5" class="fill-warning/80" />

    <rect x="84" y="61" width="142" height="30" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <rect x="90" y="66" width="22" height="2" rx="1" class="fill-muted-foreground/50" />
    <rect
      v-for="(pill, i) in genrePills"
      :key="i"
      :x="pill.x"
      :y="pill.y"
      :width="pill.w"
      height="5"
      rx="2"
      :class="i % 2 ? 'fill-warning/50' : 'fill-primary/50'"
    />

    <rect x="84" y="95" width="142" height="40" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <rect x="90" y="100" width="20" height="2" rx="1" class="fill-muted-foreground/50" />
    <SketchLines :x="90" :y="106" :widths="[128, 124, 130, 92]" />
    <rect x="90" y="129" width="40" height="2" rx="1" class="fill-muted-foreground/40" />

    <rect x="84" y="139" width="142" height="24" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <circle cx="96" cy="151" r="5" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="106" y="146" width="30" height="3" rx="1.5" class="fill-foreground/70" />
    <rect x="106" y="153" width="72" height="2" rx="1" class="fill-foreground/30" />

    <rect x="232" y="24" width="80" height="86" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <rect x="238" y="30" width="20" height="2" rx="1" class="fill-muted-foreground/50" />
    <g v-for="(w, i) in detailRows" :key="i">
      <rect x="238" :y="39 + i * 8.6" width="18" height="2" rx="1" class="fill-muted-foreground/45" />
      <rect :x="(editing ? 300 : 306) - w" :y="38.8 + i * 8.6" :width="w" height="2.5" rx="1.25" class="fill-foreground/60" />
      <template v-if="editing">
        <SketchEditUnderline :x="262" :y="43.5 + i * 8.6" :width="38" />
        <SketchLock :x="303" :y="37.4 + i * 8.6" />
      </template>
    </g>

    <rect x="232" y="114" width="80" height="30" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <rect x="238" y="119" width="18" height="2" rx="1" class="fill-muted-foreground/50" />
    <rect x="238" y="125" width="14" height="5" rx="1.5" class="fill-primary/80" />
    <rect x="238" y="133" width="14" height="5" rx="1.5" class="fill-warning/80" />
    <rect x="290" y="126.5" width="16" height="2" rx="1" class="fill-muted-foreground/45" />
    <rect x="294" y="134.5" width="12" height="2" rx="1" class="fill-muted-foreground/45" />

    <template v-if="editing">
      <SketchEditUnderline :x="84" :y="33" :width="134" />
      <SketchEditUnderline :x="84" :y="40.5" :width="134" />
      <SketchLock :x="222" :y="26" />
      <SketchLock :x="222" :y="35" />
      <SketchLock :x="218" :y="98" />
      <rect x="88" y="104" width="134" height="22" rx="2" class="fill-none stroke-border" stroke-width="0.75" />
    </template>

    <rect x="232" y="148" width="80" height="16" rx="3" class="fill-card stroke-border" stroke-width="0.75" />
    <rect x="238" y="152" width="8" height="8" rx="2" class="fill-primary/25" />
    <SketchLines :x="250" :y="152.5" :widths="[24, 40]" :step="4" :height="2" />
  </g>
</template>
