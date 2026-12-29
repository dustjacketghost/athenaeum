<script setup lang="ts">
import { useRouter } from 'vue-router'
import type { BookDetail, BookDetailsLayout, BookMetadataLockField, CoverMedium } from '@bookorbit/types'
import EditMetadataTab from '../tabs/EditMetadataTab.vue'
import { useEditOnDetailsPage } from '../tabs/sheet/useEditOnDetailsPage'
import BookDetailsAltLayout from './BookDetailsAltLayout.vue'
import EditingSwitch from './editing/EditingSwitch.vue'

/**
 * Fork. The book spread and cinematic Details layouts with their Editing switch, and the original one while editing. Editing is the Edit Metadata
 * route (?tab=edit), so links to Edit Metadata open the page in editing. With "On the Details page" the layout is
 * drawn inside EditMetadataTab with its values as fields; otherwise the chosen Edit Metadata layout replaces it.
 */
const props = defineProps<{ book: BookDetail; layout: BookDetailsLayout; editing?: boolean; canEdit?: boolean }>()
const emit = defineEmits<{
  saved: [BookDetail]
  locksChanged: [BookMetadataLockField[]]
  coverChanged: [medium: CoverMedium | null]
  scoreChanged: [score: number]
}>()

const router = useRouter()
const inPlace = useEditOnDetailsPage()

function setEditing(on: boolean) {
  void router.push({ name: 'book-detail', params: { bookId: props.book.id }, query: { tab: on ? 'edit' : 'details' } })
}

function handleSaved(book: BookDetail) {
  emit('saved', book)
}

function handleLocksChanged(fields: BookMetadataLockField[]) {
  emit('locksChanged', fields)
}

function handleCoverChanged(medium: CoverMedium | null) {
  emit('coverChanged', medium)
}

function handleScoreChanged(score: number) {
  emit('scoreChanged', score)
}
</script>

<template>
  <template v-if="editing && canEdit">
    <EditMetadataTab
      v-if="inPlace"
      :book="book"
      @saved="handleSaved"
      @locks-changed="handleLocksChanged"
      @cover-changed="handleCoverChanged"
      @score-changed="handleScoreChanged"
    >
      <template #strip-start>
        <EditingSwitch :model-value="true" @update:model-value="setEditing" />
      </template>
      <BookDetailsAltLayout :layout="layout" />
    </EditMetadataTab>
    <EditMetadataTab
      v-else
      :book="book"
      @saved="handleSaved"
      @locks-changed="handleLocksChanged"
      @cover-changed="handleCoverChanged"
      @score-changed="handleScoreChanged"
    >
      <template #strip-start>
        <EditingSwitch :model-value="true" @update:model-value="setEditing" />
      </template>
    </EditMetadataTab>
  </template>
  <template v-else>
    <div v-if="canEdit" class="mb-3 flex">
      <EditingSwitch :model-value="false" @update:model-value="setEditing" />
    </div>
    <BookDetailsAltLayout :layout="layout" />
  </template>
</template>
