<script setup lang="ts">
import { computed, useId } from 'vue'
import type { BookMetadataLockField } from '@bookorbit/types'
import SheetLockButton from './SheetLockButton.vue'

/**
 * Fork. One property of the Property sheet layout: the label, the value, and the field's lock in a
 * column of its own so every lock lines up down the page.
 */
const props = defineProps<{
  label: string
  field?: BookMetadataLockField
  locked?: boolean
  isUpdating?: (field: BookMetadataLockField) => boolean
  top?: boolean
}>()

const emit = defineEmits<{ toggle: [field: BookMetadataLockField] }>()

const labelId = useId()
const loading = computed(() => (props.field ? (props.isUpdating?.(props.field) ?? false) : false))

function handleToggle() {
  if (props.field) emit('toggle', props.field)
}
</script>

<template>
  <div
    role="group"
    :aria-labelledby="labelId"
    class="grid grid-cols-[6.5rem_minmax(0,1fr)_1.75rem] gap-x-2 border-b border-border/50 py-1 last:border-b-0 @md/sheet:grid-cols-[8rem_minmax(0,1fr)_1.75rem]"
    :class="top ? 'items-start' : 'items-center'"
    :data-field="field"
    data-testid="sheet-row"
  >
    <div class="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5" :class="top ? 'min-h-9 sm:min-h-8' : ''">
      <span :id="labelId" class="line-clamp-2 text-sm leading-tight break-words text-muted-foreground" :title="label">{{ label }}</span>
      <slot name="action" />
    </div>
    <div class="min-w-0">
      <slot />
    </div>
    <div class="flex justify-center" :class="top ? 'pt-1 sm:pt-0.5' : ''">
      <SheetLockButton v-if="field" :label="label" :locked="locked ?? false" :loading="loading" @toggle="handleToggle" />
      <slot v-else name="rail" />
    </div>
  </div>
</template>
