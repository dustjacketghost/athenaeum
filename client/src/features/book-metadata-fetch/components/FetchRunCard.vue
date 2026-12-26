<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Ban, ListX, Pause, Play, RotateCcw, Sparkles, Users, X } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAuthorEnrichmentActions } from '@/features/settings/composables/useAuthorEnrichmentActions'
import { useBookMetadataFetchActions } from '../composables/useBookMetadataFetchActions'
import type { MetadataCardScope } from '../composables/useMetadataCardDismissal'
import type { FetchRun } from '../composables/useFetchRunPill'

const ICON_BUTTON = 'size-8 rounded-full'

const props = defineProps<{
  kind: MetadataCardScope
  run: FetchRun
  itemName: string | null
  working: boolean
  title: string
  progressLabel: string
  percent: number
  note: { text: string; tone: string } | null
  dismissLabel: string
}>()
const emit = defineEmits<{ dismiss: []; openReport: [] }>()

const { t } = useI18n()
const actions = props.kind === 'authors' ? useAuthorEnrichmentActions() : useBookMetadataFetchActions()

const card = ref<HTMLElement | null>(null)
const acting = ref(false)
const confirmingCancel = ref(false)

const icon = computed(() => (props.kind === 'authors' ? Users : Sparkles))
const canCancel = computed(() => props.run.queued + props.run.waiting > 0)
const viewFailedLabel = computed(() => t('bookMetadataFetch.viewFailed', { count: props.run.failed }))

async function act(action: () => Promise<unknown>, failureMessage: string): Promise<boolean> {
  if (acting.value) return false
  acting.value = true
  try {
    await action()
    return true
  } catch {
    toast.error(failureMessage)
    return false
  } finally {
    acting.value = false
  }
}

async function handlePause() {
  await act(actions.pause, t('bookMetadataFetch.toast.failedToPause'))
}

async function handleResume() {
  await act(actions.resume, t('bookMetadataFetch.toast.failedToResume'))
}

async function handleRetry() {
  if (await act(actions.retryFailed, t('bookMetadataFetch.toast.failedToRetry'))) toast.success(t('bookMetadataFetch.toast.failedItemsRequeued'))
}

function askCancel() {
  confirmingCancel.value = true
}

function keepRunning() {
  confirmingCancel.value = false
}

async function handleCancelConfirm() {
  confirmingCancel.value = false
  await act(actions.cancelPending, t('bookMetadataFetch.toast.failedToCancel'))
}

function handleDismiss() {
  emit('dismiss')
}

function handleOpenReport() {
  emit('openReport')
}

onMounted(() => card.value?.focus())
</script>

<template>
  <section
    ref="card"
    tabindex="-1"
    :aria-label="title"
    class="w-80 max-w-full rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-xl outline-none"
  >
    <div class="flex items-center gap-2">
      <component :is="icon" class="size-4 shrink-0 text-primary" aria-hidden="true" />
      <span class="min-w-0 flex-1 truncate text-sm font-semibold">{{ title }}</span>
      <button
        type="button"
        class="-m-1 grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        :aria-label="dismissLabel"
        @click="handleDismiss"
      >
        <X class="size-4" aria-hidden="true" />
      </button>
    </div>

    <div class="mt-3 flex items-baseline justify-between gap-3 tabular-nums">
      <span class="text-lg font-semibold">{{ progressLabel }}</span>
      <span v-if="note" class="text-xs" :class="note.tone">{{ note.text }}</span>
    </div>
    <div class="mt-2 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
      <div class="fill h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none" :style="{ width: `${percent}%` }" />
    </div>

    <div v-if="confirmingCancel" class="mt-3">
      <p class="text-xs text-muted-foreground">{{ t('bookMetadataFetch.cancel.processingWillFinish') }}</p>
      <div class="mt-2 flex justify-end gap-2">
        <Button size="sm" variant="ghost" @click="keepRunning">{{ t('bookMetadataFetch.cancel.keepRunning') }}</Button>
        <Button size="sm" variant="destructive" :disabled="acting" @click="handleCancelConfirm">{{ t('bookMetadataFetch.cancel.confirm') }}</Button>
      </div>
    </div>
    <div v-else class="mt-3 flex min-h-8 items-center gap-1.5">
      <span class="min-w-0 flex-1 truncate text-xs text-muted-foreground">{{ itemName }}</span>
      <Tooltip v-if="run.failed > 0">
        <TooltipTrigger as-child>
          <Button size="icon" variant="outline" :class="ICON_BUTTON" :aria-label="viewFailedLabel" @click="handleOpenReport">
            <ListX class="size-3.5" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ viewFailedLabel }}</TooltipContent>
      </Tooltip>
      <Tooltip v-if="run.failed > 0 && !working">
        <TooltipTrigger as-child>
          <Button
            size="icon"
            variant="outline"
            :class="ICON_BUTTON"
            :disabled="acting"
            :aria-label="t('bookMetadataFetch.report.retryAllFailed')"
            @click="handleRetry"
          >
            <RotateCcw class="size-3.5" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('bookMetadataFetch.report.retryAllFailed') }}</TooltipContent>
      </Tooltip>
      <Tooltip v-if="working && run.paused">
        <TooltipTrigger as-child>
          <Button
            size="icon"
            variant="outline"
            :class="ICON_BUTTON"
            :disabled="acting"
            :aria-label="t('bookMetadataFetch.actions.resume')"
            @click="handleResume"
          >
            <Play class="size-3.5" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('bookMetadataFetch.actions.resume') }}</TooltipContent>
      </Tooltip>
      <Tooltip v-else-if="working">
        <TooltipTrigger as-child>
          <Button
            size="icon"
            variant="outline"
            :class="ICON_BUTTON"
            :disabled="acting"
            :aria-label="t('bookMetadataFetch.actions.pause')"
            @click="handlePause"
          >
            <Pause class="size-3.5" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('bookMetadataFetch.actions.pause') }}</TooltipContent>
      </Tooltip>
      <Tooltip v-if="canCancel">
        <TooltipTrigger as-child>
          <Button
            size="icon"
            variant="outline"
            :class="[ICON_BUTTON, 'text-destructive hover:text-destructive']"
            :disabled="acting"
            :aria-label="t('bookMetadataFetch.actions.cancelQueued')"
            @click="askCancel"
          >
            <Ban class="size-3.5" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('bookMetadataFetch.actions.cancelQueued') }}</TooltipContent>
      </Tooltip>
    </div>
  </section>
</template>

<style scoped>
/* The ombre themes' second button hue, where there is one. */
.fill {
  background-color: var(--primary);
  background-image: linear-gradient(90deg, var(--primary), var(--ct-primary-2, var(--primary)));
}
</style>
