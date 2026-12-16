<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, ChevronDown, ChevronRight, X } from '@lucide/vue'
import { MAX_TAXONOMY_TRANSLATION_TARGETS } from '@bookorbit/types'
import type { TaxonomyWaitingBook, TaxonomyWaitingDecision, TaxonomyWaitingList, TaxonomyWaitingWord } from '@bookorbit/types'
import ChipInput from '@/components/ui/ChipInput.vue'
import { formatNumber } from '@/i18n/formatters'
import { useTargetWords } from '../composables/useTargetWords'

const props = defineProps<{
  waiting: TaxonomyWaitingList
  targetNames: string[]
  busy: boolean
  enabled: boolean
  loadBooks: (wordKey: string) => Promise<TaxonomyWaitingBook[] | null>
}>()

const emit = defineEmits<{
  decide: [wordKey: string, decision: TaxonomyWaitingDecision, done: () => void]
}>()

const { t } = useI18n()
const { acceptTarget, searchTargets } = useTargetWords(() => props.targetNames)

const openKey = ref<string | null>(null)
const books = ref<TaxonomyWaitingBook[] | null>(null)
const booksFailed = ref(false)
const sameKey = ref<string | null>(null)
// A Map, so a waiting word such as "constructor" can't read an inherited object property.
const picked = ref(new Map<string, string[]>())
const noTargets: string[] = []
const sameInput = ref<InstanceType<typeof ChipInput> | null>(null)

// The input sits inside the row v-for, where a string ref would collect an array.
function setSameInput(el: unknown) {
  sameInput.value = (el as InstanceType<typeof ChipInput> | null) ?? null
}

async function refreshBooks(wordKey: string) {
  booksFailed.value = false
  const next = await props.loadBooks(wordKey)
  if (openKey.value !== wordKey) return
  books.value = next ?? []
  booksFailed.value = next === null
}

// A decision can leave lock-held books waiting, so the open word's book list is reloaded with the queue.
watch(
  () => props.waiting,
  (next) => {
    const live = new Set(next.words.map((word) => word.wordKey))
    picked.value = new Map([...picked.value].filter(([wordKey]) => live.has(wordKey)))
    if (sameKey.value !== null && !live.has(sameKey.value)) sameKey.value = null
    const key = openKey.value
    if (key === null) return
    if (next.words.some((word) => word.wordKey === key)) void refreshBooks(key)
    else openKey.value = null
  },
)

function toggleBooks(word: TaxonomyWaitingWord) {
  if (openKey.value === word.wordKey) {
    openKey.value = null
    return
  }
  openKey.value = word.wordKey
  books.value = null
  void refreshBooks(word.wordKey)
}

function decide(word: TaxonomyWaitingWord, decision: TaxonomyWaitingDecision) {
  emit('decide', word.wordKey, decision, () => {
    if (sameKey.value === word.wordKey) sameKey.value = null
    clearPicked(word)
  })
}

function makeGenre(word: TaxonomyWaitingWord) {
  decide(word, { action: 'genre' })
}

function makeTag(word: TaxonomyWaitingWord) {
  decide(word, { action: 'tag' })
}

function leaveOut(word: TaxonomyWaitingWord) {
  decide(word, { action: 'drop' })
}

function pickedFor(word: TaxonomyWaitingWord): string[] {
  return picked.value.get(word.wordKey) ?? []
}

function isPicked(word: TaxonomyWaitingWord, name: string): boolean {
  return pickedFor(word).includes(name)
}

function isFull(word: TaxonomyWaitingWord): boolean {
  return pickedFor(word).length >= MAX_TAXONOMY_TRANSLATION_TARGETS
}

/** Words picked through the search box, shown after the suggested choices. */
function extraPicks(word: TaxonomyWaitingWord): string[] {
  const choices = word.choices ?? []
  return pickedFor(word).filter((name) => !choices.includes(name))
}

function setPicked(word: TaxonomyWaitingWord, names: string[]) {
  picked.value = new Map(picked.value).set(word.wordKey, names)
}

function clearPicked(word: TaxonomyWaitingWord) {
  const rest = new Map(picked.value)
  rest.delete(word.wordKey)
  picked.value = rest
}

function togglePick(word: TaxonomyWaitingWord, name: string) {
  const current = pickedFor(word)
  if (current.includes(name))
    setPicked(
      word,
      current.filter((entry) => entry !== name),
    )
  else if (!isFull(word)) setPicked(word, [...current, name])
}

function startSame(word: TaxonomyWaitingWord) {
  sameKey.value = sameKey.value === word.wordKey ? null : word.wordKey
}

// The search box only finds words; what it finds joins the row's picks, which the row shows as pills.
function addSearched(word: TaxonomyWaitingWord, names: string[]) {
  const current = pickedFor(word)
  const added = names.filter((name) => !current.includes(name))
  setPicked(word, [...current, ...added].slice(0, MAX_TAXONOMY_TRANSLATION_TARGETS))
}

async function searchSame(query: string): Promise<string[]> {
  const key = sameKey.value
  const taken = key === null ? [] : (picked.value.get(key) ?? [])
  return (await searchTargets(query)).filter((name) => !taken.includes(name))
}

function savePicked(word: TaxonomyWaitingWord) {
  if (sameKey.value === word.wordKey) sameInput.value?.commitPending()
  const targets = pickedFor(word)
  if (targets.length === 0) return
  decide(word, { action: 'same', targets })
}

function skipBook(word: TaxonomyWaitingWord, book: TaxonomyWaitingBook) {
  emit('decide', word.wordKey, { action: 'skip', bookIds: [book.bookId] }, () => {
    books.value = books.value?.filter((row) => row.bookId !== book.bookId) ?? null
  })
}
</script>

<template>
  <section class="space-y-3 rounded-lg border border-border bg-card px-4 py-4 md:px-5" data-testid="taxonomy-waiting">
    <div>
      <h3 class="settings-label">{{ t('taxonomyLists.waiting.title', { count: waiting.total, shown: formatNumber(waiting.total) }) }}</h3>
      <p class="settings-hint">{{ t('taxonomyLists.waiting.hint') }}</p>
    </div>
    <p v-if="waiting.words.length === 0" class="text-sm text-muted-foreground">
      {{ enabled ? t('taxonomyLists.waiting.none') : t('taxonomyLists.waiting.noneWhileOff') }}
    </p>
    <!-- No overflow-hidden here: the Same as... search results open below the row and must not be cut off. -->
    <ul v-else class="divide-y divide-border rounded-md border border-border">
      <li v-for="word in waiting.words" :key="word.wordKey" class="space-y-2 px-3 py-2.5" data-testid="taxonomy-waiting-row">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span class="min-w-0 flex-1 basis-32 text-sm font-medium">{{ word.word }}</span>
          <button
            type="button"
            class="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            :aria-expanded="openKey === word.wordKey"
            @click="toggleBooks(word)"
          >
            <ChevronDown v-if="openKey === word.wordKey" :size="14" aria-hidden="true" />
            <ChevronRight v-else :size="14" aria-hidden="true" />
            {{ t('taxonomyLists.waiting.books', { count: word.books, shown: formatNumber(word.books) }) }}
          </button>
          <span class="flex flex-wrap items-center gap-1.5">
            <button
              v-for="choice in word.choices ?? []"
              :key="choice"
              type="button"
              class="flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold disabled:opacity-50"
              :class="
                isPicked(word, choice) ? 'border-primary bg-primary text-primary-foreground' : 'border-primary/60 text-foreground hover:bg-primary/10'
              "
              :aria-pressed="isPicked(word, choice)"
              :disabled="busy || (!isPicked(word, choice) && isFull(word))"
              data-testid="taxonomy-waiting-pick"
              @click="togglePick(word, choice)"
            >
              <Check v-if="isPicked(word, choice)" :size="12" aria-hidden="true" />
              {{ t('taxonomyLists.waiting.use', { name: choice }) }}
            </button>
            <button
              v-for="name in extraPicks(word)"
              :key="name"
              type="button"
              class="flex items-center gap-1 rounded-md border border-primary bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-50"
              aria-pressed="true"
              :disabled="busy"
              data-testid="taxonomy-waiting-pick"
              @click="togglePick(word, name)"
            >
              <Check :size="12" aria-hidden="true" />
              {{ t('taxonomyLists.waiting.use', { name }) }}
            </button>
            <button
              v-if="pickedFor(word).length > 0"
              type="button"
              class="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-50"
              :disabled="busy"
              data-testid="taxonomy-waiting-save"
              @click="savePicked(word)"
            >
              {{ t('taxonomyLists.waiting.savePicked') }}
            </button>
            <button type="button" class="rounded-md border border-border px-2.5 py-1 text-xs font-semibold" :disabled="busy" @click="makeGenre(word)">
              {{ t('taxonomyLists.waiting.genre') }}
            </button>
            <button type="button" class="rounded-md border border-border px-2.5 py-1 text-xs font-semibold" :disabled="busy" @click="makeTag(word)">
              {{ t('taxonomyLists.waiting.tag') }}
            </button>
            <button
              type="button"
              class="rounded-md border border-border px-2.5 py-1 text-xs font-semibold"
              :aria-expanded="sameKey === word.wordKey"
              :disabled="busy"
              @click="startSame(word)"
            >
              {{ t('taxonomyLists.waiting.same') }}
            </button>
            <button
              type="button"
              class="rounded-md border border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground"
              :disabled="busy"
              @click="leaveOut(word)"
            >
              {{ t('taxonomyLists.waiting.drop') }}
            </button>
          </span>
        </div>
        <form v-if="sameKey === word.wordKey" class="space-y-1" @submit.prevent="savePicked(word)">
          <ChipInput
            :ref="setSameInput"
            :model-value="noTargets"
            :search-fn="searchSame"
            :normalize="acceptTarget"
            :disabled="busy || isFull(word)"
            :placeholder="t('taxonomyLists.waiting.samePlaceholder', { word: word.word })"
            @update:model-value="addSearched(word, $event)"
          />
          <p class="text-xs text-muted-foreground">
            {{ isFull(word) ? t('taxonomyLists.waiting.pickFull', { max: MAX_TAXONOMY_TRANSLATION_TARGETS }) : t('taxonomyLists.waiting.sameHint') }}
          </p>
        </form>
        <div v-if="openKey === word.wordKey" class="rounded-md bg-muted/40 px-3 py-2 text-xs">
          <p v-if="booksFailed" class="text-destructive">{{ t('taxonomyLists.waiting.booksFailed') }}</p>
          <p v-else-if="books === null" class="text-muted-foreground">{{ t('taxonomyLists.waiting.loadingBooks') }}</p>
          <ul v-else class="space-y-1">
            <li v-for="book in books" :key="book.bookId" class="flex items-center justify-between gap-2">
              <RouterLink :to="{ name: 'book-detail', params: { bookId: book.bookId } }" class="min-w-0 truncate hover:underline">
                {{ book.title || t('taxonomyLists.waiting.untitled') }}
              </RouterLink>
              <button
                type="button"
                class="flex shrink-0 items-center gap-1 text-muted-foreground hover:text-foreground"
                :disabled="busy"
                :title="t('taxonomyLists.waiting.skipHint')"
                @click="skipBook(word, book)"
              >
                <X :size="12" aria-hidden="true" />
                {{ t('taxonomyLists.waiting.skip') }}
              </button>
            </li>
            <li v-if="word.books > books.length" class="text-muted-foreground">
              {{ t('taxonomyLists.waiting.moreBooks', { count: word.books - books.length, shown: formatNumber(word.books - books.length) }) }}
            </li>
          </ul>
        </div>
      </li>
    </ul>
    <p v-if="waiting.total > waiting.words.length" class="text-xs text-muted-foreground">
      {{ t('taxonomyLists.waiting.more', { shown: formatNumber(waiting.words.length), total: formatNumber(waiting.total) }) }}
    </p>
  </section>
</template>
