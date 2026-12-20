<script setup lang="ts">
const {
  x,
  y,
  widths,
  step = 5.5,
  height = 2.5,
  tone = 'fill-foreground/35',
} = defineProps<{
  x: number
  y: number
  widths: number[]
  step?: number
  height?: number
  tone?: string
}>()
</script>

<template>
  <g>
    <rect v-for="(w, i) in widths" :key="i" :x="x" :y="y + i * step" :width="w" :height="height" :rx="height / 2" :class="tone" />
  </g>
</template>
