import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { h, ref } from 'vue'
import LinkedBooksView from '../LinkedBooksView.vue'

const sites = ref<Array<{ id: string; label: string }>>([])
const ready = ref(true)
vi.mock('../../composables/useLinkedBookSites', () => ({ useLinkedBookSites: () => ({ sites, ready }) }))

const granted = vi.hoisted(() => new Set<string>())
vi.mock('@/features/auth/composables/usePermissions', () => ({ usePermissions: () => ({ hasPermission: (name: string) => granted.has(name) }) }))

const loadCount = vi.hoisted(() => vi.fn<() => Promise<void>>(async () => {}))
vi.mock('../../lib/linked-book-lists', () => {
  const list = (name: string, count: number) => ({
    component: {
      props: ['showSite'],
      emits: ['paged'],
      setup:
        (props: { showSite: boolean }, { emit }: { emit: (name: 'paged') => void }) =>
        () =>
          h('section', { onClick: () => emit('paged') }, `${name} list${props.showSite ? ' named' : ''}`),
    },
    count: ref(count),
    loadCount,
  })
  return { LINKED_BOOK_LISTS: { storygraph: list('StoryGraph', 41), other: list('Other', 7) } }
})

const STORYGRAPH = { id: 'storygraph', label: 'StoryGraph' }
const OTHER = { id: 'other', label: 'Other' }

async function open(path = '/tools/linked-books') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/tools/linked-books', name: 'tools-linked-books', component: LinkedBooksView },
      { path: '/settings/storygraph', name: 'settings-storygraph', component: { template: '<div />' } },
    ],
  })
  await router.push(path)
  const wrapper = mount(LinkedBooksView, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

enableAutoUnmount(afterEach)

describe('LinkedBooksView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    granted.clear()
    sites.value = [STORYGRAPH]
    ready.value = true
  })

  it('shows the only site without a switch, named on the list itself', async () => {
    const { wrapper } = await open()

    expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
    expect(wrapper.text()).toBe('StoryGraph list named')
    expect(loadCount).not.toHaveBeenCalled()
  })

  it('goes back to the top when the list turns a page', async () => {
    const { wrapper } = await open()
    wrapper.element.scrollTop = 500
    await wrapper.find('section').trigger('click')
    expect(wrapper.element.scrollTop).toBe(0)
  })

  it('switches between sites with their own counts and keeps the site in the address', async () => {
    sites.value = [STORYGRAPH, OTHER]
    const { wrapper, router } = await open()
    const tabs = wrapper.findAll('[role="tab"]')

    expect(tabs.map((tab) => tab.text().replace(/\s+/g, ' '))).toEqual(['StoryGraph 41', 'Other 7'])
    expect(loadCount).toHaveBeenCalledTimes(2)
    expect(wrapper.find('section').text()).toBe('StoryGraph list')

    await tabs[1]!.trigger('click')
    await flushPromises()
    expect(wrapper.find('section').text()).toBe('Other list')
    expect(router.currentRoute.value.query.site).toBe('other')
  })

  it('opens on the site in the address, or the first when that one is not available', async () => {
    sites.value = [STORYGRAPH, OTHER]
    expect((await open('/tools/linked-books?site=other')).wrapper.find('section').text()).toBe('Other list')
    expect((await open('/tools/linked-books?site=gone')).wrapper.find('section').text()).toBe('StoryGraph list')
  })

  it('waits for the answer before saying there is no site, and offers connecting only to those who may', async () => {
    sites.value = []
    ready.value = false
    const { wrapper } = await open()
    expect(wrapper.find('[role="status"]').exists()).toBe(true)

    ready.value = true
    await flushPromises()
    expect(wrapper.text()).toBe('No sites connected')

    granted.add('storygraph_sync')
    expect((await open()).wrapper.find('a').attributes('href')).toBe('/settings/storygraph')
  })
})
