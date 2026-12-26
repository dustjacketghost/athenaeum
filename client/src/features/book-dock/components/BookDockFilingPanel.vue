<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BookDockFilingProgress } from '@bookorbit/types'

import { formatNumber } from '@/i18n/formatters'
import BookDockFilingBar from './BookDockFilingBar.vue'

/** What the finalize window shows once Start is pressed. */
const props = defineProps<{
  /** Null until the server has counted the files. */
  progress: BookDockFilingProgress | null
  expectedTotal: number
}>()

const emit = defineEmits<{ hide: []; stop: [] }>()

const { t } = useI18n()

const total = computed(() => props.progress?.total || props.expectedTotal)
const done = computed(() => props.progress?.done ?? 0)
const failed = computed(() => props.progress?.failed ?? 0)
const stopping = computed(() => props.progress?.status === 'stopping')
const countText = computed(() => t('bookDock.filing.count', { done: formatNumber(done.value), total: formatNumber(total.value) }))
const currentText = computed(() =>
  stopping.value ? t('bookDock.filing.stopping') : (props.progress?.currentTitle ?? t('bookDock.filing.preparing')),
)

function handleHide() {
  emit('hide')
}

function handleStop() {
  emit('stop')
}
</script>

<template>
  <div class="px-5 py-5" data-testid="book-dock-filing-panel">
    <div class="mb-2.5 flex items-baseline justify-between gap-3">
      <span class="text-xl font-semibold text-foreground tabular-nums">{{ countText }}</span>
      <span class="text-sm text-muted-foreground tabular-nums">{{ t('bookDock.filing.left', { count: Math.max(0, total - done) }) }}</span>
    </div>
    <BookDockFilingBar class="h-2.5" :done="done" :total="total" :label="t('bookDock.filing.title', { count: total })" />
    <div class="mt-3 flex min-h-6 items-center gap-3">
      <p class="min-w-0 flex-1 truncate text-sm text-muted-foreground" :title="currentText">{{ currentText }}</p>
      <span
        v-if="failed > 0"
        class="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-700 tabular-nums dark:text-amber-300"
      >
        {{ t('bookDock.filing.notFiled', { count: failed }) }}
      </span>
    </div>
    <div class="mt-4 flex items-center justify-end gap-2">
      <button
        type="button"
        data-testid="book-dock-filing-stop"
        class="h-8 rounded-lg px-4 text-sm text-muted-foreground transition-all hover:text-foreground disabled:opacity-50"
        :disabled="!progress || stopping"
        @click="handleStop"
      >
        {{ t('bookDock.filing.stop') }}
      </button>
      <button
        type="button"
        data-testid="book-dock-filing-hide"
        class="h-8 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-all hover:opacity-90 active:scale-95"
        @click="handleHide"
      >
        {{ t('common.hide') }}
      </button>
    </div>
  </div>
</template>
