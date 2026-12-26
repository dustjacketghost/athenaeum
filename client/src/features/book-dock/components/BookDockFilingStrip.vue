<script setup lang="ts">
import { computed, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { X } from '@lucide/vue'
import type { BookDockFilingProgress } from '@bookorbit/types'

import { formatNumber } from '@/i18n/formatters'
import BookDockFilingBar from './BookDockFilingBar.vue'

/** A filing under way, or just ended, on the Library Dock page while its window is hidden. */
const props = defineProps<{
  filing: BookDockFilingProgress
  /** Its window is still on this page, so it can be opened again. */
  canOpen: boolean
}>()

const emit = defineEmits<{
  open: [runId: string]
  stop: [runId: string]
  dismiss: [runId: string]
}>()

const CLEAN_FINISH_SHOWN_MS = 6000

const { t } = useI18n()

const finished = computed(() => props.filing.status === 'finished')
const stopping = computed(() => props.filing.status === 'stopping')
const filed = computed(() => props.filing.done - props.filing.failed)
const left = computed(() => Math.max(0, props.filing.total - props.filing.done))
const label = computed(() => {
  if (finished.value) return t('bookDock.filing.filed', { count: filed.value })
  return t('bookDock.filing.stripCount', { done: formatNumber(props.filing.done), total: formatNumber(props.filing.total) })
})
const clean = computed(() => finished.value && props.filing.failed === 0 && left.value === 0)

let dismissTimer: ReturnType<typeof setTimeout> | null = null

watch(
  clean,
  (isClean) => {
    if (isClean) dismissTimer = setTimeout(handleDismiss, CLEAN_FINISH_SHOWN_MS)
  },
  { immediate: true },
)

onUnmounted(() => {
  if (dismissTimer) clearTimeout(dismissTimer)
})

function handleOpen() {
  emit('open', props.filing.runId)
}

function handleStop() {
  emit('stop', props.filing.runId)
}

function handleDismiss() {
  emit('dismiss', props.filing.runId)
}
</script>

<template>
  <section
    class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm"
    :aria-label="label"
    data-testid="book-dock-filing-strip"
  >
    <span class="shrink-0 font-medium text-foreground tabular-nums">{{ label }}</span>
    <BookDockFilingBar v-if="!finished" class="h-2 min-w-24 flex-1" :done="filing.done" :total="filing.total" :label="label" />
    <span v-if="filing.failed > 0" class="shrink-0 text-xs font-medium text-amber-700 tabular-nums dark:text-amber-300">
      {{ t('bookDock.filing.notFiled', { count: filing.failed }) }}
    </span>
    <span v-if="stopping" class="shrink-0 text-muted-foreground">{{ t('bookDock.filing.stopping') }}</span>
    <span v-else-if="left > 0" class="shrink-0 text-muted-foreground tabular-nums" :class="finished ? undefined : 'max-sm:hidden'">{{
      t('bookDock.filing.left', { count: left })
    }}</span>
    <span class="ms-auto flex shrink-0 items-center gap-1">
      <button
        v-if="canOpen"
        type="button"
        data-testid="book-dock-filing-open"
        class="h-7 rounded-lg px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        @click="handleOpen"
      >
        {{ t('common.show') }}
      </button>
      <button
        v-if="!finished"
        type="button"
        data-testid="book-dock-filing-strip-stop"
        class="h-7 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        :disabled="stopping"
        @click="handleStop"
      >
        {{ t('bookDock.filing.stop') }}
      </button>
      <button
        v-else
        type="button"
        class="grid size-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :title="t('bookDock.filing.dismiss')"
        :aria-label="t('bookDock.filing.dismiss')"
        @click="handleDismiss"
      >
        <X class="size-3.5" aria-hidden="true" />
      </button>
    </span>
  </section>
</template>
