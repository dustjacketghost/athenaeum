<script setup lang="ts">
import CustomMetadataValueInput from '../../../CustomMetadataValueInput.vue'
import { useEditMetadataSheet } from './edit-metadata-sheet'

/** Fork. The library's custom fields, two to a row on a wide sheet. */
const { form } = useEditMetadataSheet()
</script>

<template>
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
