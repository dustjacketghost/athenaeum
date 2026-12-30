<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, CircleAlert, RotateCw, X } from '@lucide/vue'
import type { BookExplicitInfo, SceneSkipPassages } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { formatDate, formatNumber } from '@/i18n/formatters'
import ScenePassageList from '@/features/scene-skip/components/ScenePassageList.vue'

const props = defineProps<{
  bookId: number
  info: BookExplicitInfo | null
  passages: SceneSkipPassages | null
  saving: boolean
  failed: boolean
}>()

const emit = defineEmits<{ keep: []; remove: []; retry: [] }>()

const { t } = useI18n()

const byRomanceIo = computed(() => props.info?.source === 'romance_io')
const ready = computed(() => byRomanceIo.value || props.passages !== null)

const title = computed(() =>
  byRomanceIo.value ? t('book.detail.editMetadata.explicitReview.romanceIoTitle') : t('book.detail.editMetadata.explicitReview.title'),
)

const hint = computed(() =>
  byRomanceIo.value ? t('book.detail.editMetadata.explicitReview.romanceIoHint') : t('book.detail.editMetadata.explicitReview.hint'),
)

const summary = computed(() => {
  if (byRomanceIo.value) {
    const spice = props.info?.romanceIo
    return spice ? t('book.detail.editMetadata.explicitReview.romanceIoSpice', { level: formatNumber(spice.level), label: spice.label }) : ''
  }
  if (props.failed) return t('book.detail.editMetadata.explicitReview.loadFailed')
  if (!props.passages) return t('book.detail.editMetadata.explicitReview.loading')
  const count = props.passages?.passages.length ?? 0
  const scannedAt = props.passages?.scannedAt
  return scannedAt
    ? t('book.detail.editMetadata.explicitReview.summaryOn', { date: formatDate(new Date(scannedAt)), count })
    : t('book.detail.editMetadata.explicitReview.summary', { count })
})

function handleKeep() {
  emit('keep')
}

function handleRemove() {
  emit('remove')
}

function handleRetry() {
  emit('retry')
}
</script>

<template>
  <section class="flex-none rounded-xl border border-destructive/35 bg-destructive/5 px-3.5 py-2.5" data-testid="explicit-review">
    <h3 class="flex items-center gap-1.5 text-sm font-bold text-destructive">
      <CircleAlert :size="15" aria-hidden="true" />
      {{ title }}
    </h3>
    <p v-if="summary" class="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      {{ summary }}
      <Button v-if="failed" size="sm" variant="outline" @click="handleRetry">
        <RotateCw :size="12" aria-hidden="true" />
        {{ t('book.detail.editMetadata.explicitReview.retry') }}
      </Button>
    </p>
    <ScenePassageList
      v-if="passages && passages.passages.length > 0"
      class="mt-1.5"
      :book-id="bookId"
      :file-id="passages.fileId"
      :passages="passages.passages"
    />
    <div class="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
      <Button size="sm" :disabled="saving || !ready" @click="handleKeep">
        <Check :size="14" aria-hidden="true" />
        {{ t('book.detail.editMetadata.explicitReview.keep') }}
      </Button>
      <Button size="sm" variant="outline" :disabled="saving || !ready" @click="handleRemove">
        <X :size="14" aria-hidden="true" />
        {{ t('book.detail.editMetadata.explicitReview.remove') }}
      </Button>
      <span class="text-xs text-muted-foreground">{{ hint }}</span>
    </div>
  </section>
</template>
