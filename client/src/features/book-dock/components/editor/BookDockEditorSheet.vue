<script setup lang="ts">
import { computed, onMounted, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { AlertCircle, ArrowLeft, BookOpen, Check, Lock, LockOpen, RotateCcw, Sparkles, Trash2, Wand2, X } from '@lucide/vue'
import {
  getBookMediaKind,
  resolveBookDockSearchTitle,
  type BookDockFile,
  type CoverMedium,
  type MetadataCandidate,
  type MetadataProviderKey,
  type MetadataSource,
  type ProviderIds,
} from '@bookorbit/types'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatBytes } from '@/lib/formatting'
import { formatDateTime } from '@/i18n/formatters'
import MetadataMatchWorkspace from '@/features/book/components/metadata-match/MetadataMatchWorkspace.vue'
import type { MetadataQuery } from '@/features/book/components/metadata-match/MetadataMatchQuery.vue'
import { useMetadataSearch } from '@/features/book/composables/useMetadataSearch'
import type { MetadataDiffApply } from '@/features/book/composables/useMetadataDiff'
import type { SecondCoverInput } from '@/features/book/composables/useSecondCoverRow'
import { toDisplayCoverUrl } from '@/features/book/lib/metadata-fetch'
import { useBookDestination } from '@/features/library/composables/useBookDestination'
import { useAgeGroups } from '@/features/age-groups/composables/useAgeGroups'
import BookDockStatusBadge from '../BookDockStatusBadge.vue'
import BookDockDetailsPanel from './BookDockDetailsPanel.vue'
import BookDockChaptersPanel from './BookDockChaptersPanel.vue'
import { provideBookDockEditor, useBookDockEditor } from '../../composables/useBookDockEditor'
import { metadataFromForm } from '../../lib/dock-editor-form'
import { fileErrorText } from '../../lib/file-error'

/**
 * Fork: the Book Dock's editor, laid out like the library's metadata editor with every one of its
 * fields, and a Chapters tab for audiobooks. Replaces BookDockFileSheet in the Book Dock page.
 */
defineOptions({ name: 'BookDockEditorSheet' })

const props = defineProps<{ file: BookDockFile }>()
const emit = defineEmits<{
  close: []
  discard: [BookDockFile]
  updated: [BookDockFile]
}>()

const { t } = useI18n()

function emitUpdated(updated: BookDockFile) {
  emit('updated', updated)
}

const editor = useBookDockEditor(toRef(props, 'file'), emitUpdated)
const { idOf: ageGroupIdOf } = useAgeGroups()
provideBookDockEditor(editor)
const { form, base, firstPublished, awaitingExtraction, saved, saveError } = editor

const destination = useBookDestination({ defaultToFirstLibrary: true })
const { libraryId: targetLibraryId, folderId: targetFolderId, hasDestination, fetchLibraries } = destination
const persistedTargetLibraryId = ref<number | null>(null)
const persistedTargetFolderId = ref<number | null>(null)
let pendingTargetSave: Promise<BookDockFile | null> | null = null
const finishing = ref(false)

type Tab = 'details' | 'chapters'
const tab = ref<Tab>('details')
const metaView = ref<'editor' | 'search' | 'diff'>('editor')
const fetchedCandidate = ref<MetadataCandidate | null>(null)

const fileMediaKind = computed(() => getBookMediaKind(props.file.format))
const isAudiobook = computed(() => fileMediaKind.value === 'audiobook')
const fileCoverMedium = computed<CoverMedium>(() => (isAudiobook.value ? 'audio' : 'ebook'))
const errorText = computed(() => fileErrorText(props.file, t))
const chapterCount = computed(() => editor.chapters.value.length)

watch(
  () => props.file.id,
  () => {
    tab.value = 'details'
    metaView.value = 'editor'
    destination.reset(props.file.targetLibraryId, props.file.targetFolderId)
    persistedTargetLibraryId.value = props.file.targetLibraryId
    persistedTargetFolderId.value = props.file.targetFolderId
  },
  { immediate: true },
)

async function persistTarget(): Promise<BookDockFile | null> {
  if (!hasDestination.value) return null
  const libraryId = targetLibraryId.value
  const folderId = targetFolderId.value
  const previousSave = pendingTargetSave
  const request = (previousSave ?? Promise.resolve(null)).then(() => editor.setTarget(props.file.id, libraryId, folderId))
  pendingTargetSave = request
  const updated = await request
  if (updated) {
    persistedTargetLibraryId.value = libraryId
    persistedTargetFolderId.value = folderId
    emit('updated', updated)
  }
  if (pendingTargetSave === request) pendingTargetSave = null
  return updated
}

function handleDestinationChange() {
  void persistTarget()
}

async function handleDone() {
  if (finishing.value) return
  finishing.value = true
  try {
    // Anything that could not be saved keeps the editor open on its tab, so nothing is lost unseen.
    const unsaved = await editor.flush()
    if (unsaved !== 'saved') {
      tab.value = unsaved
      return
    }
    if (pendingTargetSave) await pendingTargetSave
    const targetChanged = targetLibraryId.value !== persistedTargetLibraryId.value || targetFolderId.value !== persistedTargetFolderId.value
    if (targetChanged && !(await persistTarget())) return
    emit('close')
  } finally {
    finishing.value = false
  }
}

function handleClose() {
  void editor.flush()
  emit('close')
}

function handleDiscard() {
  emit('discard', props.file)
}

function showDetails() {
  tab.value = 'details'
}

function showChapters() {
  tab.value = 'chapters'
}

function handleResetToFile() {
  void editor.resetToFile()
}

function handleLockAll() {
  editor.lockAll()
}

function handleUnlockAll() {
  editor.unlockAll()
}

function dismissSaveError() {
  saveError.value = null
}

// ── Covers ────────────────────────────────────────────────────────────────

const backendCoverUrl = computed(() => `${editor.coverUrl(props.file.id)}?v=${new Date(props.file.updatedAt).getTime()}`)
const displaySelectedCoverUrl = computed(() => toDisplayCoverUrl(base.value.coverUrl ?? ''))
const currentCoverUrl = computed(() => displaySelectedCoverUrl.value || backendCoverUrl.value)
const otherCoverMedium = computed<CoverMedium | null>(() => {
  if (fileMediaKind.value === 'ebook') return 'audio'
  if (fileMediaKind.value === 'audiobook') return 'ebook'
  return null
})
const otherCoverUrl = computed(() => (base.value.otherFormatCoverPicked ? (base.value.otherFormatCoverUrl ?? '') : ''))
const displayOtherCoverUrl = computed(() => toDisplayCoverUrl(otherCoverUrl.value))

function handleHeaderCoverLoad(event: Event) {
  ;(event.target as HTMLImageElement).style.display = ''
}

function handleHeaderCoverError(event: Event) {
  const img = event.target as HTMLImageElement
  const fallback = displaySelectedCoverUrl.value ? backendCoverUrl.value : null
  const resolved = fallback ? new URL(fallback, window.location.origin).href : null
  if (resolved && (img.currentSrc || img.src) !== resolved) {
    img.src = fallback!
    return
  }
  img.style.display = 'none'
}

// ── Search and compare ────────────────────────────────────────────────────

const {
  filteredResults,
  providerCounts,
  interruptedProviders,
  retryingProviders,
  isStreaming,
  hasSearched,
  providers,
  selectedProviders,
  resultProviderOrder,
  coverProviderOrder,
  audioCoverProviderOrder,
  loadProviders,
  search,
  searchFresh,
  retryProvider,
  toggleProvider,
  selectFieldRuleProviders,
  clearProviderFilter,
  cacheSummary,
  cacheInfoFor,
} = useMetadataSearch()

const searchDefaults = computed(() => ({
  title: resolveBookDockSearchTitle(props.file.fileName, form.title),
  author: form.authors[0]?.trim() || undefined,
  isbn: form.isbn13 || form.isbn10 || undefined,
}))

const currentSource = computed<MetadataSource>(() => {
  const m = metadataFromForm(form, base.value)
  return {
    title: m.title ?? null,
    subtitle: m.subtitle ?? null,
    description: m.description ?? null,
    publisher: m.publisher ?? null,
    publishedDate: m.publishedDate ?? null,
    publishedYear: m.publishedYear ?? null,
    originalPublishedYear: firstPublished.filled.value ? null : (m.originalPublishedYear ?? null),
    language: m.language ?? null,
    pageCount: m.pageCount ?? null,
    seriesName: m.seriesName ?? null,
    seriesIndex: m.seriesIndex ?? null,
    isbn10: m.isbn10 ?? null,
    isbn13: m.isbn13 ?? null,
    authors: m.authors ?? [],
    genres: m.genres ?? [],
    tags: m.tags ?? [],
    narrators: m.narrators ?? [],
    durationSeconds: m.durationSeconds ?? null,
    abridged: m.abridged ?? null,
    hardcoverEditionId: m.hardcoverEditionId ?? null,
    communityRatings: (m.communityRatings ?? []).map((rating) => ({ ...rating, ratingCount: rating.ratingCount ?? null, updatedAt: null })),
  }
})

const providerIds = computed<ProviderIds>(() => ({
  google: form.providerIds.googleBooksId || null,
  goodreads: form.providerIds.goodreadsId || null,
  amazon: form.providerIds.amazonId || null,
  hardcover: form.providerIds.hardcoverId || null,
  openLibrary: form.providerIds.openLibraryId || null,
  itunes: form.providerIds.itunesId || null,
  audible: form.providerIds.audibleId || null,
  librofm: form.providerIds.librofmId || null,
  kobo: form.providerIds.koboId || null,
  comicvine: form.providerIds.comicvineId || null,
  ranobedb: form.providerIds.ranobedbId || null,
  lubimyczytac: form.providerIds.lubimyczytacId || null,
  aladin: form.providerIds.aladinId || null,
}))

const fileCoverPriority = computed(() => (fileCoverMedium.value === 'audio' ? audioCoverProviderOrder.value : coverProviderOrder.value))
const otherCoverPriority = computed(() => (otherCoverMedium.value === 'audio' ? audioCoverProviderOrder.value : coverProviderOrder.value))

// Ebooks and audiobooks also get a row of the other format's covers, searched as that format.
const secondSearch = useMetadataSearch()
const { results: secondResults, isStreaming: secondSearching } = secondSearch
const secondCover = computed<SecondCoverInput | null>(() => {
  const medium = otherCoverMedium.value
  if (!medium) return null
  return {
    medium,
    candidates: secondResults.value,
    priority: otherCoverPriority.value,
    currentUrl: displayOtherCoverUrl.value,
    searching: secondSearching.value,
  }
})

async function openSearch() {
  await editor.flush()
  metaView.value = 'search'
  if (hasSearched.value) return
  await loadProviders()
  const defaults = searchDefaults.value
  if (defaults.title || defaults.isbn) handleSearchSubmit({ title: defaults.title ?? '', author: defaults.author ?? '', isbn: defaults.isbn ?? '' })
}

function searchOtherCovers(params: MetadataQuery) {
  const medium = otherCoverMedium.value
  if (!medium) return
  // The ISBN names this file's edition, so the other format is looked up by title and author only.
  void secondSearch.search({
    title: params.title,
    author: params.author,
    mediaKind: medium === 'audio' ? 'audiobook' : 'ebook',
    ...(otherCoverPriority.value.length ? { providers: otherCoverPriority.value } : {}),
  })
}

function handleSearchSubmit(params: MetadataQuery) {
  const mediaKind = fileMediaKind.value
  if (mediaKind === 'ebook' || mediaKind === 'audiobook') {
    search({ ...params, mediaKind, mediaKinds: ['ebook', 'audiobook'] })
    searchOtherCovers(params)
    return
  }
  search(mediaKind === 'unknown' ? params : { ...params, mediaKind })
}

function backToEditor() {
  metaView.value = 'editor'
  fetchedCandidate.value = null
}

function handleRetry(provider: MetadataProviderKey) {
  void retryProvider(provider)
}

function handleSearchFresh() {
  void searchFresh()
  if (otherCoverMedium.value) void secondSearch.searchFresh()
}

async function handleApply(patch: MetadataDiffApply) {
  const own = fileCoverMedium.value === 'audio' ? patch.audioCoverUrl : patch.coverUrl
  const other = fileCoverMedium.value === 'audio' ? patch.coverUrl : patch.audioCoverUrl
  const coverUrl = otherCoverMedium.value ? own : (patch.coverUrl ?? patch.audioCoverUrl)
  const ageGroupId = patch.ageGroup ? ageGroupIdOf(patch.ageGroup) : null
  await editor.applyPatch(patch.formPatch, {
    coverUrl,
    otherCoverUrl: otherCoverMedium.value ? other : undefined,
    ...(ageGroupId !== null ? { ageGroupId } : {}),
    firstPublishedYear: patch.firstPublishedYear,
  })
  backToEditor()
}

const hasFetchedMetadata = computed(() => {
  const fetched = props.file.fetchedMetadata
  return !!fetched && Object.values(fetched).some((value) => value !== undefined && value !== null && value !== '')
})

function openFetchedDiff() {
  const f = props.file.fetchedMetadata
  if (!f) return
  fetchedCandidate.value = {
    provider: 'auto' as MetadataProviderKey,
    providerId: '',
    title: f.title ?? '',
    subtitle: f.subtitle ?? undefined,
    authors: f.authors,
    description: f.description ?? undefined,
    publisher: f.publisher ?? undefined,
    publishedDate: f.publishedDate ?? undefined,
    publishedYear: f.publishedYear ?? undefined,
    originalPublishedYear: f.originalPublishedYear ?? undefined,
    language: f.language ?? undefined,
    pageCount: f.pageCount ?? undefined,
    isbn10: f.isbn10 ?? undefined,
    isbn13: f.isbn13 ?? undefined,
    seriesName: f.seriesName ?? undefined,
    seriesIndex: f.seriesIndex ?? undefined,
    genres: f.genres,
    tags: f.tags,
    coverUrl: f.coverUrl ?? undefined,
    narrators: f.narrators,
    durationSeconds: f.durationSeconds ?? undefined,
    abridged: f.abridged ?? undefined,
    hardcoverEditionId: f.hardcoverEditionId ?? undefined,
    seriesMemberships: f.seriesMemberships ?? undefined,
    chapters: f.chapters ?? undefined,
    comicMetadata: f.comicMetadata ?? undefined,
  }
  metaView.value = 'diff'
}

const addedOn = computed(() => formatDateTime(new Date(props.file.createdAt)))

onMounted(() => {
  void fetchLibraries()
  void loadProviders()
})
</script>

<template>
  <div class="fixed inset-0 z-50 flex">
    <div class="hidden flex-1 bg-scrim sm:block" @click="handleClose" />

    <div
      class="relative flex h-full w-full flex-col overflow-hidden border-border bg-background shadow-2xl sm:w-[min(100vw-3rem,80rem)] sm:max-w-none sm:border-l"
      data-testid="book-dock-editor"
    >
      <div class="h-px w-full shrink-0 bg-linear-to-r from-transparent via-primary to-transparent opacity-60" />

      <button
        type="button"
        class="absolute top-3 right-3 z-10 flex size-7 items-center justify-center rounded-full text-muted-foreground transition-all hover:bg-muted hover:text-foreground"
        :aria-label="t('common.close')"
        @click="handleClose"
      >
        <X class="size-4" />
      </button>

      <div class="flex shrink-0 items-center gap-3 px-4 pt-3 pr-12 pb-1">
        <div class="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
          <img :src="currentCoverUrl" alt="" class="size-full object-cover" @load="handleHeaderCoverLoad" @error="handleHeaderCoverError" />
          <BookOpen class="absolute size-5 text-muted-foreground" />
        </div>
        <div
          v-if="displayOtherCoverUrl && otherCoverMedium"
          class="relative size-12 shrink-0 overflow-hidden rounded-lg bg-muted"
          :title="t(`bookDock.sheet.otherCover.${otherCoverMedium}`)"
          data-testid="book-dock-other-cover"
        >
          <img :src="displayOtherCoverUrl" :alt="t(`bookDock.sheet.otherCover.${otherCoverMedium}`)" class="size-full object-cover" />
          <span class="absolute inset-x-0 bottom-0 bg-black/55 text-center text-[9px] leading-3 font-medium text-white">{{
            t(`bookDock.sheet.otherCover.short.${otherCoverMedium}`)
          }}</span>
        </div>
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-semibold">{{ file.fileName }}</p>
          <div class="mt-0.5 flex items-center gap-2">
            <BookDockStatusBadge :status="file.status" :processing="file.processing" :since="file.updatedAt" />
            <span class="text-xs text-muted-foreground uppercase">{{ file.format }}</span>
            <span class="text-xs text-muted-foreground">{{ formatBytes(file.fileSize) }}</span>
          </div>
        </div>
        <div v-if="saved" class="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
          <Check class="size-3.5" />
          {{ t('bookDock.sheet.saved') }}
        </div>
      </div>

      <template v-if="metaView === 'editor' || awaitingExtraction">
        <div v-if="isAudiobook && !awaitingExtraction" class="flex shrink-0 items-center gap-5 border-b border-border px-4" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="tab === 'details'"
            class="flex h-9 items-center border-b-2 px-1 text-sm transition-colors"
            :class="
              tab === 'details' ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
            "
            data-testid="book-dock-tab-details"
            @click="showDetails"
          >
            {{ t('bookDock.editor.tabs.details') }}
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="tab === 'chapters'"
            class="flex h-9 items-center border-b-2 px-1 text-sm transition-colors"
            :class="
              tab === 'chapters' ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
            "
            data-testid="book-dock-tab-chapters"
            @click="showChapters"
          >
            {{ t('bookDock.editor.tabs.chapters') }}
            <span v-if="chapterCount > 0" class="ms-1.5 rounded-full bg-muted px-1.5 text-[10px] text-muted-foreground tabular-nums">{{
              chapterCount
            }}</span>
          </button>
        </div>
        <div v-else class="shrink-0 border-b border-border" />

        <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
          <p v-if="errorText" class="rounded-lg bg-red-500/10 p-2 text-xs text-red-500">{{ errorText }}</p>
          <div v-if="saveError" class="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/5 p-2.5" role="alert">
            <AlertCircle class="size-3.5 shrink-0 text-red-500" />
            <p class="flex-1 text-xs text-red-600 dark:text-red-400">{{ saveError }}</p>
            <button type="button" class="shrink-0 text-red-400 transition-colors hover:text-red-600" @click="dismissSaveError">
              <X class="size-3.5" />
            </button>
          </div>

          <p v-if="awaitingExtraction" class="text-sm text-muted-foreground" role="status">{{ t('bookDock.sheet.waitingForExtraction') }}</p>

          <template v-else-if="tab === 'details'">
            <div v-if="hasFetchedMetadata" class="flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
              <Wand2 class="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p class="flex-1 text-sm text-amber-700 dark:text-amber-300">
                {{ file.metadataEditedAt ? t('bookDock.sheet.providerMetadataFoundEdited') : t('bookDock.sheet.providerMetadataFound') }}
              </p>
              <button
                type="button"
                class="flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-medium text-amber-600 transition-all hover:bg-amber-500/20 active:scale-95 dark:text-amber-400"
                @click="openFetchedDiff"
              >
                {{ t('bookDock.sheet.review') }}
              </button>
            </div>

            <div class="flex flex-none items-center gap-2">
              <div class="flex-1" />
              <Tooltip>
                <TooltipTrigger as-child>
                  <button
                    type="button"
                    class="flex h-9 flex-none items-center gap-1.5 rounded-lg border border-input bg-background px-2.5 text-sm transition-colors hover:bg-muted sm:h-8 sm:px-3"
                    :aria-label="t('bookDock.editor.resetToFile')"
                    data-testid="book-dock-reset-to-file"
                    @click="handleResetToFile"
                  >
                    <RotateCcw class="size-3.5" aria-hidden="true" />
                    <span class="hidden sm:inline">{{ t('bookDock.editor.resetToFile') }}</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>{{ t('bookDock.editor.resetToFileTooltip') }}</TooltipContent>
              </Tooltip>
              <div class="mx-0.5 h-4 w-px flex-none bg-border" aria-hidden="true" />
              <button
                type="button"
                class="search-online-btn flex h-9 flex-none items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-primary-foreground transition-all sm:h-8"
                :aria-label="t('common.search')"
                @click="openSearch"
              >
                <Sparkles class="size-3.5" aria-hidden="true" />
                <span class="hidden sm:inline">{{ t('common.search') }}</span>
              </button>
              <div class="mx-0.5 h-4 w-px flex-none bg-border" aria-hidden="true" />
              <Tooltip>
                <TooltipTrigger as-child>
                  <button
                    type="button"
                    class="flex size-9 flex-none items-center justify-center rounded-lg border border-input bg-background transition-colors hover:bg-muted sm:size-8"
                    :aria-label="t('book.detail.editMetadata.lockAll')"
                    @click="handleLockAll"
                  >
                    <Lock class="size-3.5" aria-hidden="true" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>{{ t('bookDock.editor.lockAllTooltip') }}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger as-child>
                  <button
                    type="button"
                    class="flex size-9 flex-none items-center justify-center rounded-lg border border-input bg-background transition-colors hover:bg-muted disabled:opacity-40 sm:size-8"
                    :aria-label="t('book.detail.editMetadata.unlockAll')"
                    :disabled="form.lockedFields.length === 0"
                    @click="handleUnlockAll"
                  >
                    <LockOpen class="size-3.5" aria-hidden="true" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>{{ t('book.detail.editMetadata.unlockAllTooltip') }}</TooltipContent>
              </Tooltip>
            </div>

            <BookDockDetailsPanel
              :file="file"
              :cover-url="currentCoverUrl"
              :cover-medium="fileCoverMedium"
              :destination="destination"
              @destination-change="handleDestinationChange"
            />

            <p class="text-xs text-muted-foreground">{{ t('bookDock.sheet.added', { date: addedOn }) }}</p>
          </template>

          <!-- Kept mounted while Details shows, so an unsaved chapter edit is not dropped. -->
          <BookDockChaptersPanel v-if="isAudiobook && !awaitingExtraction" v-show="tab === 'chapters'" :file="file" />
        </div>

        <div class="flex shrink-0 items-center justify-between gap-2 border-t border-border px-4 py-3">
          <button
            type="button"
            class="flex h-8 items-center gap-1.5 rounded-lg bg-red-500/10 px-3 text-sm text-red-600 transition-all hover:bg-red-500/20 active:scale-95 dark:text-red-400"
            @click="handleDiscard"
          >
            <Trash2 class="size-3.5" />
            {{ t('bookDock.discard') }}
          </button>
          <button
            type="button"
            class="relative h-8 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-all hover:opacity-90 active:scale-95"
            :disabled="finishing"
            data-testid="book-dock-done"
            @click="handleDone"
          >
            {{ t('bookDock.done') }}
          </button>
        </div>
      </template>

      <template v-else>
        <div class="flex shrink-0 items-center gap-2 border-y border-border px-4 py-2">
          <button
            type="button"
            class="flex size-7 items-center justify-center rounded-full text-muted-foreground transition-all hover:bg-muted hover:text-foreground"
            :aria-label="t('common.back')"
            @click="backToEditor"
          >
            <ArrowLeft class="size-4" />
          </button>
          <Sparkles class="size-3.5 text-primary" />
          <span class="text-sm font-medium">{{
            metaView === 'diff' ? t('book.detail.editMetadata.searchDrawer.compareTitle') : t('bookDock.sheet.searchMetadata')
          }}</span>
        </div>
        <MetadataMatchWorkspace
          class="min-h-0 flex-1"
          :current="currentSource"
          :provider-ids="providerIds"
          :locked-fields="form.lockedFields"
          :current-cover-url="currentCoverUrl"
          :cover-medium="fileCoverMedium"
          :cover-priority="fileCoverPriority"
          :second-cover="secondCover"
          :search-defaults="searchDefaults"
          :providers="providers"
          :results="filteredResults"
          :provider-counts="providerCounts"
          :selected-providers="selectedProviders"
          :interrupted-providers="interruptedProviders"
          :retrying-providers="retryingProviders"
          :provider-order="resultProviderOrder"
          :is-streaming="isStreaming"
          :has-searched="hasSearched"
          :fixed-candidate="metaView === 'diff' ? fetchedCandidate : null"
          :apply-hint="t('book.detail.editMetadata.match.footer.fileHint')"
          can-search-fresh
          :cache-summary="cacheSummary"
          :cache-info="cacheInfoFor"
          @search="handleSearchSubmit"
          @toggle-provider="toggleProvider"
          @select-all="clearProviderFilter"
          @select-field-rules="selectFieldRuleProviders"
          @retry-provider="handleRetry"
          @search-fresh="handleSearchFresh"
          @apply="handleApply"
          @cancel="backToEditor"
        />
      </template>
    </div>
  </div>
</template>

<style scoped>
.search-online-btn {
  background: linear-gradient(to right, var(--primary), color-mix(in oklch, var(--primary) 65%, oklch(0.7 0.25 280)));
  box-shadow: 0 2px 10px color-mix(in oklch, var(--primary) 45%, transparent);
}
.search-online-btn:hover {
  filter: brightness(1.1);
  box-shadow: 0 2px 14px color-mix(in oklch, var(--primary) 60%, transparent);
}
</style>
