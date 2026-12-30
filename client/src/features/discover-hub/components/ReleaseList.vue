<script setup lang="ts">
import { computed, nextTick, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookOpen, BookPlus, EyeOff, Headphones, LoaderCircle } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import BookCoverArtwork from '@/features/book/components/BookCoverArtwork.vue'
import BookCoverSurface from '@/features/book/components/BookCoverSurface.vue'
import { shelfCover } from '@/features/dashboard/lib/shelf-tiles'
import { useCanRequestFromDiscovery } from '@/features/discover/composables/useDiscoveryRequests'
import { isReleased, parseReleaseDate } from '@/features/new-releases/composables/useNewReleases'
import { formatDate, formatList } from '@/i18n/formatters'
import { useDiscoverCover } from '../composables/useDiscoverCover'
import { useDiscoverRequest } from '../composables/useDiscoverRequest'
import { releaseDays, type ReleaseSuggestion } from '../lib/release-suggestion'
import SeriesName from './SeriesName.vue'

/**
 * Fork: Coming soon as one list by date, with a date for each format: a column each where there is
 * room, a line each on a phone. There the hide button is on the book's card, not on the row.
 */
const props = defineProps<{ items: ReleaseSuggestion[] }>()
const emit = defineEmits<{ select: [item: ReleaseSuggestion]; dismiss: [item: ReleaseSuggestion] }>()
const { t } = useI18n()
const list = useTemplateRef<HTMLElement>('list')
const canRequest = useCanRequestFromDiscovery()
const { shapeOf, fitOf } = useDiscoverCover()
const { sending, request } = useDiscoverRequest()

const COLUMNS =
  'grid grid-cols-[2.75rem_minmax(0,1fr)_auto_auto] items-center gap-x-2 px-3 @2xl:grid-cols-[2.75rem_minmax(0,1.4fr)_minmax(0,1fr)_6rem_6rem_5rem] @2xl:gap-x-4'
/** Asks the fork's icons for their solid drawing, as the chips on covers do. */
const SOLID = '[--icon-line:none] [--icon-solid:inline]'

function dayLabel(day: string) {
  return isReleased(day) ? t('newReleases.item.released') : formatDate(parseReleaseDate(day), { month: 'short', day: 'numeric' })
}

const rows = computed(() =>
  props.items.map((item) => {
    const { ebookDate, audiobookDate } = item.release
    const square = shapeOf(item.coverShape) === 'square'
    return {
      item,
      square,
      cover: shelfCover(square ? 'square' : 'portrait'),
      fit: fitOf(item),
      authors: formatList(item.authors),
      columns: [
        { key: 'ebook', name: t('newReleases.request.ebook'), day: ebookDate },
        { key: 'audiobook', name: t('newReleases.request.audiobook'), day: audiobookDate },
      ].map(({ key, name, day }) => ({ key, name, label: day && dayLabel(day), out: !!day && isReleased(day) })),
      lines: releaseDays(item.release).map((line) => ({ ...line, label: dayLabel(line.day), out: isReleased(line.day) })),
    }
  }),
)

function select(item: ReleaseSuggestion) {
  emit('select', item)
}
async function send(item: ReleaseSuggestion) {
  if ((await request(item)) === 'choose') select(item)
}

/** Keyboard focus moves to the next row, as it moves to the next cover in the grid. */
async function dismiss(item: ReleaseSuggestion) {
  const moveFocus = list.value?.contains(document.activeElement) && document.activeElement?.matches(':focus-visible')
  const index = props.items.findIndex(({ workKey }) => workKey === item.workKey)
  const neighbor = props.items[index + 1] ?? props.items[index - 1]
  emit('dismiss', item)
  if (!moveFocus || !neighbor) return
  await nextTick()
  list.value?.querySelector<HTMLElement>(`[data-work-key="${CSS.escape(neighbor.workKey)}"] button`)?.focus()
}
</script>

<template>
  <div class="@container rounded-xl border border-border bg-card/40">
    <!-- Decorative: every row says which date belongs to which format. -->
    <div :class="[COLUMNS, 'hidden border-b border-border py-2 text-xs text-muted-foreground @2xl:grid']" aria-hidden="true">
      <span class="col-start-2">{{ t('bookRequests.search.titleLabel') }}</span>
      <span>{{ t('bookRequests.search.authorLabel') }}</span>
      <span class="flex items-center gap-1.5" :class="SOLID"><BookOpen class="size-4 shrink-0" />{{ t('newReleases.request.ebook') }}</span>
      <span class="flex items-center gap-1.5" :class="SOLID"><Headphones class="size-4 shrink-0" />{{ t('newReleases.request.audiobook') }}</span>
    </div>
    <ul ref="list" class="divide-y divide-border">
      <li
        v-for="{ item, square, cover, fit, authors, columns, lines } in rows"
        :key="item.workKey"
        :data-work-key="item.workKey"
        class="group/row relative py-2 first:rounded-t-xl last:rounded-b-xl hover:bg-accent/30"
        :class="COLUMNS"
        data-testid="coming-soon-row"
      >
        <span class="flex justify-center" aria-hidden="true">
          <BookCoverSurface
            tag="span"
            size="mini"
            :display-mode="fit"
            disable-spine
            class="relative block overflow-hidden rounded-sm"
            :class="[cover.aspect, square ? 'w-11' : 'w-9']"
          >
            <BookCoverArtwork
              :src="item.coverUrl"
              :has-cover="!!item.coverUrl"
              :title="item.title"
              :author-line="authors"
              :is-audio="square"
              :spine="false"
              :seed="item.workKey"
              :mode="fit"
              :frame-aspect-ratio="cover.ratio"
            />
          </BookCoverSurface>
        </span>
        <span class="min-w-0">
          <!-- The title's button covers the whole row; the row's own buttons sit above it. -->
          <button
            type="button"
            class="block w-full truncate text-start text-sm font-medium text-foreground group-hover/row:text-primary after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
            :title="item.title"
            data-testid="coming-soon-row-open"
            @click="select(item)"
          >
            {{ item.title }}
          </button>
          <SeriesName v-if="item.seriesName" :name="item.seriesName" :index="item.seriesIndex" class="text-xs text-muted-foreground" />
          <span class="block truncate text-xs text-muted-foreground @2xl:hidden">{{ authors }}</span>
        </span>
        <span class="hidden truncate text-sm text-muted-foreground @2xl:block" :title="authors">{{ authors }}</span>
        <span
          v-for="column in columns"
          :key="column.key"
          class="hidden text-sm font-medium whitespace-nowrap tabular-nums @2xl:block"
          :class="{ 'text-primary': column.out }"
          :data-testid="`coming-soon-${column.key}-date`"
        >
          <template v-if="column.label"
            ><span class="sr-only">{{ column.name }}, </span>{{ column.label }}</template
          >
        </span>
        <span class="flex flex-col items-end gap-1 text-xs font-medium whitespace-nowrap tabular-nums @2xl:hidden" :class="SOLID">
          <span
            v-for="line in lines"
            :key="line.day"
            class="flex items-center gap-1"
            :class="{ 'text-primary': line.out }"
            data-testid="coming-soon-row-line"
          >
            <BookOpen v-if="line.ebook" class="size-3.5 shrink-0" role="img" :aria-label="t('newReleases.request.ebook')" />
            <Headphones v-if="line.audiobook" class="size-3.5 shrink-0" role="img" :aria-label="t('newReleases.request.audiobook')" />
            {{ line.label }}
          </span>
        </span>
        <span class="relative z-10 flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            class="hidden @2xl:inline-flex"
            :title="t('discover.notInterested')"
            :aria-label="t('discover.hideBook', { title: item.title })"
            @click="dismiss(item)"
          >
            <EyeOff class="size-4" aria-hidden="true" />
          </Button>
          <Button
            v-if="canRequest"
            size="icon-sm"
            class="rounded-full max-sm:size-9"
            :title="t('bookRequests.search.request')"
            :aria-label="t('newReleases.request.named', { title: item.title })"
            :disabled="sending.has(item.workKey)"
            data-testid="coming-soon-row-request"
            @click="send(item)"
          >
            <LoaderCircle v-if="sending.has(item.workKey)" class="size-4 motion-safe:animate-spin" aria-hidden="true" />
            <BookPlus v-else class="size-4" aria-hidden="true" />
          </Button>
        </span>
      </li>
    </ul>
  </div>
</template>
