<script setup lang="ts">
import { computed } from 'vue'
import { Check, Pencil } from '@lucide/vue'
import type { TaxonomyListKind } from '@bookorbit/types'
import TaxonomyIcon from '@/features/age-groups/components/TaxonomyIcon.vue'
import { genreIconFor } from '@/features/age-groups/lib/genre-icons'
import TaxonomyPickerWordMenu from '../TaxonomyPickerWordMenu.vue'
import type { TaxonomyPickerState } from '../../composables/useTaxonomyPicker'

/**
 * One list word in a picker: a pill in the panel, a row in the drawer. Ticks the word for this book,
 * or while the lists are being edited, opens the word's menu.
 */
const props = defineProps<{
  picker: TaxonomyPickerState
  word: string
  kind: TaxonomyListKind
  variant: 'pill' | 'row'
}>()

const on = computed(() => props.picker.isOn(props.word, props.kind))
const disabled = computed(() => props.picker.locked(props.kind))
const icon = computed(() => (props.kind === 'genre' ? genreIconFor(props.word) : null))
const group = computed(() => props.picker.groupOf(props.word))

function handleToggle() {
  props.picker.toggle(props.word, props.kind)
}

function handleRename(name: string) {
  void props.picker.updateListWord(props.word, { name })
}

function handleGroup(next: string | null) {
  void props.picker.updateListWord(props.word, { group: next })
}

function handleKind(next: TaxonomyListKind) {
  void props.picker.updateListWord(props.word, { kind: next })
}

function handleRemove() {
  void props.picker.removeListWord(props.word)
}
</script>

<template>
  <TaxonomyPickerWordMenu
    v-if="picker.editing.value"
    :word="word"
    :kind="kind"
    :group="group"
    :groups="picker.groupNames.value"
    :busy="picker.saving.value"
    @rename="handleRename"
    @group="handleGroup"
    @kind="handleKind"
    @remove="handleRemove"
  >
    <button
      v-if="variant === 'pill'"
      type="button"
      class="flex items-center gap-1 rounded-full border border-dashed border-primary/60 bg-muted/40 px-2.5 py-1 text-xs hover:bg-muted"
      data-testid="taxonomy-picker-word"
    >
      <TaxonomyIcon v-if="icon" :icon="icon" :size="13" />
      {{ word }}
      <Pencil class="size-3 text-muted-foreground" aria-hidden="true" />
    </button>
    <button
      v-else
      type="button"
      class="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-muted"
      data-testid="taxonomy-picker-word"
    >
      <Pencil class="size-4 shrink-0 text-primary" aria-hidden="true" />
      <TaxonomyIcon v-if="icon" :icon="icon" :size="16" />
      <span class="min-w-0 flex-1 truncate">{{ word }}</span>
      <span v-if="group" class="shrink-0 text-[11px] text-muted-foreground">{{ group }}</span>
    </button>
  </TaxonomyPickerWordMenu>

  <button
    v-else-if="variant === 'pill'"
    type="button"
    class="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50"
    :class="on ? 'bg-primary font-medium text-primary-foreground' : 'border border-border bg-muted/40 text-foreground/90 hover:bg-muted'"
    :aria-pressed="on"
    :disabled="disabled"
    data-testid="taxonomy-picker-word"
    @click="handleToggle"
  >
    <Check v-if="on" class="size-3" aria-hidden="true" />
    <TaxonomyIcon v-if="icon" :icon="icon" :size="13" />
    {{ word }}
  </button>

  <button
    v-else
    type="button"
    role="checkbox"
    class="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50"
    :class="on ? 'bg-muted/60' : 'hover:bg-muted/40'"
    :aria-checked="on"
    :disabled="disabled"
    data-testid="taxonomy-picker-word"
    @click="handleToggle"
  >
    <span
      class="flex size-4 shrink-0 items-center justify-center rounded border"
      :class="on ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background/40'"
      aria-hidden="true"
    >
      <Check v-if="on" class="size-3" />
    </span>
    <TaxonomyIcon v-if="icon" :icon="icon" :size="16" />
    <span class="min-w-0 flex-1 truncate">{{ word }}</span>
    <span v-if="group" class="shrink-0 text-[11px] text-muted-foreground">{{ group }}</span>
  </button>
</template>
