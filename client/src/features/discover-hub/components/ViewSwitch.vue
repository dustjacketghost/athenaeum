<script setup lang="ts" generic="Id extends string">
import { useI18n } from 'vue-i18n'
import type { LucideIcon } from '@lucide/vue'

/** Fork: a row of icons that picks how books are shown. */
defineProps<{ choices: readonly { id: Id; icon: LucideIcon; label: string }[]; label: string; testPrefix: string }>()
const view = defineModel<Id>({ required: true })
const { t } = useI18n()

function pick(next: Id) {
  view.value = next
}
</script>

<template>
  <div class="flex shrink-0 rounded-md border border-border p-0.5" role="group" :aria-label="label">
    <button
      v-for="choice in choices"
      :key="choice.id"
      type="button"
      class="grid h-7 w-9 place-items-center rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      :class="view === choice.id ? 'bg-accent text-primary' : 'text-muted-foreground hover:text-foreground'"
      :title="t(choice.label)"
      :aria-label="t(choice.label)"
      :aria-pressed="view === choice.id"
      :data-testid="`${testPrefix}-${choice.id}`"
      @click="pick(choice.id)"
    >
      <component :is="choice.icon" class="size-4" aria-hidden="true" />
    </button>
  </div>
</template>
