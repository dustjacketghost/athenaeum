<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Tags } from '@lucide/vue'
import type { TaxonomyListKind, TaxonomyListWord, TaxonomyTranslation, TaxonomyTranslationAction, TaxonomyWaitingDecision } from '@bookorbit/types'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import MetadataAllowedGenresSettings from '@/features/settings/metadata-preferences/MetadataAllowedGenresSettings.vue'
import MetadataGenreBlocklistSettings from '@/features/settings/metadata-preferences/MetadataGenreBlocklistSettings.vue'
import { formatNumber } from '@/i18n/formatters'
import TaxonomyPickerStyleCard from './components/TaxonomyPickerStyleCard.vue'
import TaxonomyTidyCard from './components/TaxonomyTidyCard.vue'
import TaxonomyTranslations from './components/TaxonomyTranslations.vue'
import TaxonomyWaitingWords from './components/TaxonomyWaitingWords.vue'
import TaxonomyWordList from './components/TaxonomyWordList.vue'
import { useTaxonomyLists, type TaxonomyResult } from './composables/useTaxonomyLists'
import { groupChoices } from './lib/taxonomy-picker'

const { t } = useI18n()
const lists = useTaxonomyLists()
const { enabled, genres, tags, translations, targetNames, waiting, canDecide, listChanges, loaded, overviewLoaded, loadFailed } = lists

const busy = ref(false)
const tagGroupChoices = computed(() =>
  groupChoices(Object.fromEntries(tags.value.filter((word) => word.group).map((word) => [word.name, word.group as string]))),
)
const deleting = ref<TaxonomyListWord | null>(null)

onMounted(lists.load)

function handleTidied() {
  void lists.loadWaiting()
}

function handleRetry() {
  void lists.load()
}

async function run<T>(work: () => Promise<TaxonomyResult<T>>, failKey: string): Promise<T | null> {
  busy.value = true
  try {
    const result = await work()
    if (result.ok) return result.value
    toast.error(result.message ?? t(failKey))
    return null
  } finally {
    busy.value = false
  }
}

async function handleEnabledChange(next: boolean) {
  busy.value = true
  try {
    if (!(await lists.setEnabled(next))) toast.error(t('taxonomyLists.saveFailed'))
  } finally {
    busy.value = false
  }
}

function handleAdd(kind: TaxonomyListKind, name: string) {
  void run(() => lists.addWord(name, kind), 'taxonomyLists.saveFailed')
}

function handleAddGenre(name: string) {
  handleAdd('genre', name)
}

function handleAddTag(name: string) {
  handleAdd('tag', name)
}

function handleRename(word: TaxonomyListWord, name: string) {
  void run(() => lists.updateWord(word.id, { name }), 'taxonomyLists.saveFailed')
}

function handleMove(word: TaxonomyListWord) {
  void run(() => lists.updateWord(word.id, { kind: word.kind === 'genre' ? 'tag' : 'genre' }), 'taxonomyLists.saveFailed')
}

function handleGroup(word: TaxonomyListWord, group: string | null) {
  void run(() => lists.updateWord(word.id, { group }), 'taxonomyLists.saveFailed')
}

function askRemove(word: TaxonomyListWord) {
  deleting.value = word
}

function cancelRemove() {
  deleting.value = null
}

async function confirmRemove() {
  const word = deleting.value
  if (!word) return
  busy.value = true
  try {
    const result = await lists.removeWord(word.id)
    if (!result.ok) toast.error(result.message ?? t('taxonomyLists.saveFailed'))
  } finally {
    busy.value = false
    deleting.value = null
  }
}

function handleSaveTranslation(change: { word: string; action: TaxonomyTranslationAction; targets: string[] }) {
  void run(() => lists.saveTranslation(change.word, change.action, change.targets), 'taxonomyLists.saveFailed')
}

async function handleRemoveTranslation(row: TaxonomyTranslation) {
  busy.value = true
  try {
    if (!(await lists.removeTranslation(row.id))) toast.error(t('taxonomyLists.saveFailed'))
  } finally {
    busy.value = false
  }
}

async function handleDecide(wordKey: string, decision: TaxonomyWaitingDecision, done: () => void) {
  const result = await run(() => lists.decide(wordKey, decision), 'taxonomyLists.waiting.failed')
  if (!result) return
  done()
  if (decision.action !== 'skip') {
    toast.success(t('taxonomyLists.waiting.done', { count: result.booksUpdated, shown: formatNumber(result.booksUpdated) }))
  }
}
</script>

<template>
  <div class="space-y-6">
    <div class="overflow-hidden rounded-lg border border-border bg-card shadow-xs">
      <div class="flex items-center justify-between gap-4 border-b border-border bg-muted/30 px-4 py-3.5 md:px-5 md:py-4">
        <div class="flex items-start gap-3">
          <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <Tags :size="16" />
          </div>
          <div>
            <span class="text-xs font-bold uppercase tracking-widest text-muted-foreground">{{ t('taxonomyLists.heading') }}</span>
            <p class="settings-hint">{{ t('taxonomyLists.hint') }}</p>
          </div>
        </div>
        <ToggleSwitch
          :model-value="enabled"
          :disabled="!loaded || loadFailed || busy"
          :aria-label="t('taxonomyLists.toggle')"
          data-testid="taxonomy-lists-toggle"
          @update:model-value="handleEnabledChange"
        />
      </div>
      <div class="space-y-1 px-4 py-3 text-xs text-muted-foreground md:px-5">
        <p>{{ enabled ? t('taxonomyLists.onBehaviour') : t('taxonomyLists.offBehaviour') }}</p>
        <p>{{ t('taxonomyLists.manualEdits') }}</p>
      </div>
    </div>

    <p v-if="loadFailed" class="flex items-center gap-2 text-sm text-destructive">
      {{ t('taxonomyLists.loadFailed') }}
      <button type="button" class="font-semibold underline" @click="handleRetry">{{ t('taxonomyLists.retry') }}</button>
    </p>

    <template v-else-if="loaded">
      <TaxonomyWaitingWords
        v-if="canDecide"
        :waiting="waiting"
        :target-names="targetNames"
        :busy="busy"
        :enabled="enabled"
        :load-books="lists.waitingBooks"
        @decide="handleDecide"
      />

      <TaxonomyPickerStyleCard v-if="enabled" />

      <TaxonomyTidyCard v-if="canDecide" :enabled="enabled" :list-changes="listChanges" @tidied="handleTidied" />

      <div class="grid gap-4 md:grid-cols-2">
        <TaxonomyWordList
          kind="genre"
          :words="genres"
          :busy="busy"
          @add="handleAddGenre"
          @rename="handleRename"
          @move="handleMove"
          @remove="askRemove"
        />
        <TaxonomyWordList
          kind="tag"
          :words="tags"
          :busy="busy"
          :groups="tagGroupChoices"
          @add="handleAddTag"
          @rename="handleRename"
          @move="handleMove"
          @group="handleGroup"
          @remove="askRemove"
        />
      </div>

      <TaxonomyTranslations
        :translations="translations"
        :target-names="targetNames"
        :busy="busy"
        @save="handleSaveTranslation"
        @remove="handleRemoveTranslation"
      />
    </template>

    <MetadataAllowedGenresSettings v-if="overviewLoaded && !enabled" />

    <MetadataGenreBlocklistSettings />

    <ConfirmDialog
      :open="deleting !== null"
      :title="t('taxonomyLists.lists.removeTitle', { name: deleting?.name ?? '' })"
      :description="t('taxonomyLists.lists.removeBody')"
      :confirm-label="t('taxonomyLists.lists.remove')"
      :busy="busy"
      @confirm="confirmRemove"
      @cancel="cancelRemove"
    />
  </div>
</template>
