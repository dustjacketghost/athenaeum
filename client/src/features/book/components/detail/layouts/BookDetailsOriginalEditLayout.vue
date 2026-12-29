<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SceneSkipCard from '@/features/scene-skip/components/SceneSkipCard.vue'
import StoryGuideCard from '@/features/story-guide/components/StoryGuideCard.vue'
import LayoutActions from './parts/LayoutActions.vue'
import LayoutEditions from './parts/LayoutEditions.vue'
import LayoutFormatsCard from './parts/LayoutFormatsCard.vue'
import LayoutRatingRow from './parts/LayoutRatingRow.vue'
import LayoutReadingCard from './parts/LayoutReadingCard.vue'
import LayoutReviewButton from './parts/LayoutReviewButton.vue'
import LayoutShelf from './parts/LayoutShelf.vue'
import { useBookDetailsLayout } from './context'
import EditColophon from './editing/EditColophon.vue'
import EditCover from './editing/EditCover.vue'
import EditIdentity from './editing/EditIdentity.vue'
import EditMoreDetails from './editing/EditMoreDetails.vue'
import EditSynopsis from './editing/EditSynopsis.vue'

/**
 * Fork. The original Details page while editing in place: the same three columns with values as fields. DetailsTab
 * draws the page for reading. The detail rail drops under the main column until all three have room for fields.
 */
const ctx = useBookDetailsLayout()
const { t } = useI18n()
</script>

<template>
  <div class="flex flex-col gap-5" data-test="details-layout-original">
    <div
      class="grid gap-5 pt-1 @min-[46rem]/book-detail:grid-cols-[clamp(12rem,23cqi,17rem)_minmax(0,1fr)] @min-[46rem]/book-detail:gap-x-6 @min-[64rem]/book-detail:grid-cols-[clamp(12rem,21cqi,17rem)_minmax(0,1fr)_clamp(17rem,27cqi,22rem)]"
    >
      <div class="flex min-w-0 flex-col gap-4">
        <EditCover />
        <LayoutActions />
      </div>

      <div class="flex min-w-0 flex-col gap-5">
        <EditIdentity compact />
        <LayoutEditions />
        <LayoutRatingRow />
        <div class="rounded-xl border border-border bg-card px-4 py-3.5">
          <EditSynopsis />
          <div class="mt-3 flex items-center justify-between gap-3 border-t border-border pt-2.5">
            <p class="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">{{ t('book.detail.details.yourReview') }}</p>
            <LayoutReviewButton />
          </div>
        </div>
        <LayoutReadingCard />
      </div>

      <div
        class="flex min-w-0 flex-col gap-3 @min-[46rem]/book-detail:col-start-2 @min-[64rem]/book-detail:col-start-3 @min-[64rem]/book-detail:row-start-1"
      >
        <section class="rounded-xl border border-border bg-card px-4 pt-3 pb-4" :aria-label="t('book.detail.details.detailsHeading')">
          <h3 class="mb-2 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
            {{ t('book.detail.details.detailsHeading') }}
          </h3>
          <EditColophon heading-style="none" narrow />
        </section>
        <LayoutFormatsCard />
        <StoryGuideCard :book-id="ctx.book.id" :book-title="ctx.book.title" />
        <SceneSkipCard :book-id="ctx.book.id" />
      </div>
    </div>

    <EditMoreDetails />
    <LayoutShelf />
  </div>
</template>
