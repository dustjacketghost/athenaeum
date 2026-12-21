<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { LayoutGrid } from '@lucide/vue'

/** Fork: opens the sizes a card comes in. */
const props = defineProps<{ name: string; disabled?: boolean }>()
const emit = defineEmits<{ open: [] }>()

const { t } = useI18n()

function handleOpen() {
  emit('open')
}
</script>

<template>
  <button
    type="button"
    data-no-drag
    :aria-label="t('dashboard.arrange.sizeOf', { name: props.name })"
    :title="t('dashboard.arrange.sizeOf', { name: props.name })"
    :disabled="props.disabled"
    class="grid size-8 shrink-0 place-items-center rounded-lg text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
    @click="handleOpen"
  >
    <LayoutGrid :size="16" aria-hidden="true" />
  </button>
</template>
