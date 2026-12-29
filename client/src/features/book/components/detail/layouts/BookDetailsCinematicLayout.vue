<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronRight } from '@lucide/vue'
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
 * Fork. The "cinematic" Details layout: a hero lit by a blurred copy of the cover, a "You" bar with your rating and
 * status, then the synopsis beside the colophon.
 */
const ctx = useBookDetailsLayout()
const { t } = useI18n()
// Inside the Edit Metadata form when editing on this page: the values below become fields.
const editing = useEditMetadataSheetOptional() !== null

const readingLogLocation = computed(() => ({ name: 'book-detail', params: { bookId: ctx.book.id }, query: { tab: 'reading-log' } }))
</script>

<template>
  <div class="flex flex-col gap-6" data-test="details-layout-cinematic">
    <section class="relative isolate rounded-2xl border border-border bg-card">
      <!-- Only the backdrop clips, so the fields' suggestion lists can open past the hero while editing. -->
      <div class="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]" aria-hidden="true">
        <img v-if="ctx.hasCover" :src="ctx.coverSrc" alt="" class="size-full scale-125 object-cover opacity-55 blur-3xl saturate-150" />
        <div class="absolute inset-0 bg-gradient-to-b from-background/30 via-background/55 to-background/90" />
      </div>
      <div
        class="grid gap-7 p-5 @min-[46rem]/book-detail:grid-cols-[clamp(12rem,24cqi,18rem)_minmax(0,1fr)] @min-[46rem]/book-detail:p-9 @min-[62rem]/book-detail:grid-cols-[clamp(11rem,21cqi,18rem)_minmax(0,1fr)_15rem]"
      >
        <div class="mx-auto w-full max-w-[16rem] @min-[46rem]/book-detail:max-w-none">
          <EditCover v-if="editing" />
          <LayoutCover v-else />
        </div>
        <div class="flex min-w-0 flex-col gap-5">
          <EditIdentity v-if="editing" />
          <LayoutIdentity v-else />
          <LayoutActions inline />
        </div>
        <LayoutReviews
          card
          class="self-start justify-self-start @min-[46rem]/book-detail:col-span-2 @min-[62rem]/book-detail:col-span-1 @min-[62rem]/book-detail:justify-self-stretch"
        />
      </div>
    </section>

    <section
      class="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-border bg-card/80 px-5 py-3"
      :aria-label="t('book.detail.layouts.you')"
      data-test="layout-you-bar"
    >
      <span class="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{{ t('book.detail.layouts.you') }}</span>
      <LayoutRatingRow class="min-w-0 has-[[data-cawpile-panel]]:grow has-[[data-cawpile-panel]]:basis-80" />
      <div class="ms-auto flex items-center gap-4">
        <RouterLink :to="readingLogLocation" class="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          <ChevronRight class="size-3.5" aria-hidden="true" />
          {{ t('book.detail.tabs.readingLog') }}
        </RouterLink>
        <LayoutReviewButton :write-label="t('book.detail.layouts.writeReview')" />
      </div>
    </section>

    <div class="grid gap-8 @min-[60rem]/book-detail:grid-cols-[minmax(0,1fr)_minmax(19rem,25rem)]">
      <div class="flex min-w-0 flex-col gap-7">
        <EditSynopsis v-if="editing" :heading="t('book.detail.layouts.aboutTheBook')" />
        <LayoutSynopsis v-else :heading="t('book.detail.layouts.aboutTheBook')" />
        <LayoutEditions />
        <EditMoreDetails v-if="editing" />
        <LayoutReadingCard />
      </div>
      <div class="flex min-w-0 flex-col gap-5">
        <EditColophon v-if="editing" heading-style="title" />
        <LayoutColophon v-else heading-style="title" />
        <LayoutFormatsCard />
        <div class="flex min-w-0 flex-col">
          <StoryGuideCard :book-id="ctx.book.id" :book-title="ctx.book.title" />
          <SceneSkipCard :book-id="ctx.book.id" />
        </div>
      </div>
    </div>

    <LayoutShelf />
  </div>
</template>
