<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { BookOpen, ChevronLeft, ChevronRight, Clock, Flame, Headphones, Quote, Sparkles, Star, Target } from '@lucide/vue'

import { Button } from '@/components/ui/button'
import { useCurrentRatingScale } from '@/features/book/lib/rating-scale'
import { authorInitials } from '@/features/author/lib/author-identity'
import { bookCoverStyle } from '@/features/book/lib/book-cover'
import { formatNumber, formatPercent } from '@/i18n/formatters'
import YearReviewCover from '../components/YearReviewCover.vue'
import { useYearReview } from '../composables/useYearReview'
import {
  canGoBack,
  canGoForward,
  changeFromLastYear,
  dayLabel,
  defaultReviewYear,
  formatDuration,
  hourLabel,
  hoursOf,
  isEmptyYear,
  monthBars,
  monthLabel,
  parseReviewYear,
  personalityKey,
  weekdayLabel,
} from '../lib/year-review-format'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { format: formatRating } = useCurrentRatingScale()

const year = computed(() => parseReviewYear(route.params.year) ?? defaultReviewYear())
const { review, loading, error } = useYearReview(year)

const hasPrevious = computed(() => canGoBack(year.value))
const hasNext = computed(() => canGoForward(year.value))
const empty = computed(() => (review.value ? isEmptyYear(review.value) : false))
const totals = computed(() => review.value?.totals)
const bars = computed(() => (review.value ? monthBars(review.value.months) : []))
const listeningShare = computed(() => {
  const all = totals.value?.totalSeconds ?? 0
  return all > 0 ? (totals.value?.listeningSeconds ?? 0) / all : 0
})
const finishedHeading = computed(() => {
  const shown = review.value?.finishedBooks.length ?? 0
  const count = totals.value?.booksFinished ?? 0
  return count > shown ? t('yearReview.finishedSome', { shown, count }) : t('yearReview.finished', { count: shown })
})
const booksChange = computed(() => changeFromLastYear(totals.value?.booksFinished ?? 0, review.value?.previousYear?.booksFinished))
const timeChange = computed(() => changeFromLastYear(totals.value?.totalSeconds ?? 0, review.value?.previousYear?.totalSeconds))
const throughLabel = computed(() => (review.value?.partial ? t('yearReview.through', { day: dayLabel(review.value.throughDay) }) : ''))
const goalPercent = computed(() => {
  const goal = review.value?.goal
  return goal && goal.target > 0 ? Math.min(100, Math.round((goal.reached / goal.target) * 100)) : 0
})
const goalStyle = computed(() => ({ width: `${goalPercent.value}%` }))
const personality = computed(() => (review.value?.personality ? personalityKey(review.value.personality.code) : null))
const habits = computed(() => {
  const r = review.value
  if (!r) return []
  return [
    r.busiestMonth !== null && { key: 'month', label: t('yearReview.habits.busiestMonth'), value: monthLabel(r.busiestMonth) },
    r.busiestWeekday !== null && { key: 'weekday', label: t('yearReview.habits.busiestWeekday'), value: weekdayLabel(r.busiestWeekday) },
    r.busiestHour !== null && { key: 'hour', label: t('yearReview.habits.busiestHour'), value: hourLabel(r.busiestHour) },
    r.busiestDay && {
      key: 'day',
      label: t('yearReview.habits.busiestDay'),
      value: t('yearReview.habits.dayValue', { day: dayLabel(r.busiestDay.day), time: formatDuration(r.busiestDay.seconds) }),
    },
    r.longestStreak && {
      key: 'streak',
      label: t('yearReview.habits.longestStreak'),
      value: t('yearReview.habits.streakValue', { count: r.longestStreak.days }),
    },
    r.longestSession && {
      key: 'session',
      label: t('yearReview.habits.longestSession'),
      value: r.longestSession.book?.title
        ? t('yearReview.habits.sessionWithBook', { time: formatDuration(r.longestSession.seconds), title: r.longestSession.book.title })
        : formatDuration(r.longestSession.seconds),
    },
  ].filter((h): h is { key: string; label: string; value: string } => Boolean(h))
})
const maxGenreSeconds = computed(() => Math.max(1, ...(review.value?.topGenres.map((g) => g.seconds) ?? [])))

function barStyle(pct: number) {
  return { height: `${pct}%` }
}

function genreStyle(seconds: number) {
  return { width: `${Math.max(4, (seconds / maxGenreSeconds.value) * 100)}%` }
}

function authorPhoto(authorId: number) {
  return `/api/v1/authors/${authorId}/thumbnail`
}

function initialsStyle(name: string) {
  return bookCoverStyle(name)
}

function bookRoute(bookId: number | null) {
  return bookId === null ? undefined : { name: 'book-detail', params: { bookId } }
}

function goTo(next: number) {
  void router.replace({ name: 'year-review', params: { year: String(next) } })
}

function handlePrevious() {
  goTo(year.value - 1)
}

function handleNext() {
  goTo(year.value + 1)
}
</script>

<template>
  <div class="h-full overflow-y-auto">
    <div class="mx-auto max-w-4xl space-y-4 pb-8">
      <header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div class="space-y-1">
          <h1 class="text-base font-semibold text-foreground">{{ t('yearReview.title') }}</h1>
          <p class="text-sm text-muted-foreground">{{ t('yearReview.description') }}</p>
        </div>
        <div class="flex items-center gap-1 self-start rounded-lg border border-border bg-muted/50 p-1">
          <Button
            variant="ghost"
            size="icon-sm"
            :disabled="!hasPrevious"
            :aria-label="t('yearReview.previousYear')"
            data-testid="year-review-previous"
            @click="handlePrevious"
          >
            <ChevronLeft class="size-4" />
          </Button>
          <span class="min-w-14 text-center text-sm font-semibold tabular-nums text-foreground" data-testid="year-review-year">{{ year }}</span>
          <Button
            variant="ghost"
            size="icon-sm"
            :disabled="!hasNext"
            :aria-label="t('yearReview.nextYear')"
            data-testid="year-review-next"
            @click="handleNext"
          >
            <ChevronRight class="size-4" />
          </Button>
        </div>
      </header>

      <p v-if="loading && !review" class="text-sm text-muted-foreground" role="status">{{ t('common.loading') }}</p>
      <p v-else-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>

      <section v-else-if="review && empty" class="rounded-xl border border-border bg-card p-8 text-center" data-testid="year-review-empty">
        <Sparkles class="mx-auto mb-3 size-8 text-muted-foreground" />
        <p class="text-sm font-medium text-foreground">{{ t('yearReview.empty.title', { year }) }}</p>
        <p class="mt-1 text-sm text-muted-foreground">{{ t('yearReview.empty.body') }}</p>
      </section>

      <template v-else-if="review && totals">
        <section class="rounded-xl border border-border bg-gradient-to-br from-primary/15 via-card to-card p-5 sm:p-6" data-testid="year-review-hero">
          <p class="text-xs font-medium tracking-wide text-primary uppercase">{{ t('yearReview.heroKicker', { year }) }}</p>
          <div class="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <p class="text-3xl font-bold tabular-nums text-foreground" data-testid="year-review-books">{{ formatNumber(totals.booksFinished) }}</p>
              <p class="text-xs text-muted-foreground">{{ t('yearReview.stats.booksFinished', { count: totals.booksFinished }) }}</p>
            </div>
            <div>
              <p class="text-3xl font-bold tabular-nums text-foreground">{{ formatNumber(hoursOf(totals.totalSeconds)) }}</p>
              <p class="text-xs text-muted-foreground">{{ t('yearReview.stats.hours') }}</p>
            </div>
            <div>
              <p class="text-3xl font-bold tabular-nums text-foreground">{{ formatNumber(totals.activeDays) }}</p>
              <p class="text-xs text-muted-foreground">{{ t('yearReview.stats.activeDays', { count: totals.activeDays }) }}</p>
            </div>
            <div>
              <p class="text-3xl font-bold tabular-nums text-foreground">{{ formatNumber(totals.pages) }}</p>
              <p class="text-xs text-muted-foreground">{{ t('yearReview.stats.pages', { count: totals.pages }) }}</p>
            </div>
          </div>
          <div class="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span class="inline-flex items-center gap-1"
              ><BookOpen class="size-3.5" />{{ t('yearReview.reading', { time: formatDuration(totals.readingSeconds) }) }}</span
            >
            <span class="inline-flex items-center gap-1"
              ><Headphones class="size-3.5" />{{
                t('yearReview.listening', { time: formatDuration(totals.listeningSeconds), share: formatPercent(listeningShare) })
              }}</span
            >
            <span v-if="totals.rereads > 0">{{ t('yearReview.stats.rereads', { count: totals.rereads }) }}</span>
            <span v-if="totals.highlights > 0">{{ t('yearReview.stats.highlights', { count: totals.highlights }) }}</span>
            <span v-if="throughLabel">{{ throughLabel }}</span>
          </div>
          <p
            v-if="review.previousYear && (booksChange !== null || timeChange !== null)"
            class="mt-3 text-sm text-foreground"
            data-testid="year-review-compare"
          >
            <span v-if="booksChange !== null">{{
              t('yearReview.compare', {
                year: review.previousYear.year,
                books: review.previousYear.booksFinished,
                change: booksChange >= 0 ? `+${booksChange}%` : `${booksChange}%`,
              })
            }}</span>
            <span v-if="timeChange !== null" class="text-muted-foreground">
              {{ t('yearReview.compareTime', { change: timeChange >= 0 ? `+${timeChange}%` : `${timeChange}%` }) }}
            </span>
          </p>
        </section>

        <section v-if="review.goal" class="rounded-xl border border-border bg-card p-4" data-testid="year-review-goal">
          <div class="flex items-center justify-between gap-2 text-sm">
            <span class="inline-flex items-center gap-1.5 font-medium text-foreground"
              ><Target class="size-4 text-primary" />{{ t('yearReview.goal.title') }}</span
            >
            <span class="text-muted-foreground tabular-nums">{{
              t('yearReview.goal.progress', { reached: review.goal.reached, target: review.goal.target })
            }}</span>
          </div>
          <div class="mt-2 h-2 overflow-hidden rounded-full bg-muted">
            <div class="h-full rounded-full bg-primary" :style="goalStyle" />
          </div>
          <p v-if="review.goal.metOn" class="mt-2 text-xs text-muted-foreground">
            {{ t('yearReview.goal.metOn', { day: dayLabel(review.goal.metOn) }) }}
          </p>
        </section>

        <section v-if="personality" class="rounded-xl border border-border bg-card p-4" data-testid="year-review-personality">
          <p class="text-xs font-medium tracking-wide text-muted-foreground uppercase">{{ t('yearReview.personality.kicker') }}</p>
          <p class="mt-1 flex items-center gap-2 text-lg font-semibold text-foreground">
            <Sparkles class="size-5 text-primary" />{{ t(`yearReview.personality.${personality}.name`) }}
          </p>
          <p class="mt-1 text-sm text-muted-foreground">{{ t(`yearReview.personality.${personality}.body`) }}</p>
        </section>

        <section class="rounded-xl border border-border bg-card p-4">
          <h2 class="text-sm font-semibold text-foreground">{{ t('yearReview.months.title') }}</h2>
          <div class="mt-4 flex h-40 items-end gap-1.5 sm:gap-2">
            <div
              v-for="bar in bars"
              :key="bar.month"
              class="flex h-full min-w-0 flex-1 flex-col items-center gap-1"
              :title="formatDuration(bar.seconds)"
            >
              <div class="flex w-full flex-1 flex-col justify-end overflow-hidden rounded-sm">
                <div class="w-full bg-primary/40" :style="barStyle(bar.listeningPct)" />
                <div class="w-full bg-primary" :style="barStyle(bar.readingPct)" />
              </div>
              <span class="text-[10px] text-muted-foreground">{{ bar.label }}</span>
              <span class="text-[10px] font-medium tabular-nums text-foreground">{{ bar.booksFinished || '' }}</span>
            </div>
          </div>
          <div class="mt-3 flex gap-4 text-xs text-muted-foreground">
            <span class="inline-flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-primary" />{{ t('yearReview.months.reading') }}</span>
            <span class="inline-flex items-center gap-1.5"
              ><span class="size-2.5 rounded-sm bg-primary/40" />{{ t('yearReview.months.listening') }}</span
            >
            <span>{{ t('yearReview.months.booksLegend') }}</span>
          </div>
        </section>

        <section v-if="habits.length" class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div v-for="habit in habits" :key="habit.key" class="rounded-xl border border-border bg-card p-4">
            <p class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Flame v-if="habit.key === 'streak'" class="size-3.5" />
              <Clock v-else class="size-3.5" />
              {{ habit.label }}
            </p>
            <p class="mt-1 text-sm font-semibold text-foreground">{{ habit.value }}</p>
          </div>
        </section>

        <section v-if="review.topBooks.length" class="rounded-xl border border-border bg-card p-4" data-testid="year-review-top-books">
          <h2 class="text-sm font-semibold text-foreground">{{ t('yearReview.topBooks') }}</h2>
          <div class="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
            <component
              :is="book.bookId === null ? 'div' : RouterLink"
              v-for="(book, i) in review.topBooks"
              :key="`${book.bookId}-${i}`"
              :to="bookRoute(book.bookId)"
              class="group min-w-0"
            >
              <YearReviewCover :book="book" />
              <p class="mt-1.5 truncate text-xs font-medium text-foreground group-hover:underline">{{ i + 1 }}. {{ book.title }}</p>
              <p class="text-xs text-muted-foreground">{{ formatDuration(book.seconds) }}</p>
            </component>
          </div>
        </section>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <section v-if="review.topAuthors.length" class="rounded-xl border border-border bg-card p-4">
            <h2 class="text-sm font-semibold text-foreground">{{ t('yearReview.topAuthors') }}</h2>
            <ul class="mt-3 space-y-2.5">
              <li v-for="author in review.topAuthors" :key="author.authorId">
                <RouterLink :to="{ name: 'author-detail', params: { id: author.authorId } }" class="flex items-center gap-3 hover:underline">
                  <img
                    v-if="author.hasPhoto"
                    :src="authorPhoto(author.authorId)"
                    alt=""
                    class="size-9 shrink-0 rounded-full object-cover"
                    loading="lazy"
                  />
                  <span
                    v-else
                    class="flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                    :style="initialsStyle(author.name)"
                  >
                    {{ authorInitials(author.name) }}
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-sm font-medium text-foreground">{{ author.name }}</span>
                    <span class="block text-xs text-muted-foreground">
                      {{ t('yearReview.authorLine', { count: author.books, time: formatDuration(author.seconds) }) }}
                    </span>
                  </span>
                </RouterLink>
              </li>
            </ul>
          </section>

          <section v-if="review.topGenres.length" class="rounded-xl border border-border bg-card p-4">
            <h2 class="text-sm font-semibold text-foreground">{{ t('yearReview.topGenres') }}</h2>
            <ul class="mt-3 space-y-2.5">
              <li v-for="genre in review.topGenres" :key="genre.name">
                <div class="flex items-baseline justify-between gap-2 text-sm">
                  <span class="truncate font-medium text-foreground">{{ genre.name }}</span>
                  <span class="shrink-0 text-xs text-muted-foreground">{{ formatDuration(genre.seconds) }}</span>
                </div>
                <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div class="h-full rounded-full bg-primary/70" :style="genreStyle(genre.seconds)" />
                </div>
              </li>
            </ul>
          </section>
        </div>

        <section v-if="review.highlight" class="rounded-xl border border-border bg-card p-5" data-testid="year-review-highlight">
          <p class="inline-flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            <Quote class="size-3.5" />{{ t('yearReview.highlight') }}
          </p>
          <blockquote class="mt-2 border-l-2 border-primary pl-3 text-base text-foreground italic">{{ review.highlight.text }}</blockquote>
          <p v-if="review.highlight.note" class="mt-2 text-sm text-muted-foreground">{{ review.highlight.note }}</p>
          <p class="mt-2 text-xs text-muted-foreground">{{ review.highlight.book.title }}</p>
        </section>

        <section v-if="review.finishedBooks.length" class="rounded-xl border border-border bg-card p-4" data-testid="year-review-finished">
          <h2 class="text-sm font-semibold text-foreground">{{ finishedHeading }}</h2>
          <div class="mt-3 grid grid-cols-4 gap-3 sm:grid-cols-6 lg:grid-cols-8">
            <component
              :is="book.bookId === null ? 'div' : RouterLink"
              v-for="(book, i) in review.finishedBooks"
              :key="`${book.bookId}-${i}`"
              :to="bookRoute(book.bookId)"
              class="relative min-w-0"
              :title="book.title ?? ''"
            >
              <YearReviewCover :book="book" />
              <span
                v-if="book.rating !== null"
                class="absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white"
              >
                <Star class="size-2.5 fill-current" />{{ formatRating(book.rating) }}
              </span>
            </component>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>
