<script setup lang="ts">
const { x, y, width } = defineProps<{ x: number; y: number; width: number }>()
</script>

<template>
  <line :x1="x" :x2="x + width" :y1="y" :y2="y" class="stroke-primary/60" stroke-width="0.7" stroke-dasharray="2 1.5" />
</template>
