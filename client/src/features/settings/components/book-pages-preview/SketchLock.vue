<script setup lang="ts">
const { x, y } = defineProps<{ x: number; y: number }>()
</script>

<template>
  <g>
    <path :d="`M${x + 0.9} ${y + 2} v-0.7 a1.1 1.1 0 0 1 2.2 0 v0.7`" class="fill-none stroke-muted-foreground/70" stroke-width="0.7" />
    <rect :x="x" :y="y + 1.8" width="4" height="3" rx="0.6" class="fill-muted-foreground/70" />
  </g>
</template>
