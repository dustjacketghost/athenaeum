import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'

import BulkRenameDetail from '../BulkRenameDetail.vue'

const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', component: { template: '<div />' } },
    { path: '/book/:bookId', name: 'book-detail', component: { template: '<div />' } },
  ],
})

function mountDetail() {
  return mount(BulkRenameDetail, {
    props: {
      item: { bookId: 42, title: 'Untitled', currentPath: 'A/Author/Book/file.m4b', newPath: null, status: 'collision' },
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
})
