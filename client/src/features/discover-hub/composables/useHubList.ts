import { computed, ref, shallowRef, type ShallowRef } from 'vue'

interface HubPage<T> {
  books: T[]
  total: number
  nextOffset?: number
}

/** Fork: one of the lists in Discover's settings, a page at a time. */
export function useHubList<T>(fetchPage: (offset: number) => Promise<HubPage<T>>) {
  const books: ShallowRef<T[]> = shallowRef([])
  const loading = ref(false)
  const failed = ref(false)
  const loaded = ref(false)
  const nextOffset = ref<number | undefined>(0)
  /** Rows taken off since the last full read. The server's list is shorter by as many. */
  let dropped = 0

  async function load(more = false) {
    const offset = more && nextOffset.value !== undefined ? Math.max(0, nextOffset.value - dropped) : 0
    if (loading.value) return
    loading.value = true
    failed.value = false
    try {
      const page = await fetchPage(offset)
      books.value = more ? [...books.value, ...page.books] : page.books
      nextOffset.value = page.nextOffset
      dropped = 0
      loaded.value = true
    } catch {
      failed.value = true
    } finally {
      loading.value = false
    }
  }

  function drop(book: T) {
    books.value = books.value.filter((entry) => entry !== book)
    dropped++
  }

  return { books, loading, failed, loaded, hasMore: computed(() => loaded.value && nextOffset.value !== undefined), load, drop }
}
