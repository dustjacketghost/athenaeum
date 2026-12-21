<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { BookOpen, Headphones } from '@lucide/vue'
import type { UpcomingReleaseWidgetItem } from '@bookorbit/types'

import { hideOnError } from '@/features/book/lib/metadata-fetch'
import { useUpcomingReleasesWidget } from '../../composables/useUpcomingReleasesWidget'
import { useWidgetSize } from '../../composables/useWidgetSize'
import WidgetCard from '../WidgetCard.vue'

const { data, loading, error, refresh } = useUpcomingReleasesWidget()
const { t, locale } = useI18n()
const router = useRouter()
const { size } = useWidgetSize()

/** Fork: the narrow card shows the day as a calendar page. */
const day = computed(() => {
  const date = data.value?.date
  if (!date) return null
  const value = new Date(`${date}T00:00:00`)
  return {
    weekday: value.toLocaleDateString(locale.value, { weekday: 'short' }),
    number: value.toLocaleDateString(locale.value, { day: 'numeric' }),
    month: value.toLocaleDateString(locale.value, { month: 'long' }),
  }
})
const fan = computed(() => (data.value?.items ?? []).slice(0, 3))
const total = computed(() => {
  const count = data.value?.total ?? 0
  return t('dashboard.widgets.upcomingReleases.books', { count }, count)
})

function localToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

const dayLabel = computed(() => {
  const date = data.value?.date
  if (!date) return ''
  if (date === localToday()) return t('dashboard.widgets.upcomingReleases.today')
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale.value, { weekday: 'short', month: 'short', day: 'numeric' })
})

const moreCount = computed(() => (data.value ? Math.max(0, data.value.total - data.value.items.length) : 0))

const emptyText = computed(() => {
  if (loading.value || error.value) return null
  if (!data.value) return t('dashboard.widgets.upcomingReleases.noAccess')
  return data.value.items.length === 0 ? t('dashboard.widgets.upcomingReleases.empty') : null
})

function authorLine(item: UpcomingReleaseWidgetItem): string {
  const series = item.seriesName ? (item.seriesIndex === null ? item.seriesName : `${item.seriesName} #${item.seriesIndex}`) : null
  return [item.authors.join(', '), series].filter(Boolean).join(' · ')
}

/** The reader's own requests still to come, soonest first: where the widget's books live. */
const UPCOMING_REQUESTS_QUERY = { tab: 'mine', tracking: 'not_yet_released', sort: 'publishedDate', dir: 'asc' }

function openRequests() {
  void router.push({ name: 'book-requests', query: UPCOMING_REQUESTS_QUERY })
}

function openRequest(item: UpcomingReleaseWidgetItem) {
  void router.push({ name: 'book-request-detail', params: { id: item.id }, query: { tab: 'mine' } })
}

function handleRetry() {
  void refresh()
}
</script>

<template>
  <WidgetCard
    type="upcoming-releases"
    :title="t('dashboard.widgets.upcomingReleases.title')"
    :loading="loading && !data"
    :error="error && !data"
    :empty="emptyText"
    skeleton="rows"
    @retry="handleRetry"
  >
    <template #side>
      <span v-if="dayLabel" class="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary" data-testid="upcoming-day">{{
        dayLabel
      }}</span>
    </template>

    <template #line>
      <button
        v-if="data"
        type="button"
        class="flex min-w-0 flex-1 items-center gap-3 rounded-sm text-start focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        @click="openRequests"
      >
        <span class="text-[13.5px] font-semibold whitespace-nowrap text-foreground">{{ dayLabel }}</span>
        <span class="truncate text-xs text-muted-foreground">{{ total }}</span>
        <span class="ms-auto flex shrink-0 ps-2" aria-hidden="true">
          <span v-for="item in fan" :key="item.id" class="-ms-2 h-10 w-7 overflow-hidden rounded-xs bg-muted shadow-[0_0_0_1.5px_var(--card)]">
            <img v-if="item.coverUrl" :src="item.coverUrl" alt="" class="h-full w-full object-cover" loading="lazy" @error="hideOnError" />
          </span>
        </span>
      </button>
    </template>

    <button
      v-if="data && size === 'narrow'"
      type="button"
      class="flex min-h-0 flex-1 flex-col items-center justify-center gap-2.5 rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      @click="openRequests"
    >
      <span v-if="day" class="flex w-16 flex-col overflow-hidden rounded-lg border border-border bg-background/50 text-center">
        <span class="bg-primary py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary-foreground">{{ day.weekday }}</span>
        <span class="pt-1 text-2xl leading-none font-bold tabular-nums text-foreground">{{ day.number }}</span>
        <span class="pb-1 text-[10px] text-muted-foreground">{{ day.month }}</span>
      </span>
      <span class="flex" aria-hidden="true">
        <span
          v-for="item in fan"
          :key="item.id"
          class="-ms-2.5 h-11 w-7.5 overflow-hidden rounded-xs bg-muted shadow-[0_0_0_1.5px_var(--card)] first:ms-0"
        >
          <img v-if="item.coverUrl" :src="item.coverUrl" alt="" class="h-full w-full object-cover" loading="lazy" @error="hideOnError" />
        </span>
      </span>
      <span class="text-xs font-semibold text-foreground">{{ total }}</span>
    </button>

    <ul
      v-else-if="data && size === 'wide'"
      class="-mx-1 flex min-h-0 flex-1 gap-4 overflow-x-auto px-1 [scrollbar-width:thin]"
      data-testid="upcoming-wide"
    >
      <li v-for="item in data.items" :key="item.id" class="w-24 shrink-0">
        <button
          type="button"
          class="flex w-full flex-col gap-1.5 rounded-sm text-start focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          @click="openRequest(item)"
        >
          <span class="relative block h-31 w-full overflow-hidden rounded-md bg-muted">
            <img v-if="item.coverUrl" :src="item.coverUrl" alt="" class="h-full w-full object-cover" loading="lazy" @error="hideOnError" />
          </span>
          <span class="truncate text-xs font-semibold leading-tight text-foreground">{{ item.title }}</span>
          <span class="flex items-center gap-1 text-muted-foreground">
            <BookOpen v-if="item.formats.includes('ebook')" :size="12" :aria-label="t('dashboard.widgets.upcomingReleases.ebook')" />
            <Headphones v-if="item.formats.includes('audiobook')" :size="12" :aria-label="t('dashboard.widgets.upcomingReleases.audiobook')" />
          </span>
        </button>
      </li>
      <li class="w-24 shrink-0">
        <button
          type="button"
          class="grid h-31 w-full place-items-center rounded-md bg-primary/10 px-2 text-center text-[12px] font-medium text-primary transition-colors hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          data-testid="upcoming-open"
          @click="openRequests"
        >
          {{ moreCount > 0 ? t('dashboard.widgets.upcomingReleases.more', { count: moreCount }) : t('dashboard.widgets.upcomingReleases.open') }}
        </button>
      </li>
    </ul>

    <template v-else-if="data">
      <ul class="-mx-1 flex-1 space-y-1 overflow-y-auto px-1 [scrollbar-width:thin]" data-testid="upcoming-list">
        <li v-for="item in data.items" :key="item.id">
          <button
            type="button"
            class="flex w-full items-center gap-2.5 rounded-md p-1 text-left transition-colors hover:bg-muted/60"
            @click="openRequest(item)"
          >
            <span class="relative h-10 w-7 shrink-0 overflow-hidden rounded-xs bg-muted">
              <img v-if="item.coverUrl" :src="item.coverUrl" alt="" class="h-full w-full object-cover" loading="lazy" @error="hideOnError" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-xs font-semibold leading-tight text-foreground">{{ item.title }}</span>
              <span class="block truncate text-[11px] text-muted-foreground">{{ authorLine(item) }}</span>
            </span>
            <span class="flex shrink-0 items-center gap-1 text-muted-foreground">
              <BookOpen v-if="item.formats.includes('ebook')" :size="12" :aria-label="t('dashboard.widgets.upcomingReleases.ebook')" />
              <Headphones v-if="item.formats.includes('audiobook')" :size="12" :aria-label="t('dashboard.widgets.upcomingReleases.audiobook')" />
              <span v-if="item.available" class="rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-medium text-primary">{{
                t('dashboard.widgets.upcomingReleases.inLibrary')
              }}</span>
            </span>
          </button>
        </li>
      </ul>
      <button
        type="button"
        class="mt-1.5 w-full rounded-lg bg-primary/10 py-1.5 text-[12px] font-medium text-primary transition-colors hover:bg-primary/20"
        data-testid="upcoming-open"
        @click="openRequests"
      >
        {{ moreCount > 0 ? t('dashboard.widgets.upcomingReleases.more', { count: moreCount }) : t('dashboard.widgets.upcomingReleases.open') }}
      </button>
    </template>
  </WidgetCard>
</template>
