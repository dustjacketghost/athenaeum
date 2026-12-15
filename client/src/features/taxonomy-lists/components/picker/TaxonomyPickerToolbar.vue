<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { PanelRight, Pencil, Search, SquareDashed, X } from '@lucide/vue'
import { usePickerStyle } from '../../composables/usePickerStyle'

defineProps<{
  placeholder: string
  canManage: boolean
}>()

const query = defineModel<string>('query', { required: true })
const editing = defineModel<boolean>('editing', { required: true })

const { t } = useI18n()
const { style, toggle } = usePickerStyle()

/** The other look, which the switch moves to. */
const switchLabel = computed(() => (style.value === 'panel' ? t('taxonomyLists.picker.useDrawer') : t('taxonomyLists.picker.usePanel')))

function toggleEditing() {
  editing.value = !editing.value
}

function clearQuery() {
  query.value = ''
}

function switchStyle() {
  toggle()
}
</script>

<template>
  <div class="flex items-center gap-1.5">
    <label class="relative flex min-w-0 flex-1 items-center">
      <span class="sr-only">{{ placeholder }}</span>
      <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" aria-hidden="true" />
      <input
        v-model="query"
        type="text"
        class="h-8 w-full rounded-lg border border-input bg-background pr-8 pl-8 text-sm outline-none focus:ring-1 focus:ring-ring"
        :placeholder="placeholder"
        data-testid="taxonomy-picker-search"
      />
      <button
        v-if="query"
        type="button"
        class="absolute right-1.5 flex size-5 items-center justify-center rounded text-muted-foreground hover:text-foreground"
        :aria-label="t('taxonomyLists.picker.clearSearch')"
        @click="clearQuery"
      >
        <X class="size-3.5" aria-hidden="true" />
      </button>
    </label>
    <button
      v-if="canManage"
      type="button"
      class="flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors"
      :class="editing ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:text-foreground'"
      :aria-pressed="editing"
      :title="t('taxonomyLists.picker.editListsHint')"
      data-testid="taxonomy-picker-edit-lists"
      @click="toggleEditing"
    >
      <Pencil class="size-3.5" aria-hidden="true" />
      <span class="hidden sm:inline">{{ editing ? t('taxonomyLists.picker.doneEditing') : t('taxonomyLists.picker.editLists') }}</span>
    </button>
    <button
      type="button"
      class="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
      :title="switchLabel"
      :aria-label="switchLabel"
      data-testid="taxonomy-picker-switch-style"
      @click="switchStyle"
    >
      <PanelRight v-if="style === 'panel'" class="size-4" aria-hidden="true" />
      <SquareDashed v-else class="size-4" aria-hidden="true" />
    </button>
  </div>
</template>
