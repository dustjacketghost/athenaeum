<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Download, ExternalLink, Loader2 } from '@lucide/vue'
import type { StoryGuideHubLookup, StoryGuideHubMatch } from '@bookorbit/types'

import { Button } from '@/components/ui/button'

defineProps<{
  lookup: StoryGuideHubLookup | null
  checking: boolean
  /** The book's Import is open to this person, so a downloaded file can go straight in. */
  canImport: boolean
}>()

const emit = defineEmits<{ import: [] }>()

const { t } = useI18n()

function byline(match: StoryGuideHubMatch): string {
  return [match.authors.join(', '), match.series].filter(Boolean).join(' · ')
}

function stats(match: StoryGuideHubMatch): string {
  const parts = [t('book.storyGuideHub.coverage', { percent: match.coverage })]
  parts.push(match.confirmations > 0 ? t('book.storyGuideHub.confirmed', { count: match.confirmations }) : t('book.storyGuideHub.untested'))
  if (match.guides > 1) parts.push(t('book.storyGuideHub.guides', { count: match.guides }))
  return parts.join(' · ')
}

function handleImport() {
  emit('import')
}
</script>

<template>
  <div class="mt-4" aria-live="polite" data-testid="story-guide-hub">
    <p v-if="checking" class="flex items-center gap-2 text-sm text-muted-foreground" data-testid="story-guide-hub-checking">
      <Loader2 class="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      {{ t('book.storyGuideHub.checking') }}
    </p>
    <section
      v-else-if="lookup?.state === 'found'"
      class="rounded-md border border-primary/40 bg-primary/5 p-3"
      aria-labelledby="story-guide-hub-found"
      data-testid="story-guide-hub-found"
    >
      <h3 id="story-guide-hub-found" class="text-sm font-semibold text-foreground">{{ t('book.storyGuideHub.foundTitle') }}</h3>
      <p class="mt-0.5 text-[13px] leading-snug text-muted-foreground">{{ t('book.storyGuideHub.foundBody') }}</p>
      <ul class="mt-2 flex flex-col gap-2">
        <li
          v-for="match in lookup.matches"
          :key="match.id"
          class="flex flex-wrap items-start justify-between gap-x-3 gap-y-2"
          data-testid="story-guide-hub-match"
        >
          <div class="min-w-0 flex-1 basis-40">
            <p class="text-sm font-medium break-words text-foreground">{{ match.title }}</p>
            <p v-if="byline(match)" class="text-xs break-words text-muted-foreground">{{ byline(match) }}</p>
            <p class="text-xs tabular-nums text-muted-foreground">{{ stats(match) }}</p>
          </div>
          <Button as="a" size="sm" :href="match.url" target="_blank" rel="noopener noreferrer" class="shrink-0" data-testid="story-guide-hub-open">
            <ExternalLink aria-hidden="true" />
            {{ t('book.storyGuideHub.open') }}
          </Button>
        </li>
      </ul>
      <p class="mt-2 text-[13px] leading-snug text-muted-foreground">{{ t('book.storyGuideHub.howTo') }}</p>
      <Button
        v-if="canImport"
        class="mt-2 h-auto max-w-full py-1.5 whitespace-normal"
        size="sm"
        variant="outline"
        data-testid="story-guide-hub-import"
        @click="handleImport"
      >
        <Download aria-hidden="true" />
        {{ t('book.storyGuideHub.import') }}
      </Button>
    </section>
    <p v-else-if="lookup?.state === 'none'" class="text-[13px] text-muted-foreground" data-testid="story-guide-hub-none">
      {{ t('book.storyGuideHub.none') }}
    </p>
    <p v-else-if="lookup?.state === 'unavailable'" class="text-[13px] text-muted-foreground" data-testid="story-guide-hub-unavailable">
      {{ t('book.storyGuideHub.unavailable') }}
      <a
        :href="lookup.searchUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="text-foreground underline decoration-border underline-offset-2 hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >{{ t('book.storyGuideHub.searchYourself') }}</a
      >
    </p>
  </div>
</template>
