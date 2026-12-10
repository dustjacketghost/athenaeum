<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { ChevronDown, Loader2, RotateCcw, Sparkles } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import type { SeriesRecapBook } from '@bookorbit/types'

import { Button } from '@/components/ui/button'
import BookCoverImage from '@/features/book/components/BookCoverImage.vue'
import { formatDate } from '@/i18n/formatters'
import { useStoryGuideContent } from '../composables/useStoryGuideContent'
import { mergeCasts } from '../lib/recap-names'
import { chapterSummaries, recapParts } from '../lib/story-recap-text'
import RecapText from './RecapText.vue'

const props = defineProps<{
  book: SeriesRecapBook
  canWrite: boolean
  expanded: boolean
  writing: boolean
  /** Another recap is being written; one at a time. */
  busy: boolean
  error: string | null
}>()

const emit = defineEmits<{ toggle: [bookId: number]; write: [bookId: number] }>()

const { t } = useI18n()
const bodyId = useId()
const chaptersOpen = ref(false)
const guide = useStoryGuideContent()

watch(
  () => props.book.bookId,
  () => {
    chaptersOpen.value = false
    guide.reset()
  },
)

const title = computed(() => props.book.title?.trim() || t('book.detail.story.recap.untitled'))
const number = computed(() => (props.book.seriesIndex === null ? null : String(Number(props.book.seriesIndex))))
const parts = computed(() => (props.book.recap ? recapParts(props.book.recap.text) : null))
const people = computed(() => mergeCasts([props.book]))
const writtenOn = computed(() =>
  props.book.recap ? t('book.detail.story.recap.written', { date: formatDate(new Date(props.book.recap.writtenAt), { dateStyle: 'medium' }) }) : null,
)
const chapters = computed(() => (guide.content.value ? chapterSummaries(guide.content.value.guide) : []))
const toggleLabel = computed(() => t(props.expanded ? 'book.detail.story.recap.collapse' : 'book.detail.story.recap.expand', { title: title.value }))

function handleToggle() {
  emit('toggle', props.book.bookId)
}

function handleWrite() {
  emit('write', props.book.bookId)
}

function handleChapters() {
  chaptersOpen.value = !chaptersOpen.value
  if (chaptersOpen.value) void guide.load(props.book.bookId)
}
</script>

<template>
  <article class="rounded-xl border border-border bg-card" data-testid="series-recap-book">
    <button
      type="button"
      class="flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-start transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      :aria-expanded="expanded"
      :aria-controls="bodyId"
      :aria-label="toggleLabel"
      @click="handleToggle"
    >
      <BookCoverImage :book-id="book.bookId" type="thumbnail" class="h-14 w-10 shrink-0 rounded-xs bg-muted object-cover" alt="" />
      <span class="min-w-0 flex-1">
        <span v-if="number" class="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {{ t('book.detail.story.recap.bookNumber', { number }) }}
        </span>
        <span class="block truncate text-sm font-semibold text-foreground">{{ title }}</span>
        <span v-if="!expanded && book.recap" class="mt-0.5 block truncate text-[13px] text-muted-foreground">{{ parts?.paragraphs[0] }}</span>
      </span>
      <ChevronDown class="size-4 shrink-0 text-muted-foreground transition-transform" :class="expanded ? 'rotate-180' : ''" aria-hidden="true" />
    </button>

    <div v-if="expanded" :id="bodyId" class="border-t border-border px-3.5 pb-4 pt-3">
      <template v-if="book.recap && parts">
        <div class="space-y-3 text-[15px] leading-relaxed text-foreground" data-testid="series-recap-text">
          <p v-for="(paragraph, i) in parts.paragraphs" :key="i"><RecapText :text="paragraph" :people="people" /></p>
        </div>
        <div v-if="parts.standing.length > 0" class="mt-4 rounded-lg bg-muted/60 px-3.5 py-3">
          <p class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{{ t('book.detail.story.recap.whereThingsStand') }}</p>
          <ul class="mt-2 list-disc space-y-1.5 ps-5 text-[14px] leading-snug text-foreground">
            <li v-for="(line, i) in parts.standing" :key="i"><RecapText :text="line" :people="people" /></li>
          </ul>
        </div>
        <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-muted-foreground">
          <span>{{ writtenOn }}</span>
          <span v-if="book.recap.outdated">{{ t('book.detail.story.recap.outdated') }}</span>
          <Button v-if="canWrite && book.recap.outdated" size="sm" variant="outline" :disabled="busy" @click="handleWrite">
            <Loader2 v-if="writing" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <RotateCcw v-else aria-hidden="true" />
            {{ writing ? t('book.detail.story.recap.writing') : t('book.detail.story.recap.writeAgain') }}
          </Button>
        </div>
      </template>

      <div v-else-if="book.hasGuide">
        <p class="text-[13px] text-muted-foreground">
          {{ canWrite ? t('book.detail.story.recap.noRecap') : t('book.detail.story.recap.noRecapAsk') }}
        </p>
        <div v-if="canWrite" class="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Button size="sm" :disabled="busy" data-testid="series-recap-write" @click="handleWrite">
            <Loader2 v-if="writing" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <Sparkles v-else aria-hidden="true" />
            {{ writing ? t('book.detail.story.recap.writing') : t('book.detail.story.recap.write') }}
          </Button>
          <span class="text-[11px] text-muted-foreground">{{ t('book.detail.story.recap.writeHint') }}</span>
        </div>
      </div>

      <div v-else class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p class="text-[13px] text-muted-foreground">{{ t('book.detail.story.recap.noGuide') }}</p>
        <Button as-child size="sm" variant="outline">
          <RouterLink :to="{ name: 'book-detail', params: { bookId: book.bookId } }">{{ t('book.detail.story.recap.openBook') }}</RouterLink>
        </Button>
      </div>

      <p v-if="error" role="alert" class="mt-2 text-[13px] text-destructive">{{ error }}</p>

      <div v-if="book.hasGuide" class="mt-4">
        <button
          type="button"
          class="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xs"
          :aria-expanded="chaptersOpen"
          @click="handleChapters"
        >
          <ChevronDown class="size-3.5 transition-transform" :class="chaptersOpen ? 'rotate-180' : ''" aria-hidden="true" />
          {{ chaptersOpen ? t('book.detail.story.recap.hideChapters') : t('book.detail.story.recap.showChapters') }}
        </button>
        <div v-if="chaptersOpen" class="mt-2">
          <p v-if="guide.loading.value" class="flex items-center gap-2 text-[13px] text-muted-foreground" role="status">
            <Loader2 class="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            {{ t('book.detail.story.recap.chaptersLoading') }}
          </p>
          <p v-else-if="guide.error.value" role="alert" class="text-[13px] text-destructive">{{ guide.error.value }}</p>
          <p v-else-if="chapters.length === 0" class="text-[13px] text-muted-foreground">{{ t('book.detail.story.recap.noChapters') }}</p>
          <ol v-else class="space-y-2.5 border-s border-border ps-3.5">
            <li v-for="(chapter, i) in chapters" :key="chapter.key">
              <p class="text-[12px] font-semibold text-muted-foreground">
                {{ chapter.title ?? t('book.detail.story.recap.part', { number: i + 1 }) }}
              </p>
              <p class="text-[14px] leading-snug text-foreground">{{ chapter.text }}</p>
            </li>
          </ol>
        </div>
      </div>
    </div>
  </article>
</template>
