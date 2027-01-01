import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SceneSkipStatus, SkipScene } from '@bookorbit/types'

import * as api from '../api/scene-skip.api'
import SceneSkipCardBody from '../components/SceneSkipCardBody.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

vi.mock('../api/scene-skip.api', () => ({ fetchSceneSkipPassages: vi.fn<typeof api.fetchSceneSkipPassages>() }))

const status = ref<SceneSkipStatus | null>(null)
vi.mock('../composables/useSceneSkipBook', () => ({
  useSceneSkipBook: () => ({
    status,
    running: computed(() => status.value?.state === 'running'),
    estimate: ref(null),
    estimating: ref(false),
    estimateError: ref(null),
    starting: ref(false),
    startError: ref(null),
    loadEstimate: vi.fn<() => Promise<void>>(),
    scan: vi.fn<() => Promise<boolean>>(),
  }),
}))

const scene = { section: 0, start: 0, endSection: 0, end: 10 } as unknown as SkipScene

function withStatus(next: Partial<SceneSkipStatus>): SceneSkipStatus {
  return {
    state: 'none',
    fileId: 7,
    scenes: [],
    sections: [],
    done: 0,
    total: 0,
    error: null,
    scannedAt: null,
    canScan: true,
    matchesRule: true,
    cost: null,
    model: null,
    ...next,
  }
}

function iconShown(next: Partial<SceneSkipStatus>) {
  status.value = withStatus(next)
  const wrapper = mount(SceneSkipCardBody, { props: { bookId: 1 } })
  return ['none', 'found', 'idle'].filter((name) => wrapper.find(`[data-testid="scene-skip-icon-${name}"]`).exists())
}

describe('SceneSkipCardBody', () => {
  it('shows its own icon when a finished scan found no scenes', () => {
    expect(iconShown({ state: 'ready', scenes: [] })).toEqual(['none'])
  })

  it('shows its own icon when a finished scan found scenes', () => {
    expect(iconShown({ state: 'ready', scenes: [scene] })).toEqual(['found'])
  })

  it('keeps the scene skip icon before a book is scanned', () => {
    expect(iconShown({ state: 'none' })).toEqual(['idle'])
  })

  it('shows neither result icon while a scan runs or after it fails', () => {
    expect(iconShown({ state: 'running' })).toEqual([])
    expect(iconShown({ state: 'failed', error: 'down' })).toEqual([])
  })
})

describe('SceneSkipCardBody scene list', () => {
  const fetchPassages = vi.mocked(api.fetchSceneSkipPassages)
  const toggle = '[data-testid="scene-skip-toggle"]'
  const list = '[data-testid="scene-skip-found"]'

  beforeEach(() => {
    fetchPassages.mockReset()
    fetchPassages.mockResolvedValue({
      fileId: 7,
      scannedAt: null,
      passages: [
        { chapter: 'Chapter 12', percent: 41, first: 'She closed the door.', cfi: 'epubcfi(/6/24!/4/2)' },
        { chapter: null, percent: 77, first: 'Later that night.', cfi: null },
      ],
    })
  })

  function mountCard(next: Partial<SceneSkipStatus> = { state: 'ready', scenes: [scene, scene] }) {
    status.value = withStatus(next)
    return mount(SceneSkipCardBody, { props: { bookId: 1 }, global: { stubs: { RouterLink: RouterLinkStub } } })
  }

  it('starts folded, and lists the scenes with a Peek link when opened', async () => {
    const wrapper = mountCard()
    expect(wrapper.find(list).exists()).toBe(false)
    expect(fetchPassages).not.toHaveBeenCalled()

    await wrapper.get(toggle).trigger('click')
    await flushPromises()

    expect(fetchPassages).toHaveBeenCalledExactlyOnceWith(1, 7)
    expect(wrapper.get(toggle).attributes('aria-expanded')).toBe('true')
    expect(wrapper.findAll(`${list} li`)).toHaveLength(2)
    expect(wrapper.text()).toContain('Chapter 12')
    expect(wrapper.text()).toContain('She closed the door.')
    const links = wrapper.findAllComponents(RouterLinkStub)
    expect(links).toHaveLength(1)
    expect(links[0].props('to')).toEqual({ name: 'reader', params: { bookId: 1, fileId: 7 }, query: { cfi: 'epubcfi(/6/24!/4/2)', mode: 'peek' } })
  })

  it('folds away and opens again without asking the server twice', async () => {
    const wrapper = mountCard()
    await wrapper.get(toggle).trigger('click')
    await flushPromises()
    await wrapper.get(toggle).trigger('click')
    expect(wrapper.get(list).attributes('style')).toContain('display: none')
    await wrapper.get(toggle).trigger('click')
    expect(fetchPassages).toHaveBeenCalledTimes(1)
  })

  it('folds again on another book', async () => {
    const wrapper = mountCard()
    await wrapper.get(toggle).trigger('click')
    await wrapper.setProps({ bookId: 2 })
    expect(wrapper.find(list).exists()).toBe(false)
  })

  it('offers a retry when the scenes cannot be loaded', async () => {
    fetchPassages.mockRejectedValueOnce(new Error('down'))
    const wrapper = mountCard()
    await wrapper.get(toggle).trigger('click')
    await flushPromises()
    await wrapper.get(`${list} [role="alert"] button`).trigger('click')
    await flushPromises()
    expect(wrapper.findAll(`${list} li`)).toHaveLength(2)
  })

  it('has nothing to open when a scan found no scenes', () => {
    expect(mountCard({ state: 'ready', scenes: [] }).find(toggle).exists()).toBe(false)
  })
})
