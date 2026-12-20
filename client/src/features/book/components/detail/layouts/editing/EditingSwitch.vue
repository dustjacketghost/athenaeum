<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'

/** Fork. The Details page's Editing switch: on, the page's values become fields; off, the page reads as usual. */
defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
const { t } = useI18n()

function handleToggle(value: boolean) {
  emit('update:modelValue', value)
}
</script>

<template>
  <label
    class="flex h-9 flex-none cursor-pointer items-center gap-2 rounded-lg border bg-card px-2.5 text-sm font-medium transition-colors sm:h-8"
    :class="modelValue ? 'border-primary/50 text-foreground' : 'border-border text-muted-foreground hover:text-foreground'"
    data-testid="details-editing-switch"
    :title="t('book.detail.layouts.editing')"
  >
    <ToggleSwitch :model-value="modelValue" :aria-label="t('book.detail.layouts.editing')" @update:model-value="handleToggle" />
    <span class="hidden sm:inline">{{ t('book.detail.layouts.editing') }}</span>
  </label>
</template>
