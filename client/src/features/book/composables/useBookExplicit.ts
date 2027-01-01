import { computed, ref, watch, type Ref } from 'vue'
import type { BookExplicitInfo, SetBookExplicitRequest } from '@bookorbit/types'
import { api } from '@/lib/api'

/**
 * Fork: a book's explicit flag in Edit Metadata. The tick box saves with the form; the review buttons
 * save at once. A flag from Romance.io asks for a review. One from scene skip doesn't: its scenes are
 * on the book page and in Jobs.
 */
export function useBookExplicit(bookId: Ref<number>) {
  const info = ref<BookExplicitInfo | null>(null)
  const draft = ref(false)
  const saving = ref(false)
  const failed = ref(false)
  const loadFailed = ref(false)

  const dirty = computed(() => info.value !== null && draft.value !== info.value.explicit)
  const needsReview = computed(() => info.value?.explicit === true && info.value.source === 'romance_io')

  async function load(id: number) {
    info.value = null
    failed.value = false
    loadFailed.value = false
    try {
      const res = await api(`/api/v1/books/${id}/explicit`)
      if (!res.ok) throw new Error()
      const body = (await res.json()) as BookExplicitInfo
      if (id !== bookId.value) return
      info.value = body
      draft.value = body.explicit
    } catch {
      if (id === bookId.value) loadFailed.value = true
    }
  }

  const retry = () => load(bookId.value)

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

  return { info, draft, saving, failed, loadFailed, dirty, needsReview, set, saveDraft, resetDraft, retry }
}
