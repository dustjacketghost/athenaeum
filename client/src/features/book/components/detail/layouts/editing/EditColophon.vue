<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import IdentifierInput from '@/components/ui/IdentifierInput.vue'
import InputWithSuggestions from '@/components/ui/InputWithSuggestions.vue'
import IssueDateInput from '../../tabs/IssueDateInput.vue'
import IsbnCandidatesPopover from '../../tabs/IsbnCandidatesPopover.vue'
import { useEditMetadataSheet } from '../../tabs/sheet/edit-metadata-sheet'
import InPlaceField from './InPlaceField.vue'
import { DASHED, NUMBER_PLAIN } from './in-place-styles'

/** Fork. LayoutColophon while editing: the same two columns of edition facts, each a field with its lock. */
// `none` leaves the heading to the layout; `wide` gives the facts three columns once the page has room;
// `narrow` gives the edition name and ISBN-13 a row each.
withDefaults(defineProps<{ headingStyle?: 'rule' | 'title' | 'none'; wide?: boolean; narrow?: boolean }>(), {
  headingStyle: 'rule',
  wide: false,
  narrow: false,
})
const WIDE_GRID = '@min-[60rem]/book-detail:grid-cols-3'

const {
  book,
  form,
  isLocked,
  isUpdatingLock,
  handleLockToggle,
  includeAudioMetadata,
  isIssue,
  searchPublisher,
  searchLanguage,
  issueDateTurn,
  handleIssueDateInvalid,
  setPublishedDateField,
  handleOriginalPublishedYearInput,
  handlePageCountInput,
  handleDurationSecondsInput,
  isbnPickerDisabled,
  handleIsbnCandidateSelect,
  formDisabled,
} = useEditMetadataSheet()
const { t } = useI18n()

const VALUE = `${DASHED} text-[0.95rem]`
</script>

<template>
  <section :aria-label="t('book.detail.layouts.colophon')" data-test="layout-colophon-editing">
    <fieldset :disabled="formDisabled" class="contents">
      <h2 v-if="headingStyle === 'title'" class="mb-4 text-2xl font-semibold text-foreground">{{ t('book.detail.layouts.colophon') }}</h2>
      <div v-else-if="headingStyle === 'rule'" class="mb-4 flex items-center gap-3">
        <span class="h-px flex-1 bg-border" aria-hidden="true" />
        <h2 class="text-base font-semibold text-muted-foreground">{{ t('book.detail.layouts.colophon') }}</h2>
        <span class="h-px flex-1 bg-border" aria-hidden="true" />
      </div>

      <div class="grid grid-cols-2 gap-x-5 gap-y-3" :class="wide ? WIDE_GRID : ''">
        <InPlaceField
          :label="t('book.detail.details.publisher')"
          field="publisher"
          :locked="isLocked('publisher')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <InputWithSuggestions v-model="form.publisher" :search-fn="searchPublisher" :disabled="isLocked('publisher')" :class="VALUE" />
        </InPlaceField>
        <InPlaceField
          :label="isIssue ? t('magazines.issue.date') : t('book.detail.details.published')"
          field="publishedYear"
          :locked="isLocked('publishedYear')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <IssueDateInput
            v-if="isIssue"
            :key="issueDateTurn"
            v-model="form.issueDate"
            :input-class="VALUE"
            :disabled="isLocked('publishedYear')"
            @update:invalid="handleIssueDateInvalid"
          />
          <input
            v-else
            :value="form.publishedDate ?? ''"
            type="date"
            :aria-label="t('book.detail.details.published')"
            :class="VALUE"
            :disabled="isLocked('publishedYear')"
            @input="setPublishedDateField"
          />
        </InPlaceField>
        <InPlaceField
          :label="t('book.detail.details.firstPublished')"
          field="originalPublishedYear"
          :locked="isLocked('originalPublishedYear')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <input
            :value="form.originalPublishedYear ?? ''"
            type="number"
            min="1"
            max="2200"
            :aria-label="t('book.detail.details.firstPublished')"
            :class="[VALUE, NUMBER_PLAIN]"
            :disabled="isLocked('originalPublishedYear')"
            @input="handleOriginalPublishedYearInput"
          />
        </InPlaceField>
        <InPlaceField
          :label="t('book.detail.details.language')"
          field="language"
          :locked="isLocked('language')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <InputWithSuggestions v-model="form.language" :search-fn="searchLanguage" :disabled="isLocked('language')" :maxlength="10" :class="VALUE" />
        </InPlaceField>
        <InPlaceField
          :label="t('book.detail.details.pages')"
          field="pageCount"
          :locked="isLocked('pageCount')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <input
            :value="form.pageCount ?? ''"
            type="number"
            min="1"
            :aria-label="t('book.detail.details.pages')"
            :class="[VALUE, NUMBER_PLAIN]"
            :disabled="isLocked('pageCount')"
            @input="handlePageCountInput"
          />
        </InPlaceField>
        <InPlaceField
          v-if="includeAudioMetadata"
          :label="t('book.detail.editMetadata.durationLabel')"
          field="durationSeconds"
          :locked="isLocked('durationSeconds')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <input
            :value="form.durationSeconds ?? ''"
            type="number"
            min="1"
            :aria-label="t('book.detail.editMetadata.durationLabel')"
            :class="[VALUE, NUMBER_PLAIN]"
            :disabled="isLocked('durationSeconds')"
            @input="handleDurationSecondsInput"
          />
        </InPlaceField>
        <InPlaceField
          :label="t('book.detail.details.edition')"
          field="editionName"
          :class="narrow ? 'col-span-2' : ''"
          :locked="isLocked('editionName')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <input
            v-model="form.editionName"
            :aria-label="t('book.detail.editMetadata.editionNameLabel')"
            :placeholder="t('book.detail.editMetadata.editionNamePlaceholder')"
            :maxlength="500"
            :class="VALUE"
            :disabled="isLocked('editionName')"
          />
        </InPlaceField>
        <InPlaceField
          :label="t('book.detail.editMetadata.isbn13Label')"
          field="isbn13"
          :class="narrow ? 'col-span-2' : ''"
          :locked="isLocked('isbn13')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <template #action>
            <IsbnCandidatesPopover
              :book-id="book.id"
              :isbn13="form.isbn13"
              :isbn10="form.isbn10"
              :disabled="isbnPickerDisabled"
              @select="handleIsbnCandidateSelect"
            />
          </template>
          <IdentifierInput v-model="form.isbn13" kind="isbn" :class="[VALUE, 'tabular-nums']" :disabled="isLocked('isbn13')" />
        </InPlaceField>
        <InPlaceField
          :label="t('book.detail.editMetadata.isbn10Label')"
          field="isbn10"
          :locked="isLocked('isbn10')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <IdentifierInput v-model="form.isbn10" kind="isbn" :class="[VALUE, 'tabular-nums']" :disabled="isLocked('isbn10')" />
        </InPlaceField>
        <InPlaceField :label="t('book.detail.details.library')">
          <p class="py-0.5 text-[0.95rem] break-words text-muted-foreground">{{ book.libraryName || '-' }}</p>
        </InPlaceField>
      </div>
    </fieldset>
  </section>
</template>
