<script setup lang="ts">
import { computed } from 'vue'

/** Fork: "Wayward Children #12" on one line. A long name is cut short; its number always shows. */
const props = defineProps<{ name: string; index?: string | number | null }>()
const number = computed(() => (props.index === undefined || props.index === null || props.index === '' ? '' : ` #${props.index}`))
</script>

<template>
  <span class="flex min-w-0" :title="name + number">
    <span class="truncate">{{ name }}</span>
    <span v-if="number" class="shrink-0 whitespace-pre">{{ number }}</span>
  </span>
</template>
