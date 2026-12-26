<script setup lang="ts">
import { computed } from 'vue'
import type { BookDockStatistics } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'
import { formatBytes } from '@/lib/formatting'

const props = defineProps<{
  formats: BookDockStatistics['byFormat']
  active: string[]
}>()

const emit = defineEmits<{ toggle: [string] }>()

/** A picked type stays on show when the dock has none left, so it can still be turned off. */
const chips = computed(() => [
  ...props.formats,
  ...props.active.filter((format) => !props.formats.some((entry) => entry.format === format)).map((format) => ({ format, count: 0, sizeBytes: 0 })),
])

function isActive(format: string): boolean {
  return props.active.includes(format)
}

function toggle(format: string) {
  emit('toggle', format)
}
</script>

<template>
  <button
    v-for="chip in chips"
    :key="chip.format"
    type="button"
    :data-testid="`book-dock-format-${chip.format}`"
    :aria-pressed="isActive(chip.format)"
    class="inline-flex h-6 items-center gap-1 rounded-full px-2.5 tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    :class="isActive(chip.format) ? 'bg-primary text-primary-foreground' : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'"
    @click="toggle(chip.format)"
  >
    <span class="font-medium uppercase" :class="isActive(chip.format) ? '' : 'text-foreground'">{{ chip.format }}</span>
    {{ formatNumber(chip.count) }}<template v-if="chip.sizeBytes > 0"> &middot; {{ formatBytes(chip.sizeBytes) }}</template>
  </button>
</template>
