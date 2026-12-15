<script setup lang="ts">
import { computed, onMounted, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ExternalLink, Tag } from '@lucide/vue'
import type { CustomMetadataPrimitiveValue } from '@bookorbit/types'
import ChipInput from '@/components/ui/ChipInput.vue'
import InputWithSuggestions from '@/components/ui/InputWithSuggestions.vue'
import MetadataFieldLabel from '@/features/book/components/detail/tabs/MetadataFieldLabel.vue'
import SeriesMembershipEditor from '@/features/book/components/detail/tabs/SeriesMembershipEditor.vue'
import CustomMetadataValueInput from '@/features/book/components/CustomMetadataValueInput.vue'
import type { EditableSeriesMembership } from '@/features/book/composables/useMetadataEditor'
import { useAuthorSearch } from '@/features/book/composables/useAuthorSearch'
import { useNarratorSearch } from '@/features/book/composables/useNarratorSearch'
import { useGenreSearch, useTagSearch } from '@/features/book/composables/useTagSearch'
import { useGenrePolicy } from '@/features/book/composables/useGenrePolicy'
import { usePublisherSearch, useSeriesNameSearch } from '@/features/book/composables/useMetadataFieldSearch'
import { useActiveCustomFields } from '@/features/book/composables/useActiveCustomFields'
import TaxonomyPicker from '@/features/taxonomy-lists/components/TaxonomyPicker.vue'
import TaxonomyWordChip from '@/features/taxonomy-lists/components/TaxonomyWordChip.vue'
import TaxonomyTypedWordPrompt from '@/features/taxonomy-lists/components/TaxonomyTypedWordPrompt.vue'
import { useTaxonomyQuickDecide, type TaxonomyQuickDecision } from '@/features/taxonomy-lists/composables/useTaxonomyQuickDecide'
import { injectBookDockEditor } from '../../composables/useBookDockEditor'
import { FIELD_CONTROL_CLASS } from './field-classes'

const props = defineProps<{ libraryId: number | null }>()

const { t } = useI18n()
const editor = injectBookDockEditor()
const { form, isLocked, toggleLock } = editor

const { search: searchAuthors } = useAuthorSearch()
const { search: searchNarrators } = useNarratorSearch()
const { search: searchPublisher } = usePublisherSearch()
const { search: searchSeriesName } = useSeriesNameSearch()
const { search: searchAnyGenre } = useGenreSearch()
const { search: searchAnyTag } = useTagSearch()
const {
  restricted: genresRestricted,
  tagsRestricted,
  load: loadGenrePolicy,
  acceptGenre,
  acceptTag,
  searchAllowed: searchAllowedGenres,
  searchAllowedTags,
} = useGenrePolicy()
const searchGenres = computed(() => (genresRestricted.value ? searchAllowedGenres : searchAnyGenre))
const searchTags = computed(() => (tagsRestricted.value ? searchAllowedTags : searchAnyTag))
onMounted(loadGenrePolicy)

/** Fork. Words not on the genre and tag lists can be decided right here, saved to the lists at once. */
const {
  canManage: canManageTaxonomy,
  busy: taxonomyBusy,
  typed: typedTaxonomyWord,
  targets: taxonomyTargets,
  load: loadTaxonomy,
  status: taxonomyStatus,
  decide: decideTaxonomyWord,
  handleRejected: handleTaxonomyRejected,
  choosePick: chooseTaxonomyPick,
  dismissTyped: dismissTypedTaxonomyWord,
} = useTaxonomyQuickDecide(toRef(form, 'genres'), toRef(form, 'tags'), { scope: () => editor.fileId.value })
onMounted(loadTaxonomy)
const router = useRouter()
const genresAndTagsHref = computed(() => router.resolve({ name: 'settings-metadata-genres-and-tags' }).href)

function handleGenreDecide(word: string, decision: TaxonomyQuickDecision) {
  void decideTaxonomyWord(word, 'genre', decision)
}

function handleTagDecide(word: string, decision: TaxonomyQuickDecision) {
  void decideTaxonomyWord(word, 'tag', decision)
}

function handleGenreRejected(word: string) {
  handleTaxonomyRejected(word, 'genre')
}

function handleTagRejected(word: string) {
  handleTaxonomyRejected(word, 'tag')
}

function handleTypedDecide(decision: TaxonomyQuickDecision) {
  const pending = typedTaxonomyWord.value
  if (pending) void decideTaxonomyWord(pending.word, pending.field, decision)
}

const { fields: customFields } = useActiveCustomFields()
/** Only fields switched on for the library the book is going to; the others could not be saved there. */
const libraryCustomFields = computed(() =>
  props.libraryId === null
    ? []
    : customFields.value.filter((field) => field.archivedAt === null && field.enabledLibraryIds.includes(props.libraryId as number)),
)

const seriesLocked = computed(() => isLocked('seriesName') || isLocked('seriesIndex'))

function handleSeriesUpdate(next: EditableSeriesMembership[]) {
  form.seriesMemberships = next
}

function handleSeriesLockToggle() {
  const lock = !seriesLocked.value
  for (const field of ['seriesName', 'seriesIndex'] as const) if (isLocked(field) !== lock) toggleLock(field)
}

function customValue(fieldId: number): CustomMetadataPrimitiveValue {
  return form.customMetadata[fieldId] ?? null
}

function setCustomValue(fieldId: number, value: CustomMetadataPrimitiveValue) {
  form.customMetadata = { ...form.customMetadata, [fieldId]: value }
}
</script>

<template>
  <section class="flex flex-col overflow-hidden rounded-xl border border-border bg-card" data-testid="book-dock-identity-card">
    <header class="flex h-7 flex-none items-center border-b border-border px-2.5">
      <h3 class="text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">{{ t('book.detail.editMetadata.identityCard') }}</h3>
    </header>
    <div class="flex flex-1 flex-col gap-2.5 p-2.5">
      <MetadataFieldLabel :label="t('book.detail.editMetadata.titleLabel')" field="title" :locked="isLocked('title')" @toggle="toggleLock">
        <input v-model="form.title" :class="FIELD_CONTROL_CLASS" :disabled="isLocked('title')" data-testid="book-dock-title" />
      </MetadataFieldLabel>

      <MetadataFieldLabel :label="t('book.detail.editMetadata.subtitleLabel')" field="subtitle" :locked="isLocked('subtitle')" @toggle="toggleLock">
        <input v-model="form.subtitle" :class="FIELD_CONTROL_CLASS" :disabled="isLocked('subtitle')" />
      </MetadataFieldLabel>

      <MetadataFieldLabel
        :label="t('book.detail.editMetadata.authorsLabel')"
        field="authors"
        :locked="isLocked('authors')"
        multiline
        @toggle="toggleLock"
      >
        <ChipInput v-model="form.authors" :search-fn="searchAuthors" :disabled="isLocked('authors')" control-class="pr-11" />
      </MetadataFieldLabel>

      <MetadataFieldLabel
        :label="t('book.detail.editMetadata.narratorsLabel')"
        field="narrators"
        :locked="isLocked('narrators')"
        multiline
        @toggle="toggleLock"
      >
        <ChipInput v-model="form.narrators" :search-fn="searchNarrators" :disabled="isLocked('narrators')" control-class="pr-11" />
      </MetadataFieldLabel>

      <MetadataFieldLabel
        :label="t('book.detail.editMetadata.seriesLabel')"
        field="seriesName"
        :locked="seriesLocked"
        multiline
        @toggle="handleSeriesLockToggle"
      >
        <SeriesMembershipEditor
          class="pr-9"
          :model-value="form.seriesMemberships"
          :search-fn="searchSeriesName"
          :disabled="seriesLocked"
          choose-series
          hide-book-count
          @update:model-value="handleSeriesUpdate"
        />
      </MetadataFieldLabel>

      <MetadataFieldLabel
        :label="t('book.detail.editMetadata.publisherLabel')"
        field="publisher"
        :locked="isLocked('publisher')"
        @toggle="toggleLock"
      >
        <InputWithSuggestions v-model="form.publisher" :search-fn="searchPublisher" :disabled="isLocked('publisher')" :class="FIELD_CONTROL_CLASS" />
      </MetadataFieldLabel>

      <MetadataFieldLabel
        :label="t('book.detail.editMetadata.editionNameLabel')"
        field="editionName"
        :locked="isLocked('editionName')"
        @toggle="toggleLock"
      >
        <input
          v-model="form.editionName"
          :placeholder="t('book.detail.editMetadata.editionNamePlaceholder')"
          :maxlength="500"
          :class="FIELD_CONTROL_CLASS"
          :disabled="isLocked('editionName')"
        />
      </MetadataFieldLabel>

      <MetadataFieldLabel
        :label="t('book.detail.editMetadata.genresLabel')"
        field="genres"
        :locked="isLocked('genres')"
        multiline
        @toggle="toggleLock"
      >
        <template #action>
          <span class="flex items-center gap-2">
            <TaxonomyPicker
              v-model:genres="form.genres"
              v-model:tags="form.tags"
              focus="genre"
              :genres-locked="isLocked('genres')"
              :tags-locked="isLocked('tags')"
              :scope="editor.fileId.value"
              :book-title="form.title"
            />
            <a
              v-if="canManageTaxonomy"
              :href="genresAndTagsHref"
              target="_blank"
              rel="noopener"
              class="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              :title="t('taxonomyLists.quick.manageHint')"
              data-testid="book-dock-manage-genres-tags"
            >
              <Tag class="size-3.5" aria-hidden="true" />
              {{ t('taxonomyLists.quick.manage') }}
              <ExternalLink class="size-3" aria-hidden="true" />
            </a>
          </span>
        </template>
        <ChipInput
          v-model="form.genres"
          input-id="book-dock-genres"
          :search-fn="searchGenres"
          :normalize="acceptGenre"
          :disabled="isLocked('genres')"
          control-class="pr-11"
          @reject="handleGenreRejected"
        >
          <template #chip="{ item, remove, disabled }">
            <TaxonomyWordChip
              :item="item"
              :status="taxonomyStatus(item)"
              :targets="taxonomyTargets"
              :busy="taxonomyBusy"
              :disabled="disabled"
              @remove="remove"
              @decide="handleGenreDecide"
            />
          </template>
        </ChipInput>
        <TaxonomyTypedWordPrompt
          v-if="typedTaxonomyWord?.field === 'genre'"
          :typed="typedTaxonomyWord"
          :targets="taxonomyTargets"
          :busy="taxonomyBusy"
          @decide="handleTypedDecide"
          @pick="chooseTaxonomyPick"
          @dismiss="dismissTypedTaxonomyWord"
        />
        <p v-if="genresRestricted" class="mt-1 text-xs text-muted-foreground">{{ t('book.detail.editMetadata.genresRestricted') }}</p>
      </MetadataFieldLabel>

      <MetadataFieldLabel :label="t('book.detail.editMetadata.tagsLabel')" field="tags" :locked="isLocked('tags')" multiline @toggle="toggleLock">
        <template #action>
          <TaxonomyPicker
            v-model:genres="form.genres"
            v-model:tags="form.tags"
            focus="tag"
            :genres-locked="isLocked('genres')"
            :tags-locked="isLocked('tags')"
            :scope="editor.fileId.value"
            :book-title="form.title"
          />
        </template>
        <ChipInput
          v-model="form.tags"
          input-id="book-dock-tags"
          :search-fn="searchTags"
          :normalize="acceptTag"
          :disabled="isLocked('tags')"
          control-class="pr-11"
          @reject="handleTagRejected"
        >
          <template #chip="{ item, remove, disabled }">
            <TaxonomyWordChip
              :item="item"
              :status="taxonomyStatus(item)"
              :targets="taxonomyTargets"
              :busy="taxonomyBusy"
              :disabled="disabled"
              @remove="remove"
              @decide="handleTagDecide"
            />
          </template>
        </ChipInput>
        <TaxonomyTypedWordPrompt
          v-if="typedTaxonomyWord?.field === 'tag'"
          :typed="typedTaxonomyWord"
          :targets="taxonomyTargets"
          :busy="taxonomyBusy"
          @decide="handleTypedDecide"
          @pick="chooseTaxonomyPick"
          @dismiss="dismissTypedTaxonomyWord"
        />
        <p v-if="tagsRestricted" class="mt-1 text-xs text-muted-foreground">{{ t('book.detail.editMetadata.tagsRestricted') }}</p>
      </MetadataFieldLabel>

      <div
        v-if="libraryCustomFields.length > 0"
        class="grid grid-cols-1 gap-2.5 border-t border-border pt-2.5 sm:grid-cols-2"
        data-testid="book-dock-custom-fields"
      >
        <CustomMetadataValueInput
          v-for="field in libraryCustomFields"
          :key="field.id"
          :model-value="customValue(field.id)"
          :label="field.label"
          :type="field.type"
          @update:model-value="setCustomValue(field.id, $event)"
        />
      </div>
    </div>
  </section>
</template>
