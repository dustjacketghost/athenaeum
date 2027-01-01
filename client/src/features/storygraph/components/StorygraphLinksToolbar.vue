<script setup lang="ts">
import { computed } from 'vue'
import { Search } from '@lucide/vue'
import type { StorygraphLinkView } from '@bookorbit/types'
import { segmentItem, segmentTrack } from '@/components/browse-header/browse-header'
import { formatNumber } from '@/i18n/formatters'

const props = defineProps<{
  view: StorygraphLinkView
  search: string
  counts: Record<StorygraphLinkView, number> | null
}>()

const emit = defineEmits<{ 'update:view': [view: StorygraphLinkView]; 'update:search': [search: string] }>()

const TABS: Array<{ value: StorygraphLinkView; label: string }> = [
  { value: 'review', label: 'Needs a look' },
  { value: 'linked', label: 'Linked' },
]

const searchable = computed(() => Boolean(props.search || props.counts?.review || props.counts?.linked))

function handleSelect(view: StorygraphLinkView) {
  emit('update:view', view)
}

function handleSearch(event: Event) {
  emit('update:search', (event.target as HTMLInputElement).value)
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="font-medium text-sm">StoryGraph links</p>
      <div :class="segmentTrack" role="tablist" aria-label="StoryGraph links">
        <button
          v-for="tab in TABS"
          :key="tab.value"
          type="button"
          role="tab"
          :class="segmentItem"
          :aria-selected="view === tab.value"
          @click="handleSelect(tab.value)"
        >
          {{ tab.label }}
          <span v-if="counts" class="text-[11.5px] tabular-nums" :class="view === tab.value ? 'text-primary' : 'text-muted-foreground'">{{
            formatNumber(counts[tab.value])
          }}</span>
        </button>
      </div>
    </div>
    <div v-if="searchable" class="relative">
      <Search class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        :value="search"
        type="search"
        placeholder="Search books"
        aria-label="Search books"
        class="w-full rounded-md border border-border bg-background py-1.5 pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/50"
        @input="handleSearch"
      />
    </div>
  </div>
</template>
