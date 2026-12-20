<script setup lang="ts">
import CoverEditorPanel from '../../tabs/CoverEditorPanel.vue'
import { useEditMetadataSheet } from '../../tabs/sheet/edit-metadata-sheet'

/** Fork. LayoutCover while editing: the cover editor with its upload, search and lock, where the cover sits. */
const { book, lockedFields, formDisabled, handleCoverChanged, handleCoverLockToggle, setCoverPanel } = useEditMetadataSheet()
</script>

<template>
  <div class="w-full" data-field="cover" data-test="layout-cover-editing">
    <CoverEditorPanel
      :ref="setCoverPanel"
      :book="book"
      :locked-fields="lockedFields"
      :disabled="formDisabled"
      @cover-changed="handleCoverChanged"
      @toggle-lock="handleCoverLockToggle"
    />
  </div>
</template>
