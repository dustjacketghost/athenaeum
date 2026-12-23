<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { History, Loader2, Undo2 } from '@lucide/vue'
import type { BookOriginal, BookOriginalDetails } from '@bookorbit/types'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import CopyTextButton from '@/features/book-requests/components/CopyTextButton.vue'
import { formatLanguageName, formatList } from '@/i18n/formatters'
import { useBookOriginals } from '../../../composables/useBookOriginals'
import type { MetadataPatch } from '../../../composables/useMetadataDiff'
import { buildOriginalPatch, originalDetailRows } from '../../../lib/original-info'

const props = defineProps<{ bookId: number; disabled?: boolean }>()
const emit = defineEmits<{ putBack: [patch: MetadataPatch] }>()

const { t } = useI18n()
const open = ref(false)
const { loading, items, failed, load } = useBookOriginals()

const originals = computed(() =>
  (items.value ?? []).map((item) => {
    const details = item.details.map(toDetailBlock)
    return {
      ...item,
      folderLabel: item.folder?.split('/').join(' / ') ?? null,
      details,
      onlyPatch: details.length === 1 && details[0]?.canPutBack ? details[0].patch : null,
    }
  }),
)

watch(open, (isOpen) => {
  if (isOpen) void load(props.bookId)
})

watch(
  () => props.bookId,
  () => (open.value = false),
)

function toDetailBlock(details: BookOriginalDetails) {
  const patch = buildOriginalPatch(details.metadata)
  return {
    source: details.source,
    rows: originalDetailRows(details.metadata, {
      list: formatList,
      language: formatLanguageName,
      series: (name, index) => t('book.detail.editMetadata.originalInfo.series', { name, index }),
    }),
    patch,
    canPutBack: Object.keys(patch).length > 0,
  }
}

function formatLabel(item: Pick<BookOriginal, 'format'>): string {
  return item.format?.toUpperCase() ?? ''
}

function handlePutBack(patch: MetadataPatch) {
  emit('putBack', patch)
  open.value = false
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        class="flex h-9 flex-none items-center rounded-lg border border-input bg-background px-2.5 text-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:h-8 sm:px-3"
        :title="t('book.detail.editMetadata.originalInfo.title')"
        :aria-label="t('book.detail.editMetadata.originalInfo.title')"
        data-testid="original-info"
      >
        <History class="size-3.5" aria-hidden="true" />
      </button>
    </PopoverTrigger>
    <PopoverContent
      align="end"
      :collision-padding="12"
      class="max-h-[min(36rem,var(--reka-popover-content-available-height))] w-[22rem] max-w-[calc(100vw-2rem)] overflow-y-auto p-4"
      :aria-label="t('book.detail.editMetadata.originalInfo.title')"
    >
      <p class="text-sm font-semibold">{{ t('book.detail.editMetadata.originalInfo.title') }}</p>

      <div role="status" aria-live="polite" class="text-sm text-muted-foreground">
        <p v-if="loading" class="mt-3 flex items-center gap-2">
          <Loader2 class="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
          {{ t('common.loading') }}
        </p>
        <p v-else-if="failed" class="mt-3">{{ t('book.detail.editMetadata.originalInfo.loadFailed') }}</p>
        <p v-else-if="items && items.length === 0" class="mt-3">{{ t('book.detail.editMetadata.originalInfo.empty') }}</p>
      </div>

      <ul v-if="originals.length > 0" class="divide-y divide-border">
        <li
          v-for="item in originals"
          :key="item.fileId"
          class="flex min-w-0 flex-col gap-3 py-4 first:pt-3 last:pb-0"
          data-testid="original-info-file"
        >
          <div class="flex items-center gap-2">
            <span v-if="item.format" class="rounded-md border border-border px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-foreground">{{
              formatLabel(item)
            }}</span>
            <button
              v-if="item.onlyPatch"
              type="button"
              class="ms-auto flex h-8 items-center gap-1.5 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-40"
              :disabled="disabled"
              data-testid="original-info-put-back"
              @click="handlePutBack(item.onlyPatch)"
            >
              <Undo2 class="size-3.5" aria-hidden="true" />
              {{ t('book.detail.editMetadata.originalInfo.putBack') }}
            </button>
          </div>
          <div class="min-w-0">
            <p class="text-[10px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">
              {{ t('book.detail.editMetadata.originalInfo.file') }}
            </p>
            <p class="mt-0.5 flex items-start gap-1.5 text-sm text-foreground">
              <span class="min-w-0 [overflow-wrap:anywhere]">{{ item.fileName }}</span>
              <CopyTextButton :text="item.fileName" :label="t('book.detail.editMetadata.originalInfo.copyFileName')" />
            </p>
            <p v-if="item.fileCount > 1" class="mt-0.5 text-xs text-muted-foreground">
              {{ t('book.detail.editMetadata.originalInfo.moreFiles', { count: item.fileCount - 1 }) }}
            </p>
          </div>
          <div v-if="item.folderLabel" class="min-w-0">
            <p class="text-[10px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">
              {{ t('book.detail.editMetadata.originalInfo.folder') }}
            </p>
            <p class="mt-0.5 text-sm [overflow-wrap:anywhere] text-foreground">{{ item.folderLabel }}</p>
          </div>
          <div v-for="block in item.details" :key="block.source" class="min-w-0">
            <p class="text-[10px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">
              {{ t(`book.detail.editMetadata.originalInfo.details.${block.source}`) }}
            </p>
            <dl v-if="block.rows.length > 0" class="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
              <template v-for="row in block.rows" :key="row.field">
                <dt class="text-muted-foreground">{{ t(`book.detail.editMetadata.diff.fields.${row.field}`) }}</dt>
                <dd class="[overflow-wrap:anywhere] text-foreground">{{ row.value }}</dd>
              </template>
            </dl>
            <button
              v-if="item.details.length > 1 && block.canPutBack"
              type="button"
              class="mt-2.5 flex h-8 items-center gap-1.5 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-40"
              :disabled="disabled"
              data-testid="original-info-put-back"
              @click="handlePutBack(block.patch)"
            >
              <Undo2 class="size-3.5" aria-hidden="true" />
              {{ t('book.detail.editMetadata.originalInfo.putBack') }}
            </button>
          </div>
        </li>
      </ul>
    </PopoverContent>
  </Popover>
</template>
