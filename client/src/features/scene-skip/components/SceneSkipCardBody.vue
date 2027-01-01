<script setup lang="ts">
import { computed, ref, toRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, EyeOff, Loader2, RotateCw, ScanSearch, ShieldAlert, ShieldCheck, TriangleAlert } from '@lucide/vue'

import { Button } from '@/components/ui/button'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatAiDollars } from '@/features/ai/lib/ai-format'
import { formatDate, formatNumber } from '@/i18n/formatters'
import SceneSkipFoundList from './SceneSkipFoundList.vue'
import { useSceneSkipBook } from '../composables/useSceneSkipBook'

const props = defineProps<{ bookId: number }>()

const { t } = useI18n()
const headingId = useId()
const listId = useId()
const { status, running, estimate, estimating, estimateError, starting, startError, loadEstimate, scan } = useSceneSkipBook(toRef(props, 'bookId'))

const confirmOpen = ref(false)
const expanded = ref(false)
/** Kept once opened, so folding it back and forth does not ask the server again. */
const listLoaded = ref(false)

const shown = computed(() => status.value !== null && status.value.fileId !== null)
const finished = computed(() => status.value?.state === 'ready' || status.value?.state === 'failed')
const foundNone = computed(() => status.value?.state === 'ready' && status.value.scenes.length === 0)
const foundSome = computed(() => status.value?.state === 'ready' && status.value.scenes.length > 0)

const expandLabel = computed(() => (expanded.value ? t('sceneSkip.card.hideScenes') : t('sceneSkip.card.showScenes')))

watch(
  () => props.bookId,
  () => {
    expanded.value = false
    listLoaded.value = false
  },
)

const line = computed(() => {
  const current = status.value
  if (!current) return ''
  if (current.state === 'running') {
    return t('sceneSkip.card.running', { done: formatNumber(current.done), total: formatNumber(current.total) })
  }
  if (current.state === 'failed') return t('sceneSkip.card.failed', { error: current.error ?? t('sceneSkip.card.noReason') })
  if (current.state === 'ready') {
    const parts = [t('sceneSkip.card.scenes', { count: current.scenes.length })]
    if (current.cost !== null) parts.push(formatAiDollars(current.cost))
    if (current.model) parts.push(current.model)
    if (current.scannedAt) parts.push(formatDate(new Date(current.scannedAt)))
    return parts.join(' · ')
  }
  return current.matchesRule ? t('sceneSkip.card.notScanned') : t('sceneSkip.card.notScannedRule')
})

const actionLabel = computed(() => (finished.value ? t('sceneSkip.card.scanAgain') : t('sceneSkip.card.scan')))

const confirmBody = computed(() => {
  if (estimating.value) return t('sceneSkip.estimate.working')
  if (estimateError.value) return estimateError.value
  const current = estimate.value
  if (!current) return ''
  const size = t('sceneSkip.estimate.size', { passages: formatNumber(current.passages), model: current.model ?? '' })
  if (current.cost === null) return `${t('sceneSkip.estimate.noPrice')} ${size}`
  const cost = t('sceneSkip.estimate.cost', { cost: formatAiDollars(current.cost) })
  const basis = current.basis === 'history' ? t('sceneSkip.estimate.fromHistory', { count: current.scans }) : t('sceneSkip.estimate.fromPrices')
  return `${cost} ${size} ${basis}`
})

const notMatchingNote = computed(() => estimate.value !== null && !estimate.value.matchesRule)

function toggleScenes() {
  expanded.value = !expanded.value
  listLoaded.value = true
}

function openConfirm() {
  confirmOpen.value = true
  void loadEstimate()
}

function closeConfirm() {
  confirmOpen.value = false
}

async function confirmScan() {
  if (await scan()) confirmOpen.value = false
}
</script>

<template>
  <section v-if="shown" class="mt-3 rounded-xl border border-border bg-card px-3 py-2.5" :aria-labelledby="headingId" data-testid="scene-skip-card">
    <div class="flex min-h-[34px] items-center gap-2.5">
      <span class="flex size-[34px] shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary" aria-hidden="true">
        <Loader2 v-if="running" class="size-[17px] animate-spin motion-reduce:animate-none" />
        <TriangleAlert v-else-if="status?.state === 'failed'" class="size-[17px] text-warning" />
        <ShieldCheck v-else-if="foundNone" class="size-[17px]" data-testid="scene-skip-icon-none" />
        <ShieldAlert v-else-if="foundSome" class="size-[17px]" data-testid="scene-skip-icon-found" />
        <EyeOff v-else class="size-[17px]" data-testid="scene-skip-icon-idle" />
      </span>
      <div class="min-w-0 flex-1">
        <h3 :id="headingId" class="truncate text-[13.5px] leading-4 font-semibold tracking-tight text-foreground">{{ t('sceneSkip.card.title') }}</h3>
        <p
          class="mt-0.5 truncate text-[11.5px] leading-[14px] text-muted-foreground tabular-nums"
          :title="line"
          aria-live="polite"
          data-testid="scene-skip-line"
        >
          {{ line }}
        </p>
      </div>
      <Tooltip v-if="foundSome">
        <TooltipTrigger as-child>
          <button
            type="button"
            class="inline-grid size-8 flex-none cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none"
            :aria-label="expandLabel"
            :aria-expanded="expanded"
            :aria-controls="listLoaded ? listId : undefined"
            data-testid="scene-skip-toggle"
            @click="toggleScenes"
          >
            <ChevronDown
              class="size-4 transition-transform motion-reduce:transition-none"
              :class="expanded ? 'rotate-180' : undefined"
              aria-hidden="true"
            />
          </button>
        </TooltipTrigger>
        <TooltipContent>{{ expandLabel }}</TooltipContent>
      </Tooltip>
      <Tooltip v-if="!running">
        <TooltipTrigger as-child>
          <Button variant="outline" size="icon" class="size-8" :aria-label="actionLabel" data-testid="scene-skip-scan" @click="openConfirm">
            <RotateCw v-if="finished" class="size-4" aria-hidden="true" />
            <ScanSearch v-else class="size-4" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ actionLabel }}</TooltipContent>
      </Tooltip>
    </div>

    <SceneSkipFoundList
      v-if="foundSome && listLoaded"
      v-show="expanded"
      :id="listId"
      :key="`${bookId}-${status?.fileId}-${status?.scannedAt}`"
      class="mt-2 border-t border-border"
      :book-id="bookId"
      :file-id="status?.fileId ?? null"
    />

    <ConfirmDialog
      :open="confirmOpen"
      :title="actionLabel"
      :description="confirmBody"
      :confirm-label="actionLabel"
      :destructive="false"
      :busy="starting"
      :confirm-disabled="estimating || estimateError !== null"
      @confirm="confirmScan"
      @cancel="closeConfirm"
    >
      <p v-if="notMatchingNote" class="mt-2 text-xs text-muted-foreground" data-testid="scene-skip-not-matching">
        {{ t('sceneSkip.estimate.notMatching') }}
      </p>
      <p v-if="startError" class="mt-2 text-xs text-destructive" role="alert">{{ startError }}</p>
    </ConfirmDialog>
  </section>
</template>
