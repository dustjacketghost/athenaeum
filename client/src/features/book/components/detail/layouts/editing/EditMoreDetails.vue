<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { BOOK_SORT_TITLE_MAX_LENGTH } from '@bookorbit/types'
import MetadataSourceCard from '../../tabs/MetadataSourceCard.vue'
import SheetComicRows from '../../tabs/sheet/SheetComicRows.vue'
import SheetCustomFields from '../../tabs/sheet/SheetCustomFields.vue'
import SheetRatingsAndLinks from '../../tabs/sheet/SheetRatingsAndLinks.vue'
import SheetRow from '../../tabs/sheet/SheetRow.vue'
import { useEditMetadataSheet } from '../../tabs/sheet/edit-metadata-sheet'
import { GROUP_HEADING, NUMBER_CONTROL, QUIET_BOX, quiet } from '../../tabs/sheet/sheet-styles'

/**
 * Fork. Shown only while editing on the Details page: the fields the page never shows, as Property sheet rows,
 * so nothing that Edit Metadata can change is out of reach.
 */
const {
  book,
  form,
  saving,
  sortTitle,
  supportsSortTitle,
  editSortTitle,
  resetSortTitle,
  sortTitleSourceLabel,
  isLocked,
  isUpdatingLock,
  handleLockToggle,
  includeAudioMetadata,
  isIssue,
  isPrimaryComic,
  handlePublishedYearInput,
  formDisabled,
} = useEditMetadataSheet()
const { t } = useI18n()
</script>

<template>
  <div class="@container/sheet flex flex-col gap-4" data-test="layout-more-details">
    <fieldset :disabled="formDisabled" class="contents">
      <section class="rounded-xl border border-border bg-card px-4 pt-2 pb-3" :aria-label="t('book.detail.layouts.moreDetails')">
        <h2 class="pt-1 pb-1 bd-serif text-xl italic text-foreground">{{ t('book.detail.layouts.moreDetails') }}</h2>
        <SheetRow v-if="supportsSortTitle" :label="t('titleSorting.bookLabel')" data-testid="sheet-sort-title">
          <template #action>
            <button
              v-if="sortTitle.source !== 'auto' || typeof form.sortTitleOverride === 'string'"
              type="button"
              class="rounded px-1 text-xs text-primary hover:underline focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
              :disabled="saving"
              @click="resetSortTitle"
            >
              {{ t('titleSorting.reset') }}
            </button>
          </template>
          <input
            :value="sortTitle.text ?? ''"
            :maxlength="BOOK_SORT_TITLE_MAX_LENGTH"
            :aria-label="t('titleSorting.bookLabel')"
            :title="sortTitleSourceLabel"
            :class="quiet(!sortTitle.text)"
            :disabled="saving"
            @input="editSortTitle"
          />
        </SheetRow>
        <SheetRow
          v-if="!isIssue"
          :label="t('book.detail.editMetadata.yearLabel')"
          field="publishedYear"
          :locked="isLocked('publishedYear')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <input
            :value="form.publishedYear ?? ''"
            type="number"
            min="1"
            max="2100"
            :aria-label="t('book.detail.editMetadata.yearLabel')"
            :class="[quiet(form.publishedYear == null), NUMBER_CONTROL]"
            :disabled="isLocked('publishedYear')"
            @input="handlePublishedYearInput"
          />
        </SheetRow>
        <SheetRow
          v-if="includeAudioMetadata"
          :label="t('book.detail.editMetadata.abridgedLabel')"
          field="abridged"
          :locked="isLocked('abridged')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <div :class="QUIET_BOX">
            <input
              v-model="form.abridged"
              type="checkbox"
              class="size-4 rounded-xs border-input accent-primary"
              :aria-label="t('book.detail.editMetadata.abridgedLabel')"
              :disabled="isLocked('abridged')"
            />
          </div>
        </SheetRow>
        <SheetRatingsAndLinks />

        <template v-if="form.customMetadata.length > 0">
          <h3 :class="GROUP_HEADING">{{ t('book.detail.editMetadata.sheet.custom') }}</h3>
          <SheetCustomFields />
        </template>

        <template v-if="isPrimaryComic">
          <h3 :class="GROUP_HEADING">{{ t('book.detail.editMetadata.sheet.comic') }}</h3>
          <SheetComicRows />
        </template>
      </section>

      <MetadataSourceCard :book="book" />
    </fieldset>
  </div>
</template>
