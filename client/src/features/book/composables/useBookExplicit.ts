import { computed, ref, watch, type Ref } from 'vue'
import type { BookExplicitInfo, SceneSkipPassages, SetBookExplicitRequest } from '@bookorbit/types'
import { api } from '@/lib/api'

/**
 * Fork: a book's explicit flag in Edit Metadata. The tick box saves with the form; the review buttons
 * save at once. When scene skip or Romance.io set the flag and nobody has checked it yet, it asks for
 * a review; scene skip's flagged passages load with it.
 */
export function useBookExplicit(bookId: Ref<number>) {
  const info = ref<BookExplicitInfo | null>(null)
  const draft = ref(false)
  const passages = ref<SceneSkipPassages | null>(null)
  const saving = ref(false)
  const failed = ref(false)
  const loadFailed = ref(false)
  const passagesFailed = ref(false)

  const dirty = computed(() => info.value !== null && draft.value !== info.value.explicit)
  const byRomanceIo = computed(() => info.value?.source === 'romance_io')
  const needsReview = computed(() => info.value?.explicit === true && (byRomanceIo.value || info.value.source === 'scene_skip'))

  async function loadPassages(id: number) {
    passages.value = null
    passagesFailed.value = false
    try {
      const res = await api(`/api/v1/books/${id}/scene-skip/passages`)
      if (!res.ok) throw new Error()
      const body = (await res.json()) as SceneSkipPassages
      if (id === bookId.value) passages.value = body
    } catch {
      if (id === bookId.value) passagesFailed.value = true
    }
  }

  async function load(id: number) {
    info.value = null
    passages.value = null
    failed.value = false
    loadFailed.value = false
    passagesFailed.value = false
    try {
      const res = await api(`/api/v1/books/${id}/explicit`)
      if (!res.ok) throw new Error()
      const body = (await res.json()) as BookExplicitInfo
      if (id !== bookId.value) return
      info.value = body
      draft.value = body.explicit
      if (needsReview.value && !byRomanceIo.value) await loadPassages(id)
    } catch {
      if (id === bookId.value) loadFailed.value = true
    }
  }

  function retry(): Promise<void> {
    return info.value === null ? load(bookId.value) : loadPassages(bookId.value)
  }

  watch(bookId, (id) => void load(id), { immediate: true })

  async function set(explicit: boolean): Promise<boolean> {
    const id = bookId.value
    saving.value = true
    failed.value = false
    try {
      const body: SetBookExplicitRequest = { explicit }
      const res = await api(`/api/v1/books/${id}/explicit`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error()
      const saved = (await res.json()) as BookExplicitInfo
      if (id !== bookId.value) return true
      info.value = saved
      draft.value = saved.explicit
      passages.value = null
      return true
    } catch {
      failed.value = true
      return false
    } finally {
      saving.value = false
    }
  }

  function saveDraft(): Promise<boolean> {
    return dirty.value ? set(draft.value) : Promise.resolve(true)
  }

  function resetDraft() {
    draft.value = info.value?.explicit ?? false
  }

  return { info, draft, passages, saving, failed, loadFailed, passagesFailed, dirty, needsReview, set, saveDraft, resetDraft, retry }
}
