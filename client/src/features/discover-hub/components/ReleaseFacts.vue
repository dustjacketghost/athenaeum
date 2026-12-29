<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { BookOpen, Headphones } from '@lucide/vue'
import type { NewReleaseItem } from '@bookorbit/types'
import { formatDate } from '@/i18n/formatters'
import { parseReleaseDate } from '@/features/new-releases/composables/useNewReleases'

/** Fork: the day each format comes out, among the facts at the top of a book's card. */
defineProps<{ release: NewReleaseItem }>()
const { t } = useI18n()

function dayLabel(day: string) {
  return formatDate(parseReleaseDate(day), { month: 'short', day: 'numeric' })
}
</script>

<template>
  <li v-if="release.ebookDate" class="flex min-w-0 flex-col items-center gap-0.5 px-1 py-2.5" data-testid="release-fact">
    <span class="flex items-center gap-1.5 text-base font-semibold">
      <BookOpen class="size-4 text-muted-foreground" aria-hidden="true" />{{ dayLabel(release.ebookDate) }}
    </span>
    <span class="text-xs text-muted-foreground">{{ t('newReleases.request.ebook') }}</span>
  </li>
  <li v-if="release.audiobookDate" class="flex min-w-0 flex-col items-center gap-0.5 px-1 py-2.5" data-testid="release-fact">
    <span class="flex items-center gap-1.5 text-base font-semibold">
      <Headphones class="size-4 text-muted-foreground" aria-hidden="true" />{{ dayLabel(release.audiobookDate) }}
    </span>
    <span class="text-xs text-muted-foreground">{{ t('newReleases.request.audiobook') }}</span>
  </li>
</template>
