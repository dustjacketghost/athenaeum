import type { Component, Ref } from 'vue'
import RomanceIoLinkedBooks from '@/features/romance-io-links/components/RomanceIoLinkedBooks.vue'
import { loadRomanceIoReviewCount, romanceIoReviewCount } from '@/features/romance-io-links/composables/useRomanceIoLinks'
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
  'romance-io': { component: RomanceIoLinkedBooks, count: romanceIoReviewCount, loadCount: loadRomanceIoReviewCount },
}
