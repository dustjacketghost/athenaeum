<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { SceneSkipBulkEstimate } from '@bookorbit/types'

import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import { formatAiDollars } from '@/features/ai/lib/ai-format'
import { errorMessage } from '@/lib/api-json'
import { estimateSceneSkipBulk, queueSceneSkipBulk } from '../api/scene-skip.api'
import type { SceneSkipBulkRequest } from '../composables/useSceneSkipBulkRequest'

const props = defineProps<{ request: SceneSkipBulkRequest }>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()

const onlyMatching = ref(true)
const estimate = ref<SceneSkipBulkEstimate | null>(null)
const estimating = ref(false)
const estimateError = ref<string | null>(null)
const queueing = ref(false)
let asked = 0

async function loadEstimate() {
  const ask = ++asked
  estimating.value = true
  estimateError.value = null
  try {
    const next = await estimateSceneSkipBulk({ ...props.request.selection, onlyMatching: onlyMatching.value })
    if (ask === asked) estimate.value = next
  } catch (reason) {
    if (ask === asked) estimateError.value = errorMessage(reason, 'sceneSkip.errors.estimate')
  } finally {
    if (ask === asked) estimating.value = false
  }
}

watch(onlyMatching, () => void loadEstimate(), { immediate: true })

const description = computed(() => {
  if (estimateError.value) return estimateError.value
  const current = estimate.value
  if (!current) return t('sceneSkip.estimate.working')
  if (current.toScan === 0) return t('sceneSkip.bulk.nothing')
  const books = t('sceneSkip.bulk.books', { count: current.toScan })
  if (current.cost === null) return `${books} ${t('sceneSkip.estimate.noPrice')}`
  const cost = t('sceneSkip.bulk.cost', { cost: formatAiDollars(current.cost), each: formatAiDollars(current.cost / current.toScan) })
  const basis = current.basis === 'history' ? t('sceneSkip.bulk.fromHistory') : t('sceneSkip.estimate.fromPrices')
  return `${books} ${cost} ${basis}`
})

const leftOut = computed(() => {
  const current = estimate.value
  if (!current) return []
  return [
    { id: 'scanned', count: current.scanned },
    { id: 'waiting', count: current.waiting },
    { id: 'notMatching', count: current.notMatching },
    { id: 'noEpub', count: current.noEpub },
    { id: 'guessed', count: current.guessed },
  ].filter((entry) => entry.count > 0 || (entry.id === 'notMatching' && onlyMatching.value))
})

// The listing's count can be older than the selection the server reads.
const selected = computed(() => estimate.value?.books ?? props.request.count)

function leftOutLabel(entry: { id: string; count: number }): string {
  return t(`sceneSkip.bulk.leftOut.${entry.id}`, { count: entry.count })
}

const confirmLabel = computed(() =>
  estimate.value && estimate.value.toScan > 0 ? t('sceneSkip.bulk.confirm', { count: estimate.value.toScan }) : t('sceneSkip.bulk.confirmNone'),
)

function handleCancel() {
  emit('close')
}

async function handleConfirm() {
  queueing.value = true
  try {
    const result = await queueSceneSkipBulk({ ...props.request.selection, onlyMatching: onlyMatching.value })
    toast.success(t('sceneSkip.bulk.queued', { count: result.queued }))
    emit('close')
  } catch (reason) {
    toast.error(errorMessage(reason, 'sceneSkip.errors.queue'))
  } finally {
    queueing.value = false
  }
}
</script>

<template>
  <ConfirmDialog
    :open="true"
    :title="t('sceneSkip.bulk.title', { count: selected })"
    :description="description"
    :confirm-label="confirmLabel"
    :destructive="false"
    :busy="queueing"
    :confirm-disabled="estimating || estimate === null || estimate.toScan === 0"
    @confirm="handleConfirm"
    @cancel="handleCancel"
  >
    <ul v-if="leftOut.length > 0" class="mt-2 list-disc space-y-0.5 ps-4 text-xs text-muted-foreground" data-testid="scene-skip-bulk-left-out">
      <li v-for="entry in leftOut" :key="entry.id">{{ leftOutLabel(entry) }}</li>
    </ul>
    <label class="mt-3 flex items-center justify-between gap-3 text-sm text-foreground">
      <span>{{ t('sceneSkip.bulk.onlyMatching') }}</span>
      <ToggleSwitch v-model="onlyMatching" :disabled="queueing" data-testid="scene-skip-bulk-only-matching" />
    </label>
  </ConfirmDialog>
</template>
