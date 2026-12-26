<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  done: number
  total: number
  label: string
}>()

const percent = computed(() => (props.total > 0 ? Math.min(100, (props.done / props.total) * 100) : 0))
</script>

<template>
  <div
    class="overflow-hidden rounded-full bg-muted"
    role="progressbar"
    :aria-label="label"
    :aria-valuenow="done"
    aria-valuemin="0"
    :aria-valuemax="total"
  >
    <div
      class="filing-fill h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none"
      :style="{ width: `${percent}%` }"
    />
  </div>
</template>

<style scoped>
/* The ombre themes' second button hue, where there is one. */
.filing-fill {
  background-image: linear-gradient(90deg, var(--primary), var(--ct-primary-2, var(--primary)));
}
</style>
