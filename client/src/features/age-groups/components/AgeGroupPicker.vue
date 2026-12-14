<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { handleRadioGroupKeydown } from '@/lib/roving-index'
import { useAgeGroups } from '../composables/useAgeGroups'
import AgeGroupBadge from './AgeGroupBadge.vue'

defineProps<{ disabled?: boolean }>()
const model = defineModel<number | null>({ required: true })

const { t } = useI18n()
const { ageGroups, ensureLoaded } = useAgeGroups()
onMounted(ensureLoaded)

/** One tab stop for the whole group: the checked option, or "None" when the checked one is gone. */
const tabStop = computed(() => (model.value !== null && ageGroups.value.some((group) => group.id === model.value) ? model.value : null))

function pick(id: number) {
  model.value = id
}

function pickNone() {
  model.value = null
}
</script>

<template>
  <div
    class="flex flex-wrap items-center gap-1.5"
    role="radiogroup"
    :aria-label="t('ageGroups.label')"
    data-testid="age-group-picker"
    @keydown="handleRadioGroupKeydown"
  >
    <button
      v-for="group in ageGroups"
      :key="group.id"
      type="button"
      role="radio"
      :aria-checked="model === group.id"
      :tabindex="tabStop === group.id ? 0 : -1"
      :disabled="disabled"
      class="rounded-lg p-0.5 transition-opacity focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed"
      :class="model === group.id ? 'ring-2 ring-foreground/70' : 'opacity-50 hover:opacity-90'"
      @click="pick(group.id)"
    >
      <AgeGroupBadge :age-group-id="group.id" size="sm" :tooltip="false" />
    </button>
    <button
      type="button"
      role="radio"
      :aria-checked="model === null"
      :tabindex="tabStop === null ? 0 : -1"
      :disabled="disabled"
      class="rounded-md border px-2 py-0.5 text-[11px] text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      :class="model === null ? 'border-foreground/70 text-foreground' : 'border-border'"
      @click="pickNone"
    >
      {{ t('ageGroups.none') }}
    </button>
  </div>
</template>
