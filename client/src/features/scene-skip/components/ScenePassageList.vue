<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ExternalLink } from '@lucide/vue'
import type { ExplicitScenePassage } from '@bookorbit/types'

/** Fork: the scenes a scan found, each with where it is and a link that opens it in the reader. */
const props = defineProps<{ bookId: number; fileId: number | null; passages: ExplicitScenePassage[] }>()

const { t } = useI18n()

function readerLink(passage: ExplicitScenePassage) {
  if (!props.fileId || !passage.cfi) return null
  return { name: 'reader', params: { bookId: props.bookId, fileId: props.fileId }, query: { cfi: passage.cfi } }
}
</script>

<template>
  <ol data-testid="scene-passages">
    <li v-for="(passage, index) in passages" :key="index" class="flex items-start gap-2 border-t border-border py-1.5 first:border-t-0">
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
</template>
