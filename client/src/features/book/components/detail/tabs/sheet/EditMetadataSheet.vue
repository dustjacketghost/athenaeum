<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { BOOK_SORT_TITLE_MAX_LENGTH } from '@bookorbit/types'
import ChipInput from '@/components/ui/ChipInput.vue'
import IdentifierInput from '@/components/ui/IdentifierInput.vue'
import InputWithSuggestions from '@/components/ui/InputWithSuggestions.vue'
import TaxonomyPicker from '@/features/taxonomy-lists/components/TaxonomyPicker.vue'
import AgeGroupPicker from '@/features/age-groups/components/AgeGroupPicker.vue'
import CoverEditorPanel from '../CoverEditorPanel.vue'
import IssueDateInput from '../IssueDateInput.vue'
import IsbnCandidatesPopover from '../IsbnCandidatesPopover.vue'
import MetadataSourceCard from '../MetadataSourceCard.vue'
import RichDescriptionEditor from '../RichDescriptionEditor.vue'
import SeriesMembershipEditor from '../SeriesMembershipEditor.vue'
import SheetComicRows from './SheetComicRows.vue'
import SheetCustomFields from './SheetCustomFields.vue'
import SheetLockButton from './SheetLockButton.vue'
import SheetRatingsAndLinks from './SheetRatingsAndLinks.vue'
import SheetRow from './SheetRow.vue'
import { useEditMetadataSheet } from './edit-metadata-sheet'
import { GROUP_HEADING, NUMBER_CONTROL, QUIET_BOX, QUIET_CHIPS, quiet } from './sheet-styles'

/**
 * Fork. The Property sheet layout of Edit Metadata: every field in one list with its lock in a column
 * of its own, next to the description. EditMetadataTab owns the draft, locks and saving.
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
  formDisabled,
  lockedFields,
  isLocked,
  isUpdatingLock,
  handleLockToggle,
  isSeriesLocked,
  handleSeriesLockToggle,
  handleSeriesMembershipsUpdate,
  handleDescriptionLockToggle,
  handleCoverChanged,
  handleCoverLockToggle,
  setCoverPanel,
  includeNarrators,
  includeAudioMetadata,
  isIssue,
  isPrimaryComic,
  searchAuthors,
  searchNarrators,
  searchSeriesName,
  searchPublisher,
  searchLanguage,
  searchGenres,
  searchTags,
  acceptGenre,
  acceptTag,
  genresRestricted,
  tagsRestricted,
  authorAliasHints,
  applyAuthorAliasHint,
  explicitDraft,
  explicitInfo,
  explicitSaving,
  explicitLoadFailed,
  handleExplicitRetry,
  ageGroupDraft,
  ageGroupSaving,
  issueDateTurn,
  handleIssueDateInvalid,
  setPublishedDateField,
  handlePublishedYearInput,
  handleOriginalPublishedYearInput,
  handlePageCountInput,
  handleDurationSecondsInput,
  isbnPickerDisabled,
  handleIsbnCandidateSelect,
} = useEditMetadataSheet()

const { t } = useI18n()

function handleTitleLockToggle() {
  handleLockToggle('title')
}
</script>

<template>
  <!-- One column on phones, the cover beside the sheet from @3xl, and the description as a third column from 64rem. -->
  <div class="@container/sheet">
    <div
      class="grid grid-cols-1 gap-4 @3xl/sheet:grid-cols-[13rem_minmax(0,1fr)] @min-[64rem]/sheet:grid-cols-[13rem_minmax(0,1.1fr)_minmax(0,1fr)]"
      data-testid="edit-metadata-sheet"
    >
      <fieldset :disabled="formDisabled" class="contents">
        <aside class="flex flex-col gap-2.5 @3xl/sheet:row-span-2 @min-[64rem]/sheet:row-span-1">
          <CoverEditorPanel
            :ref="setCoverPanel"
            :book="book"
            :locked-fields="lockedFields"
            :disabled="formDisabled"
            @cover-changed="handleCoverChanged"
            @toggle-lock="handleCoverLockToggle"
          />
          <MetadataSourceCard :book="book" class="hidden @3xl/sheet:flex" />
        </aside>

        <section class="flex min-w-0 flex-col rounded-xl border border-border bg-card px-3 pt-2 pb-3">
          <div class="flex items-start gap-2 border-b border-border pb-2">
            <textarea
              v-model="form.title"
              rows="1"
              :aria-label="t('book.detail.editMetadata.titleLabel')"
              :placeholder="t('book.detail.editMetadata.titleLabel')"
              class="field-sizing-content min-h-11 min-w-0 flex-1 resize-none rounded-md border border-transparent bg-transparent px-2 py-1.5 text-xl leading-snug font-semibold transition-colors outline-none hover:border-input focus:border-input focus:bg-background focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="isLocked('title')"
              data-field="title"
              @keydown.enter.prevent
            />
            <SheetLockButton
              class="mt-2"
              :label="t('book.detail.editMetadata.titleLabel')"
              :locked="isLocked('title')"
              :loading="isUpdatingLock('title')"
              @toggle="handleTitleLockToggle"
            />
          </div>

          <h3 :class="GROUP_HEADING">{{ t('book.detail.editMetadata.sheet.book') }}</h3>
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
            :label="t('book.detail.editMetadata.subtitleLabel')"
            field="subtitle"
            :locked="isLocked('subtitle')"
            :is-updating="isUpdatingLock"
            @toggle="handleLockToggle"
          >
            <input v-model="form.subtitle" :class="quiet(!form.subtitle)" :disabled="isLocked('subtitle')" />
          </SheetRow>
          <SheetRow
            :label="t('book.detail.editMetadata.authorsLabel')"
            field="authors"
            :locked="isLocked('authors')"
            :is-updating="isUpdatingLock"
            top
            @toggle="handleLockToggle"
          >
            <ChipInput v-model="form.authors" :search-fn="searchAuthors" :disabled="isLocked('authors')" :control-class="QUIET_CHIPS" />
            <p
              v-for="hint in authorAliasHints"
              :key="hint.alias"
              class="mt-1 flex flex-wrap items-center gap-x-1.5 px-2 text-xs text-muted-foreground"
              role="status"
            >
              <span>{{ t('book.detail.editMetadata.authorAliasHint', { alias: hint.alias, name: hint.name }) }}</span>
              <button v-if="!isLocked('authors')" type="button" class="font-medium text-primary hover:underline" @click="applyAuthorAliasHint(hint)">
                {{ t('book.detail.editMetadata.authorAliasUse', { name: hint.name }) }}
              </button>
            </p>
          </SheetRow>
          <SheetRow
            v-if="includeNarrators"
            :label="t('book.detail.editMetadata.narratorsLabel')"
            field="narrators"
            :locked="isLocked('narrators')"
            :is-updating="isUpdatingLock"
            top
            @toggle="handleLockToggle"
          >
            <ChipInput v-model="form.narrators" :search-fn="searchNarrators" :disabled="isLocked('narrators')" :control-class="QUIET_CHIPS" />
          </SheetRow>
          <SheetRow
            :label="t('book.detail.editMetadata.seriesLabel')"
            field="seriesName"
            :locked="isSeriesLocked"
            :is-updating="isUpdatingLock"
            top
            @toggle="handleSeriesLockToggle"
          >
            <SeriesMembershipEditor
              class="py-0.5"
              :model-value="form.seriesMemberships"
              :search-fn="searchSeriesName"
              :disabled="isSeriesLocked"
              choose-series
              unit-editable
              @update:model-value="handleSeriesMembershipsUpdate"
            />
          </SheetRow>
          <SheetRow
            :label="t('book.detail.editMetadata.publisherLabel')"
            field="publisher"
            :locked="isLocked('publisher')"
            :is-updating="isUpdatingLock"
            @toggle="handleLockToggle"
          >
            <InputWithSuggestions
              v-model="form.publisher"
              :search-fn="searchPublisher"
              :disabled="isLocked('publisher')"
              :class="quiet(!form.publisher)"
            />
          </SheetRow>
          <SheetRow
            :label="t('book.detail.editMetadata.editionNameLabel')"
            field="editionName"
            :locked="isLocked('editionName')"
            :is-updating="isUpdatingLock"
            @toggle="handleLockToggle"
          >
            <input
              v-model="form.editionName"
              :placeholder="t('book.detail.editMetadata.editionNamePlaceholder')"
              :maxlength="500"
              :class="quiet(false)"
              :disabled="isLocked('editionName')"
            />
          </SheetRow>
          <SheetRow
            :label="t('book.detail.editMetadata.languageLabel')"
            field="language"
            :locked="isLocked('language')"
            :is-updating="isUpdatingLock"
            @toggle="handleLockToggle"
          >
            <InputWithSuggestions
              v-model="form.language"
              :search-fn="searchLanguage"
              :disabled="isLocked('language')"
              :maxlength="10"
              :class="quiet(!form.language)"
            />
          </SheetRow>

          <h3 :class="GROUP_HEADING">{{ t('book.detail.editMetadata.sheet.audience') }}</h3>
          <SheetRow :label="t('ageGroups.label')" top>
            <div class="py-1">
              <AgeGroupPicker v-model="ageGroupDraft" :disabled="ageGroupSaving" />
            </div>
          </SheetRow>
          <SheetRow :label="t('book.detail.editMetadata.explicitLabel')">
            <div :class="QUIET_BOX">
              <input
                v-model="explicitDraft"
                type="checkbox"
                class="size-4 rounded-xs border-input accent-primary"
                :aria-label="t('book.detail.editMetadata.explicitLabel')"
                :disabled="explicitSaving || explicitInfo === null"
                data-testid="explicit-checkbox"
              />
              <span v-if="explicitLoadFailed" class="ml-3 flex items-center gap-2 text-xs text-destructive">
                {{ t('book.detail.editMetadata.explicitLoadFailed') }}
                <button type="button" class="font-semibold underline" @click="handleExplicitRetry">
                  {{ t('book.detail.editMetadata.explicitReview.retry') }}
                </button>
              </span>
            </div>
          </SheetRow>
          <SheetRow
            :label="t('book.detail.editMetadata.genresLabel')"
            field="genres"
            :locked="isLocked('genres')"
            :is-updating="isUpdatingLock"
            top
            @toggle="handleLockToggle"
          >
            <template #action>
              <TaxonomyPicker
                v-model:genres="form.genres"
                v-model:tags="form.tags"
                focus="genre"
                :genres-locked="isLocked('genres')"
                :tags-locked="isLocked('tags')"
                :scope="book.id"
                :book-title="form.title"
              />
            </template>
            <ChipInput
              v-model="form.genres"
              :search-fn="searchGenres"
              :normalize="acceptGenre"
              :disabled="isLocked('genres')"
              :control-class="QUIET_CHIPS"
            />
            <p v-if="genresRestricted" class="mt-1 px-2 text-xs text-muted-foreground">{{ t('book.detail.editMetadata.genresRestricted') }}</p>
          </SheetRow>
          <SheetRow
            :label="t('book.detail.editMetadata.tagsLabel')"
            field="tags"
            :locked="isLocked('tags')"
            :is-updating="isUpdatingLock"
            top
            @toggle="handleLockToggle"
          >
            <template #action>
              <TaxonomyPicker
                v-model:genres="form.genres"
                v-model:tags="form.tags"
                focus="tag"
                :genres-locked="isLocked('genres')"
                :tags-locked="isLocked('tags')"
                :scope="book.id"
                :book-title="form.title"
              />
            </template>
            <ChipInput v-model="form.tags" :search-fn="searchTags" :normalize="acceptTag" :disabled="isLocked('tags')" :control-class="QUIET_CHIPS" />
            <p v-if="tagsRestricted" class="mt-1 px-2 text-xs text-muted-foreground">{{ t('book.detail.editMetadata.tagsRestricted') }}</p>
          </SheetRow>

          <h3 :class="GROUP_HEADING">{{ t('book.detail.editMetadata.sheet.publication') }}</h3>
          <SheetRow
            v-if="isIssue"
            :label="t('magazines.issue.date')"
            field="publishedYear"
            :locked="isLocked('publishedYear')"
            :is-updating="isUpdatingLock"
            top
            @toggle="handleLockToggle"
          >
            <IssueDateInput
              :key="issueDateTurn"
              v-model="form.issueDate"
              :input-class="quiet(!form.issueDate)"
              :disabled="isLocked('publishedYear')"
              @update:invalid="handleIssueDateInvalid"
            />
          </SheetRow>
          <template v-else>
            <SheetRow
              :label="t('bookDock.field.publishedDate')"
              field="publishedYear"
              :locked="isLocked('publishedYear')"
              :is-updating="isUpdatingLock"
              @toggle="handleLockToggle"
            >
              <input
                :value="form.publishedDate ?? ''"
                type="date"
                :class="quiet(!form.publishedDate)"
                :disabled="isLocked('publishedYear')"
                @input="setPublishedDateField"
              />
            </SheetRow>
            <SheetRow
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
                :class="[quiet(form.publishedYear == null), NUMBER_CONTROL]"
                :disabled="isLocked('publishedYear')"
                @input="handlePublishedYearInput"
              />
            </SheetRow>
          </template>
          <SheetRow
            :label="t('book.detail.editMetadata.firstPublishedLabel')"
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
              :class="[quiet(form.originalPublishedYear == null), NUMBER_CONTROL]"
              :disabled="isLocked('originalPublishedYear')"
              @input="handleOriginalPublishedYearInput"
            />
          </SheetRow>
          <SheetRow
            :label="t('book.detail.editMetadata.pageCountLabel')"
            field="pageCount"
            :locked="isLocked('pageCount')"
            :is-updating="isUpdatingLock"
            @toggle="handleLockToggle"
          >
            <input
              :value="form.pageCount ?? ''"
              type="number"
              min="1"
              :class="[quiet(form.pageCount == null), NUMBER_CONTROL]"
              :disabled="isLocked('pageCount')"
              @input="handlePageCountInput"
            />
          </SheetRow>
          <SheetRow
            :label="t('book.detail.editMetadata.isbn13Label')"
            field="isbn13"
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
            <IdentifierInput v-model="form.isbn13" kind="isbn" :class="quiet(!form.isbn13, true)" :disabled="isLocked('isbn13')" />
          </SheetRow>
          <SheetRow
            :label="t('book.detail.editMetadata.isbn10Label')"
            field="isbn10"
            :locked="isLocked('isbn10')"
            :is-updating="isUpdatingLock"
            @toggle="handleLockToggle"
          >
            <IdentifierInput v-model="form.isbn10" kind="isbn" :class="quiet(!form.isbn10, true)" :disabled="isLocked('isbn10')" />
          </SheetRow>

          <template v-if="includeAudioMetadata">
            <h3 :class="GROUP_HEADING">{{ t('book.detail.editMetadata.sheet.audiobook') }}</h3>
            <SheetRow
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
                :class="[quiet(form.durationSeconds == null), NUMBER_CONTROL]"
                :disabled="isLocked('durationSeconds')"
                @input="handleDurationSecondsInput"
              />
            </SheetRow>
            <SheetRow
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
          </template>

          <template v-if="form.customMetadata.length > 0">
            <h3 :class="GROUP_HEADING">{{ t('book.detail.editMetadata.sheet.custom') }}</h3>
            <SheetCustomFields />
          </template>

          <template v-if="isPrimaryComic">
            <h3 :class="GROUP_HEADING">{{ t('book.detail.editMetadata.sheet.comic') }}</h3>
            <SheetComicRows />
          </template>
        </section>

        <div class="flex min-w-0 flex-col gap-4 @3xl/sheet:col-start-2 @min-[64rem]/sheet:col-start-3 @min-[64rem]/sheet:row-start-1">
          <section class="flex flex-col rounded-xl border border-border bg-card" data-field="description">
            <header class="flex items-center gap-2 px-3 pt-2.5">
              <h3 class="text-[10px] font-bold tracking-[0.14em] text-primary uppercase">{{ t('book.detail.editMetadata.descriptionLabel') }}</h3>
              <SheetLockButton
                class="ml-auto"
                :label="t('book.detail.editMetadata.descriptionLabel')"
                :locked="isLocked('description')"
                :loading="isUpdatingLock('description')"
                @toggle="handleDescriptionLockToggle"
              />
            </header>
            <div class="flex flex-1 flex-col p-2.5 pt-1.5">
              <RichDescriptionEditor v-model="form.description" class="min-h-80 flex-1" :disabled="isLocked('description') || formDisabled" />
            </div>
          </section>

          <section class="flex flex-col rounded-xl border border-border bg-card px-3 pt-1 pb-2">
            <h3 :class="GROUP_HEADING">{{ t('book.detail.editMetadata.sheet.ratingsAndLinks') }}</h3>
            <SheetRatingsAndLinks />
          </section>

          <MetadataSourceCard :book="book" class="@3xl/sheet:hidden" />
        </div>
      </fieldset>
    </div>
  </div>
</template>
