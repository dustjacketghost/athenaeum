import { mount, RouterLinkStub } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { SceneSkipListItem } from '@bookorbit/types'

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
})
