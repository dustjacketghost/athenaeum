<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Check, FileSearch, ListChecks, ListPlus, Loader2, Redo2, Trash2, Undo2, Wrench } from '@lucide/vue'
import type { AudibleRegion, BookDockFile, ChapterLookupResult } from '@bookorbit/types'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { apiJson, errorMessage } from '@/lib/api-json'
import { useChapterDraft } from '@/features/book/composables/useChapterDraft'
import type { ReviewSource } from '@/features/book/composables/useChapterReview'
import { cleanTitles, fromDraft, insertChapterAfter, removeChapters, sameChapterList, type DraftChapter } from '@/features/book/lib/chapter-edit'
import ChapterListCard from '@/features/book/components/detail/chapters/ChapterListCard.vue'
import ChapterToolDialog, { type ChapterTool } from '@/features/book/components/detail/chapters/ChapterToolDialog.vue'
import ChapterSourceSheet, { type ChapterSourceRequest } from '@/features/book/components/detail/chapters/ChapterSourceSheet.vue'
import { injectBookDockEditor } from '../../composables/useBookDockEditor'

/**
 * Fork: the library's chapter list and tools for a file still in the Book Dock. The chapters are kept
 * with the file and given to the book when it is filed. Listening, the waveform and pause snapping
 * need the filed book's audio, so they stay on the book page.
 */
const props = defineProps<{ file: BookDockFile }>()

const { t } = useI18n()
const editor = injectBookDockEditor()

const SAVE_DELAY_MS = 800

const TOOLS: { tool: ChapterTool; key: string }[] = [
  { tool: 'shift', key: 'book.detail.chapters.tools.shift.title' },
  { tool: 'renumber', key: 'book.detail.chapters.tools.renumber.title' },
  { tool: 'replace', key: 'book.detail.chapters.tools.replace.title' },
  { tool: 'mergeShort', key: 'book.detail.chapters.tools.mergeShort.title' },
]

const totalDurationMs = computed(() => {
  const seconds = editor.form.durationSeconds ?? editor.base.value.durationSeconds ?? null
  return seconds && seconds > 0 ? seconds * 1000 : null
})

const draft = useChapterDraft(totalDurationMs)
const { rows, activeKey, activeIndex, selected, issuesByKey } = draft
const listCard = ref<InstanceType<typeof ChapterListCard> | null>(null)
const saving = ref(false)
const pending = ref(false)
let timer: ReturnType<typeof setTimeout> | null = null

watch(
  () => props.file.id,
  () => {
    cancelSave()
    draft.reset(editor.chapters.value)
  },
  { immediate: true },
)

// "Back to what the file says" or a search result can replace the chapters from outside this tab.
watch(editor.chapters, (next) => {
  if (!draft.isDirty.value && !sameChapterList(next, fromDraft(rows.value))) draft.reset(next)
})

// ── Saving with the file ─────────────────────────────────────────────────────

function cancelSave() {
  if (timer) clearTimeout(timer)
  timer = null
  pending.value = false
}

const canSave = computed(() => draft.errorCount.value === 0)

watch(rows, () => {
  cancelSave()
  if (!draft.isDirty.value || !canSave.value) return
  pending.value = true
  timer = setTimeout(() => void saveDraft(), SAVE_DELAY_MS)
})

/** True once nothing is left unsaved. */
async function saveDraft(): Promise<boolean> {
  cancelSave()
  // A start time still being typed counts as a change, and a wrong one keeps Chapters open.
  if (listCard.value?.commitPendingStarts() === false) return false
  if (!draft.isDirty.value) return true
  if (!canSave.value) return false
  const generation = draft.generation.value
  const chapters = draft.chapters()
  saving.value = true
  try {
    const updated = await editor.setChapters(chapters)
    if (updated) draft.acknowledge(chapters, generation)
    // Edits made while this save was on its way are still waiting.
    return updated !== null && !draft.isDirty.value
  } finally {
    saving.value = false
  }
}

const unregisterFlush = editor.registerFlush(saveDraft)

onBeforeUnmount(() => {
  unregisterFlush()
  if (timer) void saveDraft()
})

const status = computed(() => {
  if (draft.errorCount.value > 0) return 'blocked'
  if (saving.value || pending.value) return 'saving'
  return draft.isDirty.value ? 'unsaved' : 'saved'
})

// ── Rows ─────────────────────────────────────────────────────────────────────

function handleActivate(key: string) {
  draft.setActive(key)
}

function handleToggleSelect(key: string, range: boolean) {
  draft.toggleSelected(key, { range })
}

function handleUpdateTitle(key: string, title: string) {
  draft.updateTitle(key, title)
}

function handleCommitStart(key: string, startMs: number) {
  draft.updateStart(key, startMs)
  draft.setActive(key)
}

function handleSettle() {
  draft.settle()
}

function handleAddChapter() {
  const title = t('book.detail.chapters.newChapter')
  const after = activeIndex.value >= 0 ? activeIndex.value : rows.value.length - 1
  const result =
    rows.value.length === 0
      ? insertChapterAfter([], -1, title, totalDurationMs.value, 0)
      : insertChapterAfter(rows.value, after, title, totalDurationMs.value)
  draft.apply(result.draft)
  draft.setActive(result.key)
  listCard.value?.scrollToKey(result.key)
}

function handleRemoveSelected() {
  if (selected.value.size === 0) return
  draft.apply(removeChapters(rows.value, selected.value))
  draft.clearSelection()
}

function handleSelectAll() {
  if (selected.value.size === rows.value.length) draft.clearSelection()
  else draft.selectAll()
}

function handleUndo() {
  draft.undo()
}

function handleRedo() {
  draft.redo()
}

function handleKeydown(event: KeyboardEvent) {
  const target = event.target
  if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return
  event.preventDefault()
  if (event.shiftKey) draft.redo()
  else draft.undo()
}

// ── Getting chapters ─────────────────────────────────────────────────────────

const sourceRequest = ref<ChapterSourceRequest | null>(null)
const sourceData = shallowRef<ReviewSource | null>(null)
const sourceLoading = ref(false)
const sourceError = ref<string | null>(null)
let sourceToken = 0

const hasFileChapters = computed(() => editor.fileChapters.value.length > 0)
const audibleId = computed(() => editor.form.providerIds.audibleId?.trim() || null)

function openSource(request: ChapterSourceRequest, data: ReviewSource | null = null): number {
  sourceToken += 1
  sourceRequest.value = request
  sourceData.value = data
  sourceError.value = null
  sourceLoading.value = false
  return sourceToken
}

function handleSourceFiles() {
  if (!hasFileChapters.value) return
  openSource({ kind: 'files' }, { kind: 'files', chapters: editor.fileChapters.value })
}

function handleSourceImport() {
  openSource({ kind: 'import' })
}

function handleSourceLookup() {
  openSource({ kind: 'lookup' })
  if (audibleId.value) handleLookup(audibleId.value, 'us')
}

async function handleLookup(asin: string, region: AudibleRegion) {
  const token = sourceToken
  sourceData.value = null
  sourceLoading.value = true
  sourceError.value = null
  try {
    const query = new URLSearchParams({ asin, region })
    const lookup = await apiJson<ChapterLookupResult>(
      `/api/v1/book-dock/chapters/lookup?${query.toString()}`,
      undefined,
      'book.detail.chapters.errors.lookup',
    )
    if (token === sourceToken) sourceData.value = { kind: 'lookup', chapters: [], lookup, runtimeMs: lookup.runtimeMs }
  } catch (reason) {
    if (token === sourceToken) sourceError.value = errorMessage(reason, 'book.detail.chapters.errors.lookup')
  } finally {
    if (token === sourceToken) sourceLoading.value = false
  }
}

/** Matching chapter starts to pauses listens to the audio, which only a filed book can do. */
function analyzePauses(): Promise<never> {
  return Promise.reject(new Error(t('bookDock.editor.chapters.pausesAfterFiling')))
}

function handleSourceClose() {
  sourceToken += 1
  sourceRequest.value = null
  sourceData.value = null
  sourceLoading.value = false
}

function handleSourceApply(next: DraftChapter[]) {
  draft.apply(next)
  handleSourceClose()
  toast.success(t('book.detail.chapters.sources.applied'))
}

const fileMatchesDraft = computed(() => hasFileChapters.value && sameChapterList(fromDraft(rows.value), editor.fileChapters.value))

// ── Tools ────────────────────────────────────────────────────────────────────

const toolOpen = ref(false)
const tool = ref<ChapterTool>('shift')

function handleOpenTool(event: Event) {
  const value = (event.currentTarget as HTMLElement).dataset.tool as ChapterTool | undefined
  if (!value) return
  tool.value = value
  toolOpen.value = true
}

function handleToolApply(next: DraftChapter[]) {
  draft.apply(next)
  toolOpen.value = false
}

function handleToolCancel() {
  toolOpen.value = false
}

function handleCleanTitles() {
  const result = cleanTitles(rows.value, draft.targetKeys())
  if (result.changed === 0) {
    toast(t('book.detail.chapters.tools.clean.nothing'))
    return
  }
  draft.apply(result.draft)
  toast.success(t('book.detail.chapters.tools.clean.done', { count: result.changed }))
}
</script>

<template>
  <div class="flex min-h-0 flex-col gap-3" data-testid="book-dock-chapters" @keydown="handleKeydown">
    <p class="text-xs text-muted-foreground">
      {{ fileMatchesDraft ? t('bookDock.editor.chapters.fromFileNote') : t('bookDock.editor.chapters.note') }}
    </p>

    <div class="flex h-[min(70vh,40rem)] min-h-72 flex-col">
      <ChapterListCard
        ref="listCard"
        class="flex-1"
        :rows="rows"
        :editing="true"
        :active-key="activeKey"
        :selected="selected"
        :issues-by-key="issuesByKey"
        :total-duration-ms="totalDurationMs"
        :listening-ms="null"
        @activate="handleActivate"
        @toggle-select="handleToggleSelect"
        @update-title="handleUpdateTitle"
        @commit-start="handleCommitStart"
        @settle="handleSettle"
      >
        <template #toolbar>
          <button
            type="button"
            class="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            data-testid="book-dock-chapters-add"
            @click="handleAddChapter"
          >
            <ListPlus class="size-3.5" aria-hidden="true" />
            <span class="hidden sm:inline">{{
              rows.length === 0 ? t('book.detail.chapters.createFirst') : t('book.detail.chapters.newChapter')
            }}</span>
          </button>
          <button
            v-if="rows.length > 0"
            type="button"
            class="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @click="handleSelectAll"
          >
            <ListChecks class="size-3.5" aria-hidden="true" />
            <span class="hidden sm:inline">{{
              selected.size === rows.length ? t('book.detail.chapters.selectNone') : t('book.detail.chapters.selectAll')
            }}</span>
          </button>
          <button
            v-if="selected.size > 0"
            type="button"
            class="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @click="handleRemoveSelected"
          >
            <Trash2 class="size-3.5" aria-hidden="true" />
            <span class="hidden sm:inline">{{ t('book.detail.chapters.removeSelected') }}</span>
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                class="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                data-testid="book-dock-chapters-find"
              >
                <FileSearch class="size-3.5" aria-hidden="true" />
                <span class="hidden sm:inline">{{ t('book.detail.chapters.find') }}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem :disabled="!hasFileChapters" @click="handleSourceFiles">
                {{ t('book.detail.chapters.sources.files.menu') }}
              </DropdownMenuItem>
              <DropdownMenuItem @click="handleSourceLookup">{{ t('book.detail.chapters.sources.lookup.menu') }}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem @click="handleSourceImport">{{ t('book.detail.chapters.sources.import.menu') }}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                class="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
                :disabled="rows.length === 0"
              >
                <Wrench class="size-3.5" aria-hidden="true" />
                <span class="hidden sm:inline">{{ t('book.detail.chapters.toolsMenu') }}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem v-for="entry in TOOLS" :key="entry.tool" :data-tool="entry.tool" @click="handleOpenTool">{{
                t(entry.key)
              }}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem @click="handleCleanTitles">{{ t('book.detail.chapters.tools.clean.title') }}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            type="button"
            class="inline-flex size-7 items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
            :aria-label="t('bookDock.editor.chapters.undo')"
            :title="t('bookDock.editor.chapters.undo')"
            :disabled="!draft.canUndo.value"
            @click="handleUndo"
          >
            <Undo2 class="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="inline-flex size-7 items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
            :aria-label="t('bookDock.editor.chapters.redo')"
            :title="t('bookDock.editor.chapters.redo')"
            :disabled="!draft.canRedo.value"
            @click="handleRedo"
          >
            <Redo2 class="size-3.5" aria-hidden="true" />
          </button>
        </template>
      </ChapterListCard>
    </div>

    <p class="flex items-center gap-1.5 text-xs" role="status" data-testid="book-dock-chapters-status">
      <template v-if="status === 'blocked'">
        <span class="text-destructive">{{ t('bookDock.editor.chapters.fixToSave', { count: draft.errorCount.value }) }}</span>
      </template>
      <template v-else-if="status === 'saving'">
        <Loader2 class="size-3.5 animate-spin text-muted-foreground" aria-hidden="true" />
        <span class="text-muted-foreground">{{ t('bookDock.editor.chapters.saving') }}</span>
      </template>
      <template v-else-if="status === 'unsaved'">
        <span class="text-destructive">{{ t('bookDock.editor.chapters.notSaved') }}</span>
      </template>
      <template v-else>
        <Check class="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <span class="text-muted-foreground">{{ t('bookDock.editor.chapters.saved', { count: rows.length }) }}</span>
      </template>
    </p>

    <ChapterToolDialog
      :open="toolOpen"
      :tool="tool"
      :rows="rows"
      :selected="selected"
      :active-index="activeIndex"
      :total-duration-ms="totalDurationMs"
      @apply="handleToolApply"
      @cancel="handleToolCancel"
    />

    <ChapterSourceSheet
      :request="sourceRequest"
      :source="sourceData"
      :current="rows"
      :total-duration-ms="totalDurationMs"
      :loading="sourceLoading"
      :error="sourceError"
      :lookup-asin="audibleId"
      lookup-region="us"
      :analyze-pauses="analyzePauses"
      @apply="handleSourceApply"
      @lookup="handleLookup"
      @close="handleSourceClose"
    />
  </div>
</template>
