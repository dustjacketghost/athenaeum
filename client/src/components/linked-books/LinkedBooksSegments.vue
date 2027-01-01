<script setup lang="ts" generic="Value extends string">
import { segmentItem, segmentTrack } from '@/components/browse-header/browse-header'
import { formatNumber } from '@/i18n/formatters'

defineProps<{
  label: string
  value: Value
  options: ReadonlyArray<{ value: Value; label: string; count: number | null }>
}>()

const emit = defineEmits<{ 'update:value': [value: Value] }>()

function handleSelect(value: Value) {
  emit('update:value', value)
}
</script>

<template>
  <div :class="segmentTrack" class="w-fit max-w-full overflow-x-auto scrollbar-none" role="tablist" :aria-label="label">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      role="tab"
      :class="segmentItem"
      class="max-sm:px-1.5"
      :aria-selected="value === option.value"
      @click="handleSelect(option.value)"
    >
      {{ option.label }}
      <span
        v-if="option.count !== null"
        class="text-[11.5px] tabular-nums"
        :class="value === option.value ? 'text-primary' : 'text-muted-foreground'"
        >{{ formatNumber(option.count) }}</span
      >
    </button>
  </div>
</template>
