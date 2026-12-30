<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import PendingSeriesNotice from '@/features/book/components/series-choice/PendingSeriesNotice.vue'
import BookFormatChip from '@/features/book/components/BookFormatChip.vue'
import ExplicitChip from '@/features/book/components/ExplicitChip.vue'
import AgeGroupBadge from '@/features/age-groups/components/AgeGroupBadge.vue'
import ReadAloudInviteChip from '@/features/read-aloud/components/ReadAloudInviteChip.vue'
import { seriesLocation } from '@/features/series/lib/series-location'
import LayoutReadAloudSync from './LayoutReadAloudSync.vue'
import LayoutTaxonomyLine from './LayoutTaxonomyLine.vue'
import { useBookDetailsLayout } from '../context'

/** Fork. Series kicker, serif title, byline, format and age badges, then the genres and tags line. */
const ctx = useBookDetailsLayout()
const { t } = useI18n()
const { handleChooseSeries, handleCreateReadAloud } = ctx
</script>

<template>
  <div class="flex min-w-0 flex-col gap-3">
    <div
      v-if="ctx.seriesLinks.length || ctx.pendingSeries.length"
      class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary"
      data-test="layout-series"
    >
      <PendingSeriesNotice :pending="ctx.pendingSeries" class="normal-case tracking-normal" @choose="handleChooseSeries" />
      <template v-for="(series, index) in ctx.seriesLinks" :key="series.key">
        <span v-if="index > 0" class="text-muted-foreground" aria-hidden="true">·</span>
        <RouterLink v-if="series.seriesId != null" :to="seriesLocation(series.seriesId, series.kind)" class="hover:underline underline-offset-4">{{
          series.label
        }}</RouterLink>
        <span v-else>{{ series.label }}</span>
      </template>
    </div>

    <div>
      <h1 class="text-3xl font-semibold leading-[1.08] tracking-tight break-words text-foreground @min-[46rem]/book-detail:text-5xl">
        {{ ctx.book.title ?? t('book.detail.details.untitled') }}
      </h1>
      <p v-if="ctx.book.subtitle" class="mt-2 text-lg leading-snug text-muted-foreground">{{ ctx.book.subtitle }}</p>
    </div>

    <p v-if="ctx.authorLinks.length || ctx.narratorLine" class="text-lg leading-snug text-muted-foreground">
      <template v-if="ctx.authorLinks.length">
        {{ t('book.detail.details.by') }}
        <template v-for="(author, index) in ctx.authorLinks" :key="`${author.id}-${index}`">
          <RouterLink
            :to="{ name: 'author-detail', params: { id: author.id } }"
            class="font-semibold text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
            >{{ author.name }}</RouterLink><span v-if="index < ctx.authorLinks.length - 1">, </span>
        </template>
      </template>
      <template v-if="ctx.narratorLine">
        <span v-if="ctx.authorLinks.length">, </span>{{ t('book.detail.layouts.readBy') }}
        <span class="font-semibold text-foreground">{{ ctx.narratorLine }}</span>
      </template>
    </p>

    <div
      v-if="ctx.formatEntries.length || ctx.book.explicit || ctx.book.ageGroupId || ctx.readAloudInvite || ctx.showReadAloudSync"
      class="flex flex-wrap items-center gap-2"
    >
      <BookFormatChip
        v-for="entry in ctx.formatEntries"
        :key="entry.key"
        :format-key="entry.key"
        :primary="entry.primary"
        class="rounded-xs px-2 py-0.5 text-[10px] tracking-wider"
      />
      <ExplicitChip v-if="ctx.book.explicit" />
      <AgeGroupBadge v-if="ctx.book.ageGroupId" :age-group-id="ctx.book.ageGroupId" :mode="ctx.ageGroupBadgeMode" />
      <ReadAloudInviteChip v-if="ctx.readAloudInvite" :sync-only="ctx.readAloudSyncOnly" @create="handleCreateReadAloud" />
      <LayoutReadAloudSync v-if="ctx.showReadAloudSync" />
    </div>

    <LayoutTaxonomyLine class="mt-1" />
  </div>
</template>
