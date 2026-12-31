<script setup lang="ts">
import { computed, provide } from 'vue'
import type { DiscoverSuggestion, NewReleaseItem } from '@bookorbit/types'
import DiscoveryGrid from '@/features/discover/components/DiscoveryGrid.vue'
import { useDiscoverCover } from '../composables/useDiscoverCover'
import { asReleaseSuggestion } from '../lib/release-suggestion'
import { SHELF_DAY_KEY } from '../lib/shelf-day'
import ReleaseList from './ReleaseList.vue'

/** Fork: the books of the day picked in the Coming soon calendar. */
const props = defineProps<{ day: string; items: NewReleaseItem[]; list: boolean }>()
const emit = defineEmits<{ select: [item: DiscoverSuggestion]; dismiss: [item: DiscoverSuggestion] }>()
provide(
  SHELF_DAY_KEY,
  computed(() => props.day),
)
const { styled } = useDiscoverCover()
const books = computed(() => props.items.map((release) => asReleaseSuggestion(release, styled.value)))

function select(item: DiscoverSuggestion) {
  emit('select', item)
}
function dismiss(item: DiscoverSuggestion) {
  emit('dismiss', item)
}
</script>

<template>
  <ReleaseList v-if="list" :items="books" @select="select" @dismiss="dismiss" />
  <DiscoveryGrid v-else :items="books" @select="select" @dismiss="dismiss" />
</template>
