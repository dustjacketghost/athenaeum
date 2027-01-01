<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, EyeOff, Loader2, Undo2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import type { RomanceIoLinkedBook, RomanceIoLinkView } from '@bookorbit/types'
import LinkedBooksPager from '@/components/linked-books/LinkedBooksPager.vue'
import LinkedBooksToolbar from '@/components/linked-books/LinkedBooksToolbar.vue'
import { Button } from '@/components/ui/button'
import { useAgeGroups } from '@/features/age-groups/composables/useAgeGroups'
import { formatNumber } from '@/i18n/formatters'
import { useRomanceIoLinks } from '../composables/useRomanceIoLinks'
import RomanceIoAgeGroupFilter from './RomanceIoAgeGroupFilter.vue'
import RomanceIoMatchPanel from './RomanceIoMatchPanel.vue'

defineProps<{ showSite?: boolean }>()
const emit = defineEmits<{ paged: [] }>()

const { t } = useI18n()
const { ageGroups, ensureLoaded } = useAgeGroups()
const {
  view,
  search,
  ageGroupId,
  page,
  pageSize,
  books,
  counts,
  active,
  loading,
  loadFailed,
  total,
  selectedCount,
  everything,
  load,
  reload,
  setView,
  setSearch,
  setAgeGroup,
  setPage,
  isSelected,
  toggle,
  selectEverything,
  clearSelection,
  setIgnored,
} = useRomanceIoLinks()

const openId = ref<number | null>(null)
const saving = ref(false)

const tabs = computed<Array<{ value: RomanceIoLinkView; label: string }>>(() => [
  { value: 'review', label: t('romanceIoLinks.tabs.review') },
  { value: 'linked', label: t('romanceIoLinks.tabs.linked') },
  { value: 'ignored', label: t('romanceIoLinks.tabs.ignored') },
])
const ignored = computed(() => view.value === 'ignored')
const selectable = computed(() => view.value !== 'linked')
const emptyLabel = computed(() => {
  if (search.value.trim() || ageGroupId.value !== null) return t('romanceIoLinks.empty.filtered')
  return t(`romanceIoLinks.empty.${view.value}`)
})
const ageGroup = computed({ get: () => ageGroupId.value, set: setAgeGroup })
const groupNames = computed(() => new Map(ageGroups.value.map((group) => [group.id, group.name])))

onMounted(() => {
  void ensureLoaded()
  void load()
})

// Tools keeps the page between visits, and books are checked in the background meanwhile.
let opened = false
onActivated(() => {
  if (opened) void load()
  opened = true
})

function byline(book: RomanceIoLinkedBook): string {
  const group = book.ageGroupId === null ? undefined : groupNames.value.get(book.ageGroupId)
  return [book.authorName ?? t('romanceIoLinks.unknownAuthor'), group].filter(Boolean).join(' \u00b7 ')
}

function statusLabel(book: RomanceIoLinkedBook): string {
  if (book.result.state === 'level') return t('book.detail.editMetadata.romanceIoResult.outOfFive', { level: formatNumber(book.result.level) })
  return t(`book.detail.editMetadata.romanceIoResult.${book.result.state}.short`)
}

function handleView(next: RomanceIoLinkView) {
  openId.value = null
  setView(next)
}

function handlePage(next: number) {
  openId.value = null
  setPage(next)
  emit('paged')
}

function handleToggleOpen(bookId: number) {
  openId.value = openId.value === bookId ? null : bookId
}

function handleLinked() {
  openId.value = null
  void reload()
}

async function change(next: boolean, bookIds?: number[]) {
  saving.value = true
  try {
    const changed = await setIgnored(next, bookIds)
    openId.value = null
    toast.success(t(next ? 'romanceIoLinks.ignoredCount' : 'romanceIoLinks.restoredCount', { count: changed }))
  } catch {
    toast.error(t('romanceIoLinks.errors.ignore'))
  } finally {
    saving.value = false
  }
}

function handleIgnoreOne(bookId: number, next: boolean) {
  void change(next, [bookId])
}

function handleIgnoreSelected() {
  void change(!ignored.value)
}
</script>

<template>
  <div class="space-y-4 rounded-lg border border-border bg-card px-4 py-4 shadow-xs md:px-5 md:py-5">
    <LinkedBooksToolbar
      site="Romance.io"
      :show-site="showSite"
      :tabs="tabs"
      :view="view"
      :search="search"
      :filtered="ageGroupId !== null"
      :counts="counts"
      @update:view="handleView"
      @update:search="setSearch"
    >
      <template #filter><RomanceIoAgeGroupFilter v-model="ageGroup" /></template>
    </LinkedBooksToolbar>

    <div
      v-if="selectable && selectedCount > 0"
      class="flex flex-wrap items-center justify-between gap-2 rounded-md bg-primary/10 px-3 py-1.5"
      data-testid="romance-io-selection"
    >
      <span class="text-xs font-medium" role="status">{{ t('romanceIoLinks.selected', { count: selectedCount }) }}</span>
      <div class="flex items-center gap-3">
        <button
          v-if="!everything && selectedCount < total"
          type="button"
          class="text-xs font-medium text-primary hover:underline"
          @click="selectEverything"
        >
          {{ t('romanceIoLinks.selectAll', { count: formatNumber(total) }) }}
        </button>
        <button v-else type="button" class="text-xs font-medium text-primary hover:underline" @click="clearSelection">
          {{ t('romanceIoLinks.clear') }}
        </button>
        <Button size="sm" type="button" :disabled="saving" @click="handleIgnoreSelected">
          <Loader2 v-if="saving" class="size-3 animate-spin" aria-hidden="true" />
          <Undo2 v-else-if="ignored" class="size-3" aria-hidden="true" />
          <EyeOff v-else class="size-3" aria-hidden="true" />
          {{ ignored ? t('romanceIoLinks.stopIgnoring') : t('romanceIoLinks.ignore') }}
        </Button>
      </div>
    </div>

    <div v-if="loading" class="flex items-center gap-2 py-4 text-xs text-muted-foreground" role="status">
      <Loader2 class="size-3.5 animate-spin" aria-hidden="true" />
      {{ t('common.loading') }}
    </div>
    <div v-else-if="loadFailed" class="flex items-center gap-2 py-2 text-xs text-destructive">
      <AlertCircle class="size-3.5 shrink-0" aria-hidden="true" />
      {{ t('romanceIoLinks.errors.load') }}
      <Button variant="link" size="sm" type="button" class="h-auto p-0" @click="load">{{ t('romanceIoLinks.retry') }}</Button>
    </div>
    <p v-else-if="books.length === 0" class="py-2 text-xs text-muted-foreground">{{ emptyLabel }}</p>

    <ul v-else class="divide-y divide-border/60">
      <li v-for="book in books" :key="book.bookId" class="py-2.5">
        <div class="flex items-center gap-3">
          <input
            v-if="selectable"
            type="checkbox"
            class="size-4 shrink-0 accent-primary"
            :checked="isSelected(book.bookId)"
            :aria-label="t('romanceIoLinks.select', { title: book.title ?? '' })"
            @change="toggle(book.bookId)"
          />
          <button
            type="button"
            class="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
            :aria-expanded="openId === book.bookId"
            @click="handleToggleOpen(book.bookId)"
          >
            <span class="min-w-0">
              <span class="block truncate text-sm">{{ book.title ?? t('romanceIoLinks.untitled') }}</span>
              <span class="block truncate text-xs text-muted-foreground">{{ byline(book) }}</span>
            </span>
            <span class="flex shrink-0 items-center gap-2">
              <span
                class="flex items-center gap-1 text-xs"
                :class="view === 'review' ? 'text-destructive' : 'text-muted-foreground'"
                data-testid="romance-io-status"
              >
                <AlertCircle v-if="view === 'review'" class="size-3.5" aria-hidden="true" />
                <CheckCircle2 v-else-if="view === 'linked'" class="size-3.5 text-green-600" aria-hidden="true" />
                <EyeOff v-else class="size-3.5" aria-hidden="true" />
                {{ statusLabel(book) }}
              </span>
              <ChevronUp v-if="openId === book.bookId" class="size-3.5 text-muted-foreground" aria-hidden="true" />
              <ChevronDown v-else class="size-3.5 text-muted-foreground" aria-hidden="true" />
            </span>
          </button>
        </div>
        <RomanceIoMatchPanel
          v-if="openId === book.bookId"
          :book="book"
          :ignorable="selectable"
          :ignored="ignored"
          :linkable="active"
          @linked="handleLinked"
          @ignore="handleIgnoreOne"
        />
      </li>
    </ul>

    <LinkedBooksPager v-if="!loading && !loadFailed" :page="page" :page-size="pageSize" :total="total" @update:page="handlePage" />
  </div>
</template>
