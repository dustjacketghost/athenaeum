<script setup lang="ts">
import { computed, useId } from 'vue'
import type { BookMetadataLockField } from '@bookorbit/types'
import SheetLockButton from '../../tabs/sheet/SheetLockButton.vue'

/**
 * Fork. One value of a Details layout while editing: the small label the page already uses, the field under it and
 * the field's lock beside the label. `field` is the lock it toggles; leave it out for values without a lock.
 */
const props = defineProps<{
  label: string
  field?: BookMetadataLockField
  locked?: boolean
  isUpdating?: (field: BookMetadataLockField) => boolean
  dataField?: string
}>()
const emit = defineEmits<{ toggle: [field: BookMetadataLockField] }>()

const labelId = useId()
const loading = computed(() => (props.field ? (props.isUpdating?.(props.field) ?? false) : false))

function handleToggle() {
  if (props.field) emit('toggle', props.field)
}
</script>

<template>
  <div role="group" :aria-labelledby="labelId" class="min-w-0" :data-field="dataField ?? field" data-testid="in-place-field">
    <div class="flex min-h-7 items-center gap-1.5">
      <span :id="labelId" class="text-[10px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">{{ label }}</span>
      <slot name="action" />
      <SheetLockButton v-if="field" class="ms-auto" :label="label" :locked="locked ?? false" :loading="loading" @toggle="handleToggle" />
    </div>
    <slot />
  </div>
</template>
