<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, Pencil, Trash2 } from '@lucide/vue'
import { formatNumber } from '@/i18n/formatters'
import { PERSONAL_NOTE_MAX_LENGTH } from '@/features/book/composables/usePersonalNote'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useBookDetailsLayout } from '../context'

/** Fork. Your private review: the link opens it to read, or straight into the editor when there is none yet. */
withDefaults(defineProps<{ writeLabel?: string | null }>(), { writeLabel: null })

const ctx = useBookDetailsLayout()
const { t } = useI18n()
const headingId = useId()
const { handlePersonalReviewOpenChange, clearPersonalNoteDraft, handleCancelPersonalReview, handleEditPersonalReview, savePersonalNote } = ctx

function setEditor(el: unknown) {
  ctx.personalReviewEditor = (el as HTMLTextAreaElement | null) ?? null
}

function setEditButton(el: unknown) {
  ctx.personalReviewEditButton = (el as HTMLButtonElement | null) ?? null
}
</script>

<template>
  <Popover :open="ctx.personalReviewOpen" @update:open="handlePersonalReviewOpenChange">
    <PopoverTrigger as-child>
      <button
        type="button"
        class="inline-flex min-h-7 items-center gap-1 rounded-sm text-sm font-medium whitespace-nowrap text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        data-test="layout-review-open"
      >
        <Pencil class="size-3.5 shrink-0" aria-hidden="true" />
        {{ ctx.hasPersonalNote ? t('book.detail.details.personalReview.read') : (writeLabel ?? t('book.detail.details.writeReview')) }}
      </button>
    </PopoverTrigger>
    <PopoverContent class="w-[22rem] max-w-[calc(100vw-2rem)] p-4" align="end" role="dialog" :aria-labelledby="headingId">
      <h2 :id="headingId" class="mb-2 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
        {{ t('book.detail.details.personalReview.title') }}
      </h2>
      <template v-if="ctx.personalReviewOpen && ctx.personalNoteEditing">
        <textarea
          :ref="setEditor"
          v-model="ctx.personalNoteDraft"
          class="max-h-[min(18rem,50vh)] min-h-28 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-base leading-relaxed text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary sm:text-sm"
          rows="5"
          dir="auto"
          :aria-labelledby="headingId"
          :maxlength="PERSONAL_NOTE_MAX_LENGTH"
          :placeholder="t('book.detail.details.personalReview.placeholder')"
        />
        <div class="mt-2 flex items-center justify-between gap-2">
          <p class="text-[11px] tabular-nums text-muted-foreground">
            {{ formatNumber(ctx.personalNoteCharCount) }}/{{ formatNumber(PERSONAL_NOTE_MAX_LENGTH) }}
          </p>
          <div class="flex items-center gap-1.5">
            <Tooltip>
              <TooltipTrigger as-child>
                <button
                  type="button"
                  class="inline-flex size-8 items-center justify-center rounded-md border border-input text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                  :aria-label="t('book.detail.details.personalReview.clearAria')"
                  :disabled="!ctx.canClearPersonalNoteDraft || ctx.personalNoteSaving"
                  @click="clearPersonalNoteDraft"
                >
                  <Trash2 class="size-3.5" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{{ t('book.detail.details.personalReview.clearAria') }}</TooltipContent>
            </Tooltip>
            <button
              type="button"
              class="h-8 rounded-md border border-input px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              :disabled="ctx.personalNoteSaving"
              @click="handleCancelPersonalReview"
            >
              {{ t('common.cancel') }}
            </button>
            <button
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="!ctx.canSavePersonalNote"
              data-test="layout-review-save"
              @click="savePersonalNote"
            >
              <Check class="size-3.5" aria-hidden="true" />
              {{ ctx.personalNoteSaving ? t('book.detail.details.saving') : t('common.save') }}
            </button>
          </div>
        </div>
        <p v-if="ctx.personalNoteError" class="mt-2 text-xs text-destructive" role="alert">
          {{ t('book.detail.details.personalReview.saveFailed') }}
        </p>
      </template>
      <template v-else-if="ctx.personalReviewOpen">
        <p dir="auto" class="max-h-[min(22rem,55vh)] overflow-y-auto text-[13.5px] leading-relaxed break-words whitespace-pre-wrap text-foreground">
          {{ ctx.personalNotePreview }}
        </p>
        <div class="mt-3 flex items-center gap-2">
          <p v-if="ctx.personalNoteUpdatedLabel" class="text-[11px] text-muted-foreground">
            {{ t('book.detail.details.personalReview.updated', { date: ctx.personalNoteUpdatedLabel }) }}
          </p>
          <button
            :ref="setEditButton"
            type="button"
            class="ms-auto inline-flex h-8 items-center gap-1.5 rounded-md border border-input px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            @click="handleEditPersonalReview"
          >
            <Pencil class="size-3.5" aria-hidden="true" />
            {{ t('book.detail.details.personalReview.edit') }}
          </button>
        </div>
      </template>
    </PopoverContent>
  </Popover>
</template>
