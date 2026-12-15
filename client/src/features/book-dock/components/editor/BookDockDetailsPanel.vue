<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Lock, LockOpen } from '@lucide/vue'
import { getBookMediaKind, isComicFormat, type BookDockFile, type BookMetadataLockField, type CoverMedium } from '@bookorbit/types'
import ChipInput from '@/components/ui/ChipInput.vue'
import MetadataFieldLabel from '@/features/book/components/detail/tabs/MetadataFieldLabel.vue'
import RichDescriptionEditor from '@/features/book/components/detail/tabs/RichDescriptionEditor.vue'
import BookDestinationFields from '@/features/library/components/BookDestinationFields.vue'
import type { BookDestination } from '@/features/library/composables/useBookDestination'
import { injectBookDockEditor } from '../../composables/useBookDockEditor'
import { COMIC_LIST_FIELDS, type ComicListField } from '../../lib/dock-editor-form'
import BookDockCoverCard from './BookDockCoverCard.vue'
import BookDockIdentityCard from './BookDockIdentityCard.vue'
import BookDockCatalogCard from './BookDockCatalogCard.vue'
import { FIELD_CONTROL_CLASS } from './field-classes'

const props = defineProps<{ file: BookDockFile; coverUrl: string; coverMedium: CoverMedium; destination: BookDestination }>()
const emit = defineEmits<{ destinationChange: [] }>()

const { t } = useI18n()
const editor = injectBookDockEditor()
const { form, isLocked, toggleLock } = editor

const isAudiobook = computed(() => getBookMediaKind(props.file.format) === 'audiobook')
const isComic = computed(() => !!props.file.format && isComicFormat(props.file.format))
const targetLibraryId = computed(() => props.destination.libraryId.value)

const COMIC_LABEL_KEYS: Record<ComicListField, string> = {
  storyArcs: 'book.detail.editMetadata.comicStoryArcsLabel',
  pencillers: 'book.detail.editMetadata.comicPencillersLabel',
  inkers: 'book.detail.editMetadata.comicInkersLabel',
  colorists: 'book.detail.editMetadata.comicColoristsLabel',
  letterers: 'book.detail.editMetadata.comicLetterersLabel',
  coverArtists: 'book.detail.editMetadata.comicCoverArtistsLabel',
  characters: 'book.detail.editMetadata.comicCharactersLabel',
  teams: 'book.detail.editMetadata.comicTeamsLabel',
  locations: 'book.detail.editMetadata.comicLocationsLabel',
}

function comicLockField(field: ComicListField): BookMetadataLockField {
  return `comic${field.charAt(0).toUpperCase()}${field.slice(1)}` as BookMetadataLockField
}

function handleDescriptionChange(value: string | null) {
  form.description = value ?? ''
}

function handleDescriptionLockToggle() {
  toggleLock('description')
}

function handleDestinationChange() {
  emit('destinationChange')
}
</script>

<template>
  <!-- One column on phones, two from md, and the library editor's four from xl. -->
  <div
    class="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,12.75rem)_minmax(0,1fr)] xl:grid-cols-[12.75rem_minmax(0,1.15fr)_minmax(0,1.05fr)_minmax(0,0.95fr)]"
    data-testid="book-dock-details"
  >
    <div class="order-3 flex flex-col gap-2.5 md:order-none">
      <BookDockCoverCard :cover-url="coverUrl" :cover-medium="coverMedium" />
      <section class="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
        <header class="flex h-7 flex-none items-center border-b border-border px-2.5">
          <h3 class="text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">{{ t('bookDock.editor.whereItGoes') }}</h3>
        </header>
        <div class="p-2.5">
          <BookDestinationFields
            :destination="destination"
            :library-label="t('bookDock.destinationLibrary')"
            :folder-label="t('bookDock.destinationFolder')"
            @change="handleDestinationChange"
          />
        </div>
      </section>
    </div>

    <BookDockIdentityCard class="order-1 md:order-none" :library-id="targetLibraryId" />

    <BookDockCatalogCard class="order-2 md:col-span-2 md:order-none xl:col-span-1" :is-audiobook="isAudiobook" />

    <div class="order-4 flex flex-col gap-2.5 md:col-span-2 md:order-none xl:col-span-1">
      <section class="flex flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card" data-testid="book-dock-description">
        <header class="flex h-7 flex-none items-center gap-2 border-b border-border px-2.5">
          <h3 class="text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">
            {{ t('book.detail.editMetadata.descriptionLabel') }}
          </h3>
          <button
            type="button"
            class="ms-auto inline-flex size-6 items-center justify-center rounded-md border transition-colors"
            :class="
              isLocked('description')
                ? 'border-primary/30 bg-primary/15 text-primary hover:bg-primary/25'
                : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
            "
            :aria-label="
              isLocked('description')
                ? t('book.detail.editMetadata.unlockField', { field: t('book.detail.editMetadata.descriptionLabel') })
                : t('book.detail.editMetadata.lockField', { field: t('book.detail.editMetadata.descriptionLabel') })
            "
            @click="handleDescriptionLockToggle"
          >
            <Lock v-if="isLocked('description')" class="size-3.5" aria-hidden="true" />
            <LockOpen v-else class="size-3.5" aria-hidden="true" />
          </button>
        </header>
        <div class="flex flex-1 flex-col p-2.5">
          <RichDescriptionEditor
            :model-value="form.description"
            class="min-h-72 flex-1"
            :disabled="isLocked('description')"
            @update:model-value="handleDescriptionChange"
          />
        </div>
      </section>

      <section v-if="isComic" class="flex flex-col overflow-hidden rounded-xl border border-border bg-card" data-testid="book-dock-comic">
        <header class="flex h-7 flex-none items-center border-b border-border px-2.5">
          <h3 class="text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">{{ t('book.detail.editMetadata.comicDetails') }}</h3>
        </header>
        <div class="flex flex-col gap-2.5 p-2.5">
          <div class="grid grid-cols-2 gap-2.5">
            <MetadataFieldLabel
              :label="t('book.detail.editMetadata.comicIssueNumberLabel')"
              field="comicIssueNumber"
              :locked="isLocked('comicIssueNumber')"
              @toggle="toggleLock"
            >
              <input v-model="form.comicIssueNumber" :class="FIELD_CONTROL_CLASS" :disabled="isLocked('comicIssueNumber')" />
            </MetadataFieldLabel>
            <MetadataFieldLabel
              :label="t('book.detail.editMetadata.comicVolumeLabel')"
              field="comicVolumeName"
              :locked="isLocked('comicVolumeName')"
              @toggle="toggleLock"
            >
              <input v-model="form.comicVolumeName" :class="FIELD_CONTROL_CLASS" :disabled="isLocked('comicVolumeName')" />
            </MetadataFieldLabel>
          </div>
          <MetadataFieldLabel
            v-for="field in COMIC_LIST_FIELDS"
            :key="field"
            :label="t(COMIC_LABEL_KEYS[field])"
            :field="comicLockField(field)"
            :locked="isLocked(comicLockField(field))"
            multiline
            @toggle="toggleLock"
          >
            <ChipInput v-model="form.comicLists[field]" :disabled="isLocked(comicLockField(field))" control-class="pr-11" />
          </MetadataFieldLabel>
        </div>
      </section>
    </div>
  </div>
</template>
