import { mount, RouterLinkStub } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SceneSkipListItem } from '@bookorbit/types'

import { SCENE_SKIP_COLUMN_WIDTHS_KEY } from '../composables/useSceneSkipColumnWidths'
import SceneSkipJobsView from '../views/SceneSkipJobsView.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('vue-sonner', () => ({ toast: { error: vi.fn<(message: string) => void>() } }))

const canEdit = ref(true)
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => canEdit.value }),
}))

function item(over: Partial<SceneSkipListItem>): SceneSkipListItem {
  return {
    key: 'k',
    bookId: 3,
    fileId: 7,
    title: 'A Book',
    state: 'ready',
    scenes: 2,
    done: 4,
    total: 4,
    model: 'deepseek',
    cost: 0.01,
    error: null,
    startedAt: '2026-12-20T10:00:00.000Z',
    finishedAt: '2026-12-20T10:05:00.000Z',
    startedBy: null,
    ...over,
  }
}

const items = ref<SceneSkipListItem[]>([])
vi.mock('../composables/useSceneSkipJobs', () => ({
  SCENE_SKIP_PAGE_SIZE: 50,
  useSceneSkipJobs: () => ({
    query: ref(''),
    sort: ref('scanned'),
    direction: ref('desc'),
    offset: ref(0),
    items: computed(() => items.value),
    total: computed(() => items.value.length),
    loading: ref(false),
    failed: ref(false),
    searching: computed(() => false),
    summary: ref(null),
    queue: ref(null),
    queueBusy: ref(false),
  }),
}))

const stubs = {
  RouterLink: RouterLinkStub,
  SceneSkipRuleCard: true,
  SceneSkipScenesPanel: { props: ['bookId', 'fileId', 'canEdit'], template: '<div data-testid="panel">{{ bookId }}/{{ fileId }}</div>' },
}

describe('SceneSkipJobsView', () => {
  it('opens and closes the scenes under a scan that found some', async () => {
    canEdit.value = true
    items.value = [item({ key: 'a' }), item({ key: 'b', scenes: 0 }), item({ key: 'c', state: 'failed', scenes: 0 })]
    const wrapper = mount(SceneSkipJobsView, { global: { stubs } })
    const toggles = wrapper.findAll('[data-testid="scene-skip-toggle"]')
    expect(toggles).toHaveLength(1)
    await toggles[0].trigger('click')
    expect(wrapper.find('[data-testid="panel"]').text()).toBe('3/7')
    expect(toggles[0].attributes('aria-expanded')).toBe('true')
    await toggles[0].trigger('click')
    expect(wrapper.find('[data-testid="panel"]').exists()).toBe(false)
  })

  it('closes the scenes when the scan starts again and remounts them for another copy', async () => {
    canEdit.value = true
    items.value = [item({ key: 'a' })]
    const wrapper = mount(SceneSkipJobsView, { global: { stubs } })
    await wrapper.find('[data-testid="scene-skip-toggle"]').trigger('click')
    items.value = [item({ key: 'a', bookId: 9, fileId: 12 })]
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="panel"]').text()).toBe('9/12')
    items.value = [item({ key: 'a', state: 'running', scenes: 0 })]
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="panel"]').exists()).toBe(false)
  })

  it('leaves the result as text without permission to edit metadata', () => {
    canEdit.value = false
    items.value = [item({ key: 'a' })]
    const wrapper = mount(SceneSkipJobsView, { global: { stubs } })
    expect(wrapper.find('[data-testid="scene-skip-toggle"]').exists()).toBe(false)
  })

  it('shows the time of the scan as well as the day', () => {
    items.value = [item({ key: 'a' })]
    const wrapper = mount(SceneSkipJobsView, { global: { stubs } })
    expect(wrapper.find('td[data-col="scanned"]').text()).toMatch(/2026.*\d{1,2}:\d{2}/)
  })

  describe('column widths', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
      localStorage.clear()
    })

    function screen(wide: boolean) {
      vi.stubGlobal(
        'matchMedia',
        vi.fn((query: string) => ({ matches: wide, media: query, addEventListener: vi.fn<() => void>(), removeEventListener: vi.fn<() => void>() })),
      )
    }

    it('offers a handle on every column but the last, and no reset until a width is set', () => {
      screen(true)
      items.value = [item({ key: 'a' })]
      const wrapper = mount(SceneSkipJobsView, { global: { stubs } })
      const handles = wrapper.findAll('[data-testid="scene-skip-resize"]')
      expect(handles.map((handle) => handle.attributes('data-col'))).toEqual(['book', 'result', 'model', 'scanned'])
      expect(wrapper.find('[data-testid="scene-skip-reset-widths"]').exists()).toBe(false)
    })

    it('uses saved widths and puts them back on reset', async () => {
      screen(true)
      localStorage.setItem(SCENE_SKIP_COLUMN_WIDTHS_KEY, JSON.stringify({ book: 420 }))
      items.value = [item({ key: 'a' })]
      const wrapper = mount(SceneSkipJobsView, { global: { stubs } })
      expect(wrapper.find('th[data-col="book"]').attributes('style')).toContain('width: 420px')
      await wrapper.find('[data-testid="scene-skip-reset-widths"]').trigger('click')
      expect(wrapper.find('th[data-col="book"]').attributes('style')).toBeUndefined()
      expect(wrapper.find('[data-testid="scene-skip-reset-widths"]').exists()).toBe(false)
    })

    it('keeps phones on the normal layout with no handles', () => {
      screen(false)
      localStorage.setItem(SCENE_SKIP_COLUMN_WIDTHS_KEY, JSON.stringify({ book: 420 }))
      items.value = [item({ key: 'a' })]
      const wrapper = mount(SceneSkipJobsView, { global: { stubs } })
      expect(wrapper.findAll('[data-testid="scene-skip-resize"]')).toHaveLength(0)
      expect(wrapper.find('th[data-col="book"]').attributes('style')).toBeUndefined()
    })
  })
})
