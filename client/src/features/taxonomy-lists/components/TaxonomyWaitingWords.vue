<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, ChevronRight, X } from '@lucide/vue'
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
const sameTargets = ref<string[]>([])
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

function useChoice(word: TaxonomyWaitingWord, choice: string) {
  decide(word, { action: 'same', targets: [choice] })
}

function startSame(word: TaxonomyWaitingWord) {
  sameKey.value = sameKey.value === word.wordKey ? null : word.wordKey
  sameTargets.value = []
}

function saveSame(word: TaxonomyWaitingWord) {
  sameInput.value?.commitPending()
  if (sameTargets.value.length === 0) return
  decide(word, { action: 'same', targets: sameTargets.value })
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
    <ul v-else class="divide-y divide-border overflow-hidden rounded-md border border-border">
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
          <span class="flex flex-wrap gap-1.5">
            <button
              v-for="choice in word.choices ?? []"
              :key="choice"
              type="button"
              class="rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-50"
              :disabled="busy"
              @click="useChoice(word, choice)"
            >
              {{ t('taxonomyLists.waiting.use', { name: choice }) }}
            </button>
            <button type="button" class="rounded-md border border-border px-2.5 py-1 text-xs font-semibold" :disabled="busy" @click="makeGenre(word)">
              {{ t('taxonomyLists.waiting.genre') }}
            </button>
            <button type="button" class="rounded-md border border-border px-2.5 py-1 text-xs font-semibold" :disabled="busy" @click="makeTag(word)">
              {{ t('taxonomyLists.waiting.tag') }}
            </button>
            <button type="button" class="rounded-md border border-border px-2.5 py-1 text-xs font-semibold" :disabled="busy" @click="startSame(word)">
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
        <form v-if="sameKey === word.wordKey" class="flex flex-wrap items-start gap-2" @submit.prevent="saveSame(word)">
          <div class="min-w-0 flex-1 basis-60">
            <ChipInput
              :ref="setSameInput"
              v-model="sameTargets"
              :search-fn="searchTargets"
              :normalize="acceptTarget"
              :placeholder="t('taxonomyLists.waiting.samePlaceholder', { word: word.word })"
              :remove-label="t('taxonomyLists.translations.removeTarget')"
            />
          </div>
          <button
            type="submit"
            class="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
            :disabled="busy || sameTargets.length === 0"
          >
            {{ t('taxonomyLists.waiting.sameSave') }}
          </button>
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
