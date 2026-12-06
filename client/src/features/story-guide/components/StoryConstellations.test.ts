import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoryGuideEntity, StoryGuidePayloadV1, StoryGuideWebContent } from '@bookorbit/types'

const api = vi.hoisted(() => ({
  getSeriesRecap: vi.fn<() => Promise<null>>(),
  writeStoryRecap: vi.fn<() => Promise<null>>(),
  getStoryGuideContent: vi.fn<(bookId: number) => Promise<StoryGuideWebContent | null>>(),
}))

vi.mock('../api/story-recap.api', () => api)

import StoryConstellations from './StoryConstellations.vue'

enableAutoUnmount(afterEach)

const at = (s: number) => ({ s, o: 0, q: 'x' })
const through = (s: number, text: string) => ({ through: { s, end: true as const }, text })

function entity(key: string, name: string, s: number, extra: Partial<StoryGuideEntity> = {}): StoryGuideEntity {
  return { key, name, kind: 'character', names: [{ text: name, at: at(s) }], joins: [], lines: [], fixed: false, ...extra }
}

const guide = {
  sections: [
    { s: 1, title: 'Chapter 1', chars: 10, h: 'a' },
    { s: 2, title: 'Chapter 2', chars: 10, h: 'b' },
  ],
  entities: [
    entity('mara', 'Mara Vell', 1, { profiles: [through(1, 'Mara left home.'), through(2, 'Mara found the ferry.')] }),
    entity('tomas', 'Tomas Reed', 2),
  ],
  ties: [
    { key: 'mara|friend_of|tomas', a: 'mara', type: 'friend_of', b: 'tomas', label: 'friend of', at: at(2), quotes: [at(2)], count: 1, fixed: false },
  ],
  summaries: [through(1, 'Mara arrives.'), through(2, 'She meets Tomas.')],
} as unknown as StoryGuidePayloadV1

function mountView(bookId = 7) {
  return mount(StoryConstellations, { props: { bookId } })
}

async function pick(wrapper: ReturnType<typeof mountView>, value: string) {
  await wrapper.find('select').setValue(value)
}

describe('StoryConstellations', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
  })

  it('asks how far the reader is before showing anything', async () => {
    api.getStoryGuideContent.mockResolvedValue({ bookId: 7, fileId: 1, guide })
    const wrapper = mountView()
    await flushPromises()

    expect(api.getStoryGuideContent).toHaveBeenCalledWith(7)
    expect(wrapper.findAll('[data-testid="constellations-character"]')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('Mara Vell')
  })

  it('hides people and notes from later chapters', async () => {
    api.getStoryGuideContent.mockResolvedValue({ bookId: 7, fileId: 1, guide })
    const wrapper = mountView()
    await flushPromises()

    await pick(wrapper, '1')
    const names = wrapper.findAll('[data-testid="constellations-character"]').map((card) => card.text())
    expect(names).toEqual([expect.stringContaining('Mara left home.')])
    expect(wrapper.text()).not.toContain('Tomas')
    expect(wrapper.text()).not.toContain('found the ferry')

    await pick(wrapper, 'all')
    expect(wrapper.findAll('[data-testid="constellations-character"]')).toHaveLength(2)
  })

  it('remembers the chosen chapter for the book', async () => {
    api.getStoryGuideContent.mockResolvedValue({ bookId: 7, fileId: 1, guide })
    const first = mountView()
    await flushPromises()
    await pick(first, '2')
    first.unmount()

    const second = mountView()
    await flushPromises()
    expect(second.findAll('[data-testid="constellations-character"]')).toHaveLength(2)
  })

  it('shows chapter summaries up to the chosen chapter', async () => {
    api.getStoryGuideContent.mockResolvedValue({ bookId: 7, fileId: 1, guide })
    const wrapper = mountView()
    await flushPromises()
    await pick(wrapper, '1')

    await wrapper.find('[data-testid="constellations-tab-chapters"]').trigger('click')
    expect(wrapper.text()).toContain('Mara arrives.')
    expect(wrapper.text()).not.toContain('She meets Tomas.')
  })

  it('says when the book has no story guide', async () => {
    api.getStoryGuideContent.mockResolvedValue(null)
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.find('[data-testid="constellations-no-guide"]').exists()).toBe(true)
  })
})
