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
  /** Rows taken off since the last read. The server's list is shorter by as many. */
  let dropped = 0
  let latest = 0

  /** A full read replaces whatever is still on its way; another page waits its turn. */
  async function load(more = false): Promise<void> {
    if (more && loading.value) return
    const run = ++latest
    const before = dropped
    const offset = more && nextOffset.value !== undefined ? Math.max(0, nextOffset.value - dropped) : 0
    loading.value = true
    failed.value = false
    try {
      const page = await fetchPage(offset)
      if (run !== latest) return
      if (dropped !== before) {
        // A row left while the page was on its way, so the page may repeat or skip one.
        loading.value = false
        return await load(more)
      }
      books.value = more ? [...books.value, ...page.books] : page.books
      nextOffset.value = page.nextOffset
      dropped = 0
      loaded.value = true
    } catch {
      if (run === latest) failed.value = true
    } finally {
      if (run === latest) loading.value = false
    }
  }

  function drop(book: T) {
    if (!books.value.includes(book)) return
    books.value = books.value.filter((entry) => entry !== book)
    dropped++
  }

  return { books, loading, failed, loaded, hasMore: computed(() => loaded.value && nextOffset.value !== undefined), load, drop }
}
