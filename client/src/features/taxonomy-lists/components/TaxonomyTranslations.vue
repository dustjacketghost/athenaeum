<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Pencil, Search, X } from '@lucide/vue'
import type { TaxonomyTranslation, TaxonomyTranslationAction } from '@bookorbit/types'
import { MAX_TAXONOMY_TRANSLATION_TARGETS, MAX_TAXONOMY_TRANSLATION_WORD_LENGTH } from '@bookorbit/types'
import ChipInput from '@/components/ui/ChipInput.vue'
import { formatNumber } from '@/i18n/formatters'
import { useTargetWords } from '../composables/useTargetWords'

const props = defineProps<{
  translations: TaxonomyTranslation[]
  targetNames: string[]
  busy: boolean
}>()

const emit = defineEmits<{
  save: [change: { word: string; action: TaxonomyTranslationAction; targets: string[] }]
  remove: [translation: TaxonomyTranslation]
}>()

const { t } = useI18n()
const { acceptTarget, searchTargets } = useTargetWords(() => props.targetNames)
const ACTIONS: TaxonomyTranslationAction[] = ['same', 'pick', 'drop']

const filter = ref('')
const targetInput = ref<InstanceType<typeof ChipInput> | null>(null)
const word = ref('')
const action = ref<TaxonomyTranslationAction>('same')
const targets = ref<string[]>([])
const editing = ref(false)

const rows = computed(() => {
  const needle = filter.value.trim().toLowerCase()
  const sorted = props.translations.slice().sort((a, b) => a.word.localeCompare(b.word, undefined, { sensitivity: 'base' }))
  if (!needle) return sorted
  return sorted.filter((row) => row.word.toLowerCase().includes(needle) || row.targets.some((target) => target.toLowerCase().includes(needle)))
})
const needsTargets = computed(() => action.value !== 'drop')
const canSave = computed(
  () =>
    !props.busy &&
    word.value.trim().length > 0 &&
    (!needsTargets.value || targets.value.length > 0) &&
    targets.value.length <= MAX_TAXONOMY_TRANSLATION_TARGETS,
)

function actionLabel(value: TaxonomyTranslationAction) {
  return t(`taxonomyLists.translations.actions.${value}`)
}

function startEdit(row: TaxonomyTranslation) {
  word.value = row.word
  action.value = row.action
  targets.value = [...row.targets]
  editing.value = true
}

function removeRow(row: TaxonomyTranslation) {
  emit('remove', row)
}

function resetForm() {
  word.value = ''
  action.value = 'same'
  targets.value = []
  editing.value = false
}

function handleSave() {
  targetInput.value?.commitPending()
  if (!canSave.value) return
  emit('save', { word: word.value.trim(), action: action.value, targets: needsTargets.value ? targets.value : [] })
  resetForm()
}
</script>

<template>
  <section class="space-y-3 rounded-lg border border-border bg-card px-4 py-4 md:px-5" data-testid="taxonomy-translations">
    <div>
      <h3 class="settings-label">
        {{ t('taxonomyLists.translations.title', { count: translations.length, shown: formatNumber(translations.length) }) }}
      </h3>
      <p class="settings-hint">{{ t('taxonomyLists.translations.hint') }}</p>
    </div>

    <form class="grid gap-2 rounded-md border border-border bg-muted/30 p-3 md:grid-cols-[1fr_9rem]" @submit.prevent="handleSave">
      <input
        v-model="word"
        :maxlength="MAX_TAXONOMY_TRANSLATION_WORD_LENGTH"
        class="h-8 rounded-md border border-input bg-background px-2 text-sm"
        :readonly="editing"
        :aria-label="t('taxonomyLists.translations.word')"
        :placeholder="t('taxonomyLists.translations.word')"
      />
      <select
        v-model="action"
        class="h-8 rounded-md border border-input bg-background px-2 text-sm"
        :aria-label="t('taxonomyLists.translations.action')"
      >
        <option v-for="value in ACTIONS" :key="value" :value="value">{{ actionLabel(value) }}</option>
      </select>
      <div v-if="needsTargets" class="md:col-span-2">
        <ChipInput
          ref="targetInput"
          v-model="targets"
          :search-fn="searchTargets"
          :normalize="acceptTarget"
          :placeholder="t('taxonomyLists.translations.targets')"
          :remove-label="t('taxonomyLists.translations.removeTarget')"
        />
      </div>
      <p class="text-xs text-muted-foreground md:col-span-2">{{ t(`taxonomyLists.translations.actionHints.${action}`) }}</p>
      <div class="flex gap-2 md:col-span-2">
        <button
          type="submit"
          class="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          :disabled="!canSave"
        >
          {{ editing ? t('taxonomyLists.translations.update') : t('taxonomyLists.translations.add') }}
        </button>
        <button v-if="editing" type="button" class="rounded-md border border-border px-3 py-1.5 text-xs font-semibold" @click="resetForm">
          {{ t('taxonomyLists.translations.cancel') }}
        </button>
      </div>
    </form>

    <label v-if="translations.length > 12" class="relative block">
      <span class="sr-only">{{ t('taxonomyLists.translations.filter') }}</span>
      <Search :size="14" class="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        v-model="filter"
        type="search"
        class="h-8 w-full rounded-md border border-input bg-background pl-7 pr-2 text-sm"
        :placeholder="t('taxonomyLists.translations.filter')"
      />
    </label>

    <ul class="divide-y divide-border overflow-hidden rounded-md border border-border">
      <li
        v-for="row in rows"
        :key="row.id"
        class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm"
        data-testid="taxonomy-translation-row"
      >
        <span class="min-w-0 flex-1 basis-40 font-medium">{{ row.word }}</span>
        <span class="text-xs text-muted-foreground">{{ actionLabel(row.action) }}</span>
        <span class="min-w-0 flex-1 basis-40 text-xs">{{ row.targets.join(' + ') }}</span>
        <span class="flex gap-1">
          <button
            type="button"
            class="rounded p-1 text-muted-foreground hover:text-foreground"
            :title="t('taxonomyLists.translations.edit')"
            :aria-label="`${t('taxonomyLists.translations.edit')}: ${row.word}`"
            :disabled="busy"
            @click="startEdit(row)"
          >
            <Pencil :size="14" />
          </button>
          <button
            type="button"
            class="rounded p-1 text-muted-foreground hover:text-destructive"
            :title="t('taxonomyLists.translations.remove')"
            :aria-label="`${t('taxonomyLists.translations.remove')}: ${row.word}`"
            :disabled="busy"
            @click="removeRow(row)"
          >
            <X :size="14" />
          </button>
        </span>
      </li>
      <li v-if="rows.length === 0" class="px-3 py-2 text-xs text-muted-foreground">{{ t('taxonomyLists.translations.none') }}</li>
    </ul>
  </section>
</template>
