import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { BulkRenamePreviewItem } from '@bookorbit/types'

import BulkRenameDetail from '../BulkRenameDetail.vue'

const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', component: { template: '<div />' } },
    { path: '/book/:bookId', name: 'book-detail', component: { template: '<div />' } },
  ],
})

const heldBackItem: BulkRenamePreviewItem = {
  bookId: 42,
  title: 'Untitled',
  currentPath: 'A/Author/Book/file.m4b',
  newPath: null,
  status: 'collision',
}

function mountDetail(item: BulkRenamePreviewItem = heldBackItem) {
  return mount(BulkRenameDetail, {
    props: {
      item,
      kind: null,
      pattern: '',
      siblings: [],
      index: 0,
      total: 1,
      selected: false,
      runnableCount: 0,
      fullCurrentPath: null,
      fullNewPath: null,
      showFullPaths: false,
    },
    global: { plugins: [router] },
  })
}

describe('BulkRenameDetail', () => {
  it('renders Open book as a real link to the book page', async () => {
    const wrapper = mountDetail()
    const link = wrapper.get('a[href="/book/42"]')

    expect(link.text()).toContain('Open book')

    await link.trigger('click')
    await router.isReady()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(router.currentRoute.value.fullPath).toBe('/book/42')
  })

  it('explains when only another file of the book changes', () => {
    const wrapper = mountDetail({
      bookId: 7,
      title: 'All Her Demons Are Burning',
      currentPath: 'T/Tess C. Foxes/Book/Store Name.epub',
      newPath: 'T/Tess C. Foxes/Book/Tess C. Foxes - All Her Demons Are Burning.epub',
      status: 'will_rename',
      onlyOtherFiles: true,
    })

    expect(wrapper.text()).toContain('The main file already matches the naming pattern')
  })

  it('does not show the other-file note for an ordinary rename', () => {
    const wrapper = mountDetail({ ...heldBackItem, newPath: 'A/Author/New/file.m4b', status: 'will_rename' })

    expect(wrapper.text()).not.toContain('The main file already matches the naming pattern')
  })

  it('says another copy uses the folder and links it', () => {
    const wrapper = mountDetail({ ...heldBackItem, newPath: 'A/Author/New/file.m4b', copyBookId: 1 })

    expect(wrapper.text()).toContain('Another copy of this book uses that folder.')
    expect(wrapper.text()).not.toContain('Another file already claims this destination.')
    expect(wrapper.get('a[href="/book/1"]').text()).toBe('Open the other book')
  })

  it('keeps the destination conflict message for any other conflict', () => {
    const wrapper = mountDetail({ ...heldBackItem, newPath: 'A/Author/New/file.m4b' })

    expect(wrapper.text()).toContain('Another file already claims this destination.')
    expect(wrapper.text()).not.toContain('Another copy of this book uses that folder.')
  })
})
