<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { Headphones, Play } from '@lucide/vue'
import { isAudioFormat, type CurrentlyReadingBook } from '@bookorbit/types'

import { formatDate, formatNumber, formatPercent } from '@/i18n/formatters'
import { creditText } from '@/features/series/lib/series-place-label'
import { formatSpan } from '@/features/statistics/shared/lib/format'
import { fetchCurrentlyReading } from '../../api/dashboard-widget.api'
import { useWidgetData } from '../../composables/useWidgetData'
import { useWidgetSize } from '../../composables/useWidgetSize'
import { bookLocation, readLocation } from '../../lib/book-links'
import { WIDGET_ACTION, WIDGET_BOOK_TITLE, WIDGET_MAIN_ACTION } from '../../lib/widget-actions'
import WidgetBar from '../WidgetBar.vue'
import WidgetCard from '../WidgetCard.vue'
import WidgetCover from '../WidgetCover.vue'
import WidgetSwitch from '../WidgetSwitch.vue'

const OTHERS_SHOWN = 3
const DAY_MS = 86_400_000
/** Beyond this many days a finish date says more about the pace than about the book. */
const FARTHEST_FINISH_DAYS = 90

const { t } = useI18n()
const { data, loading, error, refresh } = useWidgetData(fetchCurrentlyReading)

const { size } = useWidgetSize()

const chosenId = ref<number | null>(null)
const books = computed(() => data.value?.books ?? [])
const current = computed(() => books.value.find((book) => book.bookId === chosenId.value) ?? books.value[0] ?? null)
const at = computed({
  get: () =>
    Math.max(
      0,
      books.value.findIndex((book) => book === current.value),
    ),
  set: (place) => (chosenId.value = books.value[place]?.bookId ?? null),
})
const others = computed(() => books.value.filter((book) => book !== current.value).slice(0, OTHERS_SHOWN))

const readFile = computed(() => {
  const book = current.value
  if (!book) return null
  if (book.readFileId !== null) return { bookId: book.bookId, fileId: book.readFileId, fileFormat: book.readFileFormat }
  return { bookId: book.bookId, fileId: book.audioFileId ?? book.fileId, fileFormat: book.audioFileFormat ?? book.fileFormat }
})
const listenFile = computed(() => {
  const book = current.value
  if (!book || book.readFileId === null || !book.audioFileId) return null
  return { bookId: book.bookId, fileId: book.audioFileId, fileFormat: book.audioFileFormat ?? null }
})
const continueIcon = computed(() => (readFile.value?.fileFormat && isAudioFormat(readFile.value.fileFormat) ? Headphones : Play))

const daysLeft = computed(() => {
  const left = current.value?.secondsLeft
  const daily = data.value?.dailySeconds ?? 0
  if (left == null || daily <= 0) return null
  const days = Math.max(1, Math.ceil(left / daily))
  return days <= FARTHEST_FINISH_DAYS ? days : null
})
const finish = computed(() => {
  const days = daysLeft.value
  if (days === null) return null
  if (days >= 7) {
    return {
      full: t('dashboard.widgets.currentlyReading.aboutDaysPace', { count: days }, days),
      short: t('dashboard.widgets.currentlyReading.aboutDays', { count: days }, days),
    }
  }
  const day = formatDate(Date.now() + days * DAY_MS, { weekday: 'long' })
  return { full: t('dashboard.widgets.currentlyReading.doneByPace', { day }), short: t('dashboard.widgets.currentlyReading.doneBy', { day }) }
})

function titleOf(book: CurrentlyReadingBook): string {
  return book.title ?? t('dashboard.common.untitled')
}

function progressText(book: CurrentlyReadingBook): string {
  return formatPercent(Math.round(book.progress) / 100)
}

function choose(bookId: number) {
  chosenId.value = bookId
}
</script>

<template>
  <WidgetCard
    type="currently-reading"
    :title="t('dashboard.widgets.currentlyReading.title')"
    :loading="loading && !data"
    :error="error && !data"
    :empty="current ? null : t('dashboard.widgets.currentlyReading.empty')"
    :glow="current"
    glow-medium="ebook"
    @retry="refresh"
  >
    <template #side>
      <span v-if="size === 'tall'">{{ formatNumber(books.length) }}</span>
      <WidgetSwitch v-else v-model="at" :total="books.length" />
    </template>

    <template #line>
      <div v-if="current" class="flex min-w-0 flex-1 items-center gap-3">
        <RouterLink
          :to="bookLocation(current.bookId)"
          :aria-label="titleOf(current)"
          class="shrink-0 rounded-[3px] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <WidgetCover :key="current.bookId" :book="current" medium="ebook" mini class="h-11 w-7.5 rounded-[3px]" />
        </RouterLink>
        <span class="grid min-w-0 flex-1 gap-1.5">
          <RouterLink
            :to="bookLocation(current.bookId)"
            class="truncate text-[13.5px] font-semibold text-foreground hover:underline focus-visible:underline focus-visible:outline-none"
            >{{ titleOf(current) }}</RouterLink
          >
          <WidgetBar :progress="current.progress" class="h-1" />
        </span>
        <span class="shrink-0 text-xs tabular-nums text-muted-foreground">{{ progressText(current) }}</span>
        <RouterLink
          :to="readLocation(readFile!)"
          :aria-label="t('dashboard.widgets.currentlyReading.continue')"
          :title="t('dashboard.widgets.currentlyReading.continue')"
          class="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <component :is="continueIcon" :size="14" :class="{ 'fill-current': continueIcon === Play }" aria-hidden="true" />
        </RouterLink>
      </div>
    </template>

    <div v-if="current && size === 'tall'" class="flex min-h-0 flex-1 flex-col gap-3">
      <ul class="-mx-1 min-h-0 flex-1 space-y-1 overflow-y-auto px-1 [scrollbar-width:thin]">
        <li v-for="book in books" :key="book.bookId">
          <RouterLink
            :to="bookLocation(book.bookId)"
            class="flex items-center gap-3 rounded-md p-1 transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <WidgetCover :book="book" medium="ebook" mini class="h-12 w-8 rounded-[3px]" />
            <span class="grid min-w-0 flex-1 gap-1">
              <span class="truncate text-[13.5px] font-semibold text-foreground">{{ titleOf(book) }}</span>
              <span v-if="creditText(t, book)" class="truncate text-xs text-muted-foreground">{{ creditText(t, book) }}</span>
              <WidgetBar :progress="book.progress" class="h-1" />
            </span>
            <span class="shrink-0 text-xs tabular-nums text-muted-foreground">{{
              book.secondsLeft == null ? progressText(book) : formatSpan(book.secondsLeft)
            }}</span>
          </RouterLink>
        </li>
      </ul>
      <RouterLink :to="readLocation(readFile!)" :class="[WIDGET_MAIN_ACTION, 'shrink-0']">
        <component :is="continueIcon" :size="14" :class="{ 'fill-current': continueIcon === Play }" aria-hidden="true" />
        <span class="truncate">{{ t('dashboard.widgets.currentlyReading.continueBook', { title: titleOf(current) }) }}</span>
      </RouterLink>
    </div>

    <div v-else-if="current" class="flex min-h-0 flex-1">
      <RouterLink
        :to="bookLocation(current.bookId)"
        :aria-label="titleOf(current)"
        class="h-39 w-26 shrink-0 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <WidgetCover :key="current.bookId" :book="current" medium="ebook" class="h-39 w-26 rounded-md" />
      </RouterLink>

      <div class="ms-4 flex min-w-0 flex-1 flex-col @[700px]:ms-5">
        <h3 :class="[WIDGET_BOOK_TITLE, '@[700px]:text-[22px]']">
          <RouterLink :to="bookLocation(current.bookId)" class="hover:underline focus-visible:underline focus-visible:outline-none">
            {{ titleOf(current) }}
          </RouterLink>
        </h3>
        <p v-if="creditText(t, current)" class="shrink-0 truncate text-[13px] text-muted-foreground">{{ creditText(t, current) }}</p>

        <!-- One line high: where the finish day does not fit beside the time left, it wraps out of sight. -->
        <p class="mt-auto mb-1.5 flex h-5 shrink-0 flex-wrap items-baseline gap-x-2 overflow-hidden">
          <span class="text-[15px] leading-5 font-[650] text-foreground">{{
            current.secondsLeft == null
              ? t('dashboard.widgets.currentlyReading.percentRead', { percent: progressText(current) })
              : t('dashboard.widgets.currentlyReading.timeLeft', { time: formatSpan(current.secondsLeft) })
          }}</span>
          <span v-if="finish" :title="finish.full" class="text-[13px] leading-5 text-muted-foreground">{{ finish.short }}</span>
        </p>
        <WidgetBar :progress="current.progress" class="h-1.75 shrink-0" />
        <div class="mt-3.5 flex gap-2">
          <RouterLink :to="readLocation(readFile!)" :class="[WIDGET_MAIN_ACTION, 'max-sm:flex-1']">
            <component :is="continueIcon" :size="14" :class="{ 'fill-current': continueIcon === Play }" aria-hidden="true" />
            {{ t('dashboard.widgets.currentlyReading.continue') }}
          </RouterLink>
          <RouterLink v-if="listenFile" :to="readLocation(listenFile)" :class="[WIDGET_ACTION, 'max-sm:flex-1']">
            <Headphones :size="14" aria-hidden="true" />
            {{ t('dashboard.widgets.currentlyReading.listen') }}
          </RouterLink>
        </div>
      </div>

      <div
        v-if="others.length > 0"
        role="group"
        :aria-label="t('dashboard.widgets.currentlyReading.others')"
        class="ms-6 hidden shrink-0 gap-3.25 @[520px]:flex @[700px]:ms-8"
      >
        <button
          v-for="book in others"
          :key="book.bookId"
          type="button"
          :title="titleOf(book)"
          :aria-label="t('dashboard.widgets.currentlyReading.switchTo', { title: titleOf(book) })"
          class="group/other flex w-21.25 flex-col gap-1.5 rounded-[5px] nth-3:hidden @[700px]:nth-3:flex focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          @click="choose(book.bookId)"
        >
          <WidgetCover
            :book="book"
            medium="ebook"
            class="h-31.75 w-21.25 rounded-[5px] transition-transform duration-150 group-hover/other:-translate-y-0.75 motion-reduce:transform-none"
          />
          <WidgetBar :progress="book.progress" class="h-1 w-full" />
          <span class="w-full text-center text-xs leading-none tabular-nums text-muted-foreground">{{
            book.secondsLeft == null ? progressText(book) : formatSpan(book.secondsLeft)
          }}</span>
        </button>
      </div>
    </div>
  </WidgetCard>
</template>
