<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Bookmark, Check, EyeOff, Star } from '@lucide/vue'
import type { DiscoverSuggestion } from '@bookorbit/types'
import BookCoverArtwork from '@/features/book/components/BookCoverArtwork.vue'
import BookCoverSurface from '@/features/book/components/BookCoverSurface.vue'
import { formatConjunctionList, formatList, formatNumber } from '@/i18n/formatters'
import { providerIconPath } from '@/features/book/lib/provider-icons'
import { shelfCover } from '@/features/dashboard/lib/shelf-tiles'
import CoverDateChips from '@/features/discover-hub/components/CoverDateChips.vue'
import CoverRequestButton from '@/features/discover-hub/components/CoverRequestButton.vue'
import SeriesName from '@/features/discover-hub/components/SeriesName.vue'
import { useDiscoverCover } from '@/features/discover-hub/composables/useDiscoverCover'
import { cardLines } from '@/features/discover-hub/lib/card-lines'
import { releaseOf } from '@/features/discover-hub/lib/release-suggestion'
import { useDiscoveryMarks } from '../composables/useDiscoveryMarks'
import { HOVER_CARD_INFO, type DiscoveryCardInfo } from '../lib/card-info'
import { formatSiteScore, siteScoreLabel } from '../lib/site-score'
import { discoverySiteRatings, knownLinks, sourceLabelKey } from '../lib/sources'

/**
 * `showSources` marks each card with the sites that suggested it, for shelves that ask more than one.
 * `label` is a short fact the list is about, such as a release date. `info` follows the library
 * grid's Appearance settings; without it the card shows its details on hover, as dashboard shelves do.
 * `ratingAtRest` keeps the stars on the cover when the pointer is elsewhere.
 */
const props = withDefaults(
  defineProps<{
    item: DiscoverSuggestion
    requested?: boolean
    showSources?: boolean
    label?: string
    info?: DiscoveryCardInfo
    ratingAtRest?: boolean
  }>(),
  { info: () => HOVER_CARD_INFO },
)
const emit = defineEmits<{ select: [item: DiscoverSuggestion]; dismiss: [item: DiscoverSuggestion] }>()
const { t } = useI18n()
const { isSaved } = useDiscoveryMarks()
const saved = computed(() => isSaved(props.item))
const CHIP =
  'flex max-w-full items-center gap-1 rounded-md border border-border bg-background/95 px-1 py-1 text-[10px] leading-4 font-semibold text-foreground shadow-sm backdrop-blur-sm sm:px-1.5 sm:text-[11px]'
/** What this reader already did with the book: an icon only, small enough to leave the artwork alone. */
const MARK = 'flex size-5.5 shrink-0 items-center justify-center rounded-full bg-background/95 shadow-sm backdrop-blur-sm'
const rating = computed(() => props.item.rating && formatSiteScore(props.item.rating))
/** Fork: the reader's cover style sets the shape. */
const { shapeOf, fitOf } = useDiscoverCover()
const audio = computed(() => shapeOf(props.item.coverShape) === 'square')
const cover = computed(() => shelfCover(shapeOf(props.item.coverShape)))
const fit = computed(() => fitOf(props.item))
const authorLine = computed(() => formatList(props.item.authors) || null)
const links = computed(() => (props.showSources ? knownLinks(props.item.links) : []))
const sourceNames = computed(() => formatConjunctionList(links.value.map((link) => t(sourceLabelKey(link.source)))))
/**
 * Each site's own rating beside its icon, wherever the list names its sites: two numbers from two
 * sites never need a key. With one site turned on, the one rating stands alone.
 */
const siteRatings = computed(() => (props.showSources ? discoverySiteRatings(props.item) : []))
const ratingLabel = computed(() =>
  siteRatings.value.length
    ? formatList(siteRatings.value.map((entry) => siteScoreLabel(t, entry.rating, entry.source)))
    : siteScoreLabel(t, props.item.rating ?? 0),
)
/** One count fits beside one rating; two ratings share the line without them. */
const ratingCount = computed(() => (siteRatings.value.length > 1 ? undefined : (siteRatings.value[0]?.count ?? props.item.ratingCount)))
/** The sites alone, for a book no site rated: a rated book's chip already names its sites. */
const sitesChip = computed(() => links.value.length > 0 && !(props.ratingAtRest && siteRatings.value.length))
const overlay = computed(() => props.info.mode === 'hover-overlay')
/** A chip at rest gives way to the hover details, which say the same thing. */
const restFade = computed(() => (overlay.value ? 'transition-opacity duration-150 group-hover:opacity-0 group-focus-visible:opacity-0' : ''))
/** Fork: the series gets a line of its own between the title and the author. */
const lines = computed(() => cardLines(t, props.item, props.info))
const release = computed(() => releaseOf(props.item))

function select() {
  emit('select', props.item)
}
function dismiss() {
  emit('dismiss', props.item)
}
</script>

<template>
  <div class="group/card relative shrink-0 snap-start">
    <!-- Covers only at rest, like every other shelf; the details rise over the cover on hover or keyboard focus. -->
    <button
      type="button"
      class="group block w-full rounded-md text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      @click="select"
    >
      <span
        class="@container relative block w-full motion-safe:transition-transform motion-safe:group-hover/card:-translate-y-1 motion-safe:group-focus-within/card:-translate-y-1"
      >
        <!-- Decorative: the overlay names the book, and a missing cover prints the title again. -->
        <BookCoverSurface
          tag="span"
          aria-hidden="true"
          interactive
          :display-mode="fit"
          :disable-spine="audio"
          class="block w-full overflow-hidden rounded-md"
          :class="[cover.aspect, fit !== 'fill-crop' && 'book-cover-surface--spine-fitted']"
        >
          <BookCoverArtwork
            :src="item.coverUrl"
            :has-cover="!!item.coverUrl"
            :title="item.title"
            :author-line="authorLine"
            :is-audio="audio"
            :spine="!audio"
            :seed="item.workKey"
            :mode="fit"
            :frame-aspect-ratio="cover.ratio"
          />
        </BookCoverSurface>
        <span
          v-if="requested || saved || label || release"
          class="absolute start-1.5 top-1.5 z-30 flex max-w-[calc(100%-3.25rem)] flex-col items-start gap-1"
        >
          <span v-if="requested || saved" class="flex gap-1">
            <span v-if="requested" :class="[MARK, 'text-success']" :title="t('discover.requested')" data-testid="discover-card-requested">
              <Check class="size-3.5 stroke-3" aria-hidden="true" />
              <span class="sr-only">{{ t('discover.requested') }}</span>
            </span>
            <span v-if="saved" :class="[MARK, 'text-primary']" :title="t('discover.saved')" data-testid="discover-card-saved">
              <Bookmark class="size-3 fill-current" aria-hidden="true" />
              <span class="sr-only">{{ t('discover.saved') }}</span>
            </span>
          </span>
          <span v-if="label" :class="CHIP" data-testid="discover-card-label">{{ label }}</span>
          <CoverDateChips v-if="release" :release="release" />
        </span>
        <span
          v-if="ratingAtRest && (siteRatings.length || rating)"
          class="absolute bottom-1.5 start-1.5 z-10 flex max-w-[calc(100%-0.75rem)] items-center gap-1 overflow-hidden rounded-full bg-cover-chip py-0.5 ps-1 pe-1.5 text-[11px] leading-4 font-semibold text-cover-chip-foreground tabular-nums"
          :class="restFade"
          aria-hidden="true"
          data-testid="discover-card-rating"
        >
          <Star class="size-3 shrink-0 fill-current text-warning" />
          <template v-if="siteRatings.length">
            <span v-for="entry in siteRatings" :key="entry.source" class="flex shrink-0 items-center gap-0.5" data-testid="discover-card-site-rating"
              >{{ formatSiteScore(entry.rating) }}<img :src="providerIconPath(entry.source)" class="size-3" alt=""
            /></span>
          </template>
          <template v-else>{{ rating }}</template>
        </span>
        <span
          v-if="sitesChip"
          class="absolute bottom-1.5 end-1.5 z-10 flex items-center gap-1 rounded-full bg-cover-chip p-1"
          :class="restFade"
          aria-hidden="true"
          data-testid="discover-card-sources"
        >
          <img v-for="link in links" :key="link.source" :src="providerIconPath(link.source)" class="size-3.5" alt="" />
        </span>
        <span v-if="!overlay" class="sr-only">
          <span>{{ item.title }}</span>
          <SeriesName v-if="item.seriesName" :name="item.seriesName" :index="item.seriesIndex" />
          <span v-if="authorLine"> {{ authorLine }}</span>
          <span v-if="rating"> {{ ratingLabel }}</span>
        </span>
        <span
          v-else
          class="discover-card-overlay absolute inset-0 z-20 flex flex-col justify-end overflow-hidden rounded-md p-[clamp(6px,5cqi,12px)] opacity-0 transition-opacity duration-150 ease-out group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
          data-testid="discover-card-details"
        >
          <span
            class="relative block translate-y-1 transition-transform duration-150 ease-out group-hover:translate-y-0 group-focus-visible:translate-y-0 motion-reduce:translate-y-0 motion-reduce:transition-none"
          >
            <span
              class="line-clamp-2 text-[clamp(11px,6.4cqi,15px)] font-[650] leading-[1.2] text-pretty text-cover-chip-foreground text-shadow-[0_1px_3px_rgb(0_0_0/0.5)]"
              >{{ item.title }}</span
            >
            <SeriesName
              v-if="item.seriesName"
              :name="item.seriesName"
              :index="item.seriesIndex"
              class="mt-0.5 text-[clamp(9.5px,5.2cqi,12px)] leading-[1.3] text-cover-chip-muted-foreground"
            />
            <span v-if="authorLine" class="mt-0.5 block truncate text-[clamp(9.5px,5.2cqi,12px)] leading-[1.3] text-cover-chip-muted-foreground">{{
              authorLine
            }}</span>
            <span
              v-if="rating || siteRatings.length || links.length"
              class="mt-1 flex items-center gap-1 text-[clamp(9.5px,5.2cqi,12px)] leading-none text-cover-chip-muted-foreground"
            >
              <template v-if="rating || siteRatings.length">
                <Star class="size-[1.1em] shrink-0 fill-current text-warning" aria-hidden="true" />
                <template v-if="siteRatings.length">
                  <span
                    v-for="entry in siteRatings"
                    :key="entry.source"
                    aria-hidden="true"
                    class="flex shrink-0 items-center gap-0.5 text-cover-chip-foreground"
                    >{{ formatSiteScore(entry.rating) }}<img :src="providerIconPath(entry.source)" class="size-[1.1em]" alt=""
                  /></span>
                </template>
                <span v-else aria-hidden="true" class="text-cover-chip-foreground">{{ rating }}</span>
                <span class="sr-only">{{ ratingLabel }}</span>
                <span v-if="ratingCount" class="truncate">({{ formatNumber(ratingCount) }})</span>
              </template>
              <span v-if="links.length && !siteRatings.length" class="ms-auto flex shrink-0 items-center gap-1">
                <img v-for="link in links" :key="link.source" :src="providerIconPath(link.source)" class="size-[1.15em]" alt="" />
                <span class="sr-only">{{ t('discover.source', { sources: sourceNames }) }}</span>
              </span>
            </span>
          </span>
        </span>
      </span>
      <span v-if="lines.length" class="block pt-1" aria-hidden="true" data-testid="discover-card-labels">
        <span
          v-for="line in lines"
          :key="line.key"
          :title="line.text || undefined"
          class="block truncate"
          :data-line="line.kind"
          :class="line.primary ? 'h-5 text-xs/5 font-medium text-foreground' : 'mt-0.5 h-3.5 text-[0.675rem]/3.5 text-muted-foreground'"
          ><SeriesName v-if="line.kind === 'series'" :name="item.seriesName!" :index="item.seriesIndex" /><template v-else>{{
            line.text
          }}</template></span
        >
      </span>
    </button>
    <button
      type="button"
      class="absolute end-1.5 top-1.5 z-30 flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-background/95 text-foreground shadow-sm backdrop-blur-sm hover:bg-background hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-fine:size-8 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100 motion-safe:transition motion-safe:group-hover/card:-translate-y-1 motion-safe:group-focus-within/card:-translate-y-1"
      :title="t('discover.notInterested')"
      :aria-label="t('discover.hideBook', { title: item.title })"
      @click="dismiss"
    >
      <EyeOff class="size-4" aria-hidden="true" />
    </button>
    <CoverRequestButton v-if="!requested" :item="item" :aspect="cover.aspect" :stacked="overlay || sitesChip" @choose="select" />
  </div>
</template>

<style scoped>
/* The same scrim as a library card's hover panel: dark behind the text, gone well before the top. */
.discover-card-overlay {
  background: linear-gradient(to top, rgb(0 0 0 / 0.92) 0%, rgb(0 0 0 / 0.78) 28%, rgb(0 0 0 / 0.35) 52%, rgb(0 0 0 / 0) 72%);
}
</style>
