<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, Lock, LockOpen } from '@lucide/vue'

/** Fork. The lock toggle of the Property sheet layout, the same size wherever it sits. */
const props = defineProps<{ label: string; locked: boolean; loading?: boolean }>()
const emit = defineEmits<{ toggle: [] }>()

const { t } = useI18n()
const lockLabel = computed(() =>
  props.locked ? t('book.detail.editMetadata.unlockField', { field: props.label }) : t('book.detail.editMetadata.lockField', { field: props.label }),
)

function handleClick() {
  emit('toggle')
}
</script>

<template>
  <button
    type="button"
    class="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors disabled:cursor-not-allowed"
    :class="[
      locked
        ? 'border-primary/30 bg-primary/15 text-primary hover:bg-primary/25'
        : 'border-transparent text-muted-foreground hover:border-input hover:bg-muted hover:text-foreground focus-visible:border-input focus-visible:bg-muted',
      loading ? 'opacity-60' : '',
    ]"
    :aria-label="lockLabel"
    :aria-pressed="locked"
    :title="lockLabel"
    :disabled="loading"
    data-testid="sheet-lock"
    @click="handleClick"
  >
    <Loader2 v-if="loading" class="size-3.5 animate-spin" aria-hidden="true" />
    <Lock v-else-if="locked" class="size-3.5" aria-hidden="true" />
    <LockOpen v-else class="size-3.5" aria-hidden="true" />
  </button>
</template>
