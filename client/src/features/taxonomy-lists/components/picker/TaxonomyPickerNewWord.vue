<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus } from '@lucide/vue'
import { MAX_TAXONOMY_WORD_LENGTH, type TaxonomyListKind } from '@bookorbit/types'
import type { TaxonomyPickerState } from '../../composables/useTaxonomyPicker'

/** "+ Add" at the end of a group while the lists are being edited: a new word goes straight into that group. */
const props = defineProps<{ picker: TaxonomyPickerState; kind: TaxonomyListKind; group: string | null }>()

const { t } = useI18n()
const adding = ref(false)
const name = ref('')
const input = ref<HTMLInputElement | null>(null)

async function startAdding() {
  adding.value = true
  name.value = ''
  await nextTick()
  input.value?.focus()
}

function stopAdding() {
  adding.value = false
}

async function submit() {
  const value = name.value.trim().replace(/\s+/g, ' ')
  if (!value) {
    adding.value = false
    return
  }
  const typed = name.value
  if ((await props.picker.addListWord(value, props.kind, props.group)) && name.value === typed) name.value = ''
  input.value?.focus()
}
</script>

<template>
  <form v-if="adding" class="flex items-center" @submit.prevent="submit">
    <input
      ref="input"
      v-model="name"
      :maxlength="MAX_TAXONOMY_WORD_LENGTH"
      class="h-7 w-40 rounded-full border border-primary/60 bg-background px-3 text-xs outline-none"
      :placeholder="kind === 'genre' ? t('taxonomyLists.lists.newGenre') : t('taxonomyLists.lists.newTag')"
      data-testid="taxonomy-picker-new-word"
      @keydown.esc.stop="stopAdding"
      @blur="stopAdding"
    />
  </form>
  <button
    v-else
    type="button"
    class="flex items-center gap-1 rounded-full border border-dashed border-border px-2.5 py-1 text-xs text-muted-foreground hover:border-primary/60 hover:text-foreground"
    data-testid="taxonomy-picker-add-in-group"
    @click="startAdding"
  >
    <Plus class="size-3" aria-hidden="true" />
    {{ kind === 'genre' ? t('taxonomyLists.picker.addGenre') : t('taxonomyLists.picker.addTag') }}
  </button>
</template>
