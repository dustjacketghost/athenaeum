<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { CircleHelp, X } from '@lucide/vue'
import type { TaxonomyListKind } from '@bookorbit/types'
import TaxonomyWordChip from '../TaxonomyWordChip.vue'
import type { TaxonomyQuickDecision } from '../../composables/useTaxonomyQuickDecide'
import type { TaxonomyPickerState } from '../../composables/useTaxonomyPicker'

const props = defineProps<{ picker: TaxonomyPickerState; word: string; field: TaxonomyListKind }>()

const { t } = useI18n()

function handleDecide(word: string, decision: TaxonomyQuickDecision) {
  void props.picker.quick.decide(word, props.field, decision)
}

function handleRemove() {
  props.picker.removeFromBook(props.word, props.field)
}
</script>

<template>
  <TaxonomyWordChip
    v-if="picker.quick.active.value"
    :item="word"
    :status="picker.quick.status(word)"
    :targets="picker.quick.targets.value"
    :busy="picker.quick.busy.value"
    :disabled="picker.locked(field)"
    @remove="handleRemove"
    @decide="handleDecide"
  />
  <span
    v-else
    class="flex items-center gap-1 rounded-full border border-dashed border-amber-500/70 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-200"
  >
    <CircleHelp class="size-3 text-amber-600 dark:text-amber-300" aria-hidden="true" />
    {{ word }}
    <button
      type="button"
      class="text-amber-600/80 hover:text-foreground dark:text-amber-300/80"
      :disabled="picker.locked(field)"
      :aria-label="t('components.ui.chipInput.remove', { value: word })"
      @click="handleRemove"
    >
      <X class="size-3" aria-hidden="true" />
    </button>
  </span>
</template>
