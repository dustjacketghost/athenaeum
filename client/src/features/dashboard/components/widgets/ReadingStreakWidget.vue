<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useElementSize } from '@vueuse/core'
import { Flame, Trophy } from '@lucide/vue'

import { formatDate, formatNumber } from '@/i18n/formatters'
import { formatSpan } from '@/features/statistics/shared/lib/format'
import { fetchReadingStreak } from '../../api/dashboard-widget.api'
import { useWidgetData } from '../../composables/useWidgetData'
import { useWidgetSize } from '../../composables/useWidgetSize'
import { readingCalendar, type CalendarDay, type ReadingLevel } from '../../lib/reading-calendar'
import WidgetCard from '../WidgetCard.vue'

// Fork: Hads prefers the earlier streak card (flame and number) to upstream's reading calendar.
// The wide size brings upstream's calendar back beside it.
const DAY_SIZE = 12.5
const DAY_GAP = 3
const MAX_WEEKS = 53
/** Room for the calendar in a wide card, until the card has been measured. */
const WIDE_CALENDAR = 440

const LEVEL_CLASS: Record<ReadingLevel, string> = {
  0: 'bg-muted-foreground/17',
  1: 'bg-primary/32',
  2: 'bg-primary/54',
  3: 'bg-primary/77',
  4: 'bg-primary',
}

const { t } = useI18n()
const { data, loading, error, refresh } = useWidgetData(fetchReadingStreak)
const { size } = useWidgetSize()

const empty = computed(() =>
  data.value && data.value.currentStreak === 0 && data.value.longestStreak === 0 ? t('dashboard.widgets.readingStreak.empty') : null,
)

const calendarEl = ref<HTMLElement | null>(null)
const { width } = useElementSize(calendarEl)
/** As many weeks as keep the days square. */
const weeks = computed(() => Math.min(MAX_WEEKS, Math.max(1, Math.floor(((width.value || WIDE_CALENDAR) + DAY_GAP) / (DAY_SIZE + DAY_GAP)))))
const calendar = computed(() => {
  const { startDate, dailyMinutes } = data.value ?? {}
  return size.value === 'wide' && startDate && dailyMinutes?.length ? readingCalendar(startDate, dailyMinutes, weeks.value) : null
})

function dayText(day: CalendarDay): string {
  const date = formatDate(day.date, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  return day.minutes > 0
    ? t('dashboard.widgets.readingStreak.dayRead', { date, time: formatSpan(day.minutes * 60) })
    : t('dashboard.widgets.readingStreak.dayNone', { date })
}

function monthText(month: Date | null): string {
  return month ? formatDate(month, { month: 'short', timeZone: 'UTC' }) : ''
}
</script>

<template>
  <WidgetCard
    type="reading-streak"
    :title="t('dashboard.widgets.readingStreak.title')"
    :short-title="t('dashboard.widgets.readingStreak.shortTitle')"
    :loading="loading && !data"
    :error="error && !data"
    :empty="empty"
    skeleton="rows"
    @retry="refresh"
  >
    <template #line>
      <p v-if="data" class="flex min-w-0 flex-1 items-center gap-3">
        <span class="flex items-baseline gap-1.5 whitespace-nowrap">
          <span class="text-2xl font-bold tabular-nums">{{ formatNumber(data.currentStreak) }}</span>
          <span class="text-xs text-muted-foreground">{{
            t('dashboard.widgets.readingStreak.streakLabel', { count: data.currentStreak }, data.currentStreak)
          }}</span>
        </span>
        <span class="ms-auto flex items-center gap-1.5" aria-hidden="true">
          <span v-for="(active, i) in data.lastSevenDays" :key="i" class="size-2.5 rounded-full" :class="active ? 'bg-primary' : 'bg-muted'" />
        </span>
      </p>
    </template>

    <div v-if="data" class="flex min-h-0 flex-1 items-center gap-6">
      <div class="flex min-w-0 flex-1 flex-col items-center justify-center gap-2.5" :class="{ 'max-w-56': size === 'wide' }">
        <div class="mb-1 flex flex-col items-center">
          <div class="flex items-baseline gap-1">
            <Flame :size="20" class="text-orange-500" aria-hidden="true" />
            <span class="text-3xl font-bold tabular-nums">{{ formatNumber(data.currentStreak) }}</span>
          </div>
          <span class="text-xs text-muted-foreground">{{
            t('dashboard.widgets.readingStreak.streakLabel', { count: data.currentStreak }, data.currentStreak)
          }}</span>
        </div>

        <div class="flex items-center gap-1 text-xs text-muted-foreground">
          <Trophy :size="12" aria-hidden="true" />
          <span>{{ t('dashboard.widgets.readingStreak.best', { count: data.longestStreak }, data.longestStreak) }}</span>
        </div>

        <template v-if="size !== 'narrow'">
          <div class="flex items-center gap-1.5" aria-hidden="true">
            <div v-for="(active, i) in data.lastSevenDays" :key="i" class="h-3 w-3 rounded-full" :class="active ? 'bg-primary' : 'bg-muted'" />
          </div>
          <p class="text-[11px] text-muted-foreground">{{ t('dashboard.widgets.readingStreak.lastSevenDays') }}</p>
        </template>
      </div>

      <div
        v-if="size === 'wide'"
        ref="calendarEl"
        role="img"
        class="min-w-0 flex-[2]"
        :aria-label="t('dashboard.widgets.readingStreak.calendar', { count: weeks }, weeks)"
        :style="{ '--weeks': weeks }"
      >
        <template v-if="calendar">
          <div class="mb-1.25 grid h-2.75 grid-cols-[repeat(var(--weeks),minmax(0,1fr))] gap-0.75 text-[11px] leading-none text-muted-foreground">
            <span v-for="(month, index) in calendar.months" :key="index" class="w-0 whitespace-nowrap">{{ monthText(month) }}</span>
          </div>
          <div class="grid grid-flow-col grid-cols-[repeat(var(--weeks),minmax(0,1fr))] grid-rows-[repeat(7,12.5px)] gap-0.75">
            <span
              v-for="day in calendar.days"
              :key="day.date.getTime()"
              :title="dayText(day)"
              class="rounded-[3px]"
              :class="[LEVEL_CLASS[day.level], day.isToday ? 'ring-[1.5px] ring-foreground ring-inset' : '']"
            />
          </div>
        </template>
      </div>
    </div>
  </WidgetCard>
</template>
