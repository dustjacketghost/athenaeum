<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Pencil, X } from '@lucide/vue'
import MetadataScoreBadge from '@/features/metadata-score/components/MetadataScoreBadge.vue'
import MetadataScoreBreakdown from '@/features/metadata-score/components/MetadataScoreBreakdown.vue'
import HardcoverBookSyncGridItem from '@/features/hardcover/components/HardcoverBookSyncGridItem.vue'
import StorygraphBookSyncGridItem from '@/features/storygraph/components/StorygraphBookSyncGridItem.vue'
import StorygraphRatingGridItem from '@/features/storygraph/components/StorygraphRatingGridItem.vue'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useBookDetailsLayout } from '../context'

/** Fork. The edition facts as a two-column colophon: small label above a serif value. */
// `none` leaves the heading to the layout; `wide` gives the facts three columns once the page has room.
withDefaults(defineProps<{ headingStyle?: 'rule' | 'title' | 'none'; wide?: boolean }>(), { headingStyle: 'rule', wide: false })
const WIDE_GRID = '@min-[60rem]/book-detail:grid-cols-3'

const ctx = useBookDetailsLayout()
const { t } = useI18n()
const {
  formatDate,
  formatAddedDateTime,
  startEditingAddedDate,
  saveAddedDate,
  cancelAddedDateEdit,
  clearAddedDateError,
  handleEditMetadataFromScore,
  handleScoreRescored,
  formatCustomMetadataValue,
} = ctx

const facts = computed(() => {
  const book = ctx.book
  const rows: { key: string; label: string; value: string }[] = [
    { key: 'publisher', label: t('book.detail.details.publisher'), value: book.publisher || '-' },
    { key: 'published', label: t('book.detail.details.published'), value: String(ctx.publishedText) },
  ]
  if (ctx.showFirstPublished) {
    rows.push({ key: 'first-published', label: t('book.detail.details.firstPublished'), value: String(book.originalPublishedYear) })
  }
  rows.push(
    { key: 'language', label: t('book.detail.details.language'), value: book.language || '-' },
    { key: 'pages', label: t('book.detail.details.pages'), value: book.pageCount ? String(book.pageCount) : '-' },
    { key: 'duration', label: t('book.detail.details.duration'), value: ctx.durationLabel },
    { key: 'edition', label: t('book.detail.details.edition'), value: ctx.editionLabel },
    { key: 'isbn', label: t('book.detail.details.isbn'), value: book.isbn13 || book.isbn10 || '-' },
    { key: 'library', label: t('book.detail.details.library'), value: book.libraryName || '-' },
  )
  return rows
})

function setScoreOpen(open: boolean) {
  ctx.scoreBreakdownOpen = open
}

function setAddedDateInput(el: unknown) {
  ctx.addedDateInput = (el as HTMLInputElement | null) ?? null
}

function setAddedDateEditButton(el: unknown) {
  ctx.addedDateEditButton = (el as HTMLButtonElement | null) ?? null
}

const label = 'text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground'
const value = 'mt-0.5 text-[0.95rem] text-foreground break-words'
</script>

<template>
  <section :aria-label="t('book.detail.layouts.colophon')" data-test="layout-colophon">
    <h2 v-if="headingStyle === 'title'" class="mb-4 text-2xl font-semibold text-foreground">{{ t('book.detail.layouts.colophon') }}</h2>
    <div v-else-if="headingStyle === 'rule'" class="mb-4 flex items-center gap-3">
      <span class="h-px flex-1 bg-border" aria-hidden="true" />
      <h2 class="text-base font-semibold text-muted-foreground">{{ t('book.detail.layouts.colophon') }}</h2>
      <span class="h-px flex-1 bg-border" aria-hidden="true" />
    </div>

    <dl class="grid grid-cols-2 gap-x-6 gap-y-3.5" :class="wide ? WIDE_GRID : ''">
      <div v-for="fact in facts" :key="fact.key" class="min-w-0">
        <dt :class="label">{{ fact.label }}</dt>
        <dd :class="[value, fact.key === 'language' ? 'capitalize' : '', fact.key === 'isbn' ? 'tabular-nums' : '']">{{ fact.value }}</dd>
      </div>
      <div class="min-w-0">
        <dt :class="label">{{ t('book.detail.details.added') }}</dt>
        <dd v-if="ctx.editingAddedDate" class="mt-1">
          <div class="flex items-center gap-1.5">
            <input
              :ref="setAddedDateInput"
              v-model="ctx.draftAddedDate"
              type="date"
              required
              :max="ctx.todayDateInput"
              :aria-label="t('book.detail.details.added')"
              :aria-invalid="ctx.addedDateError ? 'true' : undefined"
              class="w-full min-w-0 rounded-xs border border-input bg-background px-2 py-1 text-xs text-foreground"
              @input="clearAddedDateError"
            />
            <button
              type="button"
              class="h-6 rounded-xs bg-primary px-2 text-[10px] font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              :disabled="!ctx.canSaveAddedDate"
              @click="saveAddedDate"
            >
              {{ ctx.savingAddedDate ? t('book.detail.details.saving') : t('common.save') }}
            </button>
            <button
              type="button"
              class="inline-flex size-6 shrink-0 items-center justify-center rounded-xs border border-destructive/30 text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
              :aria-label="t('book.detail.details.cancelDateAddedEdit')"
              :title="t('book.detail.details.cancelDateAddedEdit')"
              :disabled="ctx.savingAddedDate"
              @click="cancelAddedDateEdit"
            >
              <X class="size-3" aria-hidden="true" />
            </button>
          </div>
          <p v-if="ctx.addedDateError" role="alert" class="mt-1 text-[10px] text-destructive">{{ ctx.addedDateError }}</p>
        </dd>
        <dd v-else class="flex items-center gap-1.5" :class="value">
          <Tooltip>
            <TooltipTrigger as-child>
              <span class="cursor-default truncate">{{ formatDate(ctx.book.addedAt) }}</span>
            </TooltipTrigger>
            <TooltipContent>{{ formatAddedDateTime(ctx.book.addedAt) }}</TooltipContent>
          </Tooltip>
          <button
            v-if="ctx.canEditMetadata"
            :ref="setAddedDateEditButton"
            type="button"
            class="rounded-xs p-0.5 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
            :aria-label="t('book.detail.details.editDateAdded')"
            :title="t('book.detail.details.editDateAdded')"
            :disabled="ctx.savingAddedDate || ctx.savingReadingDates"
            @click="startEditingAddedDate"
          >
            <Pencil class="size-3" aria-hidden="true" />
          </button>
        </dd>
      </div>
      <HardcoverBookSyncGridItem :book-id="ctx.book.id" />
      <StorygraphBookSyncGridItem :book-id="ctx.book.id" />
      <StorygraphRatingGridItem :book-id="ctx.book.id" @changed="ctx.handleStorygraphRatingChanged" />
      <div v-for="field in ctx.filledCustomMetadata" :key="field.fieldId" class="min-w-0">
        <dt :class="label">{{ field.label }}</dt>
        <dd :class="value">
          <a
            v-if="field.type === 'url' && typeof field.value === 'string'"
            :href="field.value"
            target="_blank"
            rel="noopener noreferrer"
            class="text-primary hover:underline"
            >{{ field.value }}</a
          >
          <span v-else>{{ formatCustomMetadataValue(field) }}</span>
        </dd>
      </div>
    </dl>

    <Popover v-if="ctx.book.metadataScore !== null" :open="ctx.scoreBreakdownOpen" @update:open="setScoreOpen">
      <div class="mt-4 flex items-center">
        <PopoverTrigger as-child>
          <MetadataScoreBadge :score="ctx.book.metadataScore" />
        </PopoverTrigger>
      </div>
      <PopoverContent class="w-72 p-4" align="start">
        <p class="mb-3 text-sm font-semibold">{{ t('book.detail.details.metadataScore') }}</p>
        <MetadataScoreBreakdown
          :book="ctx.book"
          :weights="ctx.scoreWeights"
          :can-rescore="ctx.canEditMetadata && ctx.scoreWeightsLoaded"
          @edit-metadata="handleEditMetadataFromScore"
          @rescored="handleScoreRescored"
        />
      </PopoverContent>
    </Popover>
  </section>
</template>
