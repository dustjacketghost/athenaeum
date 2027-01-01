import { computed, ref, watch, type Ref } from 'vue'
import type { BookExplicitInfo, SetBookExplicitRequest } from '@bookorbit/types'
import { api } from '@/lib/api'

/**
 * Fork: a book's explicit flag in Edit Metadata. The tick box saves with the form, whoever set the flag.
 */
export function useBookExplicit(bookId: Ref<number>) {
  const info = ref<BookExplicitInfo | null>(null)
  const draft = ref(false)
  const saving = ref(false)
  const failed = ref(false)
  const loadFailed = ref(false)

  const dirty = computed(() => info.value !== null && draft.value !== info.value.explicit)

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

  return { info, draft, saving, failed, loadFailed, dirty, saveDraft, resetDraft, retry }
}
