<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { BookOpen, Dices, Headphones } from '@lucide/vue'
import type { PickForMeBook } from '@bookorbit/types'

import { formatNumber } from '@/i18n/formatters'
import { creditText } from '@/features/series/lib/series-place-label'
import { formatSpan } from '@/features/statistics/shared/lib/format'
import { fetchPickForMe } from '../../api/dashboard-widget.api'
import { useWidgetData } from '../../composables/useWidgetData'
import { useWidgetSize } from '../../composables/useWidgetSize'
import { bookLocation, readLocation } from '../../lib/book-links'
import { WIDGET_ACTION, WIDGET_BOOK_TITLE, WIDGET_ICON_ACTION, WIDGET_MAIN_ACTION } from '../../lib/widget-actions'
import WidgetCard from '../WidgetCard.vue'
import WidgetCover from '../WidgetCover.vue'

const { t } = useI18n()
const { data, loading, error, refresh } = useWidgetData(fetchPickForMe)

const { size } = useWidgetSize()

const at = ref(0)
const books = computed(() => data.value?.books ?? [])
const book = computed(() => books.value[at.value % Math.max(1, books.value.length)] ?? null)
const title = computed(() => book.value?.title ?? t('dashboard.common.untitled'))
const position = computed(() =>
  books.value.length > 1
    ? t('dashboard.common.position', {
        current: formatNumber((at.value % books.value.length) + 1),
        total: formatNumber(books.value.length),
      })
    : '',
)

const reason = computed(() => (book.value ? reasonOf(book.value) : ''))

function reasonOf(picked: PickForMeBook): string {
  switch (picked.reason) {
    case 'rated':
      return t('dashboard.widgets.pickForMe.reasons.rated', { rating: formatNumber(picked.rating ?? 0) })
    case 'short':
      return t('dashboard.widgets.pickForMe.reasons.short')
    case 'next-in-series':
      return t('dashboard.widgets.pickForMe.reasons.nextInSeries', { series: picked.seriesName ?? '' })
    case 'want-to-read':
      return t('dashboard.widgets.pickForMe.reasons.wantToRead')
    default:
      return t('dashboard.widgets.pickForMe.reasons.longestWait', { count: picked.waitingDays }, picked.waitingDays)
  }
}
const length = computed(() => {
  const { pageCount, secondsTotal } = book.value ?? {}
  const time = secondsTotal ? formatSpan(Math.round(secondsTotal / 3600) * 3600 || secondsTotal) : null
  if (pageCount && time) return t('dashboard.widgets.pickForMe.pagesAndTime', { count: pageCount, time }, pageCount)
  if (pageCount) return t('dashboard.widgets.pickForMe.pages', { count: pageCount }, pageCount)
  return time ? t('dashboard.widgets.pickForMe.time', { time }) : ''
})

function listenFileOf(picked: PickForMeBook | null) {
  if (!picked?.audioFileId) return null
  return { bookId: picked.bookId, fileId: picked.audioFileId, fileFormat: picked.audioFileFormat ?? null }
}

function readFileOf(picked: PickForMeBook | null) {
  if (!picked?.ebookFileId) return null
  return { bookId: picked.bookId, fileId: picked.ebookFileId, fileFormat: picked.ebookFileFormat ?? null }
}

const listenFile = computed(() => listenFileOf(book.value))
const readFile = computed(() => readFileOf(book.value))
const bothFormats = computed(() => listenFile.value !== null && readFile.value !== null)

/** Fork: the wide card shows three picks side by side, each with its own buttons. */
const PICKS_SIDE_BY_SIDE = 3
const trio = computed(() => {
  const count = Math.min(PICKS_SIDE_BY_SIDE, books.value.length)
  return Array.from({ length: count }, (_, place) => {
    const picked = books.value[(at.value + place) % books.value.length]!
    return { book: picked, reason: reasonOf(picked), listen: listenFileOf(picked), read: readFileOf(picked) }
  })
})

function handleAgain() {
  at.value += size.value === 'wide' ? PICKS_SIDE_BY_SIDE : 1
}
</script>

<template>
  <WidgetCard
    type="pick-for-me"
    :title="t('dashboard.widgets.pickForMe.title')"
    :loading="loading && !data"
    :error="error && !data"
    :empty="book ? null : t('dashboard.widgets.pickForMe.empty')"
    :glow="book"
    glow-medium="ebook"
    @retry="refresh"
  >
    <template #side>
      <button
        v-if="size === 'wide' && books.length > PICKS_SIDE_BY_SIDE"
        type="button"
        :aria-label="t('dashboard.widgets.pickForMe.again')"
        :title="t('dashboard.widgets.pickForMe.again')"
        :class="[WIDGET_ICON_ACTION, '-me-1.5']"
        @click="handleAgain"
      >
        <Dices :size="15" aria-hidden="true" />
      </button>
      <template v-else-if="size !== 'wide' || trio.length < 2">{{ position }}</template>
    </template>

    <template #line>
      <div v-if="book" class="flex min-w-0 flex-1 items-center gap-3">
        <RouterLink
          :to="bookLocation(book.bookId)"
          :aria-label="title"
          class="shrink-0 rounded-[3px] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <WidgetCover :key="book.bookId" :book="book" medium="ebook" mini class="h-11 w-7.5 rounded-[3px]" />
        </RouterLink>
        <span class="grid min-w-0 flex-1" aria-live="polite">
          <RouterLink
            :to="bookLocation(book.bookId)"
            class="truncate text-[13.5px] font-semibold text-foreground hover:underline focus-visible:underline focus-visible:outline-none"
            >{{ title }}</RouterLink
          >
          <span class="truncate text-xs text-muted-foreground">{{ reason }}</span>
        </span>
        <RouterLink
          v-if="listenFile"
          :to="readLocation(listenFile)"
          :aria-label="t('book.actions.listen')"
          :title="t('book.actions.listen')"
          :class="WIDGET_ICON_ACTION"
        >
          <Headphones :size="15" aria-hidden="true" />
        </RouterLink>
        <RouterLink
          v-if="readFile"
          :to="readLocation(readFile)"
          :aria-label="t('book.actions.read')"
          :title="t('book.actions.read')"
          :class="WIDGET_ICON_ACTION"
        >
          <BookOpen :size="15" aria-hidden="true" />
        </RouterLink>
        <button
          v-if="books.length > 1"
          type="button"
          :aria-label="t('dashboard.widgets.pickForMe.again')"
          :title="t('dashboard.widgets.pickForMe.again')"
          :class="WIDGET_ICON_ACTION"
          @click="handleAgain"
        >
          <Dices :size="15" aria-hidden="true" />
        </button>
      </div>
    </template>

    <ul v-if="size === 'wide' && trio.length > 1" class="grid min-h-0 flex-1 grid-cols-3 gap-5" aria-live="polite">
      <li v-for="pick in trio" :key="pick.book.bookId" class="flex min-w-0 gap-3">
        <RouterLink
          :to="bookLocation(pick.book.bookId)"
          :aria-label="pick.book.title ?? t('dashboard.common.untitled')"
          class="h-31.5 w-21 shrink-0 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <WidgetCover :book="pick.book" medium="ebook" class="h-31.5 w-21 rounded-md" />
        </RouterLink>
        <div class="flex min-w-0 flex-1 flex-col">
          <RouterLink
            :to="bookLocation(pick.book.bookId)"
            class="line-clamp-2 text-[14.5px] leading-tight font-bold text-foreground hover:underline focus-visible:underline focus-visible:outline-none"
            >{{ pick.book.title ?? t('dashboard.common.untitled') }}</RouterLink
          >
          <p v-if="creditText(t, pick.book)" class="truncate text-xs text-muted-foreground">{{ creditText(t, pick.book) }}</p>
          <p class="mt-1.5 line-clamp-2 text-xs leading-snug font-[550] text-foreground">{{ pick.reason }}</p>
          <div class="mt-auto flex gap-1">
            <RouterLink
              v-if="pick.listen"
              :to="readLocation(pick.listen)"
              :aria-label="t('book.actions.listen')"
              :title="t('book.actions.listen')"
              :class="WIDGET_ICON_ACTION"
            >
              <Headphones :size="15" aria-hidden="true" />
            </RouterLink>
            <RouterLink
              v-if="pick.read"
              :to="readLocation(pick.read)"
              :aria-label="t('book.actions.read')"
              :title="t('book.actions.read')"
              :class="WIDGET_ICON_ACTION"
            >
              <BookOpen :size="15" aria-hidden="true" />
            </RouterLink>
          </div>
        </div>
      </li>
    </ul>

    <div v-else-if="book" class="flex min-h-0 flex-1 gap-4">
      <RouterLink
        :to="bookLocation(book.bookId)"
        :aria-label="title"
        class="h-39 w-26 shrink-0 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <WidgetCover :key="book.bookId" :book="book" medium="ebook" class="h-39 w-26 rounded-md" />
      </RouterLink>
      <div class="flex min-w-0 flex-1 flex-col">
        <!-- A line that does not fit above the buttons wraps into a second column, out of sight. -->
        <div class="flex min-h-0 flex-1 flex-col flex-wrap overflow-hidden *:w-full" aria-live="polite">
          <h3 :class="WIDGET_BOOK_TITLE">
            <RouterLink :to="bookLocation(book.bookId)" class="hover:underline focus-visible:underline focus-visible:outline-none">{{
              title
            }}</RouterLink>
          </h3>
          <p v-if="creditText(t, book)" class="truncate text-[13px] leading-[1.4] text-muted-foreground">{{ creditText(t, book) }}</p>
          <p class="mt-1.5 line-clamp-2 text-[13px] leading-[1.35] font-[550] text-foreground">{{ reason }}</p>
          <p v-if="length" class="mt-0.5 truncate text-[13px] leading-[1.4] text-muted-foreground">{{ length }}</p>
        </div>
        <div class="mt-2 flex shrink-0 gap-2">
          <RouterLink
            v-if="listenFile"
            :to="readLocation(listenFile)"
            :aria-label="t('book.actions.listen')"
            :class="[WIDGET_MAIN_ACTION, bothFormats && '@max-[330px]:px-2.5']"
          >
            <Headphones :size="14" aria-hidden="true" />
            <span :class="bothFormats && '@max-[330px]:hidden'">{{ t('book.actions.listen') }}</span>
          </RouterLink>
          <RouterLink
            v-if="readFile"
            :to="readLocation(readFile)"
            :aria-label="t('book.actions.read')"
            :class="[listenFile ? WIDGET_ACTION : WIDGET_MAIN_ACTION, bothFormats && '@max-[330px]:px-2.5']"
          >
            <BookOpen :size="14" aria-hidden="true" />
            <span :class="bothFormats && '@max-[330px]:hidden'">{{ t('book.actions.read') }}</span>
          </RouterLink>
          <RouterLink v-if="!listenFile && !readFile" :to="readLocation(book)" :class="WIDGET_MAIN_ACTION">{{
            t('dashboard.widgets.pickForMe.start')
          }}</RouterLink>
          <button
            v-if="books.length > 1"
            type="button"
            :aria-label="t('dashboard.widgets.pickForMe.again')"
            :class="[WIDGET_ACTION, '@max-[290px]:px-2.5']"
            @click="handleAgain"
          >
            <Dices :size="14" aria-hidden="true" />
            <span class="@max-[290px]:hidden">{{ t('dashboard.widgets.pickForMe.again') }}</span>
          </button>
        </div>
      </div>
    </div>
  </WidgetCard>
</template>
