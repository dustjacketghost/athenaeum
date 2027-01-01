import { computed, getCurrentScope, onScopeDispose, ref } from 'vue'
import {
  STORYGRAPH_GUESS_METHOD,
  STORYGRAPH_LINKS_PAGE_SIZE,
  type StorygraphLinkedBook,
  type StorygraphLinksPage,
  type StorygraphLinkView,
} from '@bookorbit/types'
import { fetchStorygraphLinks } from '../api/storygraph-links.api'

const SEARCH_DELAY_MS = 300

/** Fork: how many books need a look, whatever the list is searching for. */
export const storygraphReviewCount = ref<number | null>(null)

export async function loadStorygraphReviewCount(): Promise<void> {
  try {
    storygraphReviewCount.value = (await fetchStorygraphLinks('review', '', 1)).counts.review
  } catch {
    // The switch shows no number until the list itself has loaded.
  }
}

/** Fork: a match StoryGraph's search came up with that nobody has looked at. */
export function isStorygraphGuess(book: StorygraphLinkedBook): boolean {
  return Boolean(book.storygraphBookId) && book.matchMethod === STORYGRAPH_GUESS_METHOD && !book.matchError && !book.pendingLink
}

/** Fork: which part of the StoryGraph links list is showing. `onChange` runs when it should be read again. */
export function useStorygraphLinks(onChange: () => void) {
  const view = ref<StorygraphLinkView>('review')
  const search = ref('')
  const page = ref(1)
  const pageSize = ref(STORYGRAPH_LINKS_PAGE_SIZE)
  const counts = ref<Record<StorygraphLinkView, number> | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined

  const total = computed(() => counts.value?.[view.value] ?? 0)
  const emptyLabel = computed(() => {
    if (search.value.trim()) return 'No matches'
    return view.value === 'review' ? 'Nothing needs a look' : 'No linked books'
  })

  function setView(next: StorygraphLinkView): void {
    if (next === view.value) return
    view.value = next
    restart()
  }

  function setSearch(next: string): void {
    search.value = next
    clearTimeout(timer)
    timer = setTimeout(restart, SEARCH_DELAY_MS)
  }

  function setPage(next: number): void {
    page.value = next
    onChange()
  }

  function restart(): void {
    clearTimeout(timer)
    page.value = 1
    onChange()
  }

  const fetchPage = (): Promise<StorygraphLinksPage> => fetchStorygraphLinks(view.value, search.value.trim(), page.value)

  function accept(result: StorygraphLinksPage): StorygraphLinkedBook[] {
    page.value = result.page
    pageSize.value = result.pageSize
    counts.value = result.counts
    if (!search.value.trim()) storygraphReviewCount.value = result.counts.review
    return result.items
  }

  if (getCurrentScope()) onScopeDispose(() => clearTimeout(timer))

  return { view, search, page, pageSize, counts, total, emptyLabel, setView, setSearch, setPage, fetchPage, accept }
}
