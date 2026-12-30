<script setup lang="ts">
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookOpen, Headphones } from '@lucide/vue'
import type { NewReleaseItem } from '@bookorbit/types'
import { formatConjunctionList, formatDate } from '@/i18n/formatters'
import { parseReleaseDate } from '@/features/new-releases/composables/useNewReleases'
import { releaseDays } from '../lib/release-suggestion'
import { SHELF_DAY_KEY } from '../lib/shelf-day'

/**
 * Fork: which format comes out when. The shelf already names its day beside the cover, so that day's
 * chip holds icons alone; a format that comes out on another day gets a chip with its own date.
 */
const props = defineProps<{ release: NewReleaseItem }>()
const { t } = useI18n()
const shelfDay = inject(SHELF_DAY_KEY, null)

const chips = computed(() =>
  releaseDays(props.release).map(({ day, ebook, audiobook }, index) => {
    const date = formatDate(parseReleaseDate(day), { month: 'short', day: 'numeric' })
    const formats = [...(ebook ? [t('newReleases.request.ebook')] : []), ...(audiobook ? [t('newReleases.request.audiobook')] : [])]
    return {
      day,
      ebook,
      audiobook,
      date: (shelfDay ? day === shelfDay.value : index === 0) ? '' : date,
      label: `${formatConjunctionList(formats)}, ${date}`,
    }
  }),
)
</script>

<template>
  <!-- The two variables ask the fork's icons for their solid drawing, which reads better this small. -->
  <span
    v-for="chip in chips"
    :key="chip.day"
    class="flex items-center gap-1 rounded-md border border-border bg-background/95 px-1 py-1 text-[10px] leading-4 font-semibold whitespace-nowrap text-foreground shadow-sm backdrop-blur-sm [--icon-line:none] [--icon-solid:inline] sm:px-1.5 sm:text-[11px]"
    :title="chip.label"
    data-testid="discover-card-date"
  >
    <BookOpen v-if="chip.ebook" class="size-3.5 shrink-0" aria-hidden="true" />
    <Headphones v-if="chip.audiobook" class="size-3.5 shrink-0" aria-hidden="true" />
    <span class="sr-only">{{ chip.label }}</span>
    <span v-if="chip.date" aria-hidden="true">{{ chip.date }}</span>
  </span>
</template>
