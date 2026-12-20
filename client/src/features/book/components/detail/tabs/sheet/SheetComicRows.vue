<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ChipInput from '@/components/ui/ChipInput.vue'
import SheetRow from './SheetRow.vue'
import { useEditMetadataSheet } from './edit-metadata-sheet'
import { QUIET_CHIPS, quiet } from './sheet-styles'

/** Fork. The comic fields as sheet rows, for the Property sheet and the Details page's More details card. */
const { form, isLocked, isUpdatingLock, handleLockToggle, searchComicMetadata, comicCreditFields, comicWideFields } = useEditMetadataSheet()
const { t } = useI18n()
const comicListFields = computed(() => [...comicCreditFields.value, ...comicWideFields.value])
</script>

<template>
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
    <ChipInput v-model="form.comicStoryArcs" :search-fn="searchComicMetadata" :disabled="isLocked('comicStoryArcs')" :control-class="QUIET_CHIPS" />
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
