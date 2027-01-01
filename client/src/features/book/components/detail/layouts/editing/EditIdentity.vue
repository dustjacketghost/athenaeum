<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ChipInput from '@/components/ui/ChipInput.vue'
import TaxonomyPicker from '@/features/taxonomy-lists/components/TaxonomyPicker.vue'
import AgeGroupPicker from '@/features/age-groups/components/AgeGroupPicker.vue'
import BookFormatChip from '@/features/book/components/BookFormatChip.vue'
import RomanceIoResult from '../../tabs/RomanceIoResult.vue'
import SeriesMembershipEditor from '../../tabs/SeriesMembershipEditor.vue'
import SheetLockButton from '../../tabs/sheet/SheetLockButton.vue'
import { useEditMetadataSheet } from '../../tabs/sheet/edit-metadata-sheet'
import { useBookDetailsLayout } from '../context'
import InPlaceField from './InPlaceField.vue'
import { DASHED, DASHED_CHIPS } from './in-place-styles'

/**
 * Fork. LayoutIdentity while editing: series, title, subtitle, byline, audience and genres and tags as fields where
 * the page shows them, each with its lock.
 */
// `compact` keeps the title at the original page's size, for its narrower middle column.
withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
const ctx = useBookDetailsLayout()
const {
  book,
  form,
  isLocked,
  isUpdatingLock,
  handleLockToggle,
  isSeriesLocked,
  handleSeriesLockToggle,
  handleSeriesMembershipsUpdate,
  includeNarrators,
  searchAuthors,
  searchNarrators,
  searchSeriesName,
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
  formDisabled,
} = useEditMetadataSheet()
const { t } = useI18n()
const TITLE_LARGE = 'text-3xl leading-[1.12] font-semibold tracking-tight @min-[46rem]/book-detail:text-5xl'

function handleTitleLockToggle() {
  handleLockToggle('title')
}

function handleSubtitleLockToggle() {
  handleLockToggle('subtitle')
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4" data-test="layout-identity-editing">
    <fieldset :disabled="formDisabled" class="contents">
      <InPlaceField
        :label="t('book.detail.editMetadata.seriesLabel')"
        field="seriesName"
        :locked="isSeriesLocked"
        :is-updating="isUpdatingLock"
        @toggle="handleSeriesLockToggle"
      >
        <SeriesMembershipEditor
          :model-value="form.seriesMemberships"
          :search-fn="searchSeriesName"
          :disabled="isSeriesLocked"
          choose-series
          unit-editable
          @update:model-value="handleSeriesMembershipsUpdate"
        />
      </InPlaceField>

      <div class="flex flex-col gap-2">
        <div class="flex items-start gap-2" data-field="title">
          <textarea
            v-model="form.title"
            rows="1"
            :aria-label="t('book.detail.editMetadata.titleLabel')"
            :placeholder="t('book.detail.editMetadata.titleLabel')"
            :class="[DASHED, compact ? 'text-2xl leading-tight font-bold' : TITLE_LARGE]"
            class="field-sizing-content resize-none"
            :disabled="isLocked('title')"
            @keydown.enter.prevent
          />
          <SheetLockButton
            class="mt-1.5"
            :label="t('book.detail.editMetadata.titleLabel')"
            :locked="isLocked('title')"
            :loading="isUpdatingLock('title')"
            @toggle="handleTitleLockToggle"
          />
        </div>
        <div class="flex items-center gap-2" data-field="subtitle">
          <input
            v-model="form.subtitle"
            :aria-label="t('book.detail.editMetadata.subtitleLabel')"
            :placeholder="t('book.detail.layouts.addSubtitle')"
            :class="DASHED"
            class="text-lg text-muted-foreground"
            :disabled="isLocked('subtitle')"
          />
          <SheetLockButton
            :label="t('book.detail.editMetadata.subtitleLabel')"
            :locked="isLocked('subtitle')"
            :loading="isUpdatingLock('subtitle')"
            @toggle="handleSubtitleLockToggle"
          />
        </div>
      </div>

      <div class="grid gap-3 @min-[40rem]/book-detail:grid-cols-2">
        <InPlaceField
          :label="t('book.detail.layouts.by')"
          field="authors"
          :locked="isLocked('authors')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <ChipInput v-model="form.authors" :search-fn="searchAuthors" :disabled="isLocked('authors')" :control-class="DASHED_CHIPS" />
          <p
            v-for="hint in authorAliasHints"
            :key="hint.alias"
            class="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground"
            role="status"
          >
            <span>{{ t('book.detail.editMetadata.authorAliasHint', { alias: hint.alias, name: hint.name }) }}</span>
            <button v-if="!isLocked('authors')" type="button" class="font-medium text-primary hover:underline" @click="applyAuthorAliasHint(hint)">
              {{ t('book.detail.editMetadata.authorAliasUse', { name: hint.name }) }}
            </button>
          </p>
        </InPlaceField>
        <InPlaceField
          v-if="includeNarrators"
          :label="t('book.detail.layouts.readByLabel')"
          field="narrators"
          :locked="isLocked('narrators')"
          :is-updating="isUpdatingLock"
          @toggle="handleLockToggle"
        >
          <ChipInput v-model="form.narrators" :search-fn="searchNarrators" :disabled="isLocked('narrators')" :control-class="DASHED_CHIPS" />
        </InPlaceField>
      </div>

      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BookFormatChip
          v-for="entry in ctx.formatEntries"
          :key="entry.key"
          :format-key="entry.key"
          :primary="entry.primary"
          class="rounded-xs px-2 py-0.5 text-[10px] tracking-wider"
        />
        <AgeGroupPicker v-model="ageGroupDraft" :disabled="ageGroupSaving" data-field="ageGroup" />
        <label class="inline-flex cursor-pointer items-center gap-1.5 text-sm text-muted-foreground" data-field="explicit">
          <input
            v-model="explicitDraft"
            type="checkbox"
            class="size-4 rounded-xs border-input accent-primary"
            :disabled="explicitSaving || explicitInfo === null"
            data-testid="explicit-checkbox"
          />
          {{ t('book.detail.editMetadata.explicitLabel') }}
        </label>
        <RomanceIoResult :result="explicitInfo?.romanceIo" />
        <span v-if="explicitLoadFailed" class="flex items-center gap-2 text-xs text-destructive">
          {{ t('book.detail.editMetadata.explicitLoadFailed') }}
          <button type="button" class="font-semibold underline" @click="handleExplicitRetry">
            {{ t('book.detail.editMetadata.explicitReview.retry') }}
          </button>
        </span>
      </div>

      <div class="grid gap-3 @min-[40rem]/book-detail:grid-cols-2">
        <InPlaceField
          :label="t('book.detail.editMetadata.genresLabel')"
          field="genres"
          :locked="isLocked('genres')"
          :is-updating="isUpdatingLock"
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
            :control-class="DASHED_CHIPS"
          />
          <p v-if="genresRestricted" class="mt-1 text-xs text-muted-foreground">{{ t('book.detail.editMetadata.genresRestricted') }}</p>
        </InPlaceField>
        <InPlaceField
          :label="t('book.detail.editMetadata.tagsLabel')"
          field="tags"
          :locked="isLocked('tags')"
          :is-updating="isUpdatingLock"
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
          <ChipInput v-model="form.tags" :search-fn="searchTags" :normalize="acceptTag" :disabled="isLocked('tags')" :control-class="DASHED_CHIPS" />
          <p v-if="tagsRestricted" class="mt-1 text-xs text-muted-foreground">{{ t('book.detail.editMetadata.tagsRestricted') }}</p>
        </InPlaceField>
      </div>
    </fieldset>
  </div>
</template>
