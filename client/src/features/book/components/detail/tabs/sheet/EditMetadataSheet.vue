<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Star, X } from '@lucide/vue'
import { BOOK_SORT_TITLE_MAX_LENGTH, IDENTIFIER_INPUT_KIND_BY_FIELD } from '@bookorbit/types'
import ChipInput from '@/components/ui/ChipInput.vue'
import IdentifierInput from '@/components/ui/IdentifierInput.vue'
import InputWithSuggestions from '@/components/ui/InputWithSuggestions.vue'
import TaxonomyPicker from '@/features/taxonomy-lists/components/TaxonomyPicker.vue'
import AgeGroupPicker from '@/features/age-groups/components/AgeGroupPicker.vue'
import CustomMetadataValueInput from '../../../CustomMetadataValueInput.vue'
import CoverEditorPanel from '../CoverEditorPanel.vue'
import IssueDateInput from '../IssueDateInput.vue'
import IsbnCandidatesPopover from '../IsbnCandidatesPopover.vue'
import MetadataSourceCard from '../MetadataSourceCard.vue'
import RichDescriptionEditor from '../RichDescriptionEditor.vue'
import SeriesMembershipEditor from '../SeriesMembershipEditor.vue'
import SheetLockButton from './SheetLockButton.vue'
import SheetRow from './SheetRow.vue'
import { useEditMetadataSheet } from './edit-metadata-sheet'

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
  searchComicMetadata,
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
  visibleProviderIdFields,
  externalProviderIdRows,
  filledProviderIdSummary,
  clearExternalProviderId,
  communityRatingLines,
  comicCreditFields,
  comicWideFields,
} = useEditMetadataSheet()

const { t } = useI18n()
const comicListFields = computed(() => [...comicCreditFields.value, ...comicWideFields.value])

// Fields sit flat on the sheet and only draw a box on hover or focus. An empty one keeps a dashed
// outline, the same cue the original layout uses for a missing value.
const QUIET_CONTROL =
  'w-full h-9 sm:h-8 rounded-md border bg-transparent px-2 text-sm outline-none transition-colors hover:border-input focus:border-input focus:bg-background focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50'
const NUMBER_CONTROL = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'
const QUIET_CHIPS =
  'min-h-9! sm:min-h-8! px-2! py-1! border-transparent! bg-transparent! hover:border-input! focus-within:border-input! focus-within:bg-background!'
const QUIET_BOX = 'flex h-9 items-center rounded-md px-2 sm:h-8'
const QUIET_ID =
  'h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 font-mono text-xs outline-none transition-colors hover:border-input focus:border-input focus:bg-background focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 sm:h-7'
const GROUP_HEADING = 'pt-4 pb-1 text-[10px] font-bold tracking-[0.14em] text-primary uppercase first:pt-1'

function quiet(isEmpty: boolean, mono = false): string {
  return `${QUIET_CONTROL} ${isEmpty ? 'border-dashed border-input' : 'border-transparent'}${mono ? ' font-mono' : ''}`
}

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
            <div class="grid grid-cols-1 gap-2.5 pt-1 @md/sheet:grid-cols-2">
              <CustomMetadataValueInput
                v-for="field in form.customMetadata"
                :key="field.fieldId"
                v-model="field.value"
                :label="field.label"
                :type="field.type"
              />
            </div>
          </template>

          <template v-if="isPrimaryComic">
            <h3 :class="GROUP_HEADING">{{ t('book.detail.editMetadata.sheet.comic') }}</h3>
            <SheetRow
              :label="t('book.detail.editMetadata.comicIssueNumberLabel')"
              field="comicIssueNumber"
              :locked="isLocked('comicIssueNumber')"
              :is-updating="isUpdatingLock"
              @toggle="handleLockToggle"
            >
              <input v-model="form.comicIssueNumber" :class="quiet(!form.comicIssueNumber)" :disabled="isLocked('comicIssueNumber')" />
            </SheetRow>
            <SheetRow
              :label="t('book.detail.editMetadata.comicVolumeLabel')"
              field="comicVolumeName"
              :locked="isLocked('comicVolumeName')"
              :is-updating="isUpdatingLock"
              @toggle="handleLockToggle"
            >
              <input v-model="form.comicVolumeName" :class="quiet(!form.comicVolumeName)" :disabled="isLocked('comicVolumeName')" />
            </SheetRow>
            <SheetRow
              :label="t('book.detail.editMetadata.comicStoryArcsLabel')"
              field="comicStoryArcs"
              :locked="isLocked('comicStoryArcs')"
              :is-updating="isUpdatingLock"
              top
              @toggle="handleLockToggle"
            >
              <ChipInput
                v-model="form.comicStoryArcs"
                :search-fn="searchComicMetadata"
                :disabled="isLocked('comicStoryArcs')"
                :control-class="QUIET_CHIPS"
              />
            </SheetRow>
            <SheetRow
              v-for="comicField in comicListFields"
              :key="comicField.field"
              :label="comicField.label"
              :field="comicField.field"
              :locked="isLocked(comicField.field)"
              :is-updating="isUpdatingLock"
              top
              @toggle="handleLockToggle"
            >
              <ChipInput
                v-model="form[comicField.field]"
                :search-fn="searchComicMetadata"
                :disabled="isLocked(comicField.field)"
                :control-class="QUIET_CHIPS"
              />
            </SheetRow>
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
            <SheetRow
              :label="t('book.detail.editMetadata.communityRatingsLabel')"
              field="communityRating"
              :locked="isLocked('communityRating')"
              :is-updating="isUpdatingLock"
              top
              @toggle="handleLockToggle"
            >
              <div class="flex min-h-9 flex-wrap items-center gap-1.5 px-2 py-1 sm:min-h-8">
                <template v-if="communityRatingLines.length">
                  <span
                    v-for="line in communityRatingLines"
                    :key="line"
                    class="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs text-foreground"
                  >
                    <Star class="size-3 text-primary" aria-hidden="true" />
                    {{ line }}
                  </span>
                </template>
                <span v-else class="text-sm text-muted-foreground">{{ t('book.detail.editMetadata.noProviderRatings') }}</span>
              </div>
            </SheetRow>

            <template v-if="visibleProviderIdFields.length > 0 || externalProviderIdRows.length > 0">
              <div class="flex items-center gap-2 pt-3 pb-0.5">
                <h4 class="text-[10px] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                  {{ t('book.detail.editMetadata.providerIds') }}
                </h4>
                <span class="text-[10px] font-semibold text-muted-foreground">{{ filledProviderIdSummary }}</span>
              </div>
              <SheetRow
                v-for="{ field, label } in visibleProviderIdFields"
                :key="field"
                :label="label"
                :field="field"
                :locked="isLocked(field)"
                :is-updating="isUpdatingLock"
                @toggle="handleLockToggle"
              >
                <IdentifierInput
                  :id="`sheet-provider-id-${field}`"
                  v-model="form[field]"
                  :kind="IDENTIFIER_INPUT_KIND_BY_FIELD[field]"
                  :class="QUIET_ID"
                  :aria-label="label"
                  :disabled="isLocked(field)"
                />
              </SheetRow>
              <SheetRow v-for="row in externalProviderIdRows" :key="`external-${row.key}`" :label="row.label">
                <input
                  v-model="form.externalProviderIds[row.key]"
                  type="text"
                  autocomplete="off"
                  spellcheck="false"
                  maxlength="512"
                  :aria-label="row.label"
                  :title="row.registered ? undefined : t('book.detail.editMetadata.externalProviderUnavailable', { provider: row.label })"
                  :readonly="!row.registered"
                  :class="QUIET_ID"
                />
                <template #rail>
                  <!-- A removed provider's id cannot be edited, since the server refuses a new value for it, but it can be cleared. -->
                  <button
                    v-if="!row.registered && form.externalProviderIds[row.key]"
                    type="button"
                    class="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
                    :aria-label="t('book.detail.editMetadata.clearExternalProviderId', { provider: row.label })"
                    :title="t('book.detail.editMetadata.clearExternalProviderId', { provider: row.label })"
                    @click="clearExternalProviderId(row.key)"
                  >
                    <X class="size-3.5" aria-hidden="true" />
                  </button>
                </template>
              </SheetRow>
            </template>
          </section>

          <MetadataSourceCard :book="book" class="@3xl/sheet:hidden" />
        </div>
      </fieldset>
    </div>
  </div>
</template>
