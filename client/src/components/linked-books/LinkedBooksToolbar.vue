<script setup lang="ts" generic="View extends string">
import { computed } from 'vue'
import { Search } from '@lucide/vue'
import LinkedBooksSegments from './LinkedBooksSegments.vue'

const props = defineProps<{
  /** The site's name. Shown only when `showSite` is on; always read out by screen readers. */
  site: string
  showSite?: boolean
  tabs: ReadonlyArray<{ value: View; label: string }>
  view: View
  search: string
  /** Something in the `filter` slot narrows the list, so the slot has to stay to undo it. */
  filtered?: boolean
  counts: Record<View, number> | null
}>()

const emit = defineEmits<{ 'update:view': [view: View]; 'update:search': [search: string] }>()

const options = computed(() => props.tabs.map((tab) => ({ ...tab, count: props.counts?.[tab.value] ?? null })))
const searchable = computed(() => Boolean(props.search || props.filtered || options.value.some((option) => option.count)))

function handleView(view: View) {
  emit('update:view', view)
}

function handleSearch(event: Event) {
  emit('update:search', (event.target as HTMLInputElement).value)
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p v-if="showSite" class="font-medium text-sm">{{ site }}</p>
      <LinkedBooksSegments :label="`${site} links`" :value="view" :options="options" @update:value="handleView" />
    </div>
    <div v-if="searchable" class="flex flex-wrap items-center gap-2">
      <div class="relative min-w-28 flex-1">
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
      <slot name="filter" />
    </div>
  </div>
</template>
