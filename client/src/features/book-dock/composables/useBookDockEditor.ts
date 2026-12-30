import { computed, inject, onUnmounted, provide, reactive, ref, watch, type InjectionKey, type Ref } from 'vue'
import {
  BOOK_METADATA_LOCK_FIELDS,
  type AudiobookChapter,
  type BookDockFile,
  type BookDockMetadata,
  type BookMetadataLockField,
} from '@bookorbit/types'
import { api } from '@/lib/api'
import { useFirstPublishedFill } from '@/features/book/composables/useFirstPublishedFill'
import type { MetadataPatch } from '@/features/book/composables/useMetadataDiff'
import { effectiveMetadata, isAwaitingMetadataExtraction } from '../lib/file-display'
import { formFromMetadata, hasInvalidSeriesIndex, metadataFromForm, type BookDockEditorForm } from '../lib/dock-editor-form'
import { useBookDockDetail } from './useBookDockDetail'

const SAVE_DELAY_MS = 1000

/**
 * Fork: the Book Dock editor's state. The form holds every field the library editor has; anything it
 * does not show (chapters, picked covers, site ratings) rides along in the saved record untouched.
 * Edits save themselves a second after the last change, like the rest of the Book Dock.
 */
export function useBookDockEditor(file: Ref<BookDockFile>, onUpdated: (file: BookDockFile) => void) {
  const detail = useBookDockDetail()
  const base = ref<BookDockMetadata>({})
  const form = reactive<BookDockEditorForm>(formFromMetadata({}))
  const firstPublished = useFirstPublishedFill(form, () => isLocked('originalPublishedYear'))
  const awaitingExtraction = computed(() => isAwaitingMetadataExtraction(file.value))
  const seriesIndexInvalid = computed(() => hasInvalidSeriesIndex(form))
  const coverUploading = ref(false)
  const coverError = ref<string | null>(null)

  let loading = false
  let timer: ReturnType<typeof setTimeout> | null = null
  /** Saves run one after another, so an older record can never land after a newer one. */
  let queue: Promise<unknown> = Promise.resolve()
  let lastSaveFailed = false
  const flushers = new Set<() => Promise<boolean>>()

  function load(metadata: BookDockMetadata) {
    loading = true
    base.value = { ...metadata }
    Object.assign(form, formFromMetadata(metadata))
    // Not saved for being shown: filing fills the same year, and a saved record would outrank fetched details.
    firstPublished.start()
    firstPublished.follow()
    // The form watcher runs after this tick; the flag stops it from saving what was only loaded.
    queueMicrotask(() => {
      loading = false
    })
  }

  watch(
    [() => file.value.id, awaitingExtraction],
    ([, waiting]) => {
      cancelSave()
      if (waiting) return
      load(effectiveMetadata(file.value) ?? {})
    },
    { immediate: true },
  )

  watch(
    form,
    () => {
      if (!loading) scheduleSave()
    },
    { deep: true },
  )

  function cancelSave() {
    if (timer) clearTimeout(timer)
    timer = null
  }

  function scheduleSave() {
    cancelSave()
    if (seriesIndexInvalid.value) return
    timer = setTimeout(() => void saveNow(), SAVE_DELAY_MS)
  }

  function saveNow(): Promise<BookDockFile | null> {
    cancelSave()
    const fileId = file.value.id
    const run = queue.then(async () => {
      if (seriesIndexInvalid.value || fileId !== file.value.id) return null
      // The record is read when its turn comes, so it holds every change made while it waited.
      const updated = await detail.saveMetadata(fileId, metadataFromForm(form, base.value)).catch(() => null)
      lastSaveFailed = updated === null
      if (updated && updated.id === file.value.id) {
        const owner = updated.selectedMetadata?.ratingUserId
        if (owner != null && owner !== base.value.ratingUserId) base.value = { ...base.value, ratingUserId: owner }
        onUpdated(updated)
      }
      return updated
    })
    queue = run.catch(() => null)
    return run
  }

  /** Lets a tab with its own pending edits (Chapters) be saved by Done; it answers false if it could not. */
  function registerFlush(flushPending: () => Promise<boolean>): () => void {
    flushers.add(flushPending)
    return () => flushers.delete(flushPending)
  }

  /** Saves at once anything still waiting and waits for saves already sent; says what could not be saved. */
  async function flush(): Promise<'saved' | 'details' | 'chapters'> {
    const tabs = await Promise.all([...flushers].map((flushPending) => flushPending()))
    // A save that failed is tried again, so Done works once the server is back.
    if (timer || lastSaveFailed) void saveNow()
    await queue
    if (lastSaveFailed || seriesIndexInvalid.value) return 'details'
    return tabs.every(Boolean) ? 'saved' : 'chapters'
  }

  onUnmounted(() => {
    if (timer) void saveNow()
  })

  // ── Locks ────────────────────────────────────────────────────────────────

  function isLocked(field: BookMetadataLockField): boolean {
    return form.lockedFields.includes(field)
  }

  function toggleLock(field: BookMetadataLockField) {
    form.lockedFields = isLocked(field) ? form.lockedFields.filter((locked) => locked !== field) : [...form.lockedFields, field]
  }

  function lockAll() {
    form.lockedFields = [...BOOK_METADATA_LOCK_FIELDS]
  }

  function unlockAll() {
    form.lockedFields = []
  }

  // ── Search results, the file's own details, covers and chapters ─────────

  /** A search or compare result. Locked fields keep their value, as on a book page. */
  function applyPatch(patch: MetadataPatch, covers: { coverUrl?: string; otherCoverUrl?: string; ageGroupId?: number; firstPublishedYear?: number }) {
    const current = metadataFromForm(form, base.value)
    if (firstPublished.filled.value && !isLocked('originalPublishedYear')) current.originalPublishedYear = undefined
    const incoming: Partial<BookDockMetadata> = { ...patch, customMetadata: undefined }
    for (const field of form.lockedFields) delete (incoming as Record<string, unknown>)[field]
    if (isLocked('seriesName')) {
      delete incoming.seriesMemberships
      delete incoming.seriesIndex
    }
    const next: BookDockMetadata = { ...current, ...stripUndefined(incoming) }
    // Links belong to the ids beside them, so ids from a result that brings none drop the old links.
    if (incoming.externalProviderIds && !incoming.externalProviderLinks) delete next.externalProviderLinks
    // A result may carry only some comic fields (the rest locked or not chosen); the others stay.
    if (incoming.comicMetadata) next.comicMetadata = { ...current.comicMetadata, ...stripUndefined(incoming.comicMetadata) }
    if (covers.coverUrl !== undefined) next.coverUrl = covers.coverUrl
    if (covers.otherCoverUrl !== undefined) {
      next.otherFormatCoverUrl = covers.otherCoverUrl
      next.otherFormatCoverPicked = true
    }
    if ('seriesName' in incoming && !('seriesMemberships' in incoming)) next.seriesMemberships = undefined
    if (next.originalPublishedYear == null && !isLocked('originalPublishedYear')) next.originalPublishedYear = covers.firstPublishedYear
    if (covers.ageGroupId !== undefined) next.ageGroupId = covers.ageGroupId
    load(next)
    return saveNow()
  }

  /** Puts back what the file itself says, keeping the choices that are not file details. */
  function resetToFile() {
    const fromFile = file.value.embeddedMetadata ?? {}
    const current = metadataFromForm(form, base.value)
    load({
      ...fromFile,
      explicit: current.explicit,
      ageGroupId: current.ageGroupId,
      rating: current.rating,
      ratingUserId: current.ratingUserId,
      customMetadata: current.customMetadata,
      lockedFields: current.lockedFields,
      coverUploaded: current.coverUploaded,
    })
    return saveNow()
  }

  function setCoverUrl(url: string) {
    base.value = { ...base.value, coverUrl: url }
    return saveNow()
  }

  async function uploadCover(image: File): Promise<boolean> {
    const fileId = file.value.id
    coverUploading.value = true
    coverError.value = null
    try {
      await flush()
      // In the save queue, so a save made while the image uploads is built after it and keeps it.
      const run = queue.then(() => sendCover(fileId, image))
      queue = run.catch(() => null)
      return await run
    } finally {
      coverUploading.value = false
    }
  }

  async function sendCover(fileId: number, image: File): Promise<boolean> {
    if (fileId !== file.value.id) return false
    const body = new FormData()
    body.append('file', image)
    const res = await api(`/api/v1/book-dock/files/${fileId}/cover`, { method: 'POST', body })
    if (fileId !== file.value.id) return false
    if (!res.ok) {
      coverError.value = await errorText(res)
      return false
    }
    const updated = (await res.json()) as BookDockFile
    const rest = { ...base.value }
    delete rest.coverUrl
    base.value = { ...rest, coverUploaded: true }
    onUpdated(updated)
    return true
  }

  const chapters = computed<AudiobookChapter[]>(() => base.value.chapters ?? [])
  const fileChapters = computed<AudiobookChapter[]>(() => file.value.embeddedMetadata?.chapters ?? [])

  function setChapters(next: AudiobookChapter[]) {
    base.value = { ...base.value, chapters: next }
    return saveNow()
  }

  return {
    fileId: computed(() => file.value.id),
    form,
    base,
    firstPublished,
    awaitingExtraction,
    seriesIndexInvalid,
    saved: detail.saved,
    saveError: detail.saveError,
    setTarget: detail.setTarget,
    coverUrl: detail.coverUrl,
    coverUploading,
    coverError,
    chapters,
    fileChapters,
    saveNow,
    flush,
    isLocked,
    toggleLock,
    lockAll,
    unlockAll,
    applyPatch,
    resetToFile,
    setCoverUrl,
    uploadCover,
    setChapters,
    registerFlush,
  }
}

export type BookDockEditor = ReturnType<typeof useBookDockEditor>

const BOOK_DOCK_EDITOR_KEY: InjectionKey<BookDockEditor> = Symbol('book-dock-editor')

export function provideBookDockEditor(editor: BookDockEditor) {
  provide(BOOK_DOCK_EDITOR_KEY, editor)
}

export function injectBookDockEditor(): BookDockEditor {
  const editor = inject(BOOK_DOCK_EDITOR_KEY)
  if (!editor) throw new Error('The Book Dock editor is not provided')
  return editor
}

function stripUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>
}

async function errorText(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string | string[] }
    return Array.isArray(body.message) ? body.message.join(', ') : (body.message ?? `HTTP ${res.status}`)
  } catch {
    return `HTTP ${res.status}`
  }
}
