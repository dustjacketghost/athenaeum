<script setup lang="ts">
import { computed, watch } from 'vue'
import { Loader2 } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import type { StoryGuideReportModel, StoryGuideReportRun } from '@bookorbit/types'

import { Button } from '@/components/ui/button'
import { formatCompactNumber, formatDateTime, formatNumber } from '@/i18n/formatters'
import { useStoryGuideReport } from '../composables/useStoryGuideReport'
import StoryGuideDialog from './sharing/StoryGuideDialog.vue'

/** Fork. Which AI models built the guide, slot by slot, with each one's tries and cost, and the runs it took. */
const props = defineProps<{
  open: boolean
  bookId: number
  fileId: number | null
  bookTitle: string
  returnFocus?: () => HTMLElement | null
}>()

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const { report, state, load, clear } = useStoryGuideReport()

watch(
  () => [props.open, props.bookId, props.fileId] as const,
  ([open]) => {
    if (open) void load(props.bookId, props.fileId)
    else clear()
  },
  { immediate: true },
)

const KNOWN_SLOTS = new Set(['fast', 'careful'])

const totalCost = computed(() => (report.value ? cost(report.value.cost) : ''))
const totalLine = computed(() =>
  report.value ? t('book.storyGuideReport.totalLine', { tries: report.value.tries, failed: formatNumber(report.value.failed) }) : '',
)
const showRuns = computed(() => (report.value?.runs.length ?? 0) > 1)

function cost(value: number | null): string {
  if (value === null) return t('book.storyGuideReport.noCost')
  return formatNumber(value, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 })
}

function slotLabel(model: StoryGuideReportModel): string {
  return t(`book.storyGuideReport.slots.${KNOWN_SLOTS.has(model.slot) ? model.slot : 'other'}`)
}

function roleLabel(model: StoryGuideReportModel): string {
  return t(`book.storyGuideReport.roles.${model.role}`)
}

function modelLine(model: StoryGuideReportModel): string {
  return t('book.storyGuideReport.modelLine', {
    tries: model.tries,
    failed: formatNumber(model.failed),
    tokensIn: formatCompactNumber(model.inputTokens),
    tokensOut: formatCompactNumber(model.outputTokens),
  })
}

function runLine(run: StoryGuideReportRun): string {
  return t('book.storyGuideReport.runLine', {
    kind: t(`book.storyGuideReport.kinds.${run.kind}`),
    status: t(`book.storyGuideReport.statuses.${run.status}`),
  })
}

function runDate(run: StoryGuideReportRun): string {
  const value = run.startedAt ?? run.finishedAt
  return value ? formatDateTime(new Date(value)) : ''
}

function handleRetry() {
  void load(props.bookId, props.fileId)
}

function handleClose() {
  emit('close')
}
</script>

<template>
  <StoryGuideDialog
    :open="open"
    :title="t('book.storyGuideReport.title')"
    :description="t('book.storyGuideReport.description', { title: bookTitle })"
    width="medium"
    :return-focus="returnFocus"
    @close="handleClose"
  >
    <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4 sm:px-[18px]" data-testid="story-guide-report">
      <p v-if="state === 'loading' || state === 'idle'" class="flex items-center gap-2 text-muted-foreground" role="status">
        <Loader2 class="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        {{ t('book.storyGuideReport.loading') }}
      </p>
      <div v-else-if="state === 'failed'" class="flex flex-wrap items-center gap-3" role="alert">
        <p class="text-destructive">{{ t('book.storyGuideReport.failed') }}</p>
        <Button size="sm" variant="outline" data-testid="story-guide-report-retry" @click="handleRetry">{{
          t('book.storyGuideReport.retry')
        }}</Button>
      </div>
      <p v-else-if="!report" class="text-muted-foreground" data-testid="story-guide-report-none">{{ t('book.storyGuideReport.none') }}</p>
      <template v-else>
        <ul class="flex flex-col divide-y divide-border rounded-lg border border-border" data-testid="story-guide-report-models">
          <li v-for="model in report.models" :key="`${model.slot}:${model.model}`" class="flex items-start gap-3 px-3 py-2.5">
            <span class="min-w-0 flex-1">
              <span class="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span class="font-semibold text-foreground">{{ slotLabel(model) }}</span>
                <span
                  class="rounded-full px-1.5 py-px text-[11px]"
                  :class="model.role === 'main' ? 'bg-muted text-muted-foreground' : 'bg-primary/14 text-primary'"
                  data-testid="story-guide-report-role"
                  >{{ roleLabel(model) }}</span
                >
              </span>
              <span class="mt-0.5 block font-mono text-xs break-all text-foreground">{{ model.model }}</span>
              <span class="mt-0.5 block text-xs text-muted-foreground">{{ modelLine(model) }}</span>
            </span>
            <span class="shrink-0 text-xs text-foreground tabular-nums">{{ cost(model.cost) }}</span>
          </li>
          <li class="flex items-baseline gap-3 bg-muted/40 px-3 py-2.5" data-testid="story-guide-report-total">
            <span class="min-w-0 flex-1">
              <span class="block text-xs font-semibold text-foreground">{{ t('book.storyGuideReport.total') }}</span>
              <span class="block text-xs text-muted-foreground">{{ totalLine }}</span>
            </span>
            <span class="shrink-0 text-sm font-semibold text-foreground tabular-nums">{{ totalCost }}</span>
          </li>
        </ul>
        <p v-if="report.failed > 0" class="text-xs leading-snug text-muted-foreground">{{ t('book.storyGuideReport.failedHint') }}</p>
        <section v-if="showRuns" data-testid="story-guide-report-runs">
          <h4 class="text-xs font-semibold text-foreground">{{ t('book.storyGuideReport.runsTitle') }}</h4>
          <p class="mt-0.5 text-xs leading-snug text-muted-foreground">{{ t('book.storyGuideReport.runsHint') }}</p>
          <ul class="mt-2 flex flex-col gap-1">
            <li v-for="(run, index) in report.runs" :key="index" class="flex items-baseline gap-3 text-xs">
              <span class="min-w-0 flex-1">
                <span class="text-foreground">{{ runLine(run) }}</span>
                <span class="ms-2 text-muted-foreground">{{ runDate(run) }}</span>
              </span>
              <span class="shrink-0 text-muted-foreground tabular-nums">{{ cost(run.cost) }}</span>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </StoryGuideDialog>
</template>
