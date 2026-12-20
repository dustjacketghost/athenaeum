<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Flame, Trophy } from '@lucide/vue'

import { formatNumber } from '@/i18n/formatters'
import { fetchReadingStreak } from '../../api/dashboard-widget.api'
import { useWidgetData } from '../../composables/useWidgetData'
import WidgetCard from '../WidgetCard.vue'

// Fork: Hads prefers the earlier streak card (flame and number) to upstream's reading calendar.
const { t } = useI18n()
const { data, loading, error, refresh } = useWidgetData(fetchReadingStreak)

const empty = computed(() =>
  data.value && data.value.currentStreak === 0 && data.value.longestStreak === 0 ? t('dashboard.widgets.readingStreak.empty') : null,
)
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
    <div v-if="data" class="flex min-h-0 flex-1 flex-col items-center justify-center gap-2.5">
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

      <div class="flex items-center gap-1.5" aria-hidden="true">
        <div v-for="(active, i) in data.lastSevenDays" :key="i" class="h-3 w-3 rounded-full" :class="active ? 'bg-primary' : 'bg-muted'" />
      </div>
      <p class="text-[11px] text-muted-foreground">{{ t('dashboard.widgets.readingStreak.lastSevenDays') }}</p>
    </div>
  </WidgetCard>
</template>
