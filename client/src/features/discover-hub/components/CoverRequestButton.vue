<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookPlus, LoaderCircle } from '@lucide/vue'
import type { DiscoverSuggestion } from '@bookorbit/types'
import { useCanRequestFromDiscovery } from '@/features/discover/composables/useDiscoveryRequests'
import { useDiscoverRequest } from '../composables/useDiscoverRequest'

/**
 * Fork: asks for the book right from its cover. `stacked` puts it under the hide button, for covers
 * whose bottom edge already holds something. Emits `choose` when the card has to ask something first.
 */
const props = defineProps<{ item: DiscoverSuggestion; aspect: string; stacked?: boolean }>()
const emit = defineEmits<{ choose: [] }>()
const { t } = useI18n()
const canRequest = useCanRequestFromDiscovery()
const { sending, request } = useDiscoverRequest()
const busy = computed(() => sending.has(props.item.workKey))
const label = computed(() => t('newReleases.request.named', { title: props.item.title }))

async function send() {
  if ((await request(props.item)) === 'choose') emit('choose')
}
</script>

<template>
  <span v-if="canRequest" class="pointer-events-none absolute inset-x-0 top-0 z-30 block" :class="aspect">
    <button
      type="button"
      class="pointer-events-auto absolute end-1.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-fine:size-8 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100 motion-safe:transition motion-safe:group-hover/card:-translate-y-1 motion-safe:group-focus-within/card:-translate-y-1"
      :class="[stacked ? 'top-12 pointer-fine:top-11' : 'bottom-1.5', busy && 'opacity-100!']"
      :title="t('bookRequests.search.request')"
      :aria-label="label"
      :disabled="busy"
      data-testid="discover-card-request"
      @click="send"
    >
      <LoaderCircle v-if="busy" class="size-4 motion-safe:animate-spin" aria-hidden="true" />
      <BookPlus v-else class="size-4" aria-hidden="true" />
    </button>
  </span>
</template>
