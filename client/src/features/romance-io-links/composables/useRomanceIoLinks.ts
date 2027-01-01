import { computed, getCurrentScope, onScopeDispose, ref } from 'vue'
import {
  ROMANCE_IO_LINKS_PAGE_SIZE,
  type RomanceIoLinkedBook,
  type RomanceIoLinksFilter,
  type RomanceIoLinksPage,
  type RomanceIoLinkView,
} from '@bookorbit/types'
import { fetchRomanceIoLinks, ignoreRomanceIoBooks } from '../api/romance-io-links.api'

const SEARCH_DELAY_MS = 300

/** Books that need a look whatever the list is narrowed to, for the switch between sites. */
export const romanceIoReviewCount = ref<number | null>(null)

export async function loadRomanceIoReviewCount(): Promise<void> {
  try {
    romanceIoReviewCount.value = (await fetchRomanceIoLinks('review', {}, 1)).counts.review
  } catch {
    // The switch shows no number until the list itself has loaded.
  }
}

/** Fork: the books Romance.io was asked about, one page of one tab at a time, and the ones ticked in it. */
export function useRomanceIoLinks() {
  const view = ref<RomanceIoLinkView>('review')
  const search = ref('')
  const ageGroupId = ref<number | null>(null)
  const page = ref(1)
  const pageSize = ref(ROMANCE_IO_LINKS_PAGE_SIZE)
  const books = ref<RomanceIoLinkedBook[]>([])
  const counts = ref<RomanceIoLinksPage['counts'] | null>(null)
  const active = ref(true)
  const loading = ref(true)
  const loadFailed = ref(false)
  const selected = ref<ReadonlySet<number>>(new Set())
  /** Everything that fits the filter is ticked, on other pages too. */
  const everything = ref(false)
  /** What the books on screen were narrowed to, which trails what was typed or picked since. */
  let listed: RomanceIoLinksFilter = {}

  const total = computed(() => counts.value?.[view.value] ?? 0)
  const selectedCount = computed(() => (everything.value ? total.value : selected.value.size))

  function filter(): RomanceIoLinksFilter {
    return { ...(search.value.trim() && { q: search.value.trim() }), ...(ageGroupId.value && { ageGroupId: ageGroupId.value }) }
  }

  let request = 0
  /** Quiet by default: a list that blinks away loses the reader's place. */
  async function load(): Promise<void> {
    const mine = ++request
    const narrowed = filter()
    loadFailed.value = false
    try {
      const result = await fetchRomanceIoLinks(view.value, narrowed, page.value)
      if (mine !== request) return
      if (Object.keys(narrowed).length === 0) romanceIoReviewCount.value = result.counts.review
      if (narrowed.q !== listed.q || narrowed.ageGroupId !== listed.ageGroupId) clearSelection()
      listed = narrowed
      books.value = result.items
      counts.value = result.counts
      page.value = result.page
      pageSize.value = result.pageSize
      active.value = result.active
    } catch {
      if (mine === request) loadFailed.value = true
    } finally {
      if (mine === request) loading.value = false
    }
  }

  /** After a change: a narrowed list does not say how many books need a look in all. */
  async function reload(): Promise<void> {
    await load()
    if (Object.keys(filter()).length > 0) void loadRomanceIoReviewCount()
  }

  function clearSelection(): void {
    selected.value = new Set()
    everything.value = false
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  function restart(): void {
    clearTimeout(timer)
    page.value = 1
    clearSelection()
    void load()
  }

  function setView(next: RomanceIoLinkView): void {
    if (next === view.value) return
    view.value = next
    books.value = []
    loading.value = true
    restart()
  }

  function setSearch(next: string): void {
    search.value = next
    clearSelection()
    clearTimeout(timer)
    timer = setTimeout(restart, SEARCH_DELAY_MS)
  }

  function setAgeGroup(next: number | null): void {
    ageGroupId.value = next
    restart()
  }

  function setPage(next: number): void {
    page.value = next
    void load()
  }

  function isSelected(bookId: number): boolean {
    return everything.value || selected.value.has(bookId)
  }

  function toggle(bookId: number): void {
    // Unticking one of everything leaves the rest of this page: the other pages were never seen.
    const next = new Set(everything.value ? books.value.map((book) => book.bookId) : selected.value)
    everything.value = false
    if (!next.delete(bookId)) next.add(bookId)
    selected.value = next
  }

  function selectEverything(): void {
    everything.value = true
  }

  /** How many books changed. The ticks stay when it fails. */
  async function setIgnored(ignored: boolean, bookIds?: number[]): Promise<number> {
    const which = bookIds ? { bookIds } : everything.value ? { filter: listed } : { bookIds: [...selected.value] }
    const { changed } = await ignoreRomanceIoBooks({ ignored, ...which })
    clearSelection()
    await reload()
    return changed
  }

  if (getCurrentScope()) onScopeDispose(() => clearTimeout(timer))

  return {
    view,
    search,
    ageGroupId,
    page,
    pageSize,
    books,
    counts,
    active,
    loading,
    loadFailed,
    total,
    selectedCount,
    everything,
    load,
    reload,
    setView,
    setSearch,
    setAgeGroup,
    setPage,
    isSelected,
    toggle,
    selectEverything,
    clearSelection,
    setIgnored,
  }
}
