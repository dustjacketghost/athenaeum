import { ref } from 'vue'
import type { BookOriginal, BookOriginalsResponse } from '@bookorbit/types'
import { api } from '@/lib/api'

/** Fork: what a book's files were called and said before the Book Dock filed them, read on demand. */
export function useBookOriginals() {
  const loading = ref(false)
  const items = ref<BookOriginal[] | null>(null)
  const failed = ref(false)
  let request = 0

  async function load(bookId: number): Promise<void> {
    const current = ++request
    loading.value = true
    failed.value = false
    items.value = null
    try {
      const res = await api(`/api/v1/books/${bookId}/originals`)
      if (!res.ok) throw new Error()
      const body = (await res.json()) as BookOriginalsResponse
      if (current === request) items.value = body.items
    } catch {
      if (current === request) failed.value = true
    } finally {
      if (current === request) loading.value = false
    }
  }

  return { loading, items, failed, load }
}
