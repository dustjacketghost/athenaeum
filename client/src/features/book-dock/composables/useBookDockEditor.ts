import { computed, inject, onUnmounted, provide, reactive, ref, watch, type InjectionKey, type Ref } from 'vue'
import {
  BOOK_METADATA_LOCK_FIELDS,
  type AudiobookChapter,
  type BookDockFile,
  type BookDockMetadata,
  type BookMetadataLockField,
} from '@bookorbit/types'
import { api } from '@/lib/api'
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
  const awaitingExtraction = computed(() => isAwaitingMetadataExtraction(file.value))
  const seriesIndexInvalid = computed(() => hasInvalidSeriesIndex(form))
  const coverUploading = ref(false)
  const coverError = ref<string | null>(null)

  let loading = false
  let timer: ReturnType<typeof setTimeout> | null = null

  function load(metadata: BookDockMetadata) {
    loading = true
    base.value = { ...metadata }
    Object.assign(form, formFromMetadata(metadata))
    // The form watcher runs after this tick; the flag stops it from saving what was only loaded.
    queueMicrotask(() => {
      loading = false
    })
  }

  watch(
    [() => file.value.id, awaitingExtraction],
    ([, waiting]) => {
      if (waiting) return
      cancelSave()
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

  async function saveNow(): Promise<BookDockFile | null> {
    cancelSave()
    if (seriesIndexInvalid.value) return null
    const fileId = file.value.id
    const record = metadataFromForm(form, base.value)
    const updated = await detail.saveMetadata(fileId, record)
    if (updated && updated.id === file.value.id) {
      base.value = { ...record, ...(updated.selectedMetadata?.ratingUserId != null ? { ratingUserId: updated.selectedMetadata.ratingUserId } : {}) }
      onUpdated(updated)
    }
    return updated
  }

  /** Saves at once anything still waiting, for Done and for leaving the editor. */
  async function flush(): Promise<void> {
    if (timer) await saveNow()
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
  function applyPatch(patch: MetadataPatch, covers: { coverUrl?: string; otherCoverUrl?: string }) {
    const current = metadataFromForm(form, base.value)
    const incoming: Partial<BookDockMetadata> = { ...patch, customMetadata: undefined }
    delete (incoming as MetadataPatch).externalProviderLinks
    for (const field of form.lockedFields) delete (incoming as Record<string, unknown>)[field]
    if (isLocked('seriesName')) {
      delete incoming.seriesMemberships
      delete incoming.seriesIndex
    }
    const next: BookDockMetadata = { ...current, ...stripUndefined(incoming) }
    if (covers.coverUrl !== undefined) next.coverUrl = covers.coverUrl
    if (covers.otherCoverUrl !== undefined) {
      next.otherFormatCoverUrl = covers.otherCoverUrl
      next.otherFormatCoverPicked = true
    }
    if ('seriesName' in incoming && !('seriesMemberships' in incoming)) next.seriesMemberships = undefined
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
    })
    return saveNow()
  }

  function setCoverUrl(url: string) {
    base.value = { ...base.value, coverUrl: url }
    return saveNow()
  }

  async function uploadCover(image: File): Promise<boolean> {
    coverUploading.value = true
    coverError.value = null
    try {
      await flush()
      const body = new FormData()
      body.append('file', image)
      const res = await api(`/api/v1/book-dock/files/${file.value.id}/cover`, { method: 'POST', body })
      if (!res.ok) {
        coverError.value = await errorText(res)
        return false
      }
      const updated = (await res.json()) as BookDockFile
      const { coverUrl: _replaced, ...rest } = base.value
      base.value = rest
      onUpdated(updated)
      return true
    } finally {
      coverUploading.value = false
    }
  }

  const chapters = computed<AudiobookChapter[]>(() => base.value.chapters ?? [])
  const fileChapters = computed<AudiobookChapter[]>(() => file.value.embeddedMetadata?.chapters ?? [])

  function setChapters(next: AudiobookChapter[]) {
    base.value = { ...base.value, chapters: next }
    return saveNow()
  }

  return {
    form,
    base,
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
