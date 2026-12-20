<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import RichDescriptionEditor from '../../tabs/RichDescriptionEditor.vue'
import SheetLockButton from '../../tabs/sheet/SheetLockButton.vue'
import { useEditMetadataSheet } from '../../tabs/sheet/edit-metadata-sheet'

/** Fork. LayoutSynopsis while editing: the description editor where the synopsis sits, with its lock. */
withDefaults(defineProps<{ heading?: string | null }>(), { heading: null })

const { form, formDisabled, isLocked, isUpdatingLock, handleDescriptionLockToggle } = useEditMetadataSheet()
const { t } = useI18n()
</script>

<template>
  <section :aria-label="t('book.detail.details.synopsis')" data-field="description" data-test="layout-synopsis-editing">
    <div class="mb-2 flex items-center gap-2">
      <h2 v-if="heading" class="bd-serif text-2xl italic text-foreground">{{ heading }}</h2>
      <span v-else class="text-[10px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">{{ t('book.detail.details.synopsis') }}</span>
      <SheetLockButton
        class="ms-auto"
        :label="t('book.detail.editMetadata.descriptionLabel')"
        :locked="isLocked('description')"
        :loading="isUpdatingLock('description')"
        @toggle="handleDescriptionLockToggle"
      />
    </div>
    <RichDescriptionEditor v-model="form.description" class="min-h-72" :disabled="isLocked('description') || formDisabled" />
  </section>
</template>
