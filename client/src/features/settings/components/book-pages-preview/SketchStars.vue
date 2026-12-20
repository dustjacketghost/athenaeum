<script setup lang="ts">
const { x, y } = defineProps<{ x: number; y: number }>()
</script>

<template>
  <g>
    <circle v-for="i in 5" :key="i" :cx="x + (i - 1) * 6" :cy="y" r="1.7" class="fill-none stroke-primary" stroke-width="0.8" />
  </g>
</template>
