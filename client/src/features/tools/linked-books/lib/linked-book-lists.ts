import type { Component, Ref } from 'vue'
import StorygraphLinkedBooks from '@/features/storygraph/components/StorygraphLinkedBooks.vue'
import { loadStorygraphReviewCount, storygraphReviewCount } from '@/features/storygraph/composables/useStorygraphLinks'
import type { LinkedBookSiteId } from '../composables/useLinkedBookSites'

export interface LinkedBookList {
  /** Takes `showSite`, on when this is the only site and nothing above the list names it; emits `paged` after a page change. */
  component: Component
  /** How many books need a look, for the switch between sites. */
  count: Readonly<Ref<number | null>>
  loadCount: () => Promise<void>
}

export const LINKED_BOOK_LISTS: Record<LinkedBookSiteId, LinkedBookList> = {
  storygraph: { component: StorygraphLinkedBooks, count: storygraphReviewCount, loadCount: loadStorygraphReviewCount },
}
