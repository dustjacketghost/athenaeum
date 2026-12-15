<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, Check, Search } from '@lucide/vue'
import type { TaxonomyTarget } from '../composables/useTaxonomyQuickDecide'

const MAX_SHOWN = 30

const props = defineProps<{
  word: string
  targets: TaxonomyTarget[]
  busy?: boolean
  /** Hides the back arrow where there is no menu to go back to. */
  hideBack?: boolean
}>()

const emit = defineEmits<{ save: [string[]]; back: [] }>()

const { t } = useI18n()
const query = ref('')
const chosen = ref<string[]>([])

const shown = computed(() => {
  const needle = query.value.trim().toLowerCase()
  const picked = props.targets.filter((target) => chosen.value.includes(target.name))
  const rest = props.targets.filter((target) => !chosen.value.includes(target.name) && (!needle || target.name.toLowerCase().includes(needle)))
  return [...picked, ...rest.slice(0, MAX_SHOWN)]
})

function toggle(name: string) {
  chosen.value = chosen.value.includes(name) ? chosen.value.filter((entry) => entry !== name) : [...chosen.value, name]
}

function handleSave() {
  if (chosen.value.length > 0) emit('save', [...chosen.value])
}

function handleBack() {
  emit('back')
}
</script>

<template>
  <div data-testid="taxonomy-same-as">
    <div class="flex items-center gap-2 px-1 pb-2">
      <button
        v-if="!hideBack"
        type="button"
        class="size-6 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted"
        :aria-label="t('taxonomyLists.quick.back')"
        @click="handleBack"
      >
        <ArrowLeft class="size-4" />
      </button>
      <span class="text-sm font-semibold">{{ t('taxonomyLists.quick.sameTitle', { word }) }}</span>
    </div>
    <label
      class="mx-1 mb-1.5 flex items-center gap-2 h-8 rounded-lg border border-input bg-background px-2.5 text-sm focus-within:ring-1 focus-within:ring-ring"
    >
      <Search class="size-3.5 text-muted-foreground shrink-0" />
      <input v-model="query" class="flex-1 min-w-0 bg-transparent outline-none" :placeholder="t('taxonomyLists.quick.sameSearch')" />
    </label>
    <div class="max-h-56 overflow-y-auto">
      <button
        v-for="target in shown"
        :key="target.name"
        type="button"
        class="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-sm text-left hover:bg-muted"
        :class="chosen.includes(target.name) ? 'bg-muted' : ''"
        :aria-pressed="chosen.includes(target.name)"
        @click="toggle(target.name)"
      >
        <span
          class="size-4 rounded border flex items-center justify-center shrink-0"
          :class="chosen.includes(target.name) ? 'bg-primary border-primary text-primary-foreground' : 'border-input'"
        >
          <Check v-if="chosen.includes(target.name)" class="size-3" />
        </span>
        <span class="flex-1 truncate">{{ target.name }}</span>
        <span class="text-[11px] text-muted-foreground">{{ t(`taxonomyLists.quick.kinds.${target.kind}`) }}</span>
      </button>
      <p v-if="shown.length === 0" class="px-2.5 py-2 text-xs text-muted-foreground">{{ t('taxonomyLists.quick.sameNone') }}</p>
    </div>
    <div class="mt-1 border-t border-border px-2.5 pt-2 pb-1 flex items-center gap-2">
      <span class="flex-1 text-[11px] text-muted-foreground">{{ t('taxonomyLists.quick.sameNote') }}</span>
      <button
        type="button"
        class="h-7 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50"
        :disabled="busy || chosen.length === 0"
        @click="handleSave"
      >
        {{ t('taxonomyLists.quick.sameSave') }}
      </button>
    </div>
  </div>
</template>
