<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Plus } from '@lucide/vue'
import type { TaxonomyListKind } from '@bookorbit/types'
import TaxonomyPickerOffWord from './TaxonomyPickerOffWord.vue'
import type { TaxonomyPickerState } from '../../composables/useTaxonomyPicker'

const props = defineProps<{ picker: TaxonomyPickerState }>()

const { t } = useI18n()

function addAs(kind: TaxonomyListKind) {
  const name = props.picker.newWord.value
  if (name) void props.picker.addListWord(name, kind, null, true)
}

function handleAddGenre() {
  addAs('genre')
}

function handleAddTag() {
  addAs('tag')
}
</script>

<template>
  <div
    v-if="picker.newWord.value && picker.canManage.value"
    class="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm"
    data-testid="taxonomy-picker-add"
  >
    <span class="min-w-0 flex-1">{{ t('taxonomyLists.picker.notFound', { word: picker.newWord.value }) }}</span>
    <button
      type="button"
      class="flex h-7 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-medium"
      :disabled="picker.saving.value || picker.locked('genre')"
      data-testid="taxonomy-picker-add-genre"
      @click="handleAddGenre"
    >
      <Plus class="size-3.5" aria-hidden="true" />{{ t('taxonomyLists.quick.addGenre') }}
    </button>
    <button
      type="button"
      class="flex h-7 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-medium text-primary-foreground"
      :disabled="picker.saving.value || picker.locked('tag')"
      data-testid="taxonomy-picker-add-tag"
      @click="handleAddTag"
    >
      <Plus class="size-3.5" aria-hidden="true" />{{ t('taxonomyLists.quick.addTag') }}
    </button>
  </div>
  <p
    v-else-if="picker.newWord.value && picker.shownGenres.value.length === 0 && picker.shownTags.value.length === 0"
    class="px-1 text-sm text-muted-foreground"
  >
    {{ t('taxonomyLists.picker.noMatch') }}
  </p>

  <div v-if="picker.offList.value.length > 0" class="flex flex-wrap items-center gap-1.5" data-testid="taxonomy-picker-off-list">
    <span class="mr-1 text-xs text-muted-foreground">{{ t('taxonomyLists.picker.offList') }}</span>
    <TaxonomyPickerOffWord
      v-for="entry in picker.offList.value"
      :key="`${entry.field}:${entry.word}`"
      :picker="picker"
      :word="entry.word"
      :field="entry.field"
    />
  </div>
</template>
