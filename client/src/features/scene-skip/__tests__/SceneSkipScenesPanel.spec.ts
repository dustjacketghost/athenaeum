import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BookExplicitInfo, SceneSkipPassages } from '@bookorbit/types'

import * as api from '../api/scene-skip.api'
import SceneSkipScenesPanel from '../components/SceneSkipScenesPanel.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
const toast = vi.hoisted(() => ({ success: vi.fn<(message: string) => void>(), error: vi.fn<(message: string) => void>() }))
vi.mock('vue-sonner', () => ({ toast }))
vi.mock('../api/scene-skip.api', () => ({
  fetchSceneSkipPassages: vi.fn<typeof api.fetchSceneSkipPassages>(),
  fetchBookExplicit: vi.fn<typeof api.fetchBookExplicit>(),
  saveBookExplicit: vi.fn<typeof api.saveBookExplicit>(),
}))

const passages: SceneSkipPassages = {
  fileId: 7,
  scannedAt: '2026-12-20T10:00:00.000Z',
  passages: [
    { chapter: 'Chapter 12', percent: 41, first: 'She closed the door.', cfi: 'epubcfi(/6/24!/4/2)' },
    { chapter: null, percent: 77, first: 'Later that night.', cfi: null },
  ],
}

function explicit(over: Partial<BookExplicitInfo> = {}): BookExplicitInfo {
  return { explicit: true, source: 'manual', updatedAt: null, romanceIo: null, ...over }
}

function mountPanel(canEdit = true) {
  return mount(SceneSkipScenesPanel, {
    props: { bookId: 3, fileId: 7, canEdit },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
}

describe('SceneSkipScenesPanel', () => {
  afterEach(() => vi.resetAllMocks())

  it('lists the scenes of a book that was already marked explicit by hand', async () => {
    vi.mocked(api.fetchSceneSkipPassages).mockResolvedValue(passages)
    vi.mocked(api.fetchBookExplicit).mockResolvedValue(explicit())
    const wrapper = mountPanel()
    await flushPromises()
    expect(api.fetchSceneSkipPassages).toHaveBeenCalledWith(3, 7)
    expect(wrapper.findAll('[data-testid="scene-passages"] li')).toHaveLength(2)
    expect(wrapper.text()).toContain('She closed the door.')
    expect(wrapper.text()).toContain('sceneSkip.jobs.scenes.byHand')
    const links = wrapper.findAllComponents(RouterLinkStub)
    expect(links).toHaveLength(1)
    expect(links[0].props('to')).toEqual({ name: 'reader', params: { bookId: 3, fileId: 7 }, query: { cfi: 'epubcfi(/6/24!/4/2)', mode: 'peek' } })
    expect(wrapper.find('[data-testid="scene-skip-keep"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="scene-skip-remove"]').exists()).toBe(true)
  })

  it('keeps an unreviewed Scene skip flag', async () => {
    vi.mocked(api.fetchSceneSkipPassages).mockResolvedValue(passages)
    vi.mocked(api.fetchBookExplicit).mockResolvedValue(explicit({ source: 'scene_skip' }))
    vi.mocked(api.saveBookExplicit).mockResolvedValue(explicit())
    const wrapper = mountPanel()
    await flushPromises()
    await wrapper.find('[data-testid="scene-skip-keep"]').trigger('click')
    await flushPromises()
    expect(api.saveBookExplicit).toHaveBeenCalledWith(3, true)
    expect(wrapper.find('[data-testid="scene-skip-keep"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('sceneSkip.jobs.scenes.byHand')
  })

  it('removes the flag, then offers to mark it again', async () => {
    vi.mocked(api.fetchSceneSkipPassages).mockResolvedValue(passages)
    vi.mocked(api.fetchBookExplicit).mockResolvedValue(explicit())
    vi.mocked(api.saveBookExplicit).mockResolvedValue(explicit({ explicit: false }))
    const wrapper = mountPanel()
    await flushPromises()
    await wrapper.find('[data-testid="scene-skip-remove"]').trigger('click')
    await flushPromises()
    expect(api.saveBookExplicit).toHaveBeenCalledWith(3, false)
    expect(wrapper.text()).toContain('sceneSkip.jobs.scenes.notExplicit')
    expect(wrapper.find('[data-testid="scene-skip-mark"]').exists()).toBe(true)
  })

  it('reports a failed save', async () => {
    vi.mocked(api.fetchSceneSkipPassages).mockResolvedValue(passages)
    vi.mocked(api.fetchBookExplicit).mockResolvedValue(explicit({ explicit: false, source: null }))
    vi.mocked(api.saveBookExplicit).mockRejectedValue(new Error('nope'))
    const wrapper = mountPanel()
    await flushPromises()
    await wrapper.find('[data-testid="scene-skip-mark"]').trigger('click')
    await flushPromises()
    expect(toast.error).toHaveBeenCalled()
    expect(wrapper.find('[data-testid="scene-skip-mark"]').attributes('disabled')).toBeUndefined()
  })

  it('hides the flag buttons without permission to edit metadata', async () => {
    vi.mocked(api.fetchSceneSkipPassages).mockResolvedValue(passages)
    vi.mocked(api.fetchBookExplicit).mockResolvedValue(explicit())
    const wrapper = mountPanel(false)
    await flushPromises()
    expect(wrapper.find('[data-testid="scene-skip-remove"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="scene-passages"] li')).toHaveLength(2)
  })

  it('offers a retry when the scenes cannot load', async () => {
    vi.mocked(api.fetchSceneSkipPassages).mockRejectedValueOnce(new Error('down')).mockResolvedValue(passages)
    vi.mocked(api.fetchBookExplicit).mockResolvedValue(explicit())
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.text()).toContain('sceneSkip.jobs.scenes.loadFailed')
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('[data-testid="scene-passages"] li')).toHaveLength(2)
  })

  it('says a flag came from Romance.io and offers to keep it', async () => {
    vi.mocked(api.fetchSceneSkipPassages).mockResolvedValue(passages)
    vi.mocked(api.fetchBookExplicit).mockResolvedValue(explicit({ source: 'romance_io' }))
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.text()).toContain('sceneSkip.jobs.scenes.byRomanceIo')
    expect(wrapper.find('[data-testid="scene-skip-keep"]').exists()).toBe(true)
  })
})
