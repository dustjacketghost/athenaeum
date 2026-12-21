<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SceneSkipCard from '@/features/scene-skip/components/SceneSkipCard.vue'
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
 * Fork. The "book spread" Details layout: a slim rail with the cover, actions, your copy and formats beside a wide page
 * with the title, synopsis, edition details, editions and reviews. Narrow panes read as one column, title first.
 */
const ctx = useBookDetailsLayout()
const { t } = useI18n()
// Inside the Edit Metadata form when editing on this page: the values below become fields.
const editing = useEditMetadataSheetOptional() !== null
</script>

<template>
  <div class="flex flex-col gap-5" data-test="details-layout-spread">
    <article
      class="flex flex-col gap-6 rounded-2xl border border-border bg-card p-5 shadow-sm @min-[44rem]/book-detail:grid @min-[44rem]/book-detail:grid-cols-[19rem_minmax(0,1fr)] @min-[44rem]/book-detail:gap-0 @min-[44rem]/book-detail:p-0"
    >
      <div
        class="contents @min-[44rem]/book-detail:flex @min-[44rem]/book-detail:flex-col @min-[44rem]/book-detail:gap-5 @min-[44rem]/book-detail:rounded-s-2xl @min-[44rem]/book-detail:border-r @min-[44rem]/book-detail:border-border @min-[44rem]/book-detail:bg-background/35 @min-[44rem]/book-detail:p-5"
      >
        <div class="order-1 mx-auto w-full" :class="editing ? '' : 'max-w-[11rem]'">
          <EditCover v-if="editing" />
          <LayoutCover v-else />
        </div>
        <LayoutActions class="order-3" />
        <section class="order-4 border-t border-border pt-4" :aria-label="t('book.detail.layouts.yourCopy')">
          <p class="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{{ t('book.detail.layouts.yourCopy') }}</p>
          <LayoutRatingRow />
        </section>
        <LayoutFormatsCard class="order-9" />
      </div>

      <div
        class="contents @min-[44rem]/book-detail:flex @min-[44rem]/book-detail:min-w-0 @min-[44rem]/book-detail:flex-col @min-[44rem]/book-detail:gap-8 @min-[44rem]/book-detail:p-9"
      >
        <EditIdentity v-if="editing" class="order-2" />
        <LayoutIdentity v-else class="order-2" />
        <EditSynopsis v-if="editing" class="order-5" :heading="t('book.detail.layouts.aboutTheBook')" />
        <LayoutSynopsis v-else class="order-5" :heading="t('book.detail.layouts.aboutTheBook')" />
        <section class="order-6" :aria-label="t('book.detail.layouts.editionDetails')">
          <h2 class="mb-4 text-xl font-semibold text-foreground">{{ t('book.detail.layouts.editionDetails') }}</h2>
          <EditColophon v-if="editing" heading-style="none" wide />
          <LayoutColophon v-else heading-style="none" wide />
        </section>
        <div class="order-7 grid items-start gap-6 border-t border-border pt-6 @min-[62rem]/book-detail:grid-cols-2 @min-[62rem]/book-detail:gap-8">
          <LayoutEditions />
          <LayoutReviews />
        </div>
        <EditMoreDetails v-if="editing" class="order-8" />
      </div>
    </article>

    <div class="grid gap-4 @min-[46rem]/book-detail:grid-cols-3">
      <LayoutReadingCard />
      <section class="rounded-xl border border-border bg-card px-4 py-3.5" :aria-label="t('book.detail.details.yourReview')">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-lg font-semibold text-foreground">{{ t('book.detail.details.yourReview') }}</h2>
          <LayoutReviewButton />
        </div>
        <p dir="auto" class="mt-1.5 line-clamp-4 text-sm leading-relaxed break-words text-muted-foreground">
          {{ ctx.hasPersonalNote ? ctx.personalNotePreview : t('book.detail.details.reviewNotWritten') }}
        </p>
      </section>
      <div class="flex min-w-0 flex-col">
        <StoryGuideCard :book-id="ctx.book.id" :book-title="ctx.book.title" />
        <SceneSkipCard :book-id="ctx.book.id" />
      </div>
    </div>

    <LayoutShelf />
  </div>
</template>
