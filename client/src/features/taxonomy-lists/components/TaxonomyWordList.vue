<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeftRight, FolderInput, Search, X } from '@lucide/vue'
import type { TaxonomyListKind, TaxonomyListWord } from '@bookorbit/types'
import { MAX_TAXONOMY_WORD_LENGTH } from '@bookorbit/types'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { formatNumber } from '@/i18n/formatters'
import { compareGroups } from '../lib/taxonomy-picker'
import TaxonomyGroupChooser from './TaxonomyGroupChooser.vue'

const props = defineProps<{
  kind: TaxonomyListKind
  words: TaxonomyListWord[]
  busy: boolean
  /** Tag lists only: the group headings a tag can be filed under in the pickers. */
  groups?: string[]
}>()

const emit = defineEmits<{
  add: [name: string]
  rename: [word: TaxonomyListWord, name: string]
  move: [word: TaxonomyListWord]
  group: [word: TaxonomyListWord, group: string | null]
  remove: [word: TaxonomyListWord]
}>()

const { t } = useI18n()
const filter = ref('')
const newName = ref('')
const editingId = ref<number | null>(null)
const editName = ref('')
const editInput = ref<HTMLInputElement[] | HTMLInputElement | null>(null)

const shown = computed(() => {
  const needle = filter.value.trim().toLowerCase()
  return needle ? props.words.filter((word) => word.name.toLowerCase().includes(needle)) : props.words
})
/** Tags show under their group headings, ungrouped ones last; genres are one plain list. */
const sections = computed(() => {
  if (!props.groups) return [{ name: null as string | null, words: shown.value }]
  const byGroup = new Map<string, TaxonomyListWord[]>()
  const loose: TaxonomyListWord[] = []
  for (const word of shown.value) {
    if (!word.group) loose.push(word)
    else byGroup.set(word.group, [...(byGroup.get(word.group) ?? []), word])
  }
  const named = [...byGroup.keys()].sort(compareGroups).map((name) => ({ name: name as string | null, words: byGroup.get(name)! }))
  return loose.length > 0 ? [...named, { name: null, words: loose }] : named
})
const openGroupFor = ref<number | null>(null)

function handleGroupOpen(word: TaxonomyListWord, open: boolean) {
  openGroupFor.value = open ? word.id : openGroupFor.value === word.id ? null : openGroupFor.value
}

function chooseGroup(word: TaxonomyListWord, group: string | null) {
  openGroupFor.value = null
  emit('group', word, group)
}

const titleKey = computed(() => (props.kind === 'genre' ? 'taxonomyLists.lists.genres' : 'taxonomyLists.lists.tags'))
const hintKey = computed(() => (props.kind === 'genre' ? 'taxonomyLists.lists.genresHint' : 'taxonomyLists.lists.tagsHint'))
const moveKey = computed(() => (props.kind === 'genre' ? 'taxonomyLists.lists.moveToTags' : 'taxonomyLists.lists.moveToGenres'))

async function startEdit(word: TaxonomyListWord) {
  editingId.value = word.id
  editName.value = word.name
  await nextTick()
  const input = Array.isArray(editInput.value) ? editInput.value[0] : editInput.value
  input?.focus()
  input?.select()
}

function cancelEdit() {
  editingId.value = null
}

function submitEdit(word: TaxonomyListWord) {
  if (editingId.value !== word.id) return
  const name = editName.value.trim()
  editingId.value = null
  if (name && name !== word.name) emit('rename', word, name)
}

function moveWord(word: TaxonomyListWord) {
  emit('move', word)
}

function removeWord(word: TaxonomyListWord) {
  emit('remove', word)
}

function handleAdd() {
  const name = newName.value.trim()
  if (!name) return
  emit('add', name)
  newName.value = ''
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card px-4 py-4 md:px-5" :data-testid="`taxonomy-list-${kind}`">
    <div>
      <h3 class="settings-label">{{ t(titleKey, { count: words.length, shown: formatNumber(words.length) }) }}</h3>
      <p class="settings-hint">{{ t(hintKey) }}</p>
    </div>
    <label v-if="words.length > 12" class="relative block">
      <span class="sr-only">{{ t('taxonomyLists.lists.filter') }}</span>
      <Search :size="14" class="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        v-model="filter"
        type="search"
        class="h-8 w-full rounded-md border border-input bg-background pl-7 pr-2 text-sm"
        :placeholder="t('taxonomyLists.lists.filter')"
      />
    </label>
    <div v-for="section in sections" :key="section.name ?? ''" class="space-y-1.5">
      <h4 v-if="groups" class="text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">
        {{ section.name ?? t('taxonomyLists.picker.otherTags') }}
      </h4>
      <ul class="flex flex-wrap gap-1.5">
        <li v-for="word in section.words" :key="word.id" class="flex items-center rounded-full border border-border bg-muted/40 text-xs">
          <form v-if="editingId === word.id" class="flex items-center" @submit.prevent="submitEdit(word)">
            <input
              ref="editInput"
              v-model="editName"
              :maxlength="MAX_TAXONOMY_WORD_LENGTH"
              class="h-7 w-40 rounded-full bg-background px-3 text-xs"
              :aria-label="t('taxonomyLists.lists.renameLabel', { name: word.name })"
              @keydown.esc="cancelEdit"
              @blur="submitEdit(word)"
            />
          </form>
          <template v-else>
            <button
              type="button"
              class="rounded-l-full py-1 pl-3 pr-1.5 hover:text-primary"
              :title="t('taxonomyLists.lists.rename')"
              :disabled="busy"
              @click="startEdit(word)"
            >
              {{ word.name }}
            </button>
            <button
              type="button"
              class="p-1 text-muted-foreground hover:text-foreground"
              :title="t(moveKey)"
              :aria-label="`${t(moveKey)}: ${word.name}`"
              :disabled="busy"
              @click="moveWord(word)"
            >
              <ArrowLeftRight :size="12" />
            </button>
            <Popover v-if="groups" :open="openGroupFor === word.id" @update:open="handleGroupOpen(word, $event)">
              <PopoverTrigger as-child>
                <button
                  type="button"
                  class="p-1 text-muted-foreground hover:text-foreground"
                  :title="t('taxonomyLists.picker.changeGroup')"
                  :aria-label="t('taxonomyLists.picker.groupLabel', { name: word.name })"
                  :disabled="busy"
                >
                  <FolderInput :size="12" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" class="w-64 p-1.5">
                <TaxonomyGroupChooser :groups="groups" :current="word.group" :busy="busy" @choose="chooseGroup(word, $event)" />
              </PopoverContent>
            </Popover>
            <button
              type="button"
              class="rounded-r-full py-1 pl-0.5 pr-2 text-muted-foreground hover:text-destructive"
              :title="t('taxonomyLists.lists.remove')"
              :aria-label="`${t('taxonomyLists.lists.remove')}: ${word.name}`"
              :disabled="busy"
              @click="removeWord(word)"
            >
              <X :size="12" />
            </button>
          </template>
        </li>
      </ul>
    </div>
    <p v-if="shown.length === 0" class="text-xs text-muted-foreground">{{ t('taxonomyLists.lists.none') }}</p>
    <form class="mt-auto flex gap-2" @submit.prevent="handleAdd">
      <input
        v-model="newName"
        :maxlength="MAX_TAXONOMY_WORD_LENGTH"
        class="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm"
        :placeholder="kind === 'genre' ? t('taxonomyLists.lists.newGenre') : t('taxonomyLists.lists.newTag')"
      />
      <button type="submit" class="rounded-md border border-border px-3 text-xs font-semibold" :disabled="busy || !newName.trim()">
        {{ t('taxonomyLists.lists.add') }}
      </button>
    </form>
  </section>
</template>
