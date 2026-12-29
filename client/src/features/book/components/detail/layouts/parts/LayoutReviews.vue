<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatNumber } from '@/i18n/formatters'
import { toScaleValue, useCurrentRatingScale } from '@/features/book/lib/rating-scale'
import { useBookDetailsLayout, type LayoutRatingBadge } from '../context'
import { useLayoutStorygraphRating } from '../storygraph-rating'

/**
 * Fork. The average of every site's community rating, then each rated site with its own score. A site
 * with no rating is left out here; its link sits in the more actions menu.
 */
withDefaults(defineProps<{ card?: boolean }>(), { card: false })

const ctx = useBookDetailsLayout()
const storygraph = useLayoutStorygraphRating()
const { t } = useI18n()
const { scale, max } = useCurrentRatingScale()

const rated = computed(() => ctx.communityRatings.filter((rating) => rating.rating != null && Number.isFinite(rating.rating) && rating.rating > 0))
const average = computed(() => {
  if (!rated.value.length) return null
  const total = rated.value.reduce((sum, rating) => sum + (rating.rating ?? 0), 0)
  return formatNumber(toScaleValue(total / rated.value.length, scale.value), { minimumFractionDigits: 1, maximumFractionDigits: 1 })
})

// StoryGraph's book id is kept apart from the other providers' ids, so its badge arrives without a link.
const badges = computed<LayoutRatingBadge[]>(() =>
  ctx.communityRatingBadges.map((badge) => (badge.key === 'storygraph' ? { ...badge, url: badge.url ?? storygraph.storygraphUrl } : badge)),
)

function markIconFailed(key: string) {
  ctx.providerIconErrors[key] = true
}
</script>

<template>
  <section
    v-if="average !== null"
    data-test="layout-reviews"
    :class="card ? 'rounded-2xl border border-white/10 bg-background/55 p-5 shadow-lg backdrop-blur-md' : ''"
    :aria-label="t('book.detail.layouts.reviews')"
  >
    <p class="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
      {{ card ? t('book.detail.layouts.aroundTheWeb') : t('book.detail.layouts.reviews') }}
    </p>
    <div class="mt-1.5 flex flex-wrap items-baseline gap-x-2" :class="card ? 'flex-col' : ''">
      <span class="text-5xl font-semibold leading-none text-foreground tabular-nums" data-test="layout-average"
        >{{ average }}<span class="text-lg font-normal text-muted-foreground">/{{ max }}</span></span
      >
      <span class="text-xs text-muted-foreground" :class="card ? 'mt-1.5' : ''">{{
        t('book.detail.layouts.averageOf', { count: rated.length })
      }}</span>
    </div>
    <div class="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-2">
      <component
        :is="badge.url ? 'a' : 'span'"
        v-for="badge in badges"
        :key="badge.key"
        :href="badge.url ?? undefined"
        :target="badge.url ? '_blank' : undefined"
        :rel="badge.url ? 'noopener noreferrer' : undefined"
        :title="badge.tooltip"
        class="inline-flex items-center gap-1.5 rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground"
        data-test="layout-rated-site"
      >
        <img
          v-if="badge.iconUrl && !ctx.providerIconErrors[badge.key]"
          :src="badge.iconUrl"
          :alt="badge.label"
          class="size-4 rounded-[3px] object-contain"
          loading="lazy"
          @error="markIconFailed(badge.key)"
        />
        <span v-else class="text-[9px] font-bold leading-none text-foreground">{{ badge.fallback }}</span>
        <span class="tabular-nums">{{ badge.score }}</span>
      </component>
    </div>
  </section>
</template>
