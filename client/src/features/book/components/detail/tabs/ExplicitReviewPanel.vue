<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, CircleAlert, ExternalLink, RotateCw, X } from '@lucide/vue'
import type { ExplicitScenePassage, SceneSkipPassages } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { formatDate } from '@/i18n/formatters'

const props = defineProps<{ bookId: number; passages: SceneSkipPassages | null; saving: boolean; failed: boolean }>()

const emit = defineEmits<{ keep: []; remove: []; retry: [] }>()

const { t } = useI18n()

const ready = computed(() => props.passages !== null)

const summary = computed(() => {
  if (props.failed) return t('book.detail.editMetadata.explicitReview.loadFailed')
  if (!props.passages) return t('book.detail.editMetadata.explicitReview.loading')
  const count = props.passages?.passages.length ?? 0
  const scannedAt = props.passages?.scannedAt
  return scannedAt
    ? t('book.detail.editMetadata.explicitReview.summaryOn', { date: formatDate(new Date(scannedAt)), count })
    : t('book.detail.editMetadata.explicitReview.summary', { count })
})

function readerLink(passage: ExplicitScenePassage) {
  const fileId = props.passages?.fileId
  if (!fileId || !passage.cfi) return null
  return { name: 'reader', params: { bookId: props.bookId, fileId }, query: { cfi: passage.cfi } }
}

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
      {{ t('book.detail.editMetadata.explicitReview.title') }}
    </h3>
    <p class="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      {{ summary }}
      <Button v-if="failed" size="sm" variant="outline" @click="handleRetry">
        <RotateCw :size="12" aria-hidden="true" />
        {{ t('book.detail.editMetadata.explicitReview.retry') }}
      </Button>
    </p>
    <ol v-if="passages && passages.passages.length > 0" class="mt-1.5">
      <li v-for="(passage, index) in passages.passages" :key="index" class="flex items-start gap-2 border-t border-border py-1.5 first:border-t-0">
        <span class="w-24 flex-none text-[11px] font-semibold text-muted-foreground">
          <span class="block truncate">{{ passage.chapter ?? t('book.detail.editMetadata.explicitReview.noChapter') }}</span>
          {{ t('book.detail.editMetadata.explicitReview.percentIn', { percent: passage.percent }) }}
        </span>
        <q class="flex-1 text-[13px] leading-snug italic">{{ passage.first }}</q>
        <RouterLink
          v-if="readerLink(passage)"
          :to="readerLink(passage)!"
          class="inline-flex flex-none items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          {{ t('book.detail.editMetadata.explicitReview.open') }}
          <ExternalLink :size="12" aria-hidden="true" />
        </RouterLink>
        <span v-else class="flex-none text-xs text-muted-foreground">{{ t('book.detail.editMetadata.explicitReview.notFound') }}</span>
      </li>
    </ol>
    <div class="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
      <Button size="sm" :disabled="saving || !ready" @click="handleKeep">
        <Check :size="14" aria-hidden="true" />
        {{ t('book.detail.editMetadata.explicitReview.keep') }}
      </Button>
      <Button size="sm" variant="outline" :disabled="saving || !ready" @click="handleRemove">
        <X :size="14" aria-hidden="true" />
        {{ t('book.detail.editMetadata.explicitReview.remove') }}
      </Button>
      <span class="text-xs text-muted-foreground">{{ t('book.detail.editMetadata.explicitReview.hint') }}</span>
    </div>
  </section>
</template>
