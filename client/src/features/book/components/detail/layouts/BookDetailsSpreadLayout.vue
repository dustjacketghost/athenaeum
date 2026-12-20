<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Sparkles } from '@lucide/vue'
import StoryGuideCard from '@/features/story-guide/components/StoryGuideCard.vue'
import LayoutActions from './parts/LayoutActions.vue'
import LayoutColophon from './parts/LayoutColophon.vue'
import LayoutCover from './parts/LayoutCover.vue'
import LayoutEditions from './parts/LayoutEditions.vue'
import LayoutFormatsCard from './parts/LayoutFormatsCard.vue'
import LayoutIdentity from './parts/LayoutIdentity.vue'
import LayoutRatingRow from './parts/LayoutRatingRow.vue'
import LayoutReadingCard from './parts/LayoutReadingCard.vue'
import LayoutReviewButton from './parts/LayoutReviewButton.vue'
import LayoutReviews from './parts/LayoutReviews.vue'
import LayoutShelf from './parts/LayoutShelf.vue'
import LayoutSynopsis from './parts/LayoutSynopsis.vue'
import { useBookDetailsLayout } from './context'
import EditColophon from './editing/EditColophon.vue'
import EditCover from './editing/EditCover.vue'
import EditIdentity from './editing/EditIdentity.vue'
import EditMoreDetails from './editing/EditMoreDetails.vue'
import EditSynopsis from './editing/EditSynopsis.vue'
import { useEditMetadataSheetOptional } from '../tabs/sheet/edit-metadata-sheet'

/**
 * Fork. The "book spread" Details layout: an open book, with the cover, actions, your copy and the colophon on the
 * left page and the title, synopsis, editions and reviews on the right. Narrow panes read as one column, title first.
 */
const ctx = useBookDetailsLayout()
const { t } = useI18n()
// Inside the Edit Metadata form when editing on this page: the values below become fields.
const editing = useEditMetadataSheetOptional() !== null
</script>

<template>
  <div class="flex flex-col gap-5" data-test="details-layout-spread">
    <article
      class="flex flex-col gap-6 rounded-2xl border border-border bg-card p-5 shadow-sm @min-[52rem]/book-detail:grid @min-[52rem]/book-detail:grid-cols-[minmax(17rem,0.8fr)_minmax(0,1fr)] @min-[52rem]/book-detail:gap-0 @min-[52rem]/book-detail:overflow-hidden @min-[52rem]/book-detail:p-0"
    >
      <div
        class="contents @min-[52rem]/book-detail:flex @min-[52rem]/book-detail:flex-col @min-[52rem]/book-detail:gap-6 @min-[52rem]/book-detail:border-r @min-[52rem]/book-detail:border-border @min-[52rem]/book-detail:bg-background/35 @min-[52rem]/book-detail:p-9"
      >
        <div class="order-1 mx-auto w-full max-w-[17rem] @min-[52rem]/book-detail:max-w-[21rem]">
          <EditCover v-if="editing" />
          <LayoutCover v-else />
        </div>
        <LayoutActions class="order-3" />
        <section class="order-4 rounded-xl border border-border bg-background/50 px-4 py-3" :aria-label="t('book.detail.layouts.yourCopy')">
          <p class="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{{ t('book.detail.layouts.yourCopy') }}</p>
          <LayoutRatingRow />
        </section>
        <EditColophon v-if="editing" class="order-8" />
        <LayoutColophon v-else class="order-8" />
        <LayoutFormatsCard class="order-9" />
      </div>

      <div
        class="contents @min-[52rem]/book-detail:flex @min-[52rem]/book-detail:min-w-0 @min-[52rem]/book-detail:flex-col @min-[52rem]/book-detail:gap-7 @min-[52rem]/book-detail:p-10"
      >
        <EditIdentity v-if="editing" class="order-2" />
        <LayoutIdentity v-else class="order-2" />
        <div class="order-5 flex items-center gap-3 text-muted-foreground" aria-hidden="true">
          <span class="h-px flex-1 bg-border" />
          <Sparkles class="size-3.5" />
          <span class="h-px flex-1 bg-border" />
        </div>
        <EditSynopsis v-if="editing" class="order-5" />
        <LayoutSynopsis v-else class="order-5" />
        <LayoutEditions class="order-6" />
        <LayoutReviews class="order-7" />
        <EditMoreDetails v-if="editing" class="order-8" />
      </div>
    </article>

    <div class="grid gap-4 @min-[46rem]/book-detail:grid-cols-3">
      <LayoutReadingCard />
      <section class="rounded-xl border border-border bg-card px-4 py-3.5" :aria-label="t('book.detail.details.yourReview')">
        <div class="flex items-center justify-between gap-3">
          <h2 class="bd-serif text-lg italic text-foreground">{{ t('book.detail.details.yourReview') }}</h2>
          <LayoutReviewButton />
        </div>
        <p dir="auto" class="mt-1.5 line-clamp-4 text-sm leading-relaxed break-words text-muted-foreground">
          {{ ctx.hasPersonalNote ? ctx.personalNotePreview : t('book.detail.details.reviewNotWritten') }}
        </p>
      </section>
      <StoryGuideCard :book-id="ctx.book.id" :book-title="ctx.book.title" />
    </div>

    <LayoutShelf />
  </div>
</template>
